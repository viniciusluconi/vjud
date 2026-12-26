package main

import (
	"bytes"
	"encoding/csv"
	"io"
	"strings"
	"unicode/utf8"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/zerodha/fastglue"
	"golang.org/x/text/encoding/charmap"
)

// readImportCSV returns the rows of the spreadsheet sent in the request, headers first, once every column in required is
// there.
func readImportCSV(r *fastglue.Request, required ...string) ([][]string, error) {
	app := r.Context.(*App)
	header, err := r.RequestCtx.FormFile("file")
	if err != nil {
		return nil, envelope.NewError(envelope.InputError, app.i18n.Ts("globals.messages.required", "name", "{globals.terms.file}"), nil)
	}
	file, err := header.Open()
	if err != nil {
		app.lo.Error("error opening uploaded file", "error", err)
		return nil, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	defer file.Close()
	content, err := io.ReadAll(file)
	if err != nil {
		app.lo.Error("error reading uploaded file", "error", err)
		return nil, envelope.NewError(envelope.GeneralError, app.i18n.T("globals.messages.somethingWentWrong"), nil)
	}

	records, err := parseCSV(content)
	if err != nil {
		app.lo.Debug("import rejected: invalid CSV", "error", err)
		return nil, envelope.NewError(envelope.InputError, app.i18n.T("validation.invalidCsvFile"), nil)
	}
	if len(records) < 2 {
		return nil, envelope.NewError(envelope.InputError, app.i18n.T("importer.csvMustContainHeadersAndData"), nil)
	}
	columns := columnsOf(records[0])
	for _, name := range required {
		if _, ok := columns[name]; !ok {
			return nil, envelope.NewError(envelope.InputError, app.i18n.Ts("importer.missingColumn", "name", name), nil)
		}
	}
	return records, nil
}

// parseCSV also reads what Excel saves in Brazil: columns apart by a semicolon, in Windows-1252 or with a byte order mark.
func parseCSV(content []byte) ([][]string, error) {
	content = bytes.TrimPrefix(content, []byte("\xef\xbb\xbf"))
	if !utf8.Valid(content) {
		decoded, err := charmap.Windows1252.NewDecoder().Bytes(content)
		if err != nil {
			return nil, err
		}
		content = decoded
	}
	reader := csv.NewReader(bytes.NewReader(content))
	reader.TrimLeadingSpace = true
	headers, _, _ := bytes.Cut(content, []byte("\n"))
	if bytes.Count(headers, []byte(";")) > bytes.Count(headers, []byte(",")) {
		reader.Comma = ';'
	}
	return reader.ReadAll()
}

// columnsOf tells where each column is, by its name in lower case.
func columnsOf(headers []string) map[string]int {
	columns := make(map[string]int, len(headers))
	for i, name := range headers {
		columns[strings.ToLower(strings.TrimSpace(name))] = i
	}
	return columns
}
