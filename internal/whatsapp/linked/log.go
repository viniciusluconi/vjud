package linked

import (
	"fmt"

	"github.com/zerodha/logf"
	waLog "go.mau.fi/whatsmeow/util/log"
)

// waLogger passes whatsmeow's logs to Libredesk's logger. Debug logs are dropped.
type waLogger struct {
	lo     *logf.Logger
	module string
}

func (l waLogger) msg(format string, args []any) string {
	m := fmt.Sprintf(format, args...)
	if l.module != "" {
		return "whatsmeow " + l.module + ": " + m
	}
	return "whatsmeow: " + m
}

func (l waLogger) Warnf(format string, args ...any)  { l.lo.Warn(l.msg(format, args)) }
func (l waLogger) Errorf(format string, args ...any) { l.lo.Error(l.msg(format, args)) }
func (l waLogger) Infof(format string, args ...any)  { l.lo.Debug(l.msg(format, args)) }
func (l waLogger) Debugf(string, ...any)             {}

func (l waLogger) Sub(module string) waLog.Logger {
	if l.module != "" {
		module = l.module + "/" + module
	}
	return waLogger{lo: l.lo, module: module}
}
