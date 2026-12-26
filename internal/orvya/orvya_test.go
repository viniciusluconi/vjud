package orvya

import (
	"sync"
	"testing"
)

func TestPhoneKey(t *testing.T) {
	same := []string{"+55 (45) 99876-5432", "5545998765432", "45998765432", "(45) 9876-5432", "4598765432", "554598765432"}
	for _, s := range same {
		if PhoneKey(s) != "4598765432" {
			t.Fatalf("%q -> %q", s, PhoneKey(s))
		}
	}
	if PhoneKey("98765432") != "" || PhoneKey("") != "" {
		t.Fatal("numbers without DDD must not match")
	}
}

func TestParseInstallments(t *testing.T) {
	text := "PARCELA 01  -  VENCIMENTO: 08/11/2026  -  VALOR: R$ 185,00  -  STATUS: Recebido em 07/11/2026 (Érico)\n" +
		"PARCELA 02  -  VENCIMENTO: 08/12/2026  -  VALOR: R$ 1.185,50  -  STATUS: PENDENTE\n" +
		"PARCELA 03 - VENCIMENTO: 08/01/2027 - VALOR: R$ 185,00 - STATUS: PENDENTE - combinado pagar dia 10"
	in, problems := ParseInstallments(text)
	if len(problems) != 0 || len(in) != 3 {
		t.Fatalf("problems %v, %d parcels", problems, len(in))
	}
	if in[0].Status != "paga" || in[1].Status != "em aberto" || in[2].Status != "em aberto" {
		t.Fatalf("statuses %+v", in)
	}
	if in[1].Cents != 118550 || in[1].Value != "R$ 1.185,50" || in[1].Due != "08/12/2026" {
		t.Fatalf("parcel 2 %+v", in[1])
	}

	for _, bad := range []string{
		"",
		"PARCELA 01 - VENCIMENTO: 00/00/0000 - VALOR: R$ 0,00 - STATUS: PENDENTE",
		"PARCELA 01 - VENCIMENTO: 08/11/2026 - VALOR: R$ 100,00 - STATUS: DEPÓSITO JUDICIAL OK - ALVARÁ PENDENTE",
		"PARCELA 01 - VENCIMENTO: 08/11/2026 - VALOR: R$ 100,00 - STATUS:",
		"PARCELA 01 - VENCIMENTO: 08/11/2026 - VALOR: R$ 100,00 - STATUS: PENDENTE\nPARCELA 01 - VENCIMENTO: 08/11/2026 - VALOR: R$ 100,00 - STATUS: PENDENTE",
		"PARCELA 01 - VENCIMENTO: 30/02/2027 - VALOR: R$ 100,00 - STATUS: PENDENTE",
		"PARCELA 01 - VENCIMENTO: 08/11/2026 - VALOR: R$ 100,00 - STATUS: VER COM O CLIENTE",
	} {
		if _, problems := ParseInstallments(bad); len(problems) == 0 {
			t.Fatalf("expected a problem for %q", bad)
		}
	}
	if in, p := ParseInstallments("À vista - VENCIMENTO: IMEDIATO - VALOR: R$ 800,00 - STATUS: PENDENTE"); len(p) != 0 || in[0].Due != "imediato" {
		t.Fatalf("à vista: %+v %v", in, p)
	}
}

// The office also writes "Parcela NN - Venc.: ..." and marks fee-only installments "INTEIRA
// ESCRITÓRIO" with no "Pendente" before it; neither is missing data.
func TestParseInstallmentsShortForm(t *testing.T) {
	text := "Parcela 01 - Venc.: 08/11/2026 - Valor: R$ 300,00 - Status: Recebido em 06/11/2026 (Ana)\n" +
		"Parcela 02 - Venc.: 08/12/2026 - Valor: R$ 300,00 - Status: Pendente\n" +
		"Parcela 03 - Venc.: 08/01/2027 - Valor: R$ 300,00 - Status: INTEIRA ESCRITÓRIO (Ana)\n" +
		"Parcela 04 - Venc: 08/02/2027 - Valor: R$ 300,00 - Status: PENDENTE - INTEIRA ESCRITÓRIO"
	in, problems := ParseInstallments(text)
	if len(problems) != 0 || len(in) != 4 {
		t.Fatalf("problems %v, %d parcels", problems, len(in))
	}
	want := []string{"paga", "em aberto", "em aberto", "em aberto"}
	for i, w := range want {
		if in[i].Status != w || in[i].Number != i+1 || in[i].Cents != 30000 {
			t.Fatalf("parcel %d: %+v", i+1, in[i])
		}
	}
	if in[0].Due != "08/11/2026" || in[3].Due != "08/02/2027" {
		t.Fatalf("dues %q %q", in[0].Due, in[3].Due)
	}
	if _, p := ParseInstallments("Parcela 05 - Venc.: 08/03/2027 - Valor: R$ 300,00 - Status: INTEIRA ESCRITÓRIO - VER DEPOIS"); len(p) == 0 {
		t.Fatal("a status that says more than the office share is not a payment state")
	}
}

// "PARCELA 01" copied on every row is a numbering typo when the due dates differ.
func TestParseInstallmentsRepeatedNumber(t *testing.T) {
	text := "PARCELA 01 - VENCIMENTO: 08/12/2026 - VALOR: R$ 500,00 - STATUS: Recebido em 07/12/2026\n" +
		"PARCELA 01 - VENCIMENTO: 08/01/2027 - VALOR: R$ 500,00 - STATUS: PENDENTE\n" +
		"PARCELA 01 - VENCIMENTO: 08/02/2027 - VALOR: R$ 500,00 - STATUS: PENDENTE"
	in, problems := ParseInstallments(text)
	if len(problems) != 0 || len(in) != 3 {
		t.Fatalf("problems %v, %d parcels", problems, len(in))
	}
	for _, it := range in {
		if it.Number != 0 {
			t.Fatalf("unreliable numbers must be dropped: %+v", it)
		}
	}
	// An entry row numbered like the first installment.
	text = "PARCELA 01 - VENCIMENTO: IMEDIATO - VALOR: R$ 400,00 - STATUS: Recebido em 01/09/2026\n" +
		"PARCELA 01 - VENCIMENTO: 08/09/2026 - VALOR: R$ 180,00 - STATUS: Recebido em 31/08/2026\n" +
		"PARCELA 02 - VENCIMENTO: 08/10/2026 - VALOR: R$ 180,00 - STATUS: PENDENTE"
	in, problems = ParseInstallments(text)
	if len(problems) != 0 || in[0].Due != "imediato" || in[2].Number != 0 {
		t.Fatalf("entry row: %v %+v", problems, in)
	}
}

func TestFormatCNJ(t *testing.T) {
	if got := FormatCNJ("00012345620268160001"); got != "0001234-56.2026.8.16.0001" {
		t.Fatal(got)
	}
	if got := FormatCNJ("123"); got != "123" {
		t.Fatal(got)
	}
	if got := FormatCNJ("0001234-56.2026.8.16.0001"); got != "0001234-56.2026.8.16.0001" {
		t.Fatal(got)
	}
}

func TestContactName(t *testing.T) {
	if got := ContactName("JOANA DOS TESTES - Devedora"); got != "JOANA DOS TESTES" {
		t.Fatal(got)
	}
	if got := ContactName("  Ana   Paula  Souza "); got != "Ana Paula Souza" {
		t.Fatal(got)
	}
}

// Several conversations look names up at the same time.
func TestNamesAtOnce(t *testing.T) {
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			for range 500 {
				if got := NormalizeName("João  Conceição de Araújo"); got != "joao conceicao de araujo" {
					t.Errorf("got %q", got)
					return
				}
			}
		})
	}
	wg.Wait()
}

func TestNames(t *testing.T) {
	if NormalizeName("JOANA DOS TESTES - Devedora") != "joana dos testes" || NormalizeName("João  Conceição") != "joao conceicao" {
		t.Fatal("normalize")
	}
	if FirstName("JOANA DOS TESTES - Devedora") != "Joana" {
		t.Fatal("first name")
	}
	if FormatBRL(123456789) != "R$ 1.234.567,89" || FormatBRL(5) != "R$ 0,05" {
		t.Fatal(FormatBRL(123456789))
	}
}
