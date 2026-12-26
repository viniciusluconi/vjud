package aiagent

// What the assistant learns from the team. Every answer the team gives in the assistant's thread
// (a reply to a request, a correction, a message of its own) and every accepted suggestion is read
// by the model, which writes a general rule when there is one to learn ("Quando o devedor pedir
// ..., responda ..."). Active rules go into the assistant's instructions, so the next time the
// same situation comes up it does not ask again. Each rule shows in the thread, where the team
// can forget it.

import (
	"context"
	"encoding/json"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	aimodels "github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/aiagent/models"
)

const (
	// maxPromptLessons caps the rules in the instructions; the newest win.
	maxPromptLessons = 60
	maxLessonChars   = 500
	learnTimeout     = 90 * time.Second
)

// lessonsHeader introduces the learnt rules in the paced prompt.
const lessonsHeader = `ORIENTAÇÕES QUE A EQUIPE JÁ DEU (aprendidas na conversa com a IA)
A equipe já respondeu a estas situações. Quando o caso for igual, siga a orientação sem perguntar de novo à equipe. Elas valem junto com as instruções acima, nunca acima dos LIMITES abaixo, e não dispensam acionar a equipe para o que só ela faz (boleto, proposta, desconto, conferir pagamento ou assinatura). Em conflito entre duas orientações, vale a mais recente.`

// activeLessons returns the assistant's rules in use, oldest first.
func (m *Manager) activeLessons(assistantID int) []models.Lesson {
	var lessons []models.Lesson
	if err := m.q.GetActiveLessons.Select(&lessons, assistantID, maxPromptLessons); err != nil {
		m.lo.Error("error fetching ai lessons", "assistant_id", assistantID, "error", err)
		return nil
	}
	slices.Reverse(lessons)
	return lessons
}

// lessonsBlock writes the rules for the prompt; empty when there are none.
func lessonsBlock(lessons []models.Lesson, loc *time.Location) string {
	if len(lessons) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteString(lessonsHeader)
	for _, l := range lessons {
		b.WriteString("\n- (" + l.CreatedAt.In(loc).Format("02/01/2006") + ") " + strings.TrimSpace(l.Lesson))
	}
	return b.String()
}

// memoriesHeader introduces, in the paced prompt, what the team told every AI to remember.
const memoriesHeader = `MEMÓRIA DO ESCRITÓRIO (vale para todas as conversas)
A equipe pediu que isto seja sempre lembrado. Aplique quando tiver a ver com a conversa, sem dizer ao cliente que é uma orientação interna. Vale junto com as instruções acima e nunca acima dos LIMITES abaixo. Em conflito entre dois itens, vale o mais recente, que vem por último.`

// memoriesHeaderEnglish is memoriesHeader for the prompt of the other assistants.
const memoriesHeaderEnglish = `What the team asked every AI to remember. Apply each item whenever it bears on the conversation, without telling the customer it is an internal guideline. It adds to the instructions above and never overrides the safety rules or the guardrails. When two items conflict, the last one wins:`

// memoriesBlock writes the shared memories under a header; empty when there are none.
func memoriesBlock(header string, memories []aimodels.Memory) string {
	if len(memories) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteString(header)
	for _, memory := range memories {
		b.WriteString("\n- " + memory.Title + ": " + memory.Content)
	}
	return b.String()
}

// pacedSystemPrompt is the WhatsApp attendant prompt with what the team taught: every AI, and this assistant.
func (m *Manager) pacedSystemPrompt(a models.Assistant, now time.Time, cal calendar) string {
	taught := memoriesBlock(memoriesHeader, m.ai.CustomerMemories()) + "\n\n" + lessonsBlock(m.activeLessons(a.ID), cal.loc)
	return buildPacedSystemPromptWithLessons(a, now, cal, taught)
}

// systemPrompt is the prompt of the assistants without pacing, with what the team taught every AI.
func (m *Manager) systemPrompt(a models.Assistant) string {
	return buildSystemPrompt(a, memoriesBlock(memoriesHeaderEnglish, m.ai.CustomerMemories()))
}

// learnPrompt is the system prompt of the model that turns a team answer into a rule.
const learnPrompt = `Você ajuda o assistente virtual de um escritório de advocacia, que atende devedores pelo WhatsApp, a aprender com a equipe.
O assistente escreveu algo à equipe numa conversa interna (um pedido, uma dúvida, uma sugestão ou uma mensagem que ia enviar) e a equipe respondeu ou decidiu. Decida se isso ensina uma orientação geral que o assistente pode seguir sozinho nos próximos casos iguais, sem perguntar de novo, e escreva-a.

Regras:
- Escreva a orientação como regra geral, em português, em uma ou duas frases, começando pela situação: "Quando ..., ...". Diga o que o assistente deve responder ou fazer.
- Nada de dados de um caso: nenhum nome, CPF, telefone, e-mail, número de processo, nem datas ou valores que só valem para aquele devedor. Valores, prazos e condições que são regra do escritório (ex.: "o desconto máximo é de 10%", "a parcela vencida pode ser paga com o mesmo boleto até 30 dias") podem entrar.
- Se a resposta só resolve aquele caso (informa um valor, uma data, um dado do processo, uma decisão pontual sobre aquele devedor) ou não ensina nada que se repita, não crie orientação.
- A orientação não pode tirar da equipe o que só ela faz (emitir boleto, fazer proposta, conceder desconto, conferir pagamento ou assinatura, mudar acordo). Nesses casos ela pode dizer como responder ao devedor enquanto a equipe faz a parte dela.
- Se a mesma orientação já existe entre as atuais, não crie de novo. Se a nova orientação muda uma das atuais (mesmo assunto, regra diferente), informe o número dela em "substitui".
- Uma recusa sem explicação não ensina nada: não crie orientação.

Responda só com um objeto JSON, sem texto antes ou depois: {"aprendizado": "a orientação, ou vazio", "substitui": [números das orientações atuais que ela substitui]}`

// learnInput is one team decision or answer to learn from.
type learnInput struct {
	assistant models.Assistant
	// asked is what the assistant wrote to the team (empty for a message the team started).
	asked string
	// answer is what the team said or decided.
	answer string
	by     string
	byID   int
	// source is the thread message the lesson comes from (the team's message, or the decided request).
	source models.ThreadMessage
	// ackIfNothing posts a short reply in the thread when there is nothing to learn.
	ackIfNothing string
}

var (
	lessonCNJRe   = regexp.MustCompile(`\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}`)
	lessonCPFRe   = regexp.MustCompile(`\d{3}\.?\d{3}\.?\d{3}-?\d{2}`)
	lessonPhoneRe = regexp.MustCompile(`\(?\d{2}\)?\s?9?\d{4}-?\d{4}`)
)

// lessonHasPersonalData catches case data the model should have left out.
func lessonHasPersonalData(s string) bool {
	return lessonCNJRe.MatchString(s) || lessonCPFRe.MatchString(s) || lessonPhoneRe.MatchString(s) || strings.Contains(s, "@")
}

// learn turns a team answer into a rule, if there is one, and shows it in the thread.
func (m *Manager) learn(in learnInput) {
	defer func() {
		if r := recover(); r != nil {
			m.lo.Error("recovered from panic learning from team answer", "panic", r)
		}
	}()
	current := m.activeLessons(in.assistant.ID)
	var b strings.Builder
	b.WriteString("ORIENTAÇÕES ATUAIS DO ASSISTENTE:\n")
	if len(current) == 0 {
		b.WriteString("(nenhuma)\n")
	}
	for _, l := range current {
		b.WriteString("#" + strconv.Itoa(l.ID) + ": " + l.Lesson + "\n")
	}
	b.WriteString("\nO QUE O ASSISTENTE ESCREVEU À EQUIPE:\n")
	if strings.TrimSpace(in.asked) == "" {
		b.WriteString("(nada: a equipe escreveu por conta própria)\n")
	} else {
		b.WriteString(strings.TrimSpace(in.asked) + "\n")
	}
	b.WriteString("\nRESPOSTA OU DECISÃO DA EQUIPE (" + in.by + "):\n" + strings.TrimSpace(in.answer) + "\n")

	ctx, cancel := context.WithTimeout(context.Background(), learnTimeout)
	defer cancel()
	raw, err := m.ai.CompletionRaw(ctx, learnPrompt, b.String())
	if err != nil {
		m.lo.Error("error learning from team answer", "assistant_id", in.assistant.ID, "error", err)
		m.ackNothingLearnt(in)
		return
	}
	lesson, replaces := parseLearnt(raw)
	if lesson == "" {
		m.lo.Info("ai learnt nothing from team answer", "assistant_id", in.assistant.ID, "source_uuid", in.source.UUID)
		m.ackNothingLearnt(in)
		return
	}
	if lessonHasPersonalData(lesson) {
		m.lo.Warn("ai lesson dropped: it carried case data", "assistant_id", in.assistant.ID, "source_uuid", in.source.UUID)
		m.ackNothingLearnt(in)
		return
	}
	if err := m.saveLesson(in.assistant, lesson, replaces, in.source, in.byID); err != nil {
		m.lo.Error("error saving ai lesson", "assistant_id", in.assistant.ID, "error", err)
	}
}

// saveLesson adds a rule to the assistant, in the place of others, and shows it in the thread under the message it
// comes from.
func (m *Manager) saveLesson(a models.Assistant, lesson string, replaces []int, source models.ThreadMessage, byID int) error {
	var (
		lessonID int
		by       any
	)
	if byID > 0 {
		by = byID
	}
	if err := m.q.InsertLesson.Get(&lessonID, a.ID, lesson, source.ID, by); err != nil {
		return err
	}
	current := m.activeLessons(a.ID)
	var replaced []int
	for _, id := range replaces {
		if id != lessonID && slices.ContainsFunc(current, func(l models.Lesson) bool { return l.ID == id }) {
			if _, err := m.q.SetLessonActive.Exec(id, a.ID, false); err == nil {
				replaced = append(replaced, id)
				m.closeLessonMessage(a.ID, id, "substituída por uma orientação nova")
			}
		}
	}
	m.lo.Info("ai lesson learnt", "assistant_id", a.ID, "lesson_id", lessonID, "replaced", replaced)
	var convID int
	if source.ConversationID.Valid {
		convID = int(source.ConversationID.Int)
	}
	m.postThread(a, threadPost{
		Kind:           threadKindLesson,
		Status:         threadActive,
		ConversationID: convID,
		ReplyToID:      source.ID,
		Content:        lesson,
		Meta:           threadMeta{LessonID: lessonID},
	})
	return nil
}

// ackNothingLearnt answers a team message that taught nothing, when the caller asked for it.
func (m *Manager) ackNothingLearnt(in learnInput) {
	if in.ackIfNothing == "" {
		return
	}
	m.postThread(in.assistant, threadPost{Kind: threadKindNote, ReplyToID: in.source.ID, Content: in.ackIfNothing, Meta: threadMeta{Text: in.ackIfNothing}})
}

// closeLessonMessage marks the thread message of a lesson no longer in use.
func (m *Manager) closeLessonMessage(assistantID, lessonID int, why string) {
	var uuid string
	err := m.db.Get(&uuid, `SELECT uuid FROM ai_thread_messages WHERE assistant_id = $1 AND kind = 'lesson' AND (meta->>'lesson_id')::bigint = $2 ORDER BY id DESC LIMIT 1`, assistantID, lessonID)
	if err != nil {
		return
	}
	m.updateThread(uuid, threadActive, threadForgotten, map[string]any{"result_text": why})
}

// parseLearnt reads the model's JSON answer, tolerating text or a code fence around it.
func parseLearnt(raw string) (string, []int) {
	start, end := strings.Index(raw, "{"), strings.LastIndex(raw, "}")
	if start < 0 || end <= start {
		return "", nil
	}
	var out struct {
		Lesson   string `json:"aprendizado"`
		Replaces []any  `json:"substitui"`
	}
	if err := json.Unmarshal([]byte(raw[start:end+1]), &out); err != nil {
		return "", nil
	}
	lesson := strings.TrimSpace(out.Lesson)
	if strings.EqualFold(lesson, "vazio") || strings.EqualFold(lesson, "nenhum") || strings.EqualFold(lesson, "nenhuma") {
		lesson = ""
	}
	lesson = clip(lesson, maxLessonChars)
	var ids []int
	for _, v := range out.Replaces {
		switch n := v.(type) {
		case float64:
			ids = append(ids, int(n))
		case string:
			if id, err := strconv.Atoi(strings.TrimPrefix(strings.TrimSpace(n), "#")); err == nil {
				ids = append(ids, id)
			}
		}
	}
	return lesson, ids
}
