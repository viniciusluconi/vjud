package stringutil

import "testing"

func TestWhatsApp2HTML(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{"empty", "  \n ", ""},
		{"plain", "Olá", "<p>Olá</p>"},
		{"marks", "Oi *João*, tudo _bem_? ~velho~", "<p>Oi <strong>João</strong>, tudo <em>bem</em>? <s>velho</s></p>"},
		{"nested", "*_ambos_*", "<p><strong><em>ambos</em></strong></p>"},
		{"inside a word is no mark", "2*3*4 e snake_case_name", "<p>2*3*4 e snake_case_name</p>"},
		{"a space after the mark is no mark", "* item * e _ nada _", "<p>* item * e _ nada _</p>"},
		{"line breaks and paragraphs", "Linha 1\nLinha 2\n\n\nParágrafo", "<p>Linha 1<br>Linha 2</p><p>Parágrafo</p>"},
		{"escapes html", "<b>a & b</b>", "<p>&lt;b&gt;a &amp; b&lt;/b&gt;</p>"},
		{"code keeps its marks", "use `*x*` e ```a *b*\nc```", "<p>use `*x*` e ```a *b*<br>c```</p>"},
		{"crlf", "a\r\nb", "<p>a<br>b</p>"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := WhatsApp2HTML(c.in); got != c.want {
				t.Fatalf("WhatsApp2HTML(%q) = %q, want %q", c.in, got, c.want)
			}
		})
	}
}

func TestWhatsApp2HTMLRoundTrip(t *testing.T) {
	for _, text := range []string{
		"Oi *João*, segue o _boleto_.\nVence ~ontem~ amanhã.",
		"Primeiro parágrafo.\n\nSegundo, com *negrito*.",
		"Valor: R$ 196,00 (pago)",
	} {
		if got := HTML2WhatsApp(WhatsApp2HTML(text)); got != text {
			t.Fatalf("round trip of %q gave %q", text, got)
		}
	}
}
