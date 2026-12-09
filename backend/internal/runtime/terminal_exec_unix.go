//go:build !windows

package runtime

import (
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
