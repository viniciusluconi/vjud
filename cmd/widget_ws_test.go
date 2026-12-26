package main

import (
	"encoding/json"
	"net"
	"testing"
	"time"

	"github.com/fasthttp/websocket"
	"github.com/valyala/fasthttp"
	"github.com/zerodha/fastglue"
	"github.com/zerodha/logf"
)

// A widget whose join is refused must notice it, or it would stay connected without ever hearing from the office.
func TestWidgetWSClosesAfterARefusedJoin(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	lo := logf.New(logf.Opts{})
	app := &App{lo: &lo}
	server := &fasthttp.Server{Handler: func(ctx *fasthttp.RequestCtx) {
		_ = handleWidgetWS(&fastglue.Request{RequestCtx: ctx, Context: app})
	}}
	go server.Serve(listener)
	t.Cleanup(func() { server.Shutdown() })
	conn, _, err := websocket.DefaultDialer.Dial("ws://"+listener.Addr().String()+"/widget/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err := conn.WriteJSON(WidgetMessage{Type: WidgetMsgTypeJoin, Data: json.RawMessage(`[]`)}); err != nil {
		t.Fatal(err)
	}
	conn.SetReadDeadline(time.Now().Add(time.Second))
	var msg WidgetMessage
	if err := conn.ReadJSON(&msg); err != nil || msg.Type != WidgetMsgTypeError {
		t.Fatalf("expected the reason of the refusal, type=%q err=%v", msg.Type, err)
	}
	if _, _, err := conn.ReadMessage(); !websocket.IsCloseError(err, websocket.CloseTryAgainLater) {
		t.Fatalf("expected a close that makes the widget connect again, got %v", err)
	}
}
