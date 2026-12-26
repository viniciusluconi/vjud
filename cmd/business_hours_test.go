package main

import (
	"encoding/json"
	"slices"
	"testing"

	amodels "github.com/abhinavxd/libredesk/internal/aiagent/models"
	imodels "github.com/abhinavxd/libredesk/internal/inbox/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
)

func TestBusinessHoursPlaces(t *testing.T) {
	settings := map[string]any{"app.business_hours_id": "5", "app.site_name": "VJud"}
	assistants := []amodels.Assistant{
		{Name: "Support", HumanPaced: true, Pacing: amodels.Pacing{BusinessHoursID: 6}},
		{Name: "Sales", Pacing: amodels.Pacing{BusinessHoursID: 6}},
	}
	inboxes := []imodels.Inbox{
		{Channel: "whatsapp", Config: json.RawMessage(`{"campaigns":[{"name":"Not here","business_hours":"inside","business_hours_id":7}]}`)},
		{Channel: "livechat", Config: json.RawMessage(`{"campaigns":[
			{"name":"Welcome","business_hours":"inside","business_hours_id":7},
			{"name":"Any time","business_hours":"any","business_hours_id":7}]}`)},
	}
	texts := testutil.NewI18n(t)
	for id, want := range map[int][]string{
		4: nil,
		5: {"the default, in Admin > General"},
		6: {"assistant Support"},
		7: {"proactive message Welcome"},
	} {
		if got := businessHoursPlaces(texts, id, settings, assistants, inboxes); !slices.Equal(got, want) {
			t.Errorf("%d: got %q, want %q", id, got, want)
		}
	}
	if got := businessHoursPlaces(texts, 0, map[string]any{}, nil, nil); got != nil {
		t.Errorf("no default chosen: got %q", got)
	}
}
