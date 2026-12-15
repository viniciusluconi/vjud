package whatsapp

import (
	"testing"
	"time"
)

func TestExtractNumberHealthEvents(t *testing.T) {
	body := []byte(`{"object":"whatsapp_business_account","entry":[{"id":"100","changes":[
		{"field":"phone_number_quality_update","value":{"display_phone_number":"15550000000","event":"FLAGGED","current_limit":"TIER_250"}},
		{"field":"account_update","value":{"event":"ACCOUNT_RESTRICTION","restriction_info":[
			{"restriction_type":"RESTRICTED_BIZ_INITIATED_MESSAGING","expiration":1767225600},
			{"restriction_type":"RESTRICTED_ADD_PHONE_NUMBER_ACTION","expiration":1767312000}]}},
		{"field":"account_update","value":{"event":"DISABLED_UPDATE","ban_info":{"waba_ban_state":"DISABLE","waba_ban_date":"2026-12-15"}}},
		{"field":"account_update","value":{"event":"ACCOUNT_VIOLATION","violation_info":{"violation_type":"SPAM"}}},
		{"field":"account_update","value":{"event":"PARTNER_REMOVED"}},
		{"field":"messages","value":{"statuses":[{"id":"wamid.x","status":"failed","timestamp":"1767225600","recipient_id":"15550000001","errors":[{"code":131048,"title":"Spam rate limit hit"}]}]}}
	]}]}`)
	p, err := ParsePayload(body)
	if err != nil {
		t.Fatal(err)
	}
	got := p.ExtractNumberHealthEvents()
	if len(got) != 4 {
		t.Fatalf("got %d events: %+v", len(got), got)
	}
	if got[0].Field != "phone_number_quality_update" || got[0].Event != "FLAGGED" || got[0].Detail != "TIER_250" {
		t.Errorf("quality event: %+v", got[0])
	}
	if got[1].Event != "ACCOUNT_RESTRICTION" || got[1].Detail != "RESTRICTED_BIZ_INITIATED_MESSAGING,RESTRICTED_ADD_PHONE_NUMBER_ACTION" ||
		!got[1].Until.Equal(time.Unix(1767312000, 0)) {
		t.Errorf("restriction event: %+v", got[1])
	}
	if got[2].Event != "DISABLED_UPDATE" || got[2].Detail != "DISABLE" {
		t.Errorf("ban event: %+v", got[2])
	}
	if got[3].Event != "ACCOUNT_VIOLATION" || got[3].Detail != "SPAM" {
		t.Errorf("violation event: %+v", got[3])
	}
	st := p.ExtractStatuses()
	if len(st) != 1 || st[0].ErrorCode != 131048 {
		t.Errorf("failed status: %+v", st)
	}
}
