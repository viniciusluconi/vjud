package main

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/abhinavxd/libredesk/internal/ai"
)

func TestTranscriptPatch(t *testing.T) {
	cases := []struct {
		name       string
		text       string
		err        error
		status     string
		transcript string
	}{
		{"spoken", "  Bom dia  ", nil, transcriptDone, "Bom dia"},
		{"silence", "   ", nil, transcriptEmpty, ""},
		{"unsupported", "", ai.ErrAudioFormatUnsupported, transcriptUnsupported, ""},
		{"too large", "", ai.ErrAudioTooLarge, transcriptUnsupported, ""},
		{"provider down", "", errors.New("503"), transcriptFailed, ""},
	}
	for _, tc := range cases {
		p := transcriptPatch(tc.text, tc.err)
		if p[metaTranscriptStatus] != tc.status {
			t.Errorf("%s: status = %v, want %s", tc.name, p[metaTranscriptStatus], tc.status)
		}
		got, _ := p[metaTranscript].(string)
		if got != tc.transcript {
			t.Errorf("%s: transcript = %q, want %q", tc.name, got, tc.transcript)
		}
	}
}

func TestWithMetaPatch(t *testing.T) {
	out := withMetaPatch(json.RawMessage(`{"wa_business_app":false,"context_id":"x"}`), map[string]any{metaTranscript: "oi", metaTranscriptStatus: transcriptDone})
	var got map[string]any
	if err := json.Unmarshal(out, &got); err != nil {
		t.Fatal(err)
	}
	if got["context_id"] != "x" || got[metaTranscript] != "oi" || got[metaTranscriptStatus] != transcriptDone {
		t.Errorf("merged meta = %v", got)
	}

	if out := withMetaPatch(json.RawMessage(`{"a":1}`), nil); string(out) != `{"a":1}` {
		t.Errorf("nil patch changed meta: %s", out)
	}
	if out := withMetaPatch(nil, map[string]any{metaTranscriptStatus: transcriptFailed}); string(out) != `{"transcript_status":"failed"}` {
		t.Errorf("empty meta: %s", out)
	}
}
