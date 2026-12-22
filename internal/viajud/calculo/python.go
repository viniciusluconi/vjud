package calculo

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// The engine was validated in Python, and its results and messages depend on how Python reads and prints values.
// This file holds those rules.

// Brasil is the office calendar: UTC-03:00 all year.
var Brasil = time.FixedZone("-03:00", -3*60*60)

// Num is a float that encodes to JSON with Python's repr (1000.0, 1e-07).
type Num float64

// MarshalJSON implements json.Marshaler.
func (n Num) MarshalJSON() ([]byte, error) {
	if math.IsNaN(float64(n)) || math.IsInf(float64(n), 0) {
		return nil, fmt.Errorf("value out of the JSON range: %v", float64(n))
	}
	return []byte(pyFloat(float64(n))), nil
}

// pyFloat is repr(float).
func pyFloat(f float64) string {
	switch {
	case math.IsNaN(f):
		return "nan"
	case math.IsInf(f, 1):
		return "inf"
	case math.IsInf(f, -1):
		return "-inf"
	}
	if a := math.Abs(f); a != 0 && (a < 1e-4 || a >= 1e16) {
		return strconv.FormatFloat(f, 'e', -1, 64)
	}
	s := strconv.FormatFloat(f, 'f', -1, 64)
	if !strings.Contains(s, ".") {
		s += ".0"
	}
	return s
}

// pySoma is sum() of floats, which since Python 3.12 carries the rounding error of each addition.
func pySoma(vs []float64) float64 {
	soma, erro := 0.0, 0.0
	for _, v := range vs {
		t := soma + v
		if math.Abs(soma) >= math.Abs(v) {
			erro += (soma - t) + v
		} else {
			erro += (v - t) + soma
		}
		soma = t
	}
	if erro != 0 && !math.IsInf(erro, 0) && !math.IsNaN(erro) {
		soma += erro
	}
	return soma
}

// arredondar is round(x, casas).
func arredondar(x float64, casas int) float64 {
	f, err := strconv.ParseFloat(strconv.FormatFloat(x, 'f', casas, 64), 64)
	if err != nil {
		return x
	}
	return f
}

// verdadeiro is Python's truth test.
func verdadeiro(v any) bool {
	switch v := v.(type) {
	case nil:
		return false
	case bool:
		return v
	case string:
		return v != ""
	case []any:
		return len(v) > 0
	case []map[string]any:
		return len(v) > 0
	case map[string]any:
		return len(v) > 0
	}
	if f, ok := numeroJSON(v); ok {
		return f != 0
	}
	return true
}

// numeroJSON returns the value of a number, whatever type the caller's decoder gave it.
func numeroJSON(v any) (float64, bool) {
	switch v := v.(type) {
	case float64:
		return v, true
	case float32:
		return float64(v), true
	case int:
		return float64(v), true
	case int32:
		return float64(v), true
	case int64:
		return float64(v), true
	case json.Number:
		// Out of range gives the infinity Python also gets. An integer -0 is plain 0.
		f, err := strconv.ParseFloat(v.String(), 64)
		if err != nil && !math.IsInf(f, 0) {
			return 0, false
		}
		if f == 0 && !strings.ContainsAny(v.String(), ".eE") {
			f = 0
		}
		return f, true
	}
	return 0, false
}

// pyTexto is str(v).
func pyTexto(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return pyRepr(v)
}

func pyRepr(v any) string {
	switch v := v.(type) {
	case nil:
		return "None"
	case bool:
		if v {
			return "True"
		}
		return "False"
	case string:
		aspas := "'"
		if strings.Contains(v, "'") && !strings.Contains(v, `"`) {
			aspas = `"`
		}
		return aspas + strings.NewReplacer(`\`, `\\`, "\n", `\n`, "\r", `\r`, "\t", `\t`).Replace(v) + aspas
	case []any:
		itens := make([]string, 0, len(v))
		for _, i := range v {
			itens = append(itens, pyRepr(i))
		}
		return "[" + strings.Join(itens, ", ") + "]"
	case map[string]any:
		chaves := make([]string, 0, len(v))
		for k := range v {
			chaves = append(chaves, k)
		}
		slices.Sort(chaves)
		itens := make([]string, 0, len(v))
		for _, k := range chaves {
			itens = append(itens, pyRepr(k)+": "+pyRepr(v[k]))
		}
		return "{" + strings.Join(itens, ", ") + "}"
	case json.Number:
		if s := v.String(); !strings.ContainsAny(s, ".eE") {
			if s == "-0" {
				return "0"
			}
			return s
		}
	}
	if f, ok := numeroJSON(v); ok {
		// A decoder that gives float64 for everything lost the difference between 5 and 5.0: 5 is what was typed.
		if _, ok := v.(json.Number); !ok && f == math.Trunc(f) && math.Abs(f) < 1e16 {
			return strconv.FormatFloat(f, 'f', 0, 64)
		}
		return pyFloat(f)
	}
	return fmt.Sprint(v)
}

func espacoPy(r rune) bool {
	return unicode.IsSpace(r) || r >= 0x1c && r <= 0x1f
}

// aparar is str.strip().
func aparar(s string) string {
	return strings.TrimFunc(s, espacoPy)
}

// cortar is s[:n], in characters.
func cortar(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

var (
	reFloat    = regexp.MustCompile(`^[+-]?(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?$`)
	reInfinito = regexp.MustCompile(`(?i)^[+-]?(?:inf|infinity|nan)$`)
)

// pyParaFloat is float(str).
func pyParaFloat(s string) (float64, bool) {
	s = aparar(s)
	if !reFloat.MatchString(s) && !reInfinito.MatchString(s) {
		return 0, false
	}
	f, err := strconv.ParseFloat(strings.ReplaceAll(s, "_", ""), 64)
	if err != nil && !math.IsInf(f, 0) {
		return 0, false
	}
	return f, true
}

const (
	reDia = `(3[0-1]|[1-2]\d|0[1-9]|[1-9]| [1-9])`
	reMes = `(1[0-2]|0[1-9]|[1-9])`
)

// formatosData are the strptime formats the engine accepts, in the order it tries them.
var formatosData = []struct {
	re            *regexp.Regexp
	ano, mes, dia int
	curto         bool
}{
	{regexp.MustCompile(`^(\d{4})-` + reMes + `-` + reDia), 1, 2, 3, false},
	{regexp.MustCompile(`^` + reDia + `/` + reMes + `/(\d{4})`), 3, 2, 1, false},
	{regexp.MustCompile(`^` + reDia + `/` + reMes + `/(\d\d)`), 3, 2, 1, true},
	{regexp.MustCompile(`^` + reDia + `\.` + reMes + `\.(\d{4})`), 3, 2, 1, false},
}

func dataCivil(ano, mes, dia int) (time.Time, bool) {
	d := time.Date(ano, time.Month(mes), dia, 0, 0, 0, 0, time.UTC)
	return d, ano >= 1 && ano <= 9999 && d.Month() == time.Month(mes) && d.Day() == dia
}

// lerData reads the date formats people and the AI use. s comes trimmed.
func lerData(s string) (time.Time, bool) {
	if d, ok := lerInstante(s); ok {
		return d, true
	}
	for i, f := range formatosData {
		t := s
		if i == 0 {
			t = cortar(s, 10)
		}
		m := f.re.FindStringSubmatch(t)
		if m == nil || len(m[0]) != len(t) {
			continue
		}
		ano, _ := strconv.Atoi(m[f.ano])
		mes, _ := strconv.Atoi(m[f.mes])
		dia, _ := strconv.Atoi(strings.TrimSpace(m[f.dia]))
		if f.curto {
			if ano += 1900; ano < 1969 {
				ano += 100
			}
		}
		if d, ok := dataCivil(ano, mes, dia); ok {
			return d, true
		}
	}
	return time.Time{}, false
}

const reHora = `(\d\d)(?::(\d\d)(?::(\d\d)(?:[.,]\d+)?)?|(\d\d)(?:(\d\d)(?:[.,]\d+)?)?)?`

var reInstante = regexp.MustCompile(`^(\d{4})-(\d\d)-(\d\d)[T ]` + reHora + ` ?(?:Z|([+-])` + reHora + `)$`)

// lerInstante reads an ISO instant with an offset as its date in the office. Without an offset the date is just the
// first ten characters, which lerData reads.
func lerInstante(s string) (time.Time, bool) {
	m := reInstante.FindStringSubmatch(s)
	if m == nil {
		return time.Time{}, false
	}
	n := func(is ...int) int {
		for _, i := range is {
			if m[i] != "" {
				v, _ := strconv.Atoi(m[i])
				return v
			}
		}
		return 0
	}
	d, ok := dataCivil(n(1), n(2), n(3))
	hora, minuto, segundo := n(4), n(5, 7), n(6, 8)
	desvio := time.Duration(n(10))*time.Hour + time.Duration(n(11, 13))*time.Minute + time.Duration(n(12, 14))*time.Second
	if !ok || hora > 23 || minuto > 59 || segundo > 59 || desvio >= 24*time.Hour {
		return time.Time{}, false
	}
	if m[9] == "-" {
		desvio = -desvio
	}
	d = d.Add(time.Duration(hora)*time.Hour + time.Duration(minuto)*time.Minute + time.Duration(segundo)*time.Second - desvio)
	return diaBrasil(d), true
}

// diaBrasil is the office's calendar day at that instant.
func diaBrasil(t time.Time) time.Time {
	a, m, d := t.In(Brasil).Date()
	return time.Date(a, m, d, 0, 0, 0, 0, time.UTC)
}
