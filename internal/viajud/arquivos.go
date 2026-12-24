package viajud

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/abhinavxd/libredesk/internal/stringutil"
)

// The data directory is shared with the robot (robo/app/config.py).
const (
	dirWork     = "trabalho"
	dirOutput   = "saida"
	packageText = "pacote.md"
	packageJSON = "pacote.json"
	packageDocs = "documentos"
)

// errNotText marks a document whose .txt holds the bytes of a video, a photo or another binary file.
var errNotText = errors.New("document is not text")

var (
	forbiddenNameRe = regexp.MustCompile(`[\\/:*?"<>|\r\n\t]+`)
	alreadyPacked   = []string{".pdf", ".zip", ".docx", ".xlsx", ".png", ".jpg", ".jpeg"}
)

func marshalText(v any) (string, error) {
	b, err := json.Marshal(v)
	return string(b), err
}

func cleanName(s string) string {
	s = strings.Trim(forbiddenNameRe.ReplaceAllString(s, " "), " .")
	return firstOf(strings.TrimSpace(clip(squeeze(s), 150)), "Documento")
}

// mkdirShared creates dir and its parents for the app and the robot. The app may run as root while the
// robot, which runs the browser, does not: each new directory goes to the owner of the one above it.
func mkdirShared(dir string) error {
	if _, err := os.Stat(dir); err == nil {
		return nil
	}
	parent := filepath.Dir(dir)
	if parent != dir {
		if err := mkdirShared(parent); err != nil {
			return err
		}
	}
	if err := os.Mkdir(dir, 0o755); err != nil && !os.IsExist(err) {
		return err
	}
	return ownLike(dir, parent)
}

// OpenedFile is a file ready to be served.
type OpenedFile struct {
	Path        string
	Name        string
	ContentType string
}

// outputFile resolves a path recorded in a case, refusing anything outside the output directory.
func (m *Manager) outputFile(rel string) (OpenedFile, error) {
	return openWithin(filepath.Join(m.dataDir, dirOutput), rel)
}

// GetFile returns a generated file by its path in the output directory.
func (m *Manager) GetFile(rel string) (OpenedFile, error) { return m.outputFile(rel) }

func openWithin(root, rel string) (OpenedFile, error) {
	missing := notFoundError("Arquivo não encontrado.")
	if rel == "" || !filepath.IsLocal(filepath.FromSlash(rel)) {
		return OpenedFile{}, missing
	}
	real, err := filepath.EvalSymlinks(filepath.Join(root, filepath.FromSlash(rel)))
	if err != nil {
		return OpenedFile{}, missing
	}
	base, err := filepath.EvalSymlinks(root)
	if err != nil || !strings.HasPrefix(real, base+string(filepath.Separator)) {
		return OpenedFile{}, missing
	}
	st, err := os.Stat(real)
	if err != nil || !st.Mode().IsRegular() {
		return OpenedFile{}, missing
	}
	return OpenedFile{Path: real, Name: filepath.Base(real), ContentType: contentType(real)}, nil
}

func contentType(name string) string {
	switch ext := strings.ToLower(filepath.Ext(name)); ext {
	case ".pdf":
		return "application/pdf"
	case ".md", ".txt":
		return "text/plain; charset=utf-8"
	case ".docx":
		return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	default:
		return firstOf(mime.TypeByExtension(ext), "application/octet-stream")
	}
}

// GetDocument returns a document of the case files, only if the case's own package lists it.
func (m *Manager) GetDocument(id int64, name string) (OpenedFile, error) {
	c, err := m.loadCase(id)
	if err != nil {
		return OpenedFile{}, err
	}
	listed := slices.ContainsFunc(m.readPackage(c.Folder).objects("documentos"), func(d object) bool {
		return name != "" && name == firstOf(d.str("arquivo"), d.str("txt"))
	})
	if ext := filepath.Ext(name); !listed || (ext != ".pdf" && ext != ".txt") {
		return OpenedFile{}, notFoundError("Documento coletado não encontrado.")
	}
	return openWithin(filepath.Join(m.workFolder(c.Folder), packageDocs), name)
}

// Zip packs the current files of the cases into a temporary file that the caller must remove.
func (m *Manager) Zip(ids []int64, onlyPDF bool) (string, string, error) {
	f, err := os.CreateTemp("", "viajud-*.zip")
	if err != nil {
		return "", "", m.dbError("creating viajud zip", err)
	}
	fail := func(err error) (string, string, error) {
		f.Close()
		os.Remove(f.Name())
		return "", "", err
	}
	w := zip.NewWriter(f)
	used := map[string]int{}
	n := 0
	for _, id := range ids {
		c, err := m.loadCase(id)
		if err != nil {
			continue
		}
		for _, file := range parseFiles(c.FilesJSON) {
			if onlyPDF && !strings.EqualFold(filepath.Ext(file.Name), ".pdf") {
				continue
			}
			src, err := m.outputFile(file.Path)
			if err != nil {
				continue
			}
			if err := addToZip(w, src.Path, uniqueIn(used, file.Name)); err != nil {
				return fail(m.dbError("writing viajud zip", err))
			}
			n++
		}
	}
	if n == 0 {
		return fail(inputError("Nenhum arquivo gerado nos processos selecionados."))
	}
	if err := w.Close(); err != nil {
		return fail(m.dbError("writing viajud zip", err))
	}
	if err := f.Close(); err != nil {
		return fail(m.dbError("writing viajud zip", err))
	}
	return f.Name(), "Peças Viajud " + officeNow().Format("02-01-2006") + ".zip", nil
}

func uniqueIn(used map[string]int, name string) string {
	used[name]++
	if used[name] == 1 {
		return name
	}
	ext := filepath.Ext(name)
	return strings.TrimSuffix(name, ext) + " (" + strconv.Itoa(used[name]) + ")" + ext
}

func addToZip(w *zip.Writer, src, name string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	h := &zip.FileHeader{Name: name, Method: zip.Deflate, Modified: time.Now()}
	if slices.Contains(alreadyPacked, strings.ToLower(filepath.Ext(name))) {
		h.Method = zip.Store
	}
	out, err := w.CreateHeader(h)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	return err
}

// writeOutput saves a text file in the day's folder without overwriting another one.
func (m *Manager) writeOutput(folder, name, ext, text string) (File, error) {
	rel := filepath.Join(officeNow().Format("2006-01-02"), folder)
	dir := filepath.Join(m.dataDir, dirOutput, rel)
	if err := mkdirShared(dir); err != nil {
		return File{}, err
	}
	base := cleanName(name)
	for n := 1; ; n++ {
		full := base + ext
		if n > 1 {
			full = base + " (" + strconv.Itoa(n) + ")" + ext
		}
		f, err := os.OpenFile(filepath.Join(dir, full), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if os.IsExist(err) {
			continue
		}
		if err != nil {
			return File{}, err
		}
		_, werr := f.WriteString(text)
		if err := f.Close(); werr == nil {
			werr = err
		}
		return File{Name: full, Path: filepath.ToSlash(filepath.Join(rel, full))}, werr
	}
}

// readDocumentText reads the text of a collected document, without the bytes Postgres refuses.
// Packages collected before the robot checked for it keep videos under a .txt name.
func readDocumentText(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	head := make([]byte, 512)
	n, err := io.ReadFull(f, head)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return "", err
	}
	// Text with a stray control character is reported as octet-stream, and is still text.
	if kind := http.DetectContentType(head[:n]); !strings.HasPrefix(kind, "text/") && kind != "application/octet-stream" {
		return "", errNotText
	}
	rest, err := io.ReadAll(f)
	if err != nil {
		return "", err
	}
	return stringutil.SanitizeUTF8(string(head[:n]) + string(rest)), nil
}
