package automation

import (
	"errors"
	"testing"

	"github.com/abhinavxd/libredesk/internal/automation/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

func TestRulesAreSavedAsAsked(t *testing.T) {
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	e, err := New(Opts{DB: testutil.NewDB(t, "automation_rules"), Lo: &lo, I18n: testutil.NewI18n(t)})
	if err != nil {
		t.Fatal(err)
	}
	rule := models.RuleRecord{Name: "Rule", Type: models.RuleTypeNewConversation, Rules: []byte(`[]`)}

	off, err := e.CreateRule(rule)
	if err != nil || off.Enabled {
		t.Fatalf("a rule asked to start off: %+v, %v", off, err)
	}
	rule.Enabled = true
	on, err := e.CreateRule(rule)
	if err != nil || !on.Enabled {
		t.Fatalf("a rule asked to start on: %+v, %v", on, err)
	}
	rule.Name = "Renamed"
	if saved, err := e.UpdateRule(off.ID, rule); err != nil || saved.Name != "Renamed" || !saved.Enabled || saved.ID != off.ID {
		t.Fatalf("a changed rule: %+v, %v", saved, err)
	}

	var gone envelope.Error
	if _, err := e.UpdateRule(98765432, rule); !errors.As(err, &gone) || gone.ErrorType != envelope.NotFoundError {
		t.Fatalf("changing a rule that is gone: %v", err)
	}
	if rules, err := e.GetAllRules([]byte(models.RuleTypeNewConversation)); err != nil || len(rules) != 2 {
		t.Fatalf("the rules = %+v, %v; changing one that is gone must not create it", rules, err)
	}
}
