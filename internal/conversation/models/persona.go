package models

import (
	"strings"
	"time"

	"github.com/volatiletech/null/v9"
)

const (
	PersonaAssigned   = "assigned"
	PersonaUnassigned = "unassigned"
)

// personaPhotos are the avatars of the personas that have a picture. The faces are computer generated, of people who do not exist.
var personaPhotos = map[string]string{
	"Leandro":  "/static/public/avatars/leandro.jpg",
	"Priscila": "/static/public/avatars/priscila.jpg",
}

// AssistantAvatar returns the picture an AI assistant borrows from a persona while it has no photo of its own.
// Migration v2.10.0-rc.14 follows the same rule.
func AssistantAvatar(userID int) string {
	if userID%2 == 1 {
		return personaPhotos["Priscila"]
	}
	return personaPhotos["Leandro"]
}

// Persona is a made-up teammate that live chat customers see in place of the real one. LastName is the area they work in.
type Persona struct {
	ID        int    `db:"id"`
	FirstName string `db:"first_name"`
	LastName  string `db:"last_name"`
}

func (p Persona) FullName() string {
	return strings.TrimSpace(p.FirstName + " " + p.LastName)
}

// AvatarURL returns the picture of the persona, null when it only has letters.
func (p Persona) AvatarURL() null.String {
	photo, ok := personaPhotos[p.FirstName]
	return null.NewString(photo, ok)
}

// AvatarText returns the first two letters of the name, shown as the avatar without a picture.
func (p Persona) AvatarText() string {
	letters := []rune(p.FirstName)
	return strings.ToUpper(string(letters[:min(2, len(letters))]))
}

// ConversationPersona is who the customer of a conversation talks to. First is set when a returning customer
// was given someone else before going back, at TransferredAt, to the persona they already knew.
type ConversationPersona struct {
	ConversationUUID string    `db:"conversation_uuid"`
	Persona          Persona   `db:"persona"`
	First            Persona   `db:"first"`
	AssignedAt       time.Time `db:"assigned_at"`
	TransferredAt    null.Time `db:"transferred_at"`
}

// TransferPending reports whether the customer still sees the first persona.
func (c ConversationPersona) TransferPending(now time.Time) bool {
	return c.First.ID > 0 && c.TransferredAt.Valid && now.Before(c.TransferredAt.Time)
}

// Current returns the persona assigned at the given time.
func (c ConversationPersona) Current(now time.Time) Persona {
	if c.TransferPending(now) {
		return c.First
	}
	return c.Persona
}

// Assignments returns the assignment lines the customer sees in the chat up to the given time, oldest first.
func (c ConversationPersona) Assignments(now time.Time) []ChatAssignment {
	if c.First.ID == 0 || !c.TransferredAt.Valid {
		return []ChatAssignment{{Type: PersonaAssigned, Name: c.Persona.FullName(), CreatedAt: c.AssignedAt}}
	}
	out := []ChatAssignment{{Type: PersonaAssigned, Name: c.First.FullName(), CreatedAt: c.AssignedAt}}
	if c.TransferPending(now) {
		return out
	}
	return append(out,
		ChatAssignment{Type: PersonaUnassigned, Name: c.First.FullName(), CreatedAt: c.TransferredAt.Time},
		ChatAssignment{Type: PersonaAssigned, Name: c.Persona.FullName(), CreatedAt: c.TransferredAt.Time},
	)
}

// ChatAssignment is an assignment line in the customer's chat.
type ChatAssignment struct {
	Type      string    `json:"type"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

// SetPersona replaces everything that identifies the real author.
func (a *MessageAuthor) SetPersona(p Persona) {
	a.ID = p.ID
	a.FirstName = p.FirstName
	a.LastName = p.LastName
	a.Email = null.String{}
	a.AvatarURL = p.AvatarURL()
	a.AvatarText = p.AvatarText()
}

// PersonaCandidate is a conversation about to get a persona. EngagedAt is when a teammate first took part in it.
type PersonaCandidate struct {
	ID        int       `db:"id"`
	UUID      string    `db:"uuid"`
	ContactID int       `db:"contact_id"`
	InboxID   int       `db:"inbox_id"`
	EngagedAt time.Time `db:"engaged_at"`
}
