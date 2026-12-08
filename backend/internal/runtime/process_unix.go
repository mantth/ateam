//go:build !windows

package runtime

import (
	"os/exec"
	"syscall"
	"time"
)

func hideWindow(_ *exec.Cmd) {}

func configureProcessGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
}

func killProcessGroup(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	pid := cmd.Process.Pid
	// Send SIGTERM to the whole process group first.
	_ = syscall.Kill(-pid, syscall.SIGTERM)
	time.AfterFunc(3*time.Second, func() {
		_ = syscall.Kill(-pid, syscall.SIGKILL)
	})
}
