// Package tag handles the management of tags.
package tag

import (
	"embed"
	"regexp"
	"slices"

	"github.com/abhinavxd/libredesk/internal/dbutil"
	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/tag/models"
	"github.com/jmoiron/sqlx"
	"github.com/knadh/go-i18n"
	"github.com/lib/pq"
	"github.com/volatiletech/null/v9"
	"github.com/zerodha/logf"
)

var (
	//go:embed queries.sql
	efs embed.FS
)

// Icons are the ones a tag can have, named as in Material Symbols. The panel and the phone app draw these same names.
var Icons = []string{
	"sell", "star", "favorite", "flag", "bookmark", "person", "group", "home", "work", "folder", "description", "gavel",
	"balance", "payments", "receipt-long", "handshake", "call", "mail", "chat", "calendar-month", "schedule",
	"notifications", "warning", "check-circle", "block", "lock", "key", "visibility", "thumb-up", "lightbulb", "bolt",
	"directions-car", "medical-services", "school", "location-on", "pets",
}

var colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

type Manager struct {
	q    queries
	lo   *logf.Logger
	i18n *i18n.I18n
}

// Opts contains options for initializing the Manager.
type Opts struct {
	DB   *sqlx.DB
	Lo   *logf.Logger
	I18n *i18n.I18n
}

// queries contains prepared SQL queries.
type queries struct {
	GetAllTags   *sqlx.Stmt `query:"get-all-tags"`
	GetTagsByIDs *sqlx.Stmt `query:"get-tags-by-ids"`
	InsertTag    *sqlx.Stmt `query:"insert-tag"`
	DeleteTag    *sqlx.Stmt `query:"delete-tag"`
	UpdateTag    *sqlx.Stmt `query:"update-tag"`
}

// New creates and returns a new instance of the Manager.
func New(opts Opts) (*Manager, error) {
	var q queries

	if err := dbutil.ScanSQLFile("queries.sql", &q, opts.DB, efs); err != nil {
		return nil, err
	}

	return &Manager{
		q:    q,
		lo:   opts.Lo,
		i18n: opts.I18n,
	}, nil
}

// GetAll retrieves tags matching query, all of them when pageSize is 0.
func (t *Manager) GetAll(query string, page, pageSize int) ([]models.Tag, error) {
	var tags = make([]models.Tag, 0)
	if err := t.q.GetAllTags.Select(&tags, query, pageSize, dbutil.PageOffset(page, pageSize), dbutil.ContainsPattern(query)); err != nil {
		t.lo.Error("error fetching tags", "error", err)
		return nil, envelope.NewError(envelope.GeneralError, t.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return tags, nil
}

// GetByIDs retrieves the tags with the given IDs.
func (t *Manager) GetByIDs(ids []int) ([]models.Tag, error) {
	var tags = make([]models.Tag, 0)
	if err := t.q.GetTagsByIDs.Select(&tags, pq.Array(ids)); err != nil {
		t.lo.Error("error fetching tags by ids", "error", err)
		return nil, envelope.NewError(envelope.GeneralError, t.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return tags, nil
}

// Create creates a new tag. An empty color or icon leaves it with the app's own.
func (t *Manager) Create(name, color, icon string) (models.Tag, error) {
	var tag models.Tag
	if err := t.validateLook(color, icon); err != nil {
		return tag, err
	}
	if err := t.q.InsertTag.Get(&tag, name, color, icon); err != nil {
		if dbutil.IsUniqueViolationError(err) {
			return tag, envelope.NewError(envelope.ConflictError, t.i18n.T("errors.alreadyExistsTag"), nil)
		}
		t.lo.Error("error inserting tag", "error", err)
		return tag, dbutil.WriteError(t.i18n, err)
	}
	return tag, nil
}

// Delete deletes a tag by ID.
func (t *Manager) Delete(id int) error {
	if _, err := t.q.DeleteTag.Exec(id); err != nil {
		t.lo.Error("error deleting tag", "error", err)
		return envelope.NewError(envelope.GeneralError, t.i18n.T("globals.messages.somethingWentWrong"), nil)
	}
	return nil
}

// Update updates a tag by id. A nil color or icon keeps the one it has.
func (t *Manager) Update(id int, name string, color, icon *string) (models.Tag, error) {
	var tag models.Tag
	if err := t.validateLook(null.StringFromPtr(color).String, null.StringFromPtr(icon).String); err != nil {
		return tag, err
	}
	if err := t.q.UpdateTag.Get(&tag, id, name, color, icon); err != nil {
		if dbutil.IsUniqueViolationError(err) {
			return tag, envelope.NewError(envelope.ConflictError, t.i18n.T("errors.alreadyExistsTag"), nil)
		}
		t.lo.Error("error updating tag", "error", err)
		return tag, dbutil.WriteError(t.i18n, err)
	}
	return tag, nil
}

// validateLook refuses a color that is not #rrggbb and an icon that no screen draws.
func (t *Manager) validateLook(color, icon string) error {
	if color != "" && !colorRe.MatchString(color) {
		return envelope.NewError(envelope.InputError, t.i18n.T("validation.invalidColor"), nil)
	}
	if icon != "" && !slices.Contains(Icons, icon) {
		return envelope.NewError(envelope.InputError, t.i18n.Ts("validation.invalidFields", "name", "`icon`"), nil)
	}
	return nil
}
