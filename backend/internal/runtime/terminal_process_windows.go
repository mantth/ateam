//go:build windows

package runtime

import (
	"os"
	"os/exec"
	"strconv"
)

func killTerminalProcess(p *os.Process) {
	if p == nil {
		return
	}
	killCmd := exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(p.Pid))
	hideWindow(killCmd)
	_ = killCmd.Run()
	_ = p.Kill()
}
