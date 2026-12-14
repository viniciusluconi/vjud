package orvya

import "testing"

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
		"PARCELA 01 - VENCIMENTO: 08/11/2026 - VALOR: R$ 100,00 - STATUS: PENDENTE\nPARCELA 01 - VENCIMENTO: 08/12/2026 - VALOR: R$ 100,00 - STATUS: PENDENTE",
	} {
		if _, problems := ParseInstallments(bad); len(problems) == 0 {
			t.Fatalf("expected a problem for %q", bad)
		}
	}
	if in, p := ParseInstallments("À vista - VENCIMENTO: IMEDIATO - VALOR: R$ 800,00 - STATUS: PENDENTE"); len(p) != 0 || in[0].Due != "imediato" {
		t.Fatalf("à vista: %+v %v", in, p)
	}
}

func TestNames(t *testing.T) {
	if NormalizeName("INGRID DOS SANTOS - Devedora") != "ingrid dos santos" || NormalizeName("João  Conceição") != "joao conceicao" {
		t.Fatal("normalize")
	}
	if FirstName("INGRID DOS SANTOS - Devedora") != "Ingrid" {
		t.Fatal("first name")
	}
	if FormatBRL(123456789) != "R$ 1.234.567,89" || FormatBRL(5) != "R$ 0,05" {
		t.Fatal(FormatBRL(123456789))
	}
}
