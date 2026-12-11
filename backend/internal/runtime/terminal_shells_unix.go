//go:build !windows

package runtime

import (
	"os"
	"os/exec"
	"path/filepath"
	goruntime "runtime"
	"strings"
)

func detectTerminalShells() TerminalShellsInfo {
	shells := make([]TerminalShell, 0, 6)
	seen := make(map[string]struct{}, 6)
	add := func(shell TerminalShell, ok bool) {
		if !ok {
			return
		}
		if _, exists := seen[shell.ID]; exists {
			return
		}
		seen[shell.ID] = struct{}{}
		shells = append(shells, shell)
	}

	defaultID := ""
	if preferred := strings.TrimSpace(os.Getenv("SHELL")); preferred != "" {
		id, label := unixShellProfile(preferred)
		if shell, ok := makeTerminalShell(id, label, preferred); ok {
			add(shell, ok)
			defaultID = id
		}
	}

	candidates := []struct {
		id    string
		label string
		path  string
	}{
		{"bash", "Bash", "/bin/bash"},
		{"bash", "Bash", "/usr/bin/bash"},
		{"zsh", "Zsh", "/bin/zsh"},
		{"zsh", "Zsh", "/usr/bin/zsh"},
		{"fish", "Fish", "/usr/bin/fish"},
		{"fish", "Fish", "/bin/fish"},
		{"sh", "Shell", "/bin/sh"},
	}
	for _, candidate := range candidates {
		add(makeTerminalShell(candidate.id, candidate.label, candidate.path))
	}
	for _, candidate := range []struct {
		id    string
		label string
		bin   string
	}{
		{"zsh", "Zsh", "zsh"},
		{"fish", "Fish", "fish"},
		{"nu", "Nushell", "nu"},
	} {
		if path, err := exec.LookPath(candidate.bin); err == nil {
			add(makeTerminalShell(candidate.id, candidate.label, path))
		}
	}

	return finalizeTerminalShells(goruntime.GOOS, defaultID, shells)
}

func unixShellProfile(path string) (string, string) {
	base := strings.ToLower(filepath.Base(path))
	switch base {
	case "bash":
		return "bash", "Bash"
	case "zsh":
		return "zsh", "Zsh"
	case "fish":
		return "fish", "Fish"
	case "sh", "dash", "ksh":
		return "sh", "Shell"
	default:
		return "default", base
	}
}
