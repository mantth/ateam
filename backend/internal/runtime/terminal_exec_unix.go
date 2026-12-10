//go:build !windows

package runtime

import (
	"os"
	"strings"

	"github.com/aymanbagabas/go-pty"
)

// resolvePTYExecutable is a no-op off Windows: exec.LookPath already searches
// PATH and scripts carry a shebang.
func resolvePTYExecutable(bin, workDir string) (string, bool, error) {
	return strings.TrimSpace(bin), false, nil
}

// preparePTYCommand builds the go-pty command.
func preparePTYCommand(p pty.Pty, workDir, bin string, args []string) (*pty.Cmd, error) {
	resolved, _, err := resolvePTYExecutable(bin, workDir)
	if err != nil {
		return nil, err
	}
	return p.Command(resolved, args...), nil
}

// terminalShellCommand runs a configured terminal command through the system shell.
func terminalShellCommand(command string) (string, []string) {
	return "/bin/sh", []string{"-c", command}
}

// defaultTerminalShell returns the interactive shell used by the generic terminal panel.
func defaultTerminalShell() string {
	if shell := strings.TrimSpace(os.Getenv("SHELL")); shell != "" {
		return shell
	}
	for _, candidate := range []string{"/bin/bash", "/bin/sh"} {
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	return "/bin/sh"
}
