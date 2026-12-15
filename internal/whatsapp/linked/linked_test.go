package linked

import (
	"encoding/base64"
	"testing"
)

func wamidFor(phone, id string) string {
	b := []byte{0x1c, 0x18, byte(len(phone))}
	b = append(b, phone...)
	b = append(b, 0x15, 0x02, 0x00, 0x11, 0x18, byte(len(id)))
	b = append(b, id...)
	b = append(b, 0x00)
	return "wamid." + base64.StdEncoding.EncodeToString(b)
}

func TestMessageIDFromWAMID(t *testing.T) {
	cases := []struct {
		name, wamid, want string
	}{
		// Meta's documentation example.
		{"meta example", "wamid.HBgLMTY1MDUwNzY1MjAVAgARGBI5QTNDQTVCM0Q0Q0Q2RTY3RTcA", "9A3CA5B3D4CD6E67E7"},
		{"whatsmeow id", wamidFor("5511900000000", "3EB0C431C26A1916E07A"), "3EB0C431C26A1916E07A"},
		{"long id", wamidFor("5511900000000", "A1B2C3D4E5F60718293A4B5C6D7E8F90"), "A1B2C3D4E5F60718293A4B5C6D7E8F90"},
		{"no prefix", "HBgLMTY1MDUwNzY1MjAVAgARGBI5QTNDQTVCM0Q0Q0Q2RTY3RTcA", ""},
		{"not base64", "wamid.%%%", ""},
		{"digits only", wamidFor("5511900000000", "12345678901234"), ""},
	}
	for _, c := range cases {
		if got := MessageIDFromWAMID(c.wamid); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

func TestNormalizePhone(t *testing.T) {
	if got := normalizePhone("+55 (11) 90000-0000"); got != "5511900000000" {
		t.Fatalf("got %q", got)
	}
}
