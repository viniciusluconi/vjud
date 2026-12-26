package main

import (
	"bytes"
	"runtime/debug"
	"time"

	"github.com/abhinavxd/libredesk/internal/envelope"
	"github.com/abhinavxd/libredesk/internal/stringutil"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
)

const (
	// transferTimeout is how long a file may take to come in or go out. The server's own timeouts are meant for
	// everything else, and on a slow connection they would cut a large document in the middle.
	transferTimeout = 15 * time.Minute
	// idleTimeout is how long an open connection waits for its next request.
	idleTimeout = time.Minute
)

// transferLimits gives requests that carry files the time these need, in either direction.
func transferLimits(h *fasthttp.RequestHeader) fasthttp.RequestConfig {
	conf := fasthttp.RequestConfig{WriteTimeout: transferTimeout}
	if bytes.HasPrefix(h.ContentType(), []byte("multipart/form-data")) {
		conf.ReadTimeout = transferTimeout
	}
	return conf
}

// withoutNulls takes the null characters out of the texts of an API request, since PostgreSQL stores none. They come
// with what people copy from some PDFs. Webhooks stay as they came: their signature covers every byte.
func withoutNulls(next fasthttp.RequestHandler) fasthttp.RequestHandler {
	return func(ctx *fasthttp.RequestCtx) {
		if bytes.HasPrefix(ctx.Path(), []byte("/api/")) && !bytes.HasPrefix(ctx.Request.Header.ContentType(), []byte("multipart/")) {
			body := ctx.PostBody()
			if clean := stringutil.SanitizeJSON(body); len(clean) != len(body) {
				ctx.Request.SetBody(clean)
			}
		}
		next(ctx)
	}
}

// recoverRequest answers a request that crashed, so that it fails alone. Without it, the whole app would stop.
func recoverRequest(app *App) func(*fasthttp.RequestCtx, any) {
	return func(ctx *fasthttp.RequestCtx, cause any) {
		app.lo.Error("request crashed", "method", string(ctx.Method()), "path", string(ctx.Path()), "error", cause, "stack", string(debug.Stack()))
		ctx.Response.Reset()
		r := &fastglue.Request{RequestCtx: ctx, Context: app}
		if err := r.SendErrorEnvelope(fasthttp.StatusInternalServerError, app.i18n.T("globals.messages.somethingWentWrong"), nil, envelope.GeneralError); err != nil {
			app.lo.Error("error answering a crashed request", "error", err)
		}
	}
}

// sendStoredFile answers with a file exactly as it is on disk. fasthttp would otherwise keep compressed copies beside
// it, which stay behind when the file is deleted, and read "%", "#" and "?" in its name as parts of an address.
func sendStoredFile(ctx *fasthttp.RequestCtx, path string) {
	ctx.Request.Header.Del(fasthttp.HeaderAcceptEncoding)
	ctx.SendFileLiteral(path)
}
