//go:build !windows

package runtime

import (
	"os"
	"syscall"
	"time"
)

func killTerminalProcess(p *os.Process) {
	if p == nil {
		return
	}
	pid := p.Pid
	// The PTY command runs in its own session, so the process group id equals the pid.
	_ = syscall.Kill(-pid, syscall.SIGTERM)
	time.AfterFunc(3*time.Second, func() {
		_ = syscall.Kill(-pid, syscall.SIGKILL)
	})
}
