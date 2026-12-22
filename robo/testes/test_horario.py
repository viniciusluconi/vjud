"""Virada do dia de Brasília nas pastas do dia, nos pacotes e nas respostas da API."""
import apoio  # noqa: F401 - antes de app: banco e ambiente do teste
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
ANTES = "2026-01-01 02:59:59"
DEPOIS = "2026-01-01T03:00:00Z"


def main_teste():
    with TemporaryDirectory() as tmp:
        os.environ["VIAJUD_DADOS"] = tmp
        from app import analise, db, gerador, horario, pipeline
        db.iniciar()
        local = horario.instante(ANTES).astimezone(horario.BRASIL)
        assert horario.iso_local(ANTES) == "2025-12-31T23:59:59-03:00"
        assert horario.iso_local("2025-12-31T23:59:59-03:00") == local.isoformat()
        assert horario.iso_local(DEPOIS) == "2026-01-01T00:00:00-03:00"
        assert horario.iso_local("2026-01-01") == "2026-01-01"
        with patch.object(horario, "agora", return_value=local):
            assert horario.hoje() == local.date()
            assert gerador.pasta_do_dia().name == "2025-12-31"
        pac = {"coletado_em": ANTES, "sistema": "projudi"}
        salvo = analise.salvar_pacote(pac, Path(tmp)/"exportacao")
        assert salvo["coletado_em"] == local.isoformat()
        assert "31/12/2025 às 23:59:59 (UTC−03:00)" in (Path(tmp)/"exportacao/pacote.md").read_text()
        c = apoio.cliente()
        pipeline.gravar_lista("projudi", [{"numero":"0000001-00.2025.8.16.0001",
                               "intimacoes":[{"final_prazo":"01/01/2026 23:59:59"}]}], [], "ok")
        db.executar("UPDATE listas SET atualizado_em=?", (ANTES,))
        # O banco devolve o instante em UTC, como texto; a resposta, no horário de Brasília. A data do tribunal não muda.
        assert db.um("SELECT atualizado_em FROM listas")["atualizado_em"] == ANTES
        fila = c.get("/api/fila?sistema=projudi").json()
        assert fila["listas"]["projudi"]["atualizado_em"] == local.isoformat()
        assert fila["itens"][0]["intimacoes"][0]["final_prazo"] == "01/01/2026 23:59:59"
        assert db.um("SELECT prazo FROM intimacoes_recebidas")["prazo"] == "01/01/2026 23:59:59"
    print("Horário de Brasília confirmado na API, nas pastas e nos pacotes, antes e depois da meia-noite.")


if __name__ == "__main__":
    main_teste()
