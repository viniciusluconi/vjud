package setting

import (
	"strings"
	"testing"

	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

// A new installation has none of the settings of a feature nobody has set up yet.
func TestGetByPrefixWithoutSettings(t *testing.T) {
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m, err := New(Opts{DB: testutil.NewDB(t, "settings_prefix"), Lo: &lo, EncryptionKey: strings.Repeat("0", 32)})
	if err != nil {
		t.Fatal(err)
	}
	got, err := m.GetByPrefix("nothing.here")
	if err != nil || string(got) != "{}" {
		t.Fatalf("got %s and %v, want an empty object", got, err)
	}
	if err := m.Upsert(map[string]any{"nothing.here.now": "x"}); err != nil {
		t.Fatal(err)
	}
	if got, err := m.GetByPrefix("nothing.here"); err != nil || !strings.Contains(string(got), `"nothing.here.now"`) {
		t.Fatalf("got %s and %v, want the setting", got, err)
	}
}
