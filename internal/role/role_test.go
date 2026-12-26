package role

import (
	"errors"
	"testing"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/role/models"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

func TestRoleRefusals(t *testing.T) {
	lo := logf.New(logf.Opts{Level: logf.FatalLevel})
	m, err := New(Opts{DB: testutil.NewDB(t, "role"), Lo: &lo, I18n: testutil.NewI18n(t)})
	if err != nil {
		t.Fatal(err)
	}
	kind := func(err error) string {
		var e envelope.Error
		errors.As(err, &e)
		return e.ErrorType
	}
	read := []string{"conversations:read"}

	if _, err := m.Create(models.Role{Name: " ", Permissions: read}); kind(err) != envelope.InputError {
		t.Errorf("without a name: got %v", err)
	}
	if _, err := m.Create(models.Role{Name: "Mixed", Permissions: append([]string{"not:a:permission"}, read...)}); kind(err) != envelope.InputError {
		t.Errorf("with an unknown permission: got %v", err)
	}
	role, err := m.Create(models.Role{Name: "Reader", Permissions: read})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m.Update(role.ID, models.Role{Name: "Agent", Permissions: read}); kind(err) != envelope.ConflictError {
		t.Errorf("another role's name: got %v", err)
	}
	// An older version may have saved a permission that is gone: the role can still be changed.
	saved, err := m.Update(role.ID, models.Role{Name: "Reader", Permissions: append([]string{"gone:permission"}, read...)})
	if err != nil || len(saved.Permissions) != 1 {
		t.Errorf("a permission that is gone: got %v, %v", saved.Permissions, err)
	}
}
