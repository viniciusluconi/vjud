package main

import (
	"reflect"
	"testing"
)

func TestParseCSV(t *testing.T) {
	want := [][]string{{"name", "note"}, {"Ação", "Cobrança, prazo"}}
	for name, content := range map[string]string{
		"comma":                         "name,note\nAção,\"Cobrança, prazo\"\n",
		"byte order mark":               "\xef\xbb\xbfname,note\nAção,\"Cobrança, prazo\"\n",
		"semicolon":                     "name;note\nAção;Cobrança, prazo\n",
		"Excel in Brazil, Windows-1252": "name;note\r\nA\xe7\xe3o;Cobran\xe7a, prazo\r\n",
	} {
		t.Run(name, func(t *testing.T) {
			got, err := parseCSV([]byte(content))
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, want) {
				t.Fatalf("rows = %q, want %q", got, want)
			}
		})
	}
}

func TestStoredNames(t *testing.T) {
	known := map[string]string{"agente": "Agent", "agent": "Agent", "cobrança": "Cobrança"}
	found, unknown := storedNames([]string{"Agente", "AGENT", "Cobrança", "Vendas"}, known)
	if want := []string{"Agent", "Agent", "Cobrança"}; !reflect.DeepEqual(found, want) {
		t.Errorf("found = %q, want %q", found, want)
	}
	if want := []string{"Vendas"}; !reflect.DeepEqual(unknown, want) {
		t.Errorf("unknown = %q, want %q", unknown, want)
	}
}
