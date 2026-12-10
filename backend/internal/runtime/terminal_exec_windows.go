//go:build windows

package runtime

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	"github.com/aymanbagabas/go-pty"
)

// resolvePTYExecutable resolves the agent binary before it is handed to go-pty.
//
// On Windows go-pty resolves a bare binary name against the command's working
// directory (joinExeDirAndFName / lookExtensions in cmd_windows.go) instead of
// PATH, so "claude" or "acode" ends up as <workdir>\claude and the console host
// reports `executable file not found in %PATH%`. Bare names are therefore
// resolved through LookPath here, and script shims (.cmd/.bat, which is how npm,
// pnpm and Volta install Node CLIs on Windows) are reported so the caller can
// wrap them in cmd.exe: CreateProcess cannot execute those directly.
func resolvePTYExecutable(bin, workDir string) (string, bool, error) {
	name := strings.TrimSpace(bin)
	if name == "" {
		return "", false, fmt.Errorf("agent binary is not configured")
	}

	resolved := name
	if filepath.Base(name) == name && filepath.VolumeName(name) == "" {
		lp, err := exec.LookPath(name)
		if err != nil {
			return "", false, fmt.Errorf(
				"resolve agent executable %q: not found in PATH; on Windows set an absolute path to the executable (or its .cmd shim) in the agent runtime settings",
				name,
			)
		}
		resolved = lp
	} else if !filepath.IsAbs(name) && workDir != "" {
		// Relative paths are meant to be relative to the worktree, which is the
		// command directory go-pty will use.
		resolved = filepath.Join(workDir, name)
	}
	if abs, err := filepath.Abs(resolved); err == nil {
		resolved = abs
	}
	return resolved, isScriptPath(resolved), nil
}

func isScriptPath(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".cmd", ".bat":
		return true
	default:
		return false
	}
}

// terminalShellCommand runs a configured terminal command through cmd.exe.
func terminalShellCommand(command string) (string, []string) {
	comspec := defaultTerminalShell()
	return comspec, []string{"/d", "/s", "/c", command}
}

// defaultTerminalShell returns the interactive shell used by the generic terminal panel.
func defaultTerminalShell() string {
	if comspec := strings.TrimSpace(os.Getenv("ComSpec")); comspec != "" {
		return comspec
	}
	return filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe")
}

// preparePTYCommand builds the go-pty command, wrapping script shims in cmd.exe.
func preparePTYCommand(p pty.Pty, workDir, bin string, args []string) (*pty.Cmd, error) {
	resolved, script, err := resolvePTYExecutable(bin, workDir)
	if err != nil {
		return nil, err
	}
	if !script {
		return p.Command(resolved, args...), nil
	}

	comspec := strings.TrimSpace(os.Getenv("ComSpec"))
	if comspec == "" {
		comspec = filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe")
	}
	tokens := make([]string, 0, len(args)+1)
	tokens = append(tokens, syscall.EscapeArg(resolved))
	for _, arg := range args {
		tokens = append(tokens, syscall.EscapeArg(arg))
	}
	// cmd.exe /s /c strips one pair of surrounding quotes, so the payload is
	// wrapped in an extra pair: ""<shim>" <args>" -> "<shim>" <args>.
	line := comspec + ` /d /s /c "` + strings.Join(tokens, " ") + `"`

	cmd := p.Command(comspec)
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: line}
	return cmd, nil
}
