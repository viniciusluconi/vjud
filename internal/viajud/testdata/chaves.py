"""Gera chaves.json com as regras do robô (robo/app), para o Go conferir que as duas partes chegam à mesma chave.

Uso: VIAJUD_DADOS=$(mktemp -d) python chaves.py <raiz do robô> > chaves.json"""
import json
import sys

sys.path.insert(0, sys.argv[1])
from app import projudi_protocolo, renuncia  # noqa: E402

EVENTOS = ["JUNTADA DE INTIMAÇÃO (10 dias úteis)", "Audiência de Conciliação CANCELADA Cancelada (8 de Abril de 2027)",
           "Expedição de alvará . Veiculado no DJEN em 17/12/2026.", "Decisão   interlocutória (15 dias) . Veiculado no DJEN em 1/2/2026",
           "Sentença (art. 487, I) - \"procedente\" <b>&amp;</b>", "ﬁm de prazo nº 3 – ﬁnal", "", "Despacho (12/03/2026)", "Ação: straße ÀÉÎÕÜ ç"]
ATOS = [{"evento": e, "data_envio": d, "parte_juizo": p} for e in EVENTOS for d in ("03/11/2026 14:22", "") for p in ("José da Silva & Cia.", None)]
json.dump([{"ato": a, "rubrica": projudi_protocolo.rubrica_evento(a["evento"]), "chave": renuncia.chave(a)} for a in ATOS],
          sys.stdout, ensure_ascii=False, indent=1)
