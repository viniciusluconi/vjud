package dbutil

import (
	"database/sql"
	"errors"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/knadh/go-i18n"
	"github.com/lib/pq"
)

// IsForeignKeyError checks if the given error is a PostgreSQL foreign key violation (error code 23503)
func IsForeignKeyError(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code == "23503"
}

// IsUniqueViolationError checks if the given error is a PostgreSQL unique violation (error code 23505)
func IsUniqueViolationError(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code == "23505"
}

// IsTableNotExistError checks if the given error is a PostgreSQL table does not exist error (error code 42P01)
func IsTableNotExistError(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code == "42P01"
}

// IsInvalidValueError checks if PostgreSQL refused a value it was given (error class 22), such as a malformed UUID or
// letters where a number goes.
func IsInvalidValueError(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr.Code.Class() == "22"
}

// WriteError answers a change the database did not take: that the item is gone, that a value in it is wrong, that
// another item is already so, or that something else failed, whose details are for the log.
func WriteError(i18n *i18n.I18n, err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return envelope.NewError(envelope.NotFoundError, i18n.T("globals.messages.notFound"), nil)
	}
	var pqErr *pq.Error
	if errors.As(err, &pqErr) {
		switch pqErr.Code {
		case "23502", "23503", "23514": // Missing, naming what does not exist, or against a rule of the column.
			return envelope.NewError(envelope.InputError, i18n.T("globals.messages.invalidValue"), nil)
		case "23505":
			return envelope.NewError(envelope.ConflictError, i18n.T("globals.messages.duplicateValue"), nil)
		}
	}
	if IsInvalidValueError(err) {
		return envelope.NewError(envelope.InputError, i18n.T("globals.messages.invalidValue"), nil)
	}
	return envelope.NewError(envelope.GeneralError, i18n.T("globals.messages.somethingWentWrong"), nil)
}

// PageOffset returns the row offset for a 1-based page, 0 when pageSize is 0 (fetch all).
func PageOffset(page, pageSize int) int {
	if pageSize <= 0 || page < 1 {
		return 0
	}
	return (page - 1) * pageSize
}
