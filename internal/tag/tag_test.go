package tag

import (
	"errors"
	"os"
	"regexp"
	"slices"
	"testing"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/testutil"
	"github.com/zerodha/logf"
)

func newTestManager(t *testing.T) *Manager {
	t.Helper()
	db := testutil.NewDB(t, "tag")
	lo := logf.New(logf.Opts{})
	mgr, err := New(Opts{DB: db, Lo: &lo, I18n: testutil.NewI18n(t)})
	if err != nil {
		t.Fatalf("creating tag manager: %v", err)
	}
	return mgr
}

func TestSearchLiteralPunctuation(t *testing.T) {
	names := []string{"support_ops", "supportXops", "rate%plan", "rateXplan", `path\team`, "pathteam", `trailing\`}
	mgr := newTestManager(t)
	for _, name := range names {
		if _, err := mgr.Create(name, "", ""); err != nil {
			t.Fatal(err)
		}
	}
	for _, term := range []string{"support_ops", "rate%plan", `path\team`, `trailing\`} {
		t.Run(term, func(t *testing.T) {
			results, err := mgr.GetAll(term, 1, 30)
			if err != nil {
				t.Fatal(err)
			}
			if len(results) != 1 || results[0].Name != term {
				t.Fatalf("search %q returned %+v, want only the literal name", term, results)
			}
		})
	}
}

func TestGetAllPagination(t *testing.T) {
	mgr := newTestManager(t)
	for _, name := range []string{"alpha", "bravo", "charlie", "delta", "echo"} {
		if _, err := mgr.Create(name, "", ""); err != nil {
			t.Fatalf("creating tag %q: %v", name, err)
		}
	}

	all, err := mgr.GetAll("", 0, 0)
	if err != nil {
		t.Fatalf("GetAll without paging: %v", err)
	}
	if len(all) != 5 {
		t.Fatalf("got %d tags, want all 5", len(all))
	}

	pageTwo, err := mgr.GetAll("", 2, 2)
	if err != nil {
		t.Fatalf("GetAll page 2: %v", err)
	}
	if len(pageTwo) != 2 || pageTwo[0].Name != "charlie" || pageTwo[1].Name != "delta" {
		t.Fatalf("page 2 of size 2 = %+v, want charlie and delta", pageTwo)
	}

	lastPage, err := mgr.GetAll("", 3, 2)
	if err != nil {
		t.Fatalf("GetAll page 3: %v", err)
	}
	if len(lastPage) != 1 || lastPage[0].Name != "echo" {
		t.Fatalf("page 3 of size 2 = %+v, want just echo", lastPage)
	}
}

func TestGetAllSearch(t *testing.T) {
	mgr := newTestManager(t)
	for _, name := range []string{"billing", "refund", "billing-dispute"} {
		if _, err := mgr.Create(name, "", ""); err != nil {
			t.Fatalf("creating tag %q: %v", name, err)
		}
	}

	matches, err := mgr.GetAll("bill", 1, 30)
	if err != nil {
		t.Fatalf("GetAll with query: %v", err)
	}
	if len(matches) != 2 || matches[0].Name != "billing" || matches[1].Name != "billing-dispute" {
		t.Fatalf("query \"bill\" = %+v, want billing and billing-dispute", matches)
	}

	none, err := mgr.GetAll("nothing-matches-this", 1, 30)
	if err != nil {
		t.Fatalf("GetAll with unmatched query: %v", err)
	}
	if len(none) != 0 {
		t.Fatalf("unmatched query returned %d tags, want none", len(none))
	}
}

func TestGetByIDs(t *testing.T) {
	mgr := newTestManager(t)
	var ids []int
	for _, name := range []string{"alpha", "bravo", "charlie"} {
		tag, err := mgr.Create(name, "", "")
		if err != nil {
			t.Fatalf("creating tag %q: %v", name, err)
		}
		ids = append(ids, tag.ID)
	}

	got, err := mgr.GetByIDs([]int{ids[2], ids[0]})
	if err != nil {
		t.Fatalf("GetByIDs: %v", err)
	}
	if len(got) != 2 || got[0].Name != "alpha" || got[1].Name != "charlie" {
		t.Fatalf("GetByIDs = %+v, want alpha and charlie", got)
	}

	empty, err := mgr.GetByIDs([]int{})
	if err != nil {
		t.Fatalf("GetByIDs with no ids: %v", err)
	}
	if len(empty) != 0 {
		t.Fatalf("GetByIDs with no ids returned %d tags, want none", len(empty))
	}
}

func TestRenameRefusals(t *testing.T) {
	mgr := newTestManager(t)
	taken, err := mgr.Create("taken", "", "")
	if err != nil {
		t.Fatal(err)
	}
	other, err := mgr.Create("other", "", "")
	if err != nil {
		t.Fatal(err)
	}
	for name, tc := range map[string]struct {
		id   int
		want string
	}{
		"another tag's name": {other.ID, envelope.ConflictError},
		"tag that is gone":   {99999999, envelope.NotFoundError},
	} {
		var got envelope.Error
		if _, err := mgr.Update(tc.id, taken.Name, nil, nil); tc.id == other.ID && (!errors.As(err, &got) || got.ErrorType != tc.want) {
			t.Errorf("%s: got %v", name, err)
		}
		if _, err := mgr.Update(tc.id, "free", nil, nil); tc.id != other.ID && (!errors.As(err, &got) || got.ErrorType != tc.want) {
			t.Errorf("%s: got %v", name, err)
		}
	}
}

func TestColorAndIcon(t *testing.T) {
	mgr := newTestManager(t)
	made, err := mgr.Create("urgent", "#FF8800", "gavel")
	if err != nil || made.Color != "#FF8800" || made.Icon != "gavel" {
		t.Fatalf("Create = %+v, %v", made, err)
	}

	renamed, err := mgr.Update(made.ID, "very urgent", nil, nil)
	if err != nil || renamed.Name != "very urgent" || renamed.Color != "#FF8800" || renamed.Icon != "gavel" {
		t.Fatalf("a rename took the color or the icon: %+v, %v", renamed, err)
	}

	none, star := "", "star"
	if _, err := mgr.Update(made.ID, "urgent", &none, &star); err != nil {
		t.Fatal(err)
	}
	if got, err := mgr.GetByIDs([]int{made.ID}); err != nil || got[0].Color != "" || got[0].Icon != "star" {
		t.Fatalf("GetByIDs = %+v, %v", got, err)
	}

	for _, look := range [][2]string{{"red", ""}, {"#fff", ""}, {"#12345g", ""}, {"", "no-such-icon"}} {
		if _, err := mgr.Create("refused", look[0], look[1]); err == nil {
			t.Errorf("color %q and icon %q were accepted", look[0], look[1])
		}
	}
}

// Every icon a tag can have is drawn in the panel and in the phone app.
func TestIconsAreDrawn(t *testing.T) {
	for _, file := range []string{
		"../../frontend/apps/main/src/components/tag/tagIcons.js",
		"../../mobile/src/features/atendimento/tagLook.ts",
	} {
		source, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		var drawn []string
		for _, m := range regexp.MustCompile(`(?m)^\s+'?([a-z-]+)'?: (?:Icon|')`).FindAllSubmatch(source, -1) {
			drawn = append(drawn, string(m[1]))
		}
		if !slices.Equal(drawn, Icons) {
			t.Errorf("%s draws %v, want %v", file, drawn, Icons)
		}
	}
}
