package filetext

import (
	"archive/zip"
	"bytes"
	"errors"
	"testing"
)

func pack(t *testing.T, parts map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for name, content := range parts {
		f, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestExtract(t *testing.T) {
	docx := pack(t, map[string]string{
		"word/document.xml": `<w:document xmlns:w="w"><w:body>
			<w:p><w:r><w:t>Contrato de </w:t></w:r><w:r><w:t>honorários</w:t></w:r></w:p>
			<w:p><w:r><w:t>Valor:</w:t><w:tab/><w:t>R$ 100</w:t><w:br/><w:t>à vista</w:t></w:r></w:p>
		</w:body></w:document>`,
		"word/styles.xml": `<w:styles xmlns:w="w"><w:t>estilo</w:t></w:styles>`,
	})
	xlsx := pack(t, map[string]string{
		"xl/sharedStrings.xml":       `<sst><si><t>Nome</t></si><si><r><t>Jo</t></r><r><t>sé</t></r></si></sst>`,
		"xl/workbook.xml":            `<workbook xmlns:r="r"><sheets><sheet name="Clientes" sheetId="1" r:id="rId2"/><sheet name="Vazia" sheetId="2" r:id="rId3"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId2" Target="worksheets/sheet7.xml"/><Relationship Id="rId3" Target="/xl/worksheets/sheet8.xml"/></Relationships>`,
		"xl/worksheets/sheet7.xml": `<worksheet><sheetData>
			<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Valor</t></is></c></row>
			<row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>12.5</v></c></row>
		</sheetData></worksheet>`,
		"xl/worksheets/sheet8.xml": `<worksheet><sheetData/></worksheet>`,
	})
	pptx := pack(t, map[string]string{
		"ppt/slides/slide10.xml": `<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:t>Dez</a:t></a:p></p:sld>`,
		"ppt/slides/slide2.xml":  `<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:t>Dois</a:t></a:p></p:sld>`,
	})
	for name, tc := range map[string]struct {
		file, contentType string
		blob              []byte
		want              string
	}{
		"word":          {"contrato.docx", "", docx, "Contrato de honorários\nValor:\tR$ 100\nà vista"},
		"word by type":  {"contrato", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx, "Contrato de honorários\nValor:\tR$ 100\nà vista"},
		"spreadsheet":   {"clientes.XLSX", "", xlsx, "## Clientes\nNome\t\tValor\nJosé\t\t12.5\n\n## Vazia"},
		"slides":        {"aula.pptx", "", pptx, "Dois\n\nDez"},
		"plain text":    {"nota.txt", "text/plain", []byte("\xef\xbb\xbfOlá\n"), "Olá"},
		"windows text":  {"nota.csv", "text/csv", []byte("a\xe7\xe3o;1"), "ação;1"},
		"text by type":  {"nota", "text/plain; charset=utf-8", []byte("oi"), "oi"},
		"html to words": {"pagina.html", "text/html", []byte("<p>Olá <b>mundo</b>.</p>"), "Olá *mundo*."},
	} {
		got, err := Extract(tc.file, tc.contentType, tc.blob)
		if err != nil || got != tc.want {
			t.Errorf("%s = %q, %v, want %q", name, got, err, tc.want)
		}
	}
	if _, err := Extract("foto.jpg", "image/jpeg", nil); !errors.Is(err, ErrUnsupported) || Supported("foto.jpg", "image/jpeg") {
		t.Errorf("a picture gave %v", err)
	}
	if _, err := Extract("quebrado.docx", "", []byte("nada")); err == nil {
		t.Error("a broken document gave no error")
	}
}
