package main

import (
	"fmt"
	"strings"

	"github.com/abhinavxd/libredesk/internal/envelope"
	rmodels "github.com/abhinavxd/libredesk/internal/role/models"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

// handleImportAgents handles CSV upload and starts import job
func handleImportAgents(r *fastglue.Request) error {
	var app = r.Context.(*App)

	records, err := readImportCSV(r, "first_name", "last_name", "email", "roles")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}

	err = app.importer.Submit("agents", func() error {
		return processAgentImport(app, records)
	})

	if err != nil {
		return r.SendErrorEnvelope(fasthttp.StatusConflict, app.i18n.T("importer.importAlreadyInProgress"), nil, envelope.GeneralError)
	}

	return r.SendEnvelope(true)
}

// handleGetAgentImportStatus returns current import status
func handleGetAgentImportStatus(r *fastglue.Request) error {
	var app = r.Context.(*App)
	status, err := app.importer.GetStatus("agents")
	if err != nil {
		return sendErrorEnvelope(r, err)
	}
	return r.SendEnvelope(status)
}

func processAgentImport(app *App, records [][]string) error {
	headerMap := columnsOf(records[0])

	// Fetch valid teams and roles once
	allTeams, err := app.team.GetAll()
	if err != nil {
		return fmt.Errorf("failed to fetch teams: %v", err)
	}

	allRoles, err := app.role.GetAll()
	if err != nil {
		return fmt.Errorf("failed to fetch roles: %v", err)
	}

	teamNames := make(map[string]string)
	for _, t := range allTeams {
		teamNames[strings.ToLower(t.Name)] = t.Name
	}

	// The panel shows the default roles in its own language, so the spreadsheet may have either name.
	roleNames := make(map[string]string)
	for _, r := range allRoles {
		switch r.Name {
		case rmodels.RoleAdmin:
			roleNames[strings.ToLower(app.i18n.T("admin.role.default.admin"))] = r.Name
		case rmodels.RoleAgent:
			roleNames[strings.ToLower(app.i18n.T("admin.role.default.agent"))] = r.Name
		}
	}
	for _, r := range allRoles {
		roleNames[strings.ToLower(r.Name)] = r.Name
	}

	// Initialize import
	total := len(records) - 1
	app.importer.UpdateCounts("agents", total, 0, 0)
	app.importer.AddLog("agents", app.i18n.Ts("importer.startingImport",
		"count", fmt.Sprintf("%d", total),
		"type", strings.ToLower(app.i18n.Tc("globals.terms.agent", total))))

	// Process each row
	for i, record := range records[1:] {
		rowNum := i + 1
		rowStr := fmt.Sprintf("%d", rowNum)

		// Parse fields
		firstName := getField(record, headerMap, "first_name")
		lastName := getField(record, headerMap, "last_name")
		email := strings.TrimSpace(strings.ToLower(getField(record, headerMap, "email")))
		rolesStr := getField(record, headerMap, "roles")
		teamsStr := getField(record, headerMap, "teams")

		// Validate required fields
		var missing []string
		if firstName == "" {
			missing = append(missing, "first_name")
		}
		if lastName == "" {
			missing = append(missing, "last_name")
		}
		if email == "" {
			missing = append(missing, "email")
		}
		if rolesStr == "" {
			missing = append(missing, "roles")
		}
		if len(missing) > 0 {
			app.importer.UpdateCounts("agents", 0, 0, 1)
			app.importer.AddLog("agents", app.i18n.Ts("importer.missingFields",
				"row", rowStr,
				"fields", strings.Join(missing, ", ")))
			continue
		}

		// Validate email format
		if !stringutil.ValidEmail(email) {
			app.importer.UpdateCounts("agents", 0, 0, 1)
			app.importer.AddLog("agents", app.i18n.Ts("importer.invalidEmail",
				"row", rowStr,
				"email", email))
			continue
		}

		// Parse and validate roles
		roles := parseList(rolesStr)
		if len(roles) == 0 {
			app.importer.UpdateCounts("agents", 0, 0, 1)
			app.importer.AddLog("agents", app.i18n.Ts("importer.roleRequired",
				"row", rowStr,
				"email", email))
			continue
		}

		roles, invalidRoles := storedNames(roles, roleNames)
		if len(invalidRoles) > 0 {
			app.importer.UpdateCounts("agents", 0, 0, 1)
			app.importer.AddLog("agents", app.i18n.Ts("importer.invalidRoles",
				"row", rowStr,
				"email", email,
				"roles", strings.Join(invalidRoles, ", ")))
			continue
		}

		// Parse and validate teams (optional)
		teams, invalidTeams := storedNames(parseList(teamsStr), teamNames)
		if len(invalidTeams) > 0 {
			app.importer.UpdateCounts("agents", 0, 0, 1)
			app.importer.AddLog("agents", app.i18n.Ts("importer.invalidTeams",
				"row", rowStr,
				"email", email,
				"teams", strings.Join(invalidTeams, ", ")))
			continue
		}

		// Check if agent already exists
		if _, err := app.user.GetAgent(0, email); err == nil {
			app.importer.UpdateCounts("agents", 0, 0, 1)
			app.importer.AddLog("agents", app.i18n.Ts("importer.emailExists",
				"row", rowStr,
				"email", email))
			continue
		}

		// Create agent
		agent, err := app.user.CreateAgent(firstName, lastName, email, roles)
		if err != nil {
			app.importer.UpdateCounts("agents", 0, 0, 1)
			app.importer.AddLog("agents", app.i18n.Ts("importer.errorCreating",
				"row", rowStr,
				"email", email,
				"error", err.Error()))
			continue
		}

		// Assign teams (if provided)
		if len(teams) > 0 {
			if err := app.team.UpsertUserTeams(agent.ID, teams); err != nil {
				app.importer.UpdateCounts("agents", 0, 0, 1)
				app.importer.AddLog("agents", app.i18n.Ts("importer.errorAssigningTeams",
					"row", rowStr,
					"email", email,
					"error", err.Error()))
				continue
			}
		}

		app.importer.UpdateCounts("agents", 0, 1, 0)
		app.importer.AddLog("agents", app.i18n.Ts("importer.createdAgent",
			"row", rowStr,
			"name", agent.FullName(),
			"email", agent.Email.String))
	}

	// Final summary
	status, _ := app.importer.GetStatus("agents")
	app.importer.AddLog("agents", app.i18n.Ts("importer.importComplete",
		"success", fmt.Sprintf("%d", status.Success),
		"total", fmt.Sprintf("%d", status.Total),
		"errors", fmt.Sprintf("%d", status.Errors)))

	return nil
}

func getField(record []string, headerMap map[string]int, name string) string {
	if idx, ok := headerMap[name]; ok && idx < len(record) {
		return strings.TrimSpace(record[idx])
	}
	return ""
}

func parseList(s string) []string {
	var result []string
	for part := range strings.SplitSeq(s, ",") {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			result = append(result, trimmed)
		}
	}
	return result
}

// storedNames gives the names as they are stored, whatever the case they were typed in, and the ones nobody knows.
func storedNames(typed []string, known map[string]string) (found, unknown []string) {
	for _, name := range typed {
		if stored, ok := known[strings.ToLower(name)]; ok {
			found = append(found, stored)
		} else {
			unknown = append(unknown, name)
		}
	}
	return found, unknown
}
