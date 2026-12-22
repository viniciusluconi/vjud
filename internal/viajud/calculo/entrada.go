package calculo

import (
	"fmt"
	"regexp"
	"strings"
	"time"
)

// ErroCalculo is a refusal whose message is meant for the person (or the AI) who sent the data.
type ErroCalculo struct {
	Mensagem string
}

func (e *ErroCalculo) Error() string { return e.Mensagem }

func recusa(formato string, args ...any) error {
	return &ErroCalculo{Mensagem: fmt.Sprintf(formato, args...)}
}

type parcela struct {
	descricao  string
	valor      float64
	data       time.Time
	jurosDesde *time.Time
}

type abatimento struct {
	descricao string
	valor     float64
	data      time.Time
}

type acrescimo struct {
	descricao  string
	percentual float64
}

type parametros struct {
	criterio                      string
	taxaAnterior, taxaPosterior   float64
	jurosAnterior, jurosPosterior string
	indice, indiceAnterior        string
	metodo                        string
	dataCalculo                   time.Time
	parcelas                      []parcela
	abatimentos                   []abatimento
	acrescimos                    []acrescimo
	autos, credor, devedor        string
	titulo                        string
}

func lerDataCampo(v any, campo string) (time.Time, error) {
	if t, ok := v.(time.Time); ok {
		return diaBrasil(t), nil
	}
	if verdadeiro(v) {
		if d, ok := lerData(aparar(pyTexto(v))); ok {
			return d, nil
		}
	}
	return time.Time{}, recusa("Data inválida em %s: «%s».", campo, pyTexto(v))
}

var reMilhar = regexp.MustCompile(`^-?\d{1,3}(\.\d{3})+$`)

func lerNumero(v any, campo string) (float64, error) {
	if _, ok := v.(bool); ok {
		return 0, recusa("Valor inválido em %s.", campo)
	}
	if f, ok := numeroJSON(v); ok {
		return f, nil
	}
	if verdadeiro(v) {
		s := strings.NewReplacer("R$", "", "%", "", " ", "", "\u00a0", "").Replace(aparar(pyTexto(v)))
		if strings.Contains(s, ",") {
			s = strings.ReplaceAll(strings.ReplaceAll(s, ".", ""), ",", ".")
		} else if reMilhar.MatchString(s) {
			s = strings.ReplaceAll(s, ".", "")
		}
		if f, ok := pyParaFloat(s); ok {
			return f, nil
		}
	}
	return 0, recusa("Valor inválido em %s: «%s».", campo, pyTexto(v))
}

// itens returns the objects of a list field.
func itens(v any, campo string) ([]map[string]any, error) {
	if !verdadeiro(v) {
		return nil, nil
	}
	switch v := v.(type) {
	case []map[string]any:
		return v, nil
	case []any:
		out := make([]map[string]any, 0, len(v))
		for _, i := range v {
			m, ok := i.(map[string]any)
			if !ok {
				return nil, recusa("Formato inválido em %s.", campo)
			}
			out = append(out, m)
		}
		return out, nil
	}
	return nil, recusa("Formato inválido em %s.", campo)
}

// textoCampo is the field's text trimmed and cut to n characters, or padrao when it is empty.
func textoCampo(v any, padrao string, n int) string {
	s := ""
	if verdadeiro(v) {
		s = aparar(pyTexto(v))
	}
	if s == "" {
		s = padrao
	}
	return cortar(s, n)
}

// opcao is a choice field: the value sent, or padrao when it is empty.
func opcao(v any, padrao string) string {
	if !verdadeiro(v) {
		return padrao
	}
	return pyTexto(v)
}

func normalizar(e map[string]any, hoje func() time.Time) (*parametros, error) {
	p := &parametros{criterio: opcao(e["criterio"], "legal"), taxaAnterior: 1, taxaPosterior: 1}
	c, ok := criterio(p.criterio)
	if !ok {
		return nil, recusa("Critério de cálculo desconhecido.")
	}
	p.jurosAnterior = opcao(e["juros_anterior"], c.JurosAnterior)
	p.jurosPosterior = opcao(e["juros_posterior"], c.JurosPosterior)
	switch p.jurosAnterior {
	case "selic", "fixo", "nenhum":
	default:
		return nil, recusa("Juros anteriores a 30/08/2024: use selic, fixo ou nenhum.")
	}
	switch p.jurosPosterior {
	case "taxa_legal", "fixo", "nenhum":
	default:
		return nil, recusa("Juros a partir de 30/08/2024: use taxa_legal, fixo ou nenhum.")
	}
	for _, t := range []struct {
		campo string
		taxa  *float64
	}{{"taxa_anterior", &p.taxaAnterior}, {"taxa_posterior", &p.taxaPosterior}} {
		v := e[t.campo]
		if v == nil || v == "" {
			continue
		}
		f, err := lerNumero(v, "taxa de juros")
		if err != nil {
			return nil, err
		}
		if !(f >= 0 && f <= 20) {
			return nil, recusa("Taxa de juros mensal fora do intervalo de 0%% a 20%%.")
		}
		*t.taxa = f
	}
	p.indice = opcao(e["indice"], "ipca15")
	p.indiceAnterior = opcao(e["indice_anterior"], p.indice)
	if nomeOpcao(indicesCorrecao, p.indice) == "" || nomeOpcao(indicesCorrecao, p.indiceAnterior) == "" {
		return nil, recusa("Índice de correção desconhecido (use ipca15, ipca ou inpc).")
	}
	p.metodo = opcao(e["metodo_correcao"], "pro_rata")
	if nomeOpcao(metodos, p.metodo) == "" {
		return nil, recusa("Método de correção desconhecido (pro_rata ou mensal).")
	}
	var err error
	if v := e["data_calculo"]; verdadeiro(v) {
		if p.dataCalculo, err = lerDataCampo(v, "data do cálculo"); err != nil {
			return nil, err
		}
	} else {
		p.dataCalculo = diaBrasil(hoje())
	}

	if err := p.lerParcelas(e["parcelas"]); err != nil {
		return nil, err
	}
	if err := p.lerAbatimentos(e["abatimentos"]); err != nil {
		return nil, err
	}
	if err := p.lerAcrescimos(e["acrescimos"]); err != nil {
		return nil, err
	}
	p.autos = textoCampo(e["autos"], "", 200)
	p.credor = textoCampo(e["credor"], "", 200)
	p.devedor = textoCampo(e["devedor"], "", 200)
	p.titulo = textoCampo(e["titulo"], "", 200)
	return p, nil
}

func (p *parametros) lerParcelas(v any) error {
	lista, err := itens(v, "parcelas")
	if err != nil {
		return err
	}
	for i, pc := range lista {
		n := i + 1
		valor, err := lerNumero(pc["valor"], fmt.Sprintf("parcela %d", n))
		if err != nil {
			return err
		}
		if valor <= 0 {
			return recusa("A parcela %d precisa de valor positivo.", n)
		}
		data, err := lerDataCampo(pc["data"], fmt.Sprintf("parcela %d (data-base)", n))
		if err != nil {
			return err
		}
		var desde *time.Time
		if jd := pc["juros_desde"]; !verdadeiro(pc["sem_juros"]) && jd != nil && jd != "" {
			d, err := lerDataCampo(jd, fmt.Sprintf("parcela %d (juros desde)", n))
			if err != nil {
				return err
			}
			desde = &d
		}
		p.parcelas = append(p.parcelas, parcela{
			descricao:  textoCampo(pc["descricao"], fmt.Sprintf("Parcela %d", n), 160),
			valor:      valor,
			data:       data,
			jurosDesde: desde,
		})
	}
	if len(p.parcelas) == 0 {
		return recusa("Informe ao menos uma parcela.")
	}
	return nil
}

func (p *parametros) lerAbatimentos(v any) error {
	lista, err := itens(v, "abatimentos")
	if err != nil {
		return err
	}
	for i, ab := range lista {
		campo := fmt.Sprintf("abatimento %d", i+1)
		valor, err := lerNumero(ab["valor"], campo)
		if err != nil {
			return err
		}
		if valor <= 0 {
			return recusa("O %s precisa de valor positivo.", campo)
		}
		data, err := lerDataCampo(ab["data"], campo)
		if err != nil {
			return err
		}
		p.abatimentos = append(p.abatimentos, abatimento{textoCampo(ab["descricao"], "Pagamento", 160), valor, data})
	}
	return nil
}

func (p *parametros) lerAcrescimos(v any) error {
	lista, err := itens(v, "acréscimos")
	if err != nil {
		return err
	}
	for i, ac := range lista {
		pct, err := lerNumero(ac["percentual"], fmt.Sprintf("acréscimo %d", i+1))
		if err != nil {
			return err
		}
		if !(pct > 0 && pct <= 100) {
			return recusa("Percentual do acréscimo %d fora do intervalo.", i+1)
		}
		p.acrescimos = append(p.acrescimos, acrescimo{textoCampo(ac["descricao"], fmt.Sprintf("Acréscimo %d", i+1), 160), pct})
	}
	return nil
}
