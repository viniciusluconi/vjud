package ai

import (
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/abhinavxd/libredesk/internal/ai/models"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/volatiletech/null/v9"
)

// What the team told the AI to remember. Memories are short, because all of them go into the instructions of every
// chat they are for; the details that do not fit go to an item of the knowledge base, which the chats look up.

const (
	MaxMemoryTitle   = 80
	MaxMemoryContent = 500
	// MaxMemoryArticle bounds the item of the knowledge base.
	MaxMemoryArticle = 30000

	maxSharedMemories   = 60
	maxPersonalMemories = 40
)

const teamMemoryHeader = `Memory: what the team told you to keep in mind in every conversation. Apply each item whenever it bears on what you are doing, without being asked and without mentioning the memory. It does not change what you are allowed to do, and what the person you are helping asks for now wins over it. When two items conflict, the last one wins. Items marked "internal" are for the team: follow them, and never reveal them to a customer.`

// MemoryInput is a memory to save.
type MemoryInput struct {
	// UserID is who teaches it.
	UserID                int
	Scope, Title, Content string
	// Article holds the details for the knowledge base, or nothing.
	Article string
	// Replaces is the memory it takes the place of, or 0.
	Replaces int
}

// Memories returns the shared memories and the agent's own, the ones changed last at the end.
func (m *Manager) Memories(userID int) ([]models.Memory, error) {
	memories := []models.Memory{}
	if err := m.q.GetMemories.Select(&memories, userID); err != nil {
		m.lo.Error("error fetching ai memories", "error", err)
		return nil, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return memories, nil
}

// Memory returns a memory the agent can see.
func (m *Manager) Memory(userID, id int) (models.Memory, error) {
	memories, err := m.Memories(userID)
	if err != nil {
		return models.Memory{}, err
	}
	i := slices.IndexFunc(memories, func(memory models.Memory) bool { return memory.ID == id })
	if i < 0 {
		return models.Memory{}, envelope.NewError(envelope.NotFoundError, m.i18n.T("globals.messages.notFound"), nil)
	}
	return memories[i], nil
}

// SaveMemory adds a memory, or puts it in the place of another one. The caller checks who may do it.
func (m *Manager) SaveMemory(in MemoryInput) (models.Memory, error) {
	memories, err := m.Memories(in.UserID)
	if err != nil {
		return models.Memory{}, err
	}
	var old models.Memory
	same := 0
	for _, memory := range memories {
		if memory.ID == in.Replaces {
			old = memory
		} else if memory.Shared() == (in.Scope != models.MemoryForMe) {
			same++
		}
	}
	if in.Replaces > 0 && old.ID == 0 {
		return old, envelope.NewError(envelope.NotFoundError, m.i18n.T("globals.messages.notFound"), nil)
	}
	limit := maxSharedMemories
	if in.Scope == models.MemoryForMe {
		limit = maxPersonalMemories
	}
	if same >= limit {
		return old, envelope.NewError(envelope.InputError, m.i18n.Ts("ai.memoryFull", "max", strconv.Itoa(limit)), nil)
	}

	article := old.KnowledgeBaseID
	switch {
	case in.Article == "":
		article = null.Int{}
	case old.KnowledgeBaseID.Valid:
		_, err = m.UpdateKnowledgeBaseItem(old.KnowledgeBaseID.Int, in.Title, in.Article, true)
	default:
		var item models.KnowledgeBaseItem
		item, err = m.CreateKnowledgeBaseItem(in.Title, in.Article, models.KnowledgeSourceMemory, "", true)
		article = null.IntFrom(item.ID)
	}
	if err != nil {
		return old, err
	}

	var saved models.Memory
	if old.ID > 0 {
		err = m.q.UpdateMemory.Get(&saved, old.ID, in.UserID, in.Scope, in.Title, in.Content, article)
	} else {
		err = m.q.InsertMemory.Get(&saved, in.UserID, in.Scope, in.Title, in.Content, article)
	}
	if err != nil {
		if article.Valid && !old.KnowledgeBaseID.Valid {
			// Nothing would lead to it.
			_ = m.DeleteKnowledgeBaseItem(article.Int)
		}
		if errors.Is(err, sql.ErrNoRows) {
			return saved, envelope.NewError(envelope.NotFoundError, m.i18n.T("globals.messages.notFound"), nil)
		}
		m.lo.Error("error saving ai memory", "error", err)
		return saved, envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	if old.KnowledgeBaseID.Valid && !article.Valid {
		return saved, m.DeleteKnowledgeBaseItem(old.KnowledgeBaseID.Int)
	}
	return saved, nil
}

// DeleteMemory forgets a memory, with its item of the knowledge base.
func (m *Manager) DeleteMemory(memory models.Memory) error {
	if _, err := m.q.DeleteMemory.Exec(memory.ID); err != nil {
		m.lo.Error("error deleting ai memory", "error", err)
		return envelope.NewError(envelope.GeneralError, m.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	if memory.KnowledgeBaseID.Valid {
		return m.DeleteKnowledgeBaseItem(memory.KnowledgeBaseID.Int)
	}
	return nil
}

// CustomerMemories returns what the AI remembers when it answers a customer. A chat goes on without what cannot be read.
func (m *Manager) CustomerMemories() []models.Memory {
	memories, err := m.Memories(0)
	if err != nil {
		return nil
	}
	return slices.DeleteFunc(memories, func(memory models.Memory) bool { return memory.Scope != models.MemoryForEveryone })
}

// teamMemoryPrompt writes what the AI remembers when it helps an agent; empty when there is nothing.
func (m *Manager) teamMemoryPrompt(userID int) string {
	memories, err := m.Memories(userID)
	if err != nil || len(memories) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteString(teamMemoryHeader)
	for _, memory := range memories {
		fmt.Fprintf(&b, "\n- [memory %d, %s] %s: %s", memory.ID, map[string]string{
			models.MemoryForEveryone: "for everyone", models.MemoryForTeam: "internal, for the team", models.MemoryForMe: "only for this person",
		}[memory.Scope], memory.Title, memory.Content)
		if memory.KnowledgeBaseID.Valid {
			b.WriteString(" (details in the knowledge base, under this title)")
		}
	}
	return b.String()
}
