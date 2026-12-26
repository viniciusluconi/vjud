package whatsapp

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestFailureTextsExist(t *testing.T) {
	for _, lang := range []string{"pt-BR", "en-US"} {
		raw, err := os.ReadFile(filepath.Join("..", "..", "i18n", lang+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var texts map[string]string
		if err := json.Unmarshal(raw, &texts); err != nil {
			t.Fatal(err)
		}
		for code := range failureTexts {
			if texts[FailureText(code)] == "" {
				t.Errorf("%s: code %d has no text %q", lang, code, FailureText(code))
			}
		}
	}
	if FailureText(131047) != "conversation.whatsapp.error.windowClosed" || FailureText(999999) != "" {
		t.Fatalf("got %q and %q", FailureText(131047), FailureText(999999))
	}
}
