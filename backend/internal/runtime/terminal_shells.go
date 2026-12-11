package runtime

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// runtimeTerminalShell marks the synthetic agent used by the generic terminal
// panel. Its TerminalCommand field carries the selected shell profile ID.
const runtimeTerminalShell = "__terminal_shell__"

// ErrTerminalShellUnavailable is returned when the requested shell is not
// installed or cannot be resolved on this host.
var ErrTerminalShellUnavailable = errors.New("terminal shell is unavailable")

// TerminalShell describes one detected interactive shell.
type TerminalShell struct {
	ID        string   `json:"id"`
	Label     string   `json:"label"`
	Path      string   `json:"path,omitempty"`
	Args      []string `json:"args,omitempty"`
	Available bool     `json:"available"`
	Default   bool     `json:"default"`
}

// TerminalShellsInfo is the shell probe result returned to the UI.
type TerminalShellsInfo struct {
	Platform  string          `json:"platform"`
	DefaultID string          `json:"default_id"`
	Shells    []TerminalShell `json:"shells"`
}

// ListTerminalShells detects the interactive shells available on this host.
func ListTerminalShells() TerminalShellsInfo {
	return detectTerminalShells()
}

// ResolveTerminalShell resolves an empty ID to the platform default shell.
func ResolveTerminalShell(id string) (TerminalShell, error) {
	info := detectTerminalShells()
	id = strings.TrimSpace(id)
	if id == "" {
		id = info.DefaultID
	}
	for _, shell := range info.Shells {
		if shell.ID == id && shell.Available {
			return shell, nil
		}
	}
	return TerminalShell{}, fmt.Errorf("%w: %q", ErrTerminalShellUnavailable, id)
}

func makeTerminalShell(id, label, path string, args ...string) (TerminalShell, bool) {
	path = strings.TrimSpace(path)
	if path == "" {
		return TerminalShell{}, false
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		abs = path
	}
	info, err := os.Stat(abs)
	if err != nil || info.IsDir() {
		return TerminalShell{}, false
	}
	return TerminalShell{
		ID:        id,
		Label:     label,
		Path:      abs,
		Args:      args,
		Available: true,
	}, true
}

func finalizeTerminalShells(platform, defaultID string, shells []TerminalShell) TerminalShellsInfo {
	if len(shells) == 0 {
		return TerminalShellsInfo{Platform: platform}
	}
	defaultID = strings.TrimSpace(defaultID)
	for i := range shells {
		if shells[i].ID == defaultID {
			shells[i].Default = true
			return TerminalShellsInfo{Platform: platform, DefaultID: defaultID, Shells: shells}
		}
	}
	shells[0].Default = true
	return TerminalShellsInfo{Platform: platform, DefaultID: shells[0].ID, Shells: shells}
}
