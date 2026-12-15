package aiagent

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/abhinavxd/libredesk/internal/aiagent/models"
	cmodels "github.com/abhinavxd/libredesk/internal/conversation/models"
	"github.com/jmoiron/sqlx/types"
)

var (
	silenceParams = types.JSONText(`{
		"type": "object",
		"properties": {
			"motivo": {"type": "string", "description": "Em uma frase, por que as instruções mandam ficar em silêncio nesta vez (ex.: 'só um emoji, nada pendente', 'ameaça de violência')."}
		},
		"required": ["motivo"]
	}`)

	notifyParams = types.JSONText(`{
		"type": "object",
		"properties": {
			"tipo": {"type": "string", "enum": ["registro", "execucao", "decisao", "urgente", "nao_receber_mensagens"], "description": "registro: só deixar anotado o que já se resolveu na conversa (nova data, comprovante recebido, assinatura informada, ofensa recebida), sem prometer retorno. execucao: pedir à equipe uma ação que só ela faz (localizar processo e enviar proposta, preparar acordo, reenviar link ou boleto, conferir pagamento ou assinatura, informar etapa, enviar valor atualizado etc.). decisao: algo fora da sua alçada (contraproposta fora dos limites mantida, desconto, reparcelamento, contestação, advogado, pedido de pessoa mantido, situação não prevista). urgente: risco de vida, ameaça de violência, suspeita de golpe, comprovante com outro beneficiário, prazo prometido já vencido. nao_receber_mensagens: o devedor pediu para não receber mais mensagens."},
			"devedor": {"type": "string", "description": "Nome completo do devedor: o confirmado no cadastro ou, sem ele, o do contato (sem o que vem depois do traço) ou o que ele informou, e o CPF se ele informou. Vazio só se não houver nome nenhum."},
			"processo_e_credor": {"type": "string", "description": "Número do processo, quem cobra e o juízo, se constarem nas consultas ou na conversa. Vazio se não houver."},
			"pedido_ou_informacao": {"type": "string", "description": "Uma frase, com suas palavras, resumindo o que o devedor pede ou informou, com datas e valores. Ex.: 'Quer passar a parcela de janeiro para o fim do acordo; só recebe no dia 20/01 (serviço novo).'"},
			"o_que_fazer": {"type": "array", "items": {"type": "string"}, "description": "O que a equipe precisa fazer ou decidir, de 1 a 3 itens curtos, cada um começando por um verbo no infinitivo e com o dado de que a equipe precisa. Ex.: 'Confirmar ao devedor o vencimento e o valor da parcela de janeiro', 'Decidir o pedido de passar a parcela de janeiro para o fim do acordo'. Em registro, deixe vazio."},
			"sugestao": {"type": "array", "description": "A resposta que você recomenda, pelas regras e pelo manual, para a equipe aprovar com um botão: o que diria ao devedor ou registraria no acordo, item por item. É uma só linha de ação: nunca escreva alternativas ('se aprovado…', 'se recusado…', 'se não for aceito…'); se a equipe recusar, ela mesma decide o que dizer. Use só dados que você conferiu nas consultas ou na conversa; não sugira nada que dependa de a equipe confirmar um dado. Em detalhes, os dados que você conferiu nas consultas (ex.: texto 'Confirmado no Orvya:', detalhes ['20/01/2027 - R$ 500,00']). Se a equipe aceitar, você mesmo continua a conversa com base nisso, então sugira só o que você pode dizer ou registrar; nunca proponha por conta própria desconto, novo parcelamento ou mudança de acordo. Em decisao, sugira a resposta que as regras e o manual indicam (ex.: o acordo assinado não muda, mas a parcela pode ser paga com o boleto mesmo vencida). Vazio só em registro ou quando a resposta depende de um valor ou condição que só a equipe define (proposta, contraproposta, desconto, reenvio de boleto).", "items": {"type": "object", "properties": {"texto": {"type": "string"}, "detalhes": {"type": "array", "items": {"type": "string"}}}, "required": ["texto"]}},
			"prazo_prometido": {"type": "string", "description": "O prazo de retorno que você vai dizer ao devedor (ex.: 'até amanhã, 16/12'). Vazio se você não vai prometer retorno, e sempre vazio em registro."}
		},
		"required": ["tipo", "o_que_fazer", "pedido_ou_informacao"]
	}`)
)

// silenceTool lets the paced assistant decide that nothing should be sent.
type silenceTool struct {
	outcome *runOutcome
	calls   int
}

// StopsRun ends the run when the model calls nao_responder again instead of finishing.
func (t *silenceTool) StopsRun() bool { return t.calls >= 2 }

func (t *silenceTool) Name() string { return "nao_responder" }

func (t *silenceTool) Description() string {
	return "Decisão final de não enviar nenhuma mensagem ao devedor nesta vez, porque as instruções mandam ficar em silêncio (por exemplo: só 'ok' ou emoji sem nada pendente, ameaça de violência, ofensa sem pedido). Não é pausa nem espera pelo resultado de outra ferramenta: se você vai escrever uma <mensagem>, agora ou depois de acionar a equipe, não chame esta ferramenta. Quando a situação também pede acionar a equipe, chame acionar_equipe antes. Depois de chamar, encerre sem escrever nada."
}

func (t *silenceTool) Parameters() types.JSONText { return silenceParams }

func (t *silenceTool) Execute(_ context.Context, args string) (string, error) {
	var in struct {
		Motivo string `json:"motivo"`
	}
	_ = json.Unmarshal([]byte(args), &in)
	t.calls++
	t.outcome.silent = true
	t.outcome.silenceReason = strings.TrimSpace(in.Motivo)
	t.outcome.trace = append(t.outcome.trace, "nao_responder: "+t.outcome.silenceReason)
	return "Registrado: nenhuma mensagem será enviada ao devedor. Encerre sem escrever texto. Se na verdade você ainda vai responder ao devedor, não chame outra ferramenta por causa disso: escreva a <mensagem> agora e ela substitui esta decisão.", nil
}

// notifyTeamTool writes the internal note of the attendance base (item 4.3) and alerts the team,
// keeping the conversation with the assistant.
type notifyTeamTool struct {
	m         *Manager
	conv      cmodels.Conversation
	assistant models.Assistant
	outcome   *runOutcome
	// dryRun is used by the admin preview: describe the note, write nothing.
	dryRun bool
}

func (t *notifyTeamTool) Name() string { return "acionar_equipe" }

func (t *notifyTeamTool) Description() string {
	return "Registrar uma nota interna para a equipe do escritório (nunca enviada ao devedor) e, conforme o tipo, avisar a equipe. Use sempre que as instruções mandarem registrar ou acionar a equipe."
}

func (t *notifyTeamTool) Parameters() types.JSONText { return notifyParams }

func (t *notifyTeamTool) Execute(_ context.Context, args string) (string, error) {
	var in struct {
		Tipo     string          `json:"tipo"`
		Devedor  string          `json:"devedor"`
		Processo string          `json:"processo_e_credor"`
		Pedido   string          `json:"pedido_ou_informacao"`
		Todo     json.RawMessage `json:"o_que_fazer"`
		Sugestao json.RawMessage `json:"sugestao"`
		PorQue   string          `json:"por_que_precisa_da_equipe"`
		Prazo    string          `json:"prazo_prometido"`
	}
	if err := json.Unmarshal([]byte(args), &in); err != nil {
		return "", fmt.Errorf("invalid arguments: %w", err)
	}
	kind := strings.TrimSpace(strings.ToLower(in.Tipo))
	switch kind {
	case noteUrgencyRegister, noteUrgencyExecute, noteUrgencyDecide, noteUrgencyUrgent, noteUrgencyOptOut:
	default:
		kind = noteUrgencyDecide
	}
	todo := noteTodo(in.Todo, in.PorQue)
	var suggestion []suggestionItem
	if kind != noteUrgencyRegister {
		suggestion = noteSuggestion(in.Sugestao)
	}
	t.outcome.trace = append(t.outcome.trace, "acionar_equipe: "+kind+" — "+strings.Join(todo, " / "))

	devedor := strings.TrimSpace(in.Devedor)
	if phone := strings.TrimSpace(t.conv.Contact.PhoneNumber.String); phone != "" {
		if devedor == "" {
			devedor = "nome não informado"
		}
		devedor += " · " + formatPhoneBR(phone)
	}
	lines := []noteLine{
		{Label: "Devedor", Text: readableNumbers(devedor)},
		{Label: "Processo", Text: readableNumbers(in.Processo)},
		{Label: "Pedido", Text: readableNumbers(in.Pedido)},
	}
	if kind != noteUrgencyRegister {
		lines = append(lines, noteLine{Label: "Prazo prometido ao devedor", Text: in.Prazo})
	}
	note := teamNoteContent{Kind: kind, Lines: lines, Todo: todo, Suggestion: suggestion, ContactName: readableNumbers(strings.TrimSpace(in.Devedor))}
	t.outcome.notified = true
	if kind != noteUrgencyRegister && strings.TrimSpace(in.Prazo) != "" {
		t.outcome.promisedReturn = append(t.outcome.promisedReturn, promisedReturn{deadline: strings.TrimSpace(in.Prazo), subject: strings.TrimSpace(in.Pedido)})
	}
	if t.dryRun {
		t.outcome.previewNotes = append(t.outcome.previewNotes, note.text())
		return "Nota registrada (simulação, tipo " + kind + ")." + notifyTeamNext, nil
	}
	t.m.teamNoteContent(t.conv, t.assistant, note, nil)
	if kind == noteUrgencyUrgent {
		if err := t.m.convo.UpdateConversationPriority(t.conv.UUID, 0, "High", t.m.actorUser(t.assistant)); err != nil {
			t.m.lo.Error("error raising priority for urgent ai note", "conversation_uuid", t.conv.UUID, "error", err)
		}
	}
	return "Nota registrada para a equipe (tipo " + kind + ")." + notifyTeamNext, nil
}

// notifyTeamNext tells the model how to answer after leaving the note: a deadline only when the
// debtor is left waiting for something the office will do.
const notifyTeamNext = " Agora responda ao devedor conforme as instruções, ou use nao_responder se a regra mandar silêncio. Só diga o que vai acontecer e até quando se ele ficou esperando algo que o escritório vai fazer ou responder (boleto, proposta, valor, resposta a um pedido, a resposta à pergunta dele). Se você já respondeu o que ele perguntou, pare na resposta: não fale desta nota e não diga que vai conferir, verificar ou retornar."

// noteTodo reads o_que_fazer as a list (or a single string) and falls back to the older
// por_que_precisa_da_equipe field.
func noteTodo(raw json.RawMessage, fallback string) []string {
	var items []string
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &items); err != nil {
			var one string
			if json.Unmarshal(raw, &one) == nil {
				items = strings.Split(one, "\n")
			}
		}
	}
	if len(items) == 0 && strings.TrimSpace(fallback) != "" {
		items = []string{fallback}
	}
	var out []string
	for _, it := range items {
		it = strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(it), "-•*·"))
		if it != "" {
			out = append(out, readableNumbers(it))
		}
	}
	return out
}

// noteSuggestion reads sugestao as a list of {texto, detalhes} items, or of plain strings.
func noteSuggestion(raw json.RawMessage) []suggestionItem {
	if len(raw) == 0 {
		return nil
	}
	var items []suggestionItem
	if err := json.Unmarshal(raw, &items); err != nil {
		var plain []string
		if json.Unmarshal(raw, &plain) != nil {
			var one string
			if json.Unmarshal(raw, &one) != nil {
				return nil
			}
			plain = strings.Split(one, "\n")
		}
		for _, p := range plain {
			items = append(items, suggestionItem{Text: p})
		}
	}
	var out []suggestionItem
	for _, it := range items {
		text := strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(it.Text), "-•*·"))
		if text == "" {
			continue
		}
		clean := suggestionItem{Text: readableNumbers(text)}
		for _, d := range it.Details {
			if d = strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(d), "-•*·")); d != "" {
				clean.Details = append(clean.Details, readableNumbers(d))
			}
		}
		out = append(out, clean)
	}
	return out
}
