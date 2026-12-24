// Package filetext reads the text of office documents, spreadsheets and plain text files.
package filetext

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/abhinavxd/libredesk/internal/stringutil"
	"golang.org/x/text/encoding/charmap"
)

// maxPartBytes caps one unpacked part of a document: a small file can unpack into gigabytes.
const maxPartBytes = 32 << 20

// ErrUnsupported is returned for files whose text cannot be read here.
var ErrUnsupported = errors.New("unsupported file type")

var plainExtensions = []string{".txt", ".csv", ".tsv", ".md", ".json", ".xml", ".log", ".yml", ".yaml", ".ini", ".ics", ".vcf", ".eml", ".sql"}

// Supported reports whether Extract reads files with this name and type.
func Supported(name, contentType string) bool {
	return reader(name, contentType) != nil
}

// Extract returns the text of a file.
func Extract(name, contentType string, blob []byte) (string, error) {
	read := reader(name, contentType)
	if read == nil {
		return "", ErrUnsupported
	}
	text, err := read(blob)
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(text), nil
}

func reader(name, contentType string) func([]byte) (string, error) {
	ext := strings.ToLower(filepath.Ext(name))
	contentType, _, _ = strings.Cut(strings.ToLower(contentType), ";")
	switch {
	case ext == ".docx" || ext == ".docm" || strings.HasSuffix(contentType, "wordprocessingml.document"):
		return readParts("word/document.xml")
	case ext == ".odt" || contentType == "application/vnd.oasis.opendocument.text":
		return readParts("content.xml")
	case ext == ".pptx" || strings.HasSuffix(contentType, "presentationml.presentation"):
		return readParts("ppt/slides/slide*.xml")
	case ext == ".xlsx" || ext == ".xlsm" || strings.HasSuffix(contentType, "spreadsheetml.sheet"):
		return readSpreadsheet
	case ext == ".html" || ext == ".htm" || contentType == "text/html":
		return func(b []byte) (string, error) { return stringutil.HTML2TextMarkdownLinks(decode(b)), nil }
	case slices.Contains(plainExtensions, ext) || strings.HasPrefix(contentType, "text/") || contentType == "application/json" || contentType == "application/xml":
		return func(b []byte) (string, error) { return decode(b), nil }
	}
	return nil
}

// decode returns text as UTF-8. Older Windows programs save it in their own encoding.
func decode(b []byte) string {
	b = bytes.TrimPrefix(b, []byte("\xef\xbb\xbf"))
	if utf8.Valid(b) {
		return string(b)
	}
	if out, err := charmap.Windows1252.NewDecoder().Bytes(b); err == nil {
		return string(out)
	}
	return strings.ToValidUTF8(string(b), "")
}

// readParts returns the paragraphs of the parts of an office file whose names match a pattern, in order.
func readParts(pattern string) func([]byte) (string, error) {
	return func(blob []byte) (string, error) {
		archive, err := zip.NewReader(bytes.NewReader(blob), int64(len(blob)))
		if err != nil {
			return "", fmt.Errorf("opening document: %w", err)
		}
		var names []string
		for _, f := range archive.File {
			if ok, _ := path.Match(pattern, f.Name); ok {
				names = append(names, f.Name)
			}
		}
		if len(names) == 0 {
			return "", fmt.Errorf("document has no %s", pattern)
		}
		slices.SortFunc(names, byNumber)
		var out strings.Builder
		for _, name := range names {
			if err := eachToken(archive, name, func(tok xml.Token, _ func(string) string) {
				switch t := tok.(type) {
				case xml.CharData:
					if s := string(t); strings.TrimSpace(s) != "" || !strings.Contains(s, "\n") {
						out.WriteString(s)
					}
				case xml.StartElement:
					switch t.Name.Local {
					case "tab":
						out.WriteString("\t")
					case "br", "cr", "line-break":
						out.WriteString("\n")
					}
				case xml.EndElement:
					switch t.Name.Local {
					case "p", "h":
						out.WriteString("\n")
					case "tc", "table-cell":
						out.WriteString("\t")
					}
				}
			}); err != nil {
				return "", err
			}
			out.WriteString("\n")
		}
		return out.String(), nil
	}
}

// readSpreadsheet returns every sheet as tab-separated rows under its name.
func readSpreadsheet(blob []byte) (string, error) {
	archive, err := zip.NewReader(bytes.NewReader(blob), int64(len(blob)))
	if err != nil {
		return "", fmt.Errorf("opening spreadsheet: %w", err)
	}
	var (
		shared  []string
		current strings.Builder
		inText  bool
	)
	if err := eachToken(archive, "xl/sharedStrings.xml", func(tok xml.Token, _ func(string) string) {
		switch t := tok.(type) {
		case xml.StartElement:
			inText = t.Name.Local == "t"
		case xml.CharData:
			if inText {
				current.Write(t)
			}
		case xml.EndElement:
			inText = false
			if t.Name.Local == "si" {
				shared = append(shared, current.String())
				current.Reset()
			}
		}
	}); err != nil && !errors.Is(err, errNoPart) {
		return "", err
	}

	// The workbook names the sheets in order and points to their parts by relationship.
	type sheet struct{ name, part string }
	targets := map[string]string{}
	if err := eachToken(archive, "xl/_rels/workbook.xml.rels", func(tok xml.Token, attr func(string) string) {
		if t, ok := tok.(xml.StartElement); ok && t.Name.Local == "Relationship" {
			target := attr("Target")
			if !strings.HasPrefix(target, "/") {
				target = "xl/" + target
			}
			targets[attr("Id")] = strings.TrimPrefix(target, "/")
		}
	}); err != nil {
		return "", err
	}
	var sheets []sheet
	if err := eachToken(archive, "xl/workbook.xml", func(tok xml.Token, attr func(string) string) {
		if t, ok := tok.(xml.StartElement); ok && t.Name.Local == "sheet" {
			sheets = append(sheets, sheet{name: attr("name"), part: targets[attr("id")]})
		}
	}); err != nil {
		return "", err
	}

	var out strings.Builder
	for _, s := range sheets {
		fmt.Fprintf(&out, "## %s\n", s.name)
		var (
			kind, value string
			reading     bool
			column      int
		)
		err := eachToken(archive, s.part, func(tok xml.Token, attr func(string) string) {
			switch t := tok.(type) {
			case xml.StartElement:
				switch t.Name.Local {
				case "row":
					column = 0
				case "c":
					kind, value = attr("t"), ""
					// Empty cells are not in the file: the cell's own address says how many to skip.
					for at := columnIndex(attr("r")); column < at && column < maxColumns; column++ {
						out.WriteString("\t")
					}
				case "v", "t":
					reading = true
				}
			case xml.CharData:
				if reading {
					value += string(t)
				}
			case xml.EndElement:
				switch t.Name.Local {
				case "v", "t":
					reading = false
				case "c":
					if kind == "s" {
						if i, err := strconv.Atoi(strings.TrimSpace(value)); err == nil && i >= 0 && i < len(shared) {
							value = shared[i]
						}
					}
					out.WriteString(strings.NewReplacer("\t", " ", "\n", " ").Replace(value))
				case "row":
					out.WriteString("\n")
				}
			}
		})
		if err != nil && !errors.Is(err, errNoPart) {
			return "", err
		}
		out.WriteString("\n")
	}
	return out.String(), nil
}

// maxColumns is how many columns a spreadsheet can have.
const maxColumns = 16384

// columnIndex returns the position of a cell address such as "C7", from 0.
func columnIndex(address string) int {
	n := 0
	for _, r := range address {
		if r < 'A' || r > 'Z' {
			break
		}
		n = n*26 + int(r-'A') + 1
	}
	return max(n-1, 0)
}

var errNoPart = errors.New("part not found")

// eachToken calls fn with every XML token of a part of the archive, and a reader of the attributes of a start element.
func eachToken(archive *zip.Reader, name string, fn func(tok xml.Token, attr func(string) string)) error {
	i := slices.IndexFunc(archive.File, func(f *zip.File) bool { return f.Name == name })
	if i < 0 {
		return fmt.Errorf("%s: %w", name, errNoPart)
	}
	part, err := archive.File[i].Open()
	if err != nil {
		return fmt.Errorf("opening %s: %w", name, err)
	}
	defer part.Close()
	decoder := xml.NewDecoder(io.LimitReader(part, maxPartBytes))
	for {
		tok, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("reading %s: %w", name, err)
		}
		fn(tok, func(key string) string {
			start, ok := tok.(xml.StartElement)
			if !ok {
				return ""
			}
			for _, a := range start.Attr {
				if a.Name.Local == key {
					return a.Value
				}
			}
			return ""
		})
	}
}

// byNumber orders slide2 before slide10.
func byNumber(a, b string) int {
	if len(a) != len(b) {
		return len(a) - len(b)
	}
	return strings.Compare(a, b)
}
