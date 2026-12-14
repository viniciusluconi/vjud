package conversation

import (
	"reflect"
	"testing"
)

func TestExtractLinks(t *testing.T) {
	tests := []struct {
		name string
		text string
		want []string
	}{
		{"none", "Bom dia, tudo bem?", nil},
		{"scheme", "Segue o boleto: https://example.com/boleto_123", []string{"https://example.com/boleto_123"}},
		{"sentence end", "Acesse http://example.com/pagar.", []string{"http://example.com/pagar"}},
		{"www gets https", "Veja www.example.com/acordo, por favor", []string{"https://www.example.com/acordo"}},
		{"whatsapp bold", "*https://example.com/x*", []string{"https://example.com/x"}},
		{"closing bracket not opened", "(veja https://example.com/a)", []string{"https://example.com/a"}},
		{"bracket the address opened", "https://example.com/wiki/Item_(teste)", []string{"https://example.com/wiki/Item_(teste)"}},
		{"query kept", "https://example.com/p?id=1&x=2!", []string{"https://example.com/p?id=1&x=2"}},
		{"once each", "https://example.com e de novo https://example.com", []string{"https://example.com"}},
		{"two links", "https://a.example.com\nwww.b.example.com", []string{"https://a.example.com", "https://www.b.example.com"}},
		{"bare scheme", "https:// nada", nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := extractLinks(tt.text); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("extractLinks(%q) = %#v, want %#v", tt.text, got, tt.want)
			}
		})
	}
}
