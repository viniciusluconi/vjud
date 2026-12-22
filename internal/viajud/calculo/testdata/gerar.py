"""Writes casos.json: what the original Python engine answers for many inputs, for TestDiferencial to compare.

    VIAJUD_DADOS=$(mktemp -d) /opt/robo-venv/bin/python gerar.py /path/to/viajud

The output is the same on every run: the inputs come from a fixed seed and the clock is frozen.
"""
import json
import random
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else "/home/user/viajud")

from app import calculo as C  # noqa: E402
from app import horario, indices  # noqa: E402

R = random.Random(14905)
HOJE = date(2026, 12, 22)
horario.hoje = lambda: HOJE


def meses(inicio, fim):
    y, m = inicio
    while (y, m) <= fim:
        yield f"{y:04d}-{m:02d}"
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def series():
    s = {
        "ipca15": {c: round(R.gauss(0.45, 0.35), 2) for c in meses((1994, 7), (2026, 12))},
        "ipca": {c: round(R.gauss(0.45, 0.35), 2) for c in meses((1994, 7), (2026, 11))},
        "inpc": {c: round(R.gauss(0.42, 0.4), 2) for c in meses((1994, 7), (2026, 11))},
        "selic": {c: round(R.uniform(0.15, 1.6), 8) for c in meses((2002, 12), (2026, 11))},
    }
    # float(), because the formula may give an integer zero and the REAL column of the original turned it into 0.0.
    s["taxa_legal"] = {c: float(indices.taxa_legal_formula(s["selic"][indices._anterior(c)], s["ipca15"][indices._anterior(c)]))
                       for c in meses((2024, 8), (2026, 12))}
    del s["ipca15"]["2025-03"], s["ipca"]["2019-07"], s["selic"]["2023-05"]
    return s


SERIES = {"completa": series(), "vazia": {}}
SERIES["curta"] = {n: {c: v for c, v in s.items() if c < "2026-05"} for n, s in SERIES["completa"].items()}


def chamar(f, *args):
    """The result, the refusal message or, for inputs that crash the original, just that."""
    try:
        return {"ok": f(*args)}
    except C.ErroCalculo as e:
        return {"erro": str(e)}
    except Exception as e:  # noqa: BLE001
        return {"falha": type(e).__name__}


def saida(entrada, nome):
    r = C.calcular(entrada, SERIES[nome])
    out = C.para_json(r)
    return {"json": out, "markup": C.markup(r, anexo=True), "avulso": C.markup(r, anexo=False)}


CASOS = []


def caso(entrada, nome="completa"):
    # The engine reads what the API decodes: tuples and the like never get there.
    entrada = json.loads(json.dumps(entrada))
    c = {"entrada": entrada, "series": nome, **chamar(saida, entrada, nome)}
    # The markup repeats what the JSON has, and its two forms differ only in the first lines: a share of them is enough.
    if "ok" in c and len(CASOS) % 20:
        del c["ok"]["avulso"]
    if "ok" in c and len(CASOS) % 2 and not {"abatimentos", "acrescimos"} & set(entrada):
        del c["ok"]["markup"]
    CASOS.append(c)


def data(inicio, fim):
    return date.fromordinal(R.randint(inicio.toordinal(), fim.toordinal()))


def escrever_data(d):
    return R.choice([d.isoformat(), d.isoformat(), f"{d:%d/%m/%Y}", f"{d:%d.%m.%Y}", f"{d.day}/{d.month}/{d.year}",
                     f"{d:%d/%m/%y}", d.isoformat() + "T23:30:00-03:00", d.isoformat() + "T01:00:00Z"])


def escrever_valor(v):
    br = f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return R.choice([v, v, v, round(v), br, "R$ " + br, f"{v:.2f}", f"R$\u00a0{br}"])


def aleatorio(inicio, fim, max_parcelas):
    fim_calculo = data(max(inicio, fim), date(2026, 12, 31)) if R.random() < 0.5 else fim
    e = {"criterio": R.choice(list(C.CRITERIOS)), "data_calculo": escrever_data(fim_calculo)}
    if R.random() < 0.6:
        e["indice"] = R.choice(list(C.INDICES))
    if R.random() < 0.35:
        e["indice_anterior"] = R.choice(list(C.INDICES))
    if R.random() < 0.5:
        e["metodo_correcao"] = R.choice(list(C.METODOS))
    if R.random() < 0.5:
        e["taxa_anterior"] = R.choice([0, 0.5, 1, 1.5, 2, "1", "0,5", "1,25%", 0.033])
    if R.random() < 0.5:
        e["taxa_posterior"] = R.choice([0, 0.5, 1, 1.5, 2, "1", "0,5", "2 %", 3.3333])
    if R.random() < 0.1:
        e["juros_anterior"] = R.choice(["selic", "fixo", "nenhum"])
    if R.random() < 0.1:
        e["juros_posterior"] = R.choice(["taxa_legal", "fixo", "nenhum"])
    for k, v in (("autos", "0001234-56.2024.8.16.0021"), ("credor", "João da Silva"), ("devedor", "Banco | Exemplo S/A"),
                 ("titulo", "Débito <A & B>")):
        if R.random() < 0.3:
            e[k] = v
    e["parcelas"] = []
    for _ in range(R.randint(1, max_parcelas)):
        d = data(inicio, fim)
        p = {"valor": escrever_valor(round(R.lognormvariate(7, 2) + 0.01, 2)), "data": escrever_data(d)}
        if R.random() < 0.7:
            p["descricao"] = R.choice(["Aluguel", "Condenação", "  Custas  ", "Multa | cláusula 5ª", "Dano moral «x»"])
        sorteio = R.random()
        if sorteio < 0.4:
            p["juros_desde"] = p["data"]
        elif sorteio < 0.8:
            p["juros_desde"] = escrever_data(data(inicio, fim))
        if R.random() < 0.05:
            p["sem_juros"] = True
        e["parcelas"].append(p)
    if R.random() < 0.5:
        e["abatimentos"] = [{"valor": escrever_valor(round(R.lognormvariate(6, 1.5) + 0.01, 2)),
                             "data": escrever_data(data(inicio, date(2026, 12, 31))),
                             **({"descricao": "Depósito judicial"} if R.random() < 0.5 else {})}
                            for _ in range(R.randint(1, 4))]
    if R.random() < 0.4:
        e["acrescimos"] = [{"percentual": R.choice([10, "10", "10%", 2.5, "12,5", 0.333]),
                            **({"descricao": "Multa (art. 523, § 1º, do CPC)"} if R.random() < 0.6 else {})}
                           for _ in range(R.randint(1, 3))]
    return e


def gerar_aleatorios():
    for _ in range(100):       # around Lei 14.905/2024
        caso(aleatorio(date(2024, 3, 1), date(2025, 6, 30), 4))
    for _ in range(45):
        caso(aleatorio(date(2025, 9, 1), date(2026, 12, 15), 3), R.choice(["completa", "curta"]))
    for _ in range(30):        # around the Civil Code of 2002, with an early calculation date
        e = aleatorio(date(2002, 6, 1), date(2003, 9, 30), 3)
        e["data_calculo"] = escrever_data(data(date(2003, 1, 1), date(2003, 12, 31)))
        caso(e)
    for _ in range(5):         # decades
        caso(aleatorio(date(1994, 7, 1), date(2024, 8, 29), 3))
    for _ in range(8):
        caso(aleatorio(date(2024, 6, 1), date(2024, 12, 31), 2), "vazia")


def gerar_combinacoes():
    """Every criterion, index and method over the same debt, with a payment on each side of 30/08/2024."""
    for criterio in C.CRITERIOS:
        for indice in C.INDICES:
            for metodo in C.METODOS:
                caso({"criterio": criterio, "indice": indice, "metodo_correcao": metodo, "data_calculo": "2024-12-17",
                      "taxa_anterior": 1, "taxa_posterior": 0.8,
                      "parcelas": [{"descricao": "A", "valor": 1234.56, "data": "2024-05-10", "juros_desde": "2024-06-03"},
                                   {"descricao": "B", "valor": 700, "data": "2024-09-02", "juros_desde": "2024-07-01"}],
                      "abatimentos": [{"valor": 300, "data": "2024-08-29"}, {"valor": 250.5, "data": "2024-08-30"},
                                      {"valor": 100, "data": "2024-08-31"}],
                      "acrescimos": [{"descricao": "Multa", "percentual": 10}, {"descricao": "Honorários", "percentual": 10}]})


def gerar_limites():
    base = {"data_calculo": "2024-10-20", "parcelas": [{"valor": 1000, "data": "2024-08-15", "juros_desde": "2024-08-15"}]}
    parcela = base["parcelas"][0]
    com = lambda **k: {**base, **k}                                      # noqa: E731
    uma = lambda **k: com(parcelas=[{**parcela, **k}])                   # noqa: E731
    abate = lambda **k: com(abatimentos=[{"valor": 10, "data": "2024-10-01", **k}])   # noqa: E731
    acresce = lambda **k: com(acrescimos=[{"percentual": 10, **k}])      # noqa: E731
    vazios = [None, "", 0, False, [], {}]
    for e in [
        {}, base, {"parcelas": base["parcelas"]}, {"parcelas": [{"valor": 10, "data": HOJE.isoformat()}]},
        *[com(criterio=v) for v in vazios + ["LEGAL", "outro", 1, True]],
        *[com(juros_anterior=v) for v in vazios + ["taxa_legal", "x", 1]],
        *[com(juros_posterior=v) for v in vazios + ["selic", "x"]],
        *[com(criterio="contratual", taxa_anterior=v) for v in
          vazios + [20, 20.01, -1, -0.0, "1,5% ", "x", True, "-0", "1.5", "1.500", "nan", "inf", 1e-7]],
        *[com(criterio="titulo", taxa_posterior=v) for v in ["21", "20", None]],
        *[com(indice=v) for v in vazios + ["igpm", "IPCA"]],
        *[com(indice_anterior=v) for v in ["ipca", "", "igpm"]],
        *[com(metodo_correcao=v) for v in vazios + ["mensal", "anual"]],
        *[com(data_calculo=v) for v in vazios + ["2024-02-30", "ontem", 20241201, 2024.5, "30/02/2024", "2024-08-15",
                                                 "2024-08-14", "2024-08-29", "2024-08-30", "2024-08-31", " 01/12/2024 "]],
        *[com(parcelas=v) for v in vazios + ["abc", 5, ["abc"], [1]]],
        *[uma(valor=v) for v in vazios + [0.001, 0.004, 0.005, 0.01, 1.005, 2.675, 1e6, 999999.99, 123456789.12, 1e12, "1e3",
                                          "1.234", "1.234.567", "1.234,5", "1,234.56", "1.23", "12.3456", "abc", -5, "-5",
                                          "R$ 0,00", True, "1_000", "1__0", "0x10", "+7", ".5", "5.", "inf", "nan",
                                          1e15, 1e16, 1e30, 100000000000000000000, 5.0, "R$\t5", "1 000,50"]],
        *[uma(data=v) for v in vazios + ["2024-13-01", "31/04/2024", "2024-07-15abc", "2025-01-01", "15-07-2024", "1/7/2024",
                                         "2024-12-01", "15/07/24", "15/07/68", "2024/07/15"]],
        com(data_calculo="01/03/0999", parcelas=[{"valor": 10, "data": "15/01/0999"}]),
        *[uma(juros_desde=v) for v in vazios + ["x", "2024-01-01", "2024-09-01", "2025-06-01", "2024-08-30"]],
        *[uma(sem_juros=v) for v in [True, 1, "false", 0, ""]],
        *[uma(descricao=v) for v in vazios + ["  ", 12, 12.0, True, "x" * 200, "ção" * 60, "a|b|c", "linha 1\nlinha 2",
                                              "\u00a0 fixa \u2003", ["a", "b'c"], {"a": 1}, "😀" * 170]],
        *[abate(valor=v) for v in [0, -1, None, "x", 0.001, 5000, 1e9, "1.000,00", "inf", "nan"]],
        *[abate(data=v) for v in [None, "x", "2024-08-14", "2024-08-15", "2024-10-20", "2024-10-21", "2020-01-01"]],
        abate(valor="inf", data="2030-01-01"), abate(valor="nan", data="2030-01-01"),
        *[abate(descricao=v) for v in ["", None, "y" * 170]],
        *[com(abatimentos=v) for v in vazios + ["x", [None]]],
        *[acresce(percentual=v) for v in [0, 100, 100.01, None, "x", "10%", "0,01", -1, "nan", True]],
        *[acresce(descricao=v) for v in ["", None, "Multa"]],
        *[com(acrescimos=v) for v in vazios + ["x", ["y"]]],
        *[com(autos=v, credor=v, devedor=v, titulo=v) for v in vazios + [" x ", 123, "z" * 210]],
        com(parcelas=[parcela, {"valor": 1, "data": "x"}]), com(parcelas=[{"data": "2024-01-01"}]),
        com(parcelas=[{"valor": 9e14, "data": "2024-12-01"}, {"valor": 9e14, "data": "2024-12-01"}]),
        com(parcelas=[{"valor": 999999999999999, "data": "2024-12-01"}]),
        # The payment settles instalments not due yet, and the rounding of the net debt differs from the sum's.
        com(parcelas=[{"valor": 33.33, "data": "2024-07-01", "juros_desde": "2024-07-01"} for _ in range(9)],
            abatimentos=[{"valor": 0.001, "data": "2024-09-15"}]),
        com(parcelas=[{"valor": 100, "data": "2024-11-20"}, {"valor": 50, "data": "2024-07-01"}],
            abatimentos=[{"valor": 80, "data": "2024-10-01"}, {"valor": 1, "data": "2024-10-01"}]),
    ]:
        caso(e)


def textos():
    """Every way of writing a date and a number, straight from the readers."""
    datas = ["2024-08-31", "2024-8-31", "2024-8-1", "2024-08- 1", "2024-08-31T", "2024-08-31T01", "2024-08-31T01Z",
             "2024-08-31T0100Z", "2024-08-31T01:00Z", "2024-08-31 01:00:00.1234567+00:00", "2024-08-31T24:00Z",
             "2024-08-31T01:00 +00:00", "2024-08-31T01:00:00,5+0000", "2024-08-31T01:00z", "2024-08-31T01:00+00",
             "2024-08-31T01:00-0300", "2024-08-31T01:00:00.Z", "2024-08-31T01:00+24:00", "2024-08-31T01:0000Z",
             "2024-08-31T0100:00Z", "2024-08-31T01:00+01:0030", "2024-08-31TZ", "2024-08-31T01:00:60Z",
             "2024-08-31T23:00-05:00", "2024-08-31T22:59:59-05:00", "2024-08-31T01:00+23:59", "2024-08-31T03:00Z",
             "2024-08-31T02:59:59Z", "2024-08-31T01:00-00:00", "2024-02-30T01:00Z", "2024-08-31X01:00Z", "2024-01-01T00:00Z",
             "31/08/2024", "31/8/2024", "1/1/2024", "31/08/24", "31/08/69", "31/08/68", "31/08/202", "31/08/20245", "31.08.2024",
             "31.8.24", "0000-01-01", "0001-01-01", "9999-12-31", "29/02/2023", "29/02/2024", "32/01/2024", "01/13/2024",
             "31-08-2024", "2024-08-31 ", " 31/08/2024", "20240831", "2024-08", "", "hoje", "31/08/2024 10:00", "\u00a031/08/2024"]
    numeros = [5, 5.5, "5", "5,5", "5.5", "1.234", "-1.234", "12.34", "1234.567", "1.234.567,89", "R$ 1.234,56", "R$1.234,56",
               "10%", " 7 ", "\u00a07", "1,2,3", "1e5", "1E-2", "1_0", "_1", "", None, "--1", "+1,5", "0.1", ".1", "1.", ".", "e5",
               "0x1p3", "infinity", "1.2345678901234567890", "1.000", "0.500", "-0,5", "5 5", "5\t", "5\n5"]
    return {"datas": [[v, chamar(lambda x: C._data(x, "teste").isoformat(), v)] for v in datas],
            "numeros": [[v, chamar(lambda x: repr(C._numero(x, "teste")), v)] for v in numeros]}


def numericos():
    centavos = [0, 1, 2, 10, 50, 99, 100, 101, 199, 200, 1900, 2000, 2100, 10000, 10100, 11500, 100000, 100100, 110000, 115000,
                200100, 100000000, 100000001, 100000100, 120000000, 200050000, 300000000000, 99999999999999999, 100000000000000,
                100100100100100, 2000000000000000]
    centavos += [R.randrange(10 ** R.randint(1, 17)) for _ in range(120)]
    reais = [0.005, 0.015, 0.025, 1.005, 2.675, 1.115, 0.125, 0.375, 1e-9, 0.0049999, 123456.785, 1e14 + 0.5, 999.995, 0.1 + 0.2]
    reais += [round(R.uniform(0, 1e4), 3) for _ in range(120)] + [R.uniform(0, 1e6) for _ in range(60)]
    pots = [(1 + round(R.gauss(0.4, 0.5), R.choice([2, 6, 8])) / 100, R.randint(1, 30) / R.choice([28, 29, 30, 31]))
            for _ in range(700)]
    return {
        "moedas": [[c, C.fmt_moeda(Decimal(c) / 100), C.extenso_reais(Decimal(c) / 100)] for c in centavos],
        "arredondamentos": [[v, int(C.dinheiro(v) * 100)] for v in reais],
        "potencias": [[x, y, x ** y] for x, y in pots],
        "somas": [[v, sum(v)] for v in ([R.uniform(0, 1e5) for _ in range(R.randint(1, 12))] for _ in range(60))],
        "taxas_legais": [[a, b, indices.taxa_legal_formula(a, b)] for a, b in
                         ((round(R.uniform(0.3, 1.5), 8), round(R.gauss(0.4, 0.4), 2)) for _ in range(150))],
    }


gerar_combinacoes()
gerar_limites()
gerar_aleatorios()
dados = {"hoje": HOJE.isoformat(), "series": SERIES, "opcoes": C.opcoes(), **textos(), **numericos(), "casos": CASOS}
destino = Path(__file__).with_name("casos.json")
with destino.open("w", encoding="utf-8") as f:
    f.write("{\n")
    for i, (k, v) in enumerate(dados.items()):
        if k == "casos":
            corpo = "[\n" + ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in v) + "\n]"
        else:
            corpo = json.dumps(v, ensure_ascii=False, separators=(",", ":"))
        f.write(("" if not i else ",\n") + json.dumps(k) + ":" + corpo)
    f.write("\n}\n")
total = {t: sum(t in c for c in CASOS) for t in ("ok", "erro", "falha")}
print(destino, destino.stat().st_size, len(CASOS), total)
