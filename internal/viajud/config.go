package viajud

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
)

// Options and their defaults. The robot reads the collection ones from the same table.
var defaults = map[string]string{
	"ia_roteamento":        "1",
	"ia_timeout_min":       "25",
	"pesquisa_web":         "0",
	"analises_simultaneas": "2",
	"tentativas_gerador":   "2",
	"max_docs":             "20",
	"max_chars_documento":  "40000",
	"max_chars_pacote":     "200000",
	"coleta_modo":          "exportacao",
	"ocr_ativo":            "1",
	"ocr_max_paginas":      "300",
	"projudi_sociedade":    "1",
	"indice_padrao":        "ipca15",
	"metodo_correcao":      "pro_rata",
	"demonstrativo_modo":   "ambos",
	"lista_auto_min":       "60",
	"lista_auto_inicio":    "07:00",
	"lista_auto_fim":       "20:00",
	"consultas_hora":       "30",
}

type intRange struct {
	min, max int
	message  string
}

var intOptions = map[string]intRange{
	"ia_timeout_min":       {5, 90, "Escolha um tempo limite entre 5 e 90 minutos."},
	"analises_simultaneas": {1, 6, "Análises ao mesmo tempo: use um número inteiro entre 1 e 6."},
	"tentativas_gerador":   {0, 4, "Novas tentativas: use um número inteiro entre 0 e 4."},
	"max_docs":             {5, 40, "Documentos enviados por inteiro: use um número inteiro entre 5 e 40."},
	"max_chars_documento":  {10, 400000, "Limite por documento: use um número inteiro entre 10 e 400000."},
	"max_chars_pacote":     {20000, 400000, "O texto na íntegra por pacote deve ficar entre 20.000 e 400.000 caracteres."},
	"ocr_max_paginas":      {0, 2000, "O limite de páginas de OCR deve ficar entre 0 e 2.000."},
	"consultas_hora":       {1, 200, "Pesquisas por hora: use um número inteiro entre 1 e 200."},
}

var choiceOptions = map[string][]string{
	"ia_roteamento":      {"0", "1"},
	"pesquisa_web":       {"0", "1"},
	"ocr_ativo":          {"0", "1"},
	"projudi_sociedade":  {"0", "1"},
	"coleta_modo":        {"exportacao", "documentos"},
	"indice_padrao":      {"ipca15", "ipca", "inpc"},
	"metodo_correcao":    {"pro_rata", "mensal"},
	"demonstrativo_modo": {"anexo", "separado", "ambos"},
}

// config returns an option, or its default.
func (m *Manager) config(key string) string {
	var v *string
	if err := m.db.Get(&v, `SELECT valor FROM viajud.config WHERE chave = $1`, key); err != nil && !noRows(err) {
		m.lo.Error("error reading viajud option", "key", key, "error", err)
	}
	if v == nil {
		return defaults[key]
	}
	return *v
}

func (m *Manager) configOn(key string) bool { return m.config(key) == "1" }

// configInt returns a numeric option within its range, falling back to the default on a bad value.
func (m *Manager) configInt(key string) int {
	n, err := strconv.Atoi(strings.TrimSpace(m.config(key)))
	if err != nil {
		n, _ = strconv.Atoi(defaults[key])
	}
	if r, ok := intOptions[key]; ok {
		n = max(r.min, min(r.max, n))
	}
	return n
}

func (m *Manager) setConfig(values map[string]string) error {
	tx, err := m.db.Beginx()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for k, v := range values {
		if err := upsertConfig(tx, k, v); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func upsertConfig(tx *sqlx.Tx, key, value string) error {
	_, err := tx.Exec(`INSERT INTO viajud.config (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, key, value)
	return err
}

// Options returns every option with its current value.
func (m *Manager) Options() map[string]string {
	out := make(map[string]string, len(defaults))
	for k := range defaults {
		out[k] = m.config(k)
	}
	return out
}

// UpdateOptions validates and saves options, ignoring unknown keys.
func (m *Manager) UpdateOptions(in map[string]any) error {
	values := map[string]string{}
	for k := range defaults {
		raw, ok := in[k]
		if !ok || raw == nil {
			continue
		}
		v, err := validateOption(k, strings.TrimSpace(fmt.Sprint(raw)))
		if err != nil {
			return err
		}
		values[k] = v
	}
	if err := m.setConfig(values); err != nil {
		return m.dbError("saving viajud options", err)
	}
	m.reading.poke()
	return nil
}

func validateOption(key, v string) (string, error) {
	if r, ok := intOptions[key]; ok {
		n, err := strconv.Atoi(v)
		if err != nil || n < r.min || n > r.max {
			return "", inputError(r.message)
		}
		return strconv.Itoa(n), nil
	}
	if allowed, ok := choiceOptions[key]; ok {
		for _, a := range allowed {
			if v == a {
				return v, nil
			}
		}
		return "", inputError("Valor inválido nas opções.")
	}
	switch key {
	case "lista_auto_min":
		n, err := strconv.Atoi(v)
		if err != nil || (n != 0 && (n < 10 || n > 240)) {
			return "", inputError("Leitura automática: use de 10 a 240 minutos, ou 0 para desligar.")
		}
		return strconv.Itoa(n), nil
	case "lista_auto_inicio", "lista_auto_fim":
		t, err := time.Parse("15:04", v)
		if err != nil {
			return "", inputError("Horário da leitura automática: use o formato HH:MM.")
		}
		return t.Format("15:04"), nil
	}
	return v, nil
}
