package proactive

import "testing"

func TestRenderMessage(t *testing.T) {
	const greeting = "Oi, {{.FirstName}}! Meu nome é {{ .agentname }} 😁"
	for _, test := range []struct{ message, customer, agent, want string }{
		{greeting, "Maria", "Débora", "Oi, Maria! Meu nome é Débora 😁"},
		{greeting, " ", "Débora", "Oi! Meu nome é Débora 😁"},
		{"Olá {{.FirstName | tudo bem}}?", "", "", "Olá tudo bem?"},
		{"{{.FirstName}}, veja isto", "$1 {{.AgentName}}", "Débora", "$1 {{.AgentName}}, veja isto"},
		{"Use {{.Other}} e {chaves}", "Maria", "Débora", "Use {{.Other}} e {chaves}"},
	} {
		if got := RenderMessage(test.message, test.customer, test.agent); got != test.want {
			t.Errorf("RenderMessage(%q, %q) = %q, want %q", test.message, test.customer, got, test.want)
		}
	}
	if !(Campaign{Message: greeting}).NamesAgent() || (Campaign{Message: "Oi, {{.FirstName}}!"}).NamesAgent() {
		t.Error("NamesAgent must look only for the sender's name")
	}
}
