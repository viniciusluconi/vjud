package main

import (
	"strconv"
	"strings"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

const importNSTags = "tags"

func handleImportTags(r *fastglue.Request) error {
	var app = r.Context.(*App)

	records, err := readImportCSV(r, "name")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	err = app.importer.Submit(importNSTags, func() error {
		return processTagImport(app, records)
	})

	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.T("importer.importAlreadyInProgress"), nil, envelope.GeneralError)
	}

	return r.SendEnvelope(true)
}

func handleGetTagImportStatus(r *fastglue.Request) error {
	var app = r.Context.(*App)
	status, err := app.importer.GetStatus(importNSTags)
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(status)
}

func processTagImport(app *App, records [][]string) error {
	headerMap := columnsOf(records[0])

	total := len(records) - 1
	app.importer.UpdateCounts(importNSTags, total, 0, 0)
	app.importer.AddLog(importNSTags, app.i18n.Ts("importer.startingImport",
		"count", strconv.Itoa(total),
		"type", strings.ToLower(app.i18n.Tc("globals.terms.tag", total))))

	for i, record := range records[1:] {
		rowStr := strconv.Itoa(i + 1)

		name := getField(record, headerMap, "name")
		if name == "" {
			app.importer.UpdateCounts(importNSTags, 0, 0, 1)
			app.importer.AddLog(importNSTags, app.i18n.Ts("importer.missingFields",
				"row", rowStr,
				"fields", "name"))
			continue
		}

		_, err := app.tag.Create(name, "", "")
		if err != nil {
			app.importer.UpdateCounts(importNSTags, 0, 0, 1)
			e, ok := err.(envelope.Error)
			if ok && e.ErrorType == envelope.ConflictError {
				app.importer.AddLog(importNSTags, app.i18n.Ts("importer.tagExists",
					"row", rowStr,
					"name", name))
			} else {
				app.importer.AddLog(importNSTags, app.i18n.Ts("importer.errorCreatingTag",
					"row", rowStr,
					"name", name,
					"error", err.Error()))
			}
			continue
		}

		app.importer.UpdateCounts(importNSTags, 0, 1, 0)
		app.importer.AddLog(importNSTags, app.i18n.Ts("importer.createdTag",
			"row", rowStr,
			"name", name))
	}

	status, _ := app.importer.GetStatus(importNSTags)
	app.importer.AddLog(importNSTags, app.i18n.Ts("importer.importComplete",
		"success", strconv.Itoa(status.Success),
		"total", strconv.Itoa(status.Total),
		"errors", strconv.Itoa(status.Errors)))

	return nil
}
