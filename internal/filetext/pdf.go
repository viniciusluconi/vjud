package filetext

import (
	"bytes"
	"compress/zlib"
	"io"
	"regexp"
	"strconv"
)

var (
	pdfPage      = regexp.MustCompile(`/Type\s*/Page\b`)
	pdfPageCount = regexp.MustCompile(`/Count\s+(\d+)`)
	// The objects of newer files come packed in compressed streams.
	pdfObjectStream = regexp.MustCompile(`/Type\s*/ObjStm\b[^>]*>>\s*stream\r?\n`)
	pdfEncrypted    = regexp.MustCompile(`/Encrypt\s*(\d+\s+\d+\s+R\b|<<)`)
)

// The start of a PDF may come after some other bytes, but not after many.
const pdfHeaderWithin = 1024

// IsPDF reports whether the file is a PDF whatever its name says.
func IsPDF(blob []byte) bool {
	return bytes.Contains(blob[:min(len(blob), pdfHeaderWithin)], []byte("%PDF-"))
}

// PDFEncrypted reports whether the PDF has a password, be it to open or only to change it.
func PDFEncrypted(blob []byte) bool { return pdfEncrypted.Match(blob) }

// PDFPages returns how many pages a PDF has, or 0 when that cannot be told.
func PDFPages(blob []byte) int {
	pages := countPages(blob)
	for _, at := range pdfObjectStream.FindAllIndex(blob, -1) {
		r, err := zlib.NewReader(bytes.NewReader(blob[at[1]:]))
		if err != nil {
			continue
		}
		// A stream cut short still has what was read of it.
		objects, _ := io.ReadAll(io.LimitReader(r, maxPartBytes))
		r.Close()
		pages = max(pages, countPages(objects))
	}
	return pages
}

// countPages reads the total the page tree declares, or counts the pages when it declares none.
func countPages(objects []byte) int {
	pages := len(pdfPage.FindAllIndex(objects, -1))
	for _, m := range pdfPageCount.FindAllSubmatch(objects, -1) {
		if n, err := strconv.Atoi(string(m[1])); err == nil && n < 100000 {
			pages = max(pages, n)
		}
	}
	return pages
}
