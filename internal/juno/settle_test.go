package juno

import "testing"

func TestSettle(t *testing.T) {
	for text, want := range map[string]string{
		"":                                   "",
		"Olá, tudo bem?":                     "Olá, tudo bem?",
		"Um **negr":                          "Um **negr**",
		"Um **negrito** e **outro":           "Um **negrito** e **outro**",
		"Um **":                              "Um ",
		"Um **negrito*":                      "Um **negrito**",
		"Use `cod":                           "Use `cod`",
		"Veja [a conversa":                   "Veja ",
		"Veja [a conversa]":                  "Veja ",
		"Veja [a conversa](/inboxes/al":      "Veja ",
		"Veja [a conversa](/inboxes) e":      "Veja [a conversa](/inboxes) e",
		"Itens:\n-":                          "Itens:",
		"Itens:\n- um\n2":                    "Itens:\n- um",
		"Itens:\n- um":                       "Itens:\n- um",
		"Compare:\n\n| A | B":                "Compare:",
		"Compare:\n\n| A | B |\n|--":         "Compare:",
		"Compare:\n\n| A | B |\n|---|---|\n": "Compare:\n\n| A | B |\n|---|---|\n",
		"```go\nx := 2 **":                   "```go\nx := 2 **",
		"```go\nx\n```\nFim **do":            "```go\nx\n```\nFim **do**",
	} {
		if got := Settle(text); got != want {
			t.Errorf("Settle(%q) = %q, want %q", text, got, want)
		}
	}
}
