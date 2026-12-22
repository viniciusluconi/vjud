package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC9 adds Viajud: the court lists, case files, analyses, filings and calculations live in
// the viajud schema. Only the Admin role gets its permissions; grant them to other roles in the
// admin, since they open case files and file petitions in court.
func V2_10_0_RC9(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	if _, err := db.Exec(`
		-- Viajud: court deadlines, case files and filings (internal/viajud, robo/).
		-- The tables live in their own schema because the court robot (robo/, Python) works on them too.
		-- Flags are SMALLINT and the documents JSON (not JSONB, which would reorder keys): the robot depends on both.
		CREATE SCHEMA IF NOT EXISTS viajud;

		-- The robot only needs each agent's id and name.
		CREATE OR REPLACE VIEW viajud.usuarios AS
			SELECT id, TRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')) AS nome FROM users WHERE type = 'agent';

		CREATE TABLE IF NOT EXISTS viajud.config (
			chave TEXT PRIMARY KEY,
			valor TEXT
		);

		CREATE TABLE IF NOT EXISTS viajud.processos (
			id BIGSERIAL PRIMARY KEY,
			sistema TEXT NOT NULL,
			numero TEXT NOT NULL,
			dados JSON,
			assinatura TEXT,
			assinatura_gerada TEXT,
			presente SMALLINT NOT NULL DEFAULT 1,
			visto_em TIMESTAMPTZ,
			atualizado_em TIMESTAMPTZ,
			status TEXT NOT NULL DEFAULT 'nova',
			mensagem TEXT,
			bloqueado_por BIGINT REFERENCES users(id) ON DELETE SET NULL,
			bloqueado_em TIMESTAMPTZ,
			orientacao TEXT,
			resultado JSON,
			arquivos JSON,
			pasta TEXT,
			versao INTEGER NOT NULL DEFAULT 0,
			CONSTRAINT constraint_processos_on_sistema_and_numero_unique UNIQUE (sistema, numero)
		);
		CREATE INDEX IF NOT EXISTS index_processos_on_presente ON viajud.processos(sistema) WHERE presente = 1;
		CREATE INDEX IF NOT EXISTS index_processos_on_atualizado_em ON viajud.processos(atualizado_em DESC);

		CREATE TABLE IF NOT EXISTS viajud.versoes (
			id BIGSERIAL PRIMARY KEY,
			processo_id BIGINT NOT NULL REFERENCES viajud.processos(id) ON DELETE CASCADE,
			versao INTEGER,
			usuario_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
			adendo TEXT,
			resultado JSON,
			arquivos JSON,
			criado_em TIMESTAMPTZ
		);
		CREATE INDEX IF NOT EXISTS index_versoes_on_processo_id ON viajud.versoes(processo_id, versao);

		CREATE TABLE IF NOT EXISTS viajud.regras (
			id BIGSERIAL PRIMARY KEY,
			texto TEXT NOT NULL,
			escopo TEXT,
			ativo SMALLINT NOT NULL DEFAULT 1,
			usuario_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
			origem TEXT,
			criado_em TIMESTAMPTZ
		);

		CREATE TABLE IF NOT EXISTS viajud.indices (
			serie TEXT NOT NULL,
			competencia TEXT NOT NULL,
			valor TEXT NOT NULL,
			fonte TEXT,
			PRIMARY KEY (serie, competencia)
		);

		-- One row per court list: the last successful reading and the outcome of the last attempt.
		CREATE TABLE IF NOT EXISTS viajud.listas (
			sistema TEXT PRIMARY KEY,
			atualizado_em TIMESTAMPTZ,
			mensagem TEXT,
			avisos JSON,
			tentativa_em TIMESTAMPTZ,
			falhas INTEGER NOT NULL DEFAULT 0
		);

		CREATE TABLE IF NOT EXISTS viajud.certificado_projudi (
			id INTEGER PRIMARY KEY CHECK (id = 1),
			segredo TEXT NOT NULL,
			titular TEXT NOT NULL,
			validade TEXT NOT NULL,
			digital TEXT NOT NULL
		);

		-- Filings and waivers. They are legal records: a user or case that has them cannot be deleted.
		CREATE TABLE IF NOT EXISTS viajud.protocolos_projudi (
			id BIGSERIAL PRIMARY KEY,
			processo_id BIGINT NOT NULL REFERENCES viajud.processos(id),
			assinatura TEXT NOT NULL,
			versao INTEGER NOT NULL,
			usuario_id BIGINT NOT NULL REFERENCES users(id),
			titular TEXT NOT NULL,
			digital TEXT NOT NULL,
			tipo TEXT NOT NULL,
			urgente SMALLINT NOT NULL DEFAULT 0,
			anexos TEXT NOT NULL DEFAULT '[]',
			estado TEXT NOT NULL,
			ciencia SMALLINT NOT NULL DEFAULT 0,
			recibo TEXT UNIQUE,
			mensagem TEXT NOT NULL,
			atualizado_em TIMESTAMPTZ NOT NULL,
			UNIQUE (processo_id, assinatura)
		);

		CREATE TABLE IF NOT EXISTS viajud.protocolos_eproc (
			id BIGSERIAL PRIMARY KEY,
			processo_id BIGINT NOT NULL REFERENCES viajud.processos(id),
			assinatura TEXT NOT NULL,
			versao INTEGER NOT NULL,
			usuario_id BIGINT NOT NULL REFERENCES users(id),
			evento TEXT NOT NULL,
			prazos TEXT NOT NULL,
			documentos TEXT NOT NULL,
			pasta TEXT NOT NULL,
			estado TEXT NOT NULL,
			ciencia SMALLINT NOT NULL DEFAULT 0,
			renuncia SMALLINT NOT NULL DEFAULT 0,
			status_analise TEXT,
			parados TEXT,
			recibo TEXT,
			mensagem TEXT NOT NULL,
			atualizado_em TIMESTAMPTZ NOT NULL,
			UNIQUE (processo_id, assinatura),
			UNIQUE (processo_id, recibo)
		);

		CREATE TABLE IF NOT EXISTS viajud.renuncias_projudi (
			id BIGSERIAL PRIMARY KEY,
			processo_id BIGINT NOT NULL REFERENCES viajud.processos(id),
			chave TEXT NOT NULL,
			assinatura TEXT NOT NULL,
			versao INTEGER NOT NULL,
			ato JSON NOT NULL,
			usuario_id BIGINT NOT NULL REFERENCES users(id),
			estado TEXT NOT NULL,
			ciencia SMALLINT NOT NULL DEFAULT 0,
			recibo TEXT UNIQUE,
			mensagem TEXT NOT NULL,
			status_analise TEXT NOT NULL DEFAULT 'sem_peca',
			atualizado_em TIMESTAMPTZ NOT NULL,
			UNIQUE (processo_id, chave)
		);

		CREATE OR REPLACE VIEW viajud.resumo_protocolos AS
			SELECT processo_id, assinatura, estado, ciencia, recibo, mensagem FROM viajud.protocolos_projudi
			UNION ALL
			SELECT processo_id, assinatura, estado, 0::SMALLINT, recibo, mensagem FROM viajud.protocolos_eproc;

		-- Full-text index of the cases: one row for the case and one per collected document.
		CREATE TABLE IF NOT EXISTS viajud.busca (
			id BIGSERIAL PRIMARY KEY,
			processo_id BIGINT NOT NULL REFERENCES viajud.processos(id) ON DELETE CASCADE,
			tipo TEXT NOT NULL,
			ref TEXT NOT NULL DEFAULT '',
			vetor TSVECTOR NOT NULL
		);
		CREATE INDEX IF NOT EXISTS index_busca_on_vetor ON viajud.busca USING GIN (vetor);
		CREATE INDEX IF NOT EXISTS index_busca_on_processo_id ON viajud.busca(processo_id);

		CREATE TABLE IF NOT EXISTS viajud.busca_estado (
			processo_id BIGINT PRIMARY KEY REFERENCES viajud.processos(id) ON DELETE CASCADE,
			marca TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS viajud.consultas_tribunal (
			id BIGSERIAL PRIMARY KEY,
			usuario_id BIGINT NOT NULL REFERENCES users(id),
			processo_id BIGINT REFERENCES viajud.processos(id) ON DELETE SET NULL,
			sistema TEXT NOT NULL,
			numero TEXT NOT NULL,
			tipo TEXT NOT NULL,
			estado TEXT NOT NULL,
			mensagem TEXT,
			criado_em TIMESTAMPTZ NOT NULL,
			concluido_em TIMESTAMPTZ
		);
		CREATE INDEX IF NOT EXISTS index_consultas_tribunal_on_sistema_and_criado_em ON viajud.consultas_tribunal(sistema, criado_em);

		CREATE TABLE IF NOT EXISTS viajud.uso_ia (
			id BIGSERIAL PRIMARY KEY,
			tarefa TEXT NOT NULL,
			nivel TEXT,
			modelo TEXT,
			esforco TEXT,
			motivo TEXT,
			tokens_entrada BIGINT NOT NULL DEFAULT 0,
			tokens_saida BIGINT NOT NULL DEFAULT 0,
			custo_usd DOUBLE PRECISION,
			duracao_s DOUBLE PRECISION,
			ok SMALLINT NOT NULL DEFAULT 1,
			ref TEXT,
			criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
		);
		CREATE INDEX IF NOT EXISTS index_uso_ia_on_criado_em ON viajud.uso_ia(criado_em);

		-- Court notices as they arrive. inicial marks the ones already there at the first reading, which notify nobody.
		CREATE TABLE IF NOT EXISTS viajud.intimacoes_recebidas (
			id BIGSERIAL PRIMARY KEY,
			processo_id BIGINT NOT NULL REFERENCES viajud.processos(id) ON DELETE CASCADE,
			sistema TEXT NOT NULL,
			chave TEXT NOT NULL,
			inicial SMALLINT NOT NULL DEFAULT 0,
			prazo TEXT NOT NULL DEFAULT '',
			recebida_em TIMESTAMPTZ NOT NULL,
			avisada_em TIMESTAMPTZ,
			UNIQUE (processo_id, chave)
		);
		CREATE INDEX IF NOT EXISTS index_intimacoes_recebidas_on_recebida_em ON viajud.intimacoes_recebidas(recebida_em);
		CREATE INDEX IF NOT EXISTS index_intimacoes_recebidas_on_avisada_em ON viajud.intimacoes_recebidas(id) WHERE inicial = 0 AND avisada_em IS NULL;

		-- The app listens on the viajud channel and pushes the changes to the open screens, whoever made them.
		CREATE OR REPLACE FUNCTION viajud.avisar_processo() RETURNS TRIGGER AS $$
		BEGIN
			PERFORM pg_notify('viajud', 'processo:' || NEW.id);
			RETURN NULL;
		END;
		$$ LANGUAGE plpgsql;

		CREATE OR REPLACE FUNCTION viajud.avisar_lista() RETURNS TRIGGER AS $$
		BEGIN
			PERFORM pg_notify('viajud', 'lista:' || NEW.sistema);
			RETURN NULL;
		END;
		$$ LANGUAGE plpgsql;

		DROP TRIGGER IF EXISTS trigger_avisar_processo ON viajud.processos;
		CREATE TRIGGER trigger_avisar_processo AFTER UPDATE ON viajud.processos FOR EACH ROW
			WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.mensagem IS DISTINCT FROM NEW.mensagem
				OR OLD.bloqueado_por IS DISTINCT FROM NEW.bloqueado_por OR OLD.versao IS DISTINCT FROM NEW.versao)
			EXECUTE FUNCTION viajud.avisar_processo();

		DROP TRIGGER IF EXISTS trigger_avisar_lista ON viajud.listas;
		CREATE TRIGGER trigger_avisar_lista AFTER INSERT OR UPDATE ON viajud.listas FOR EACH ROW
			EXECUTE FUNCTION viajud.avisar_lista();
	`); err != nil {
		return err
	}
	if _, err := db.Exec(`ALTER TYPE user_notification_type ADD VALUE IF NOT EXISTS 'court_notice';`); err != nil {
		return err
	}
	_, err := db.Exec(`
		UPDATE roles
		SET permissions = ARRAY(SELECT DISTINCT UNNEST(permissions || '{viajud:read,viajud:write,viajud:file,viajud:manage}'::TEXT[]))
		WHERE name = 'Admin'
	`)
	return err
}
