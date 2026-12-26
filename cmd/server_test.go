package main

import (
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/valyala/fasthttp"
	"github.com/valyala/fasthttp/fasthttputil"
	"github.com/zerodha/fastglue"
	"github.com/zerodha/logf"
)

// startTestServer serves the routes the way the app does, without a network port.
func startTestServer(t *testing.T, app *App, routes func(*fastglue.Fastglue)) *http.Client {
	t.Helper()
	g := fastglue.NewGlue()
	g.SetContext(app)
	routes(g)
	g.Router.PanicHandler = recoverRequest(app)
	ln := fasthttputil.NewInmemoryListener()
	srv := &fasthttp.Server{Handler: withoutNulls(g.Handler()), HeaderReceived: transferLimits}
	go srv.Serve(ln)
	t.Cleanup(func() { ln.Close() })
	return &http.Client{Transport: &http.Transport{
		Dial:               func(_, _ string) (net.Conn, error) { return ln.Dial() },
		DisableCompression: true,
	}}
}

func TestNullCharactersDoNotReachTheDatabase(t *testing.T) {
	client := startTestServer(t, testI18nApp(t), func(g *fastglue.Fastglue) {
		echo := func(r *fastglue.Request) error { return r.SendBytes(200, "application/json", r.RequestCtx.PostBody()) }
		g.POST("/api/v1/tags", echo)
		g.POST("/webhooks/whatsapp/{id}", echo)
	})
	for _, tc := range []struct{ path, contentType, body, want string }{
		{"/api/v1/tags", "application/json", `{"name":"a\u0000b"}`, `{"name":"ab"}`},
		{"/api/v1/tags", "", `{"name":"a\u0000b"}`, `{"name":"ab"}`},
		{"/api/v1/tags", "application/json", `{"name":"C:\\u0000"}`, `{"name":"C:\\u0000"}`},
		{"/webhooks/whatsapp/7", "application/json", `{"name":"a\u0000b"}`, `{"name":"a\u0000b"}`},
	} {
		resp, err := client.Post("http://app"+tc.path, tc.contentType, strings.NewReader(tc.body))
		if err != nil {
			t.Fatal(err)
		}
		got, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if string(got) != tc.want {
			t.Errorf("%s (%s): got %s, want %s", tc.path, tc.contentType, got, tc.want)
		}
	}
}

func TestARequestThatCrashesFailsAlone(t *testing.T) {
	lo := logf.New(logf.Opts{Writer: io.Discard})
	app := testI18nApp(t)
	app.lo = &lo
	client := startTestServer(t, app, func(g *fastglue.Fastglue) {
		g.GET("/crash", func(*fastglue.Request) error {
			var missing *App
			_ = missing.lo
			return nil
		})
		g.GET("/ok", func(r *fastglue.Request) error { return r.SendEnvelope(true) })
	})

	for _, want := range []struct {
		path   string
		status int
	}{{"/crash", 500}, {"/ok", 200}, {"/crash", 500}, {"/ok", 200}} {
		resp, err := client.Get("http://app" + want.path)
		if err != nil {
			t.Fatalf("%s: %v", want.path, err)
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != want.status {
			t.Fatalf("%s: status = %d, want %d", want.path, resp.StatusCode, want.status)
		}
		if want.status == 500 && !strings.Contains(string(body), "GeneralException") {
			t.Fatalf("%s: body = %s", want.path, body)
		}
	}
}

func TestFilesHaveTimeToTravel(t *testing.T) {
	var upload, form, get fasthttp.RequestHeader
	upload.SetMethod("POST")
	upload.SetContentType("multipart/form-data; boundary=x")
	form.SetMethod("POST")
	form.SetContentType("application/json")
	get.SetMethod("GET")

	if got := transferLimits(&upload); got.ReadTimeout != transferTimeout || got.WriteTimeout != transferTimeout {
		t.Fatalf("upload limits = %+v", got)
	}
	if got := transferLimits(&form); got.ReadTimeout != 0 {
		t.Fatalf("a plain request got the read time of a file: %+v", got)
	}
	if got := transferLimits(&get); got.ReadTimeout != 0 || got.WriteTimeout != transferTimeout {
		t.Fatalf("download limits = %+v", got)
	}
}

func TestSendStoredFile(t *testing.T) {
	dir := t.TempDir()
	name := "Petição #2 (50% pago)?.txt"
	content := strings.Repeat("texto do processo ", 400)
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	client := startTestServer(t, &App{}, func(g *fastglue.Fastglue) {
		g.GET("/file", func(r *fastglue.Request) error {
			sendStoredFile(r.RequestCtx, filepath.Join(dir, string(r.RequestCtx.QueryArgs().Peek("name"))))
			return nil
		})
	})
	req, _ := http.NewRequest("GET", "http://app/file?name="+url.QueryEscape(name), nil)
	req.Header.Set("Accept-Encoding", "gzip, br, zstd")
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 || string(body) != content {
		t.Fatalf("status = %d, %d bytes, want the %d bytes of the file", resp.StatusCode, len(body), len(content))
	}
	left, _ := os.ReadDir(dir)
	if len(left) != 1 {
		t.Fatalf("%d files in the folder, want only the one sent", len(left))
	}
}
