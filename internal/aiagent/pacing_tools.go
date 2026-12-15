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
			"devedor": {"type": "string", "description": "Nome completo do devedor: o do contato (sem o que vem depois do traço) ou o que ele informou na conversa, e o CPF se ele informou. Vazio só se não houver nome nenhum."},
			"processo_e_credor": {"type": "string", "description": "Número do processo e credor, se constarem na conversa. Vazio se não houver."},
			"pedido_ou_informacao": {"type": "string", "description": "O que o devedor pede ou informou, com as palavras e valores dele."},
			"oferecido_ou_combinado": {"type": "string", "description": "Condições, valores e datas já oferecidos ou combinados, exatamente como estão na conversa."},
			"por_que_precisa_da_equipe": {"type": "string", "description": "O que a equipe precisa fazer ou decidir."},
			"prazo_prometido": {"type": "string", "description": "O prazo que você vai informar ao devedor (ex.: 'até amanhã, 12/12'). Vazio em registro."}
		},
		"required": ["tipo", "pedido_ou_informacao", "por_que_precisa_da_equipe"]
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
		Tipo      string `json:"tipo"`
		Devedor   string `json:"devedor"`
		Processo  string `json:"processo_e_credor"`
		Pedido    string `json:"pedido_ou_informacao"`
		Combinado string `json:"oferecido_ou_combinado"`
		PorQue    string `json:"por_que_precisa_da_equipe"`
		Prazo     string `json:"prazo_prometido"`
	}
	if err := json.Unmarshal([]byte(args), &in); err != nil {
		return "", fmt.Errorf("invalid arguments: %w", err)
	}
	t.outcome.trace = append(t.outcome.trace, "acionar_equipe: "+in.Tipo+" — "+strings.TrimSpace(in.PorQue))
	kind := strings.TrimSpace(strings.ToLower(in.Tipo))
	switch kind {
	case noteUrgencyRegister, noteUrgencyExecute, noteUrgencyDecide, noteUrgencyUrgent, noteUrgencyOptOut:
	default:
		kind = noteUrgencyDecide
	}
	phone := strings.TrimSpace(t.conv.Contact.PhoneNumber.String)
	orDash := func(s string) string {
		if s = strings.TrimSpace(s); s == "" {
			return "—"
		}
		return s
	}
	devedor := orDash(in.Devedor)
	if phone != "" {
		devedor += " · telefone " + phone
	}
	text := strings.Join([]string{
		"DEVEDOR: " + devedor,
		"PROCESSO E CREDOR: " + orDash(in.Processo),
		"O QUE ELE PEDE OU INFORMOU: " + orDash(in.Pedido),
		"O QUE JÁ FOI OFERECIDO OU COMBINADO: " + orDash(in.Combinado),
		"POR QUE PRECISA DA EQUIPE: " + orDash(in.PorQue),
		"PRAZO PROMETIDO AO DEVEDOR: " + orDash(in.Prazo),
	}, "\n")
	t.outcome.notified = true
	if t.dryRun {
		t.outcome.previewNotes = append(t.outcome.previewNotes, strings.ToUpper(noteKindLabel(kind))+"\n"+text)
		return "Nota registrada (simulação, tipo " + kind + "). Agora responda ao devedor conforme as instruções, ou use nao_responder se for o caso.", nil
	}
	t.m.teamNote(t.conv, t.assistant, kind, text, nil)
	if kind == noteUrgencyUrgent {
		if err := t.m.convo.UpdateConversationPriority(t.conv.UUID, 0, "High", t.m.actorUser(t.assistant)); err != nil {
			t.m.lo.Error("error raising priority for urgent ai note", "conversation_uuid", t.conv.UUID, "error", err)
		}
	}
	return "Nota registrada para a equipe (tipo " + kind + "). Agora responda ao devedor conforme as instruções (o quê e até quando), ou use nao_responder se a regra mandar silêncio.", nil
}
