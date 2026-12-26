package juno

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/abhinavxd/libredesk/internal/juno/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

func TestConversation(t *testing.T) {
	db := testutil.NewDB(t, "juno")
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m, err := New(Opts{DB: db, Lo: &lo, I18n: testutil.NewI18n(t)})
	if err != nil {
		t.Fatal(err)
	}
	agent := func(name string) int {
		t.Helper()
		var id int
		if err := db.Get(&id, `INSERT INTO users (type, first_name) VALUES ('agent', $1) RETURNING id`, name); err != nil {
			t.Fatal(err)
		}
		return id
	}
	ana, bruno := agent("Ana"), agent("Bruno")
	insert := func(user int, role, status, content, replyTo string) models.Message {
		t.Helper()
		msg, err := m.Insert(user, role, status, content, replyTo)
		if err != nil {
			t.Fatal(err)
		}
		return msg
	}
	list := func(user int, page Page) ([]string, bool) {
		t.Helper()
		msgs, more, err := m.GetMessages(user, page)
		if err != nil {
			t.Fatal(err)
		}
		texts := []string{}
		for _, msg := range msgs {
			texts = append(texts, msg.Content)
		}
		return texts, more
	}

	question := insert(ana, models.RoleUser, models.StatusDone, "Qual a situação do José?", "")
	answer := insert(ana, models.RoleAssistant, models.StatusQueued, "", "")
	insert(bruno, models.RoleUser, models.StatusDone, "Mensagem do Bruno", "")

	if len(question.Steps) != 0 || question.Approval != nil || question.ReplyTo != nil {
		t.Fatalf("new message = %+v", question)
	}
	next, ok, err := m.NextQueued(ana)
	if err != nil || !ok || next.UUID != answer.UUID {
		t.Fatalf("next queued = %+v, %t, %v", next, ok, err)
	}
	if _, ok, err := m.NextQueued(bruno); ok || err != nil {
		t.Fatalf("Bruno has nothing queued, got %t, %v", ok, err)
	}

	// Steps and the pending confirmation come back as stored.
	answer.Status, answer.Content = models.StatusWaiting, "Achei."
	answer.Steps = models.Steps{{ID: "a", Label: "Consultou", Status: models.StepDone, At: time.Now()}, {ID: "b", Label: "Apagar", Status: models.StepRunning, Action: true}}
	answer.Approval = &models.Approval{ID: "x", Reason: "delete", Items: []models.ApprovalItem{{Title: "Apagar a etiqueta"}}}
	before := answer.UpdatedAt
	if err := m.UpdateAnswer(&answer); err != nil {
		t.Fatal(err)
	}
	stored, err := m.GetMessage(ana, answer.UUID)
	if err != nil {
		t.Fatal(err)
	}
	// The phone app drops an event that is not newer than what it has.
	if !answer.UpdatedAt.After(before) || !stored.UpdatedAt.Equal(answer.UpdatedAt) {
		t.Fatalf("updated at %v, stored %v, before %v", answer.UpdatedAt, stored.UpdatedAt, before)
	}
	if len(stored.Steps) != 2 || stored.Steps[1].Label != "Apagar" || stored.Approval == nil || stored.Approval.Items[0].Title != "Apagar a etiqueta" {
		t.Fatalf("stored answer = %+v, approval %+v", stored, stored.Approval)
	}
	if _, err := m.GetMessage(bruno, answer.UUID); err == nil {
		t.Fatal("an agent read the conversation of another")
	}
	if _, err := m.GetMessage(ana, "nada"); err == nil {
		t.Fatal("an invalid id was accepted")
	}

	// A pending answer is not deleted. A restart ends it and what it was doing.
	if removed, err := m.Delete(ana, []string{answer.UUID}); err != nil || len(removed) != 0 {
		t.Fatalf("deleted a pending answer: %v, %v", removed, err)
	}
	stopped, err := m.Stop(0, models.StatusQueued, models.StatusRunning, models.StatusWaiting)
	if err != nil || len(stopped) != 1 || stopped[0] != answer.UUID {
		t.Fatalf("stopped = %v, %v", stopped, err)
	}
	if err := m.UpdateAnswer(&answer); err == nil {
		t.Fatal("a stopped answer went on")
	}
	stored, _ = m.GetMessage(ana, answer.UUID)
	if stored.Status != models.StatusStopped || stored.Approval != nil || stored.Steps[0].Status != models.StepDone || stored.Steps[1].Status != models.StepFailed {
		t.Fatalf("stopped answer = %+v", stored)
	}

	reply := insert(ana, models.RoleUser, models.StatusDone, "E a do João?", answer.UUID)
	if reply.ReplyTo == nil || reply.ReplyTo.Text != "Achei." || reply.ReplyTo.Role != models.RoleAssistant {
		t.Fatalf("quote = %+v", reply.ReplyTo)
	}
	// Quoting a message of someone else quotes nothing.
	if other := insert(bruno, models.RoleUser, models.StatusDone, "Outra", answer.UUID); other.ReplyTo != nil {
		t.Fatalf("quoted another agent's message: %+v", other.ReplyTo)
	}

	if texts, more := list(ana, Page{Limit: 2}); strings.Join(texts, "|") != "Achei.|E a do João?" || !more {
		t.Fatalf("last page = %v, more %t", texts, more)
	}
	if texts, more := list(ana, Page{Limit: 2, BeforeID: answer.ID}); strings.Join(texts, "|") != "Qual a situação do José?" || more {
		t.Fatalf("first page = %v, more %t", texts, more)
	}
	if msgs, err := m.GetMessagesFrom(ana, answer.ID); err != nil || len(msgs) != 2 || msgs[0].UUID != answer.UUID {
		t.Fatalf("from the answer on = %+v, %v", msgs, err)
	}

	star, good, heart := true, models.FeedbackGood, "❤️"
	if err := m.Mark(ana, answer.UUID, Marks{Starred: &star}); err != nil {
		t.Fatal(err)
	}
	if err := m.Mark(ana, answer.UUID, Marks{Feedback: &good, Reaction: &heart}); err != nil {
		t.Fatal(err)
	}
	stored, _ = m.GetMessage(ana, answer.UUID)
	if !stored.Starred || stored.Feedback != good || stored.Reaction != heart {
		t.Fatalf("marks = %+v", stored)
	}
	if err := m.Mark(bruno, answer.UUID, Marks{Starred: &star}); err == nil {
		t.Fatal("an agent marked the message of another")
	}
	if texts, _ := list(ana, Page{Starred: true}); strings.Join(texts, "|") != "Achei." {
		t.Fatalf("starred = %v", texts)
	}

	for term, want := range map[string]int{"situacao do jose": 1, "JOÃO": 1, "%": 0, " ": 0, "Bruno": 0} {
		found, err := m.Search(ana, term)
		if err != nil || len(found) != want {
			t.Errorf("search %q found %d, want %d (%v)", term, len(found), want, err)
		}
	}

	var file int
	if err := db.Get(&file, `INSERT INTO media (store, filename, content_type, size, model_type, model_id, uploaded_by) VALUES ('fs', 'a.pdf', 'application/pdf', 1, 'juno', $1, $2) RETURNING id`, question.ID, ana); err != nil {
		t.Fatal(err)
	}
	if files, err := m.GetFiles(ana); err != nil || len(files) != 1 || files[0].ModelID.Int != question.ID {
		t.Fatalf("files = %+v, %v", files, err)
	}
	if files, err := m.GetFiles(ana, answer.ID); err != nil || len(files) != 0 {
		t.Fatalf("files of the answer = %+v, %v", files, err)
	}
	if files, err := m.GetFiles(bruno); err != nil || len(files) != 0 {
		t.Fatalf("files of Bruno = %+v, %v", files, err)
	}

	removed, err := m.Clear(ana, true)
	if err != nil || len(removed) != 2 {
		t.Fatalf("cleared %v, %v", removed, err)
	}
	if texts, _ := list(ana, Page{}); strings.Join(texts, "|") != "Achei." {
		t.Fatalf("after clearing = %v", texts)
	}
	if texts, _ := list(bruno, Page{}); len(texts) != 2 {
		t.Fatalf("clearing Ana's conversation changed Bruno's: %v", texts)
	}
	pending := insert(ana, models.RoleAssistant, models.StatusRunning, "", "")
	if removed, err := m.Clear(ana, false); err != nil || len(removed) != 2 {
		t.Fatalf("cleared all %v, %v", removed, err)
	}
	if err := m.UpdateAnswer(&pending); err == nil {
		t.Fatal("a deleted answer went on")
	}

	// A question deleted before its turn takes the answer it waits for, and no other.
	first := insert(ana, models.RoleUser, models.StatusDone, "Primeira", "")
	working := insert(ana, models.RoleAssistant, models.StatusRunning, "", "")
	second := insert(ana, models.RoleUser, models.StatusDone, "Segunda", "")
	waiting := insert(ana, models.RoleAssistant, models.StatusQueued, "", "")
	third := insert(ana, models.RoleUser, models.StatusDone, "Terceira", "")
	last := insert(ana, models.RoleAssistant, models.StatusQueued, "", "")
	insert(bruno, models.RoleAssistant, models.StatusQueued, "", "")
	removed, err = m.Delete(ana, []string{second.UUID})
	slices.Sort(removed)
	if err != nil || !slices.Equal(removed, []int{second.ID, waiting.ID}) {
		t.Fatalf("deleted %v (%v), want %d and %d", removed, err, second.ID, waiting.ID)
	}
	if removed, err := m.Delete(ana, []string{first.UUID}); err != nil || !slices.Equal(removed, []int{first.ID}) {
		t.Fatalf("deleted %v (%v): the answer being written stays", removed, err)
	}
	if next, ok, err := m.NextQueued(ana); err != nil || !ok || next.ID != last.ID {
		t.Fatalf("next queued = %+v, %t, %v", next, ok, err)
	}
	if left, _, err := m.GetMessages(ana, Page{}); err != nil || len(left) != 3 || left[0].ID != working.ID || left[1].ID != third.ID {
		t.Fatalf("left = %+v, %v", left, err)
	}
	if _, ok, err := m.NextQueued(bruno); !ok || err != nil {
		t.Fatalf("Bruno's answer went with Ana's question: %t, %v", ok, err)
	}
}
