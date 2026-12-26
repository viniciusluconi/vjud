package dbutil

import (
	"database/sql"
	"errors"
	"fmt"
	"testing"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/knadh/go-i18n"
	"github.com/lib/pq"
)

func TestWriteError(t *testing.T) {
	texts, err := i18n.New([]byte(`{"_.code":"en","_.name":"English","globals.messages.notFound":"gone",
		"globals.messages.invalidValue":"wrong","globals.messages.duplicateValue":"taken","globals.messages.somethingWentWrong":"failed"}`))
	if err != nil {
		t.Fatal(err)
	}
	for name, tc := range map[string]struct {
		err    error
		status int
		text   string
	}{
		"gone":              {fmt.Errorf("toggling: %w", sql.ErrNoRows), 404, "gone"},
		"too long":          {&pq.Error{Code: "23514"}, 400, "wrong"},
		"not in the list":   {&pq.Error{Code: "22P02"}, 400, "wrong"},
		"missing":           {&pq.Error{Code: "23502"}, 400, "wrong"},
		"names what is not": {&pq.Error{Code: "23503"}, 400, "wrong"},
		"a name in use":     {&pq.Error{Code: "23505"}, 409, "taken"},
		"the database":      {&pq.Error{Code: "57P01"}, 500, "failed"},
		"the network":       {errors.New("connection refused"), 500, "failed"},
	} {
		var got envelope.Error
		if !errors.As(WriteError(texts, tc.err), &got) || got.Code != tc.status || got.Message != tc.text {
			t.Errorf("%s: got %+v", name, got)
		}
	}
}
