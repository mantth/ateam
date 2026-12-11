//go:build windows

package runtime

import (
	"os"
	"os/exec"
	"path/filepath"
	goruntime "runtime"
	"strings"
)

func detectTerminalShells() TerminalShellsInfo {
	shells := make([]TerminalShell, 0, 8)
	seen := make(map[string]struct{}, 8)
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

	comspec := strings.TrimSpace(os.Getenv("ComSpec"))
	if comspec == "" {
		comspec = filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe")
	}
	add(makeTerminalShell("cmd", "Command Prompt", comspec))

	powershell := lookPathOrKnown(
		"powershell.exe",
		filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
	)
	add(makeTerminalShell("powershell", "Windows PowerShell", powershell))

	pwsh := lookPathOrKnown(
		"pwsh.exe",
		filepath.Join(os.Getenv("ProgramFiles"), "PowerShell", "7", "pwsh.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "PowerShell", "7-preview", "pwsh.exe"),
	)
	add(makeTerminalShell("pwsh", "PowerShell 7", pwsh))

	add(makeTerminalShell("git-bash", "Git Bash", findGitBash(), "--login", "-i"))

	if bash, err := exec.LookPath("bash.exe"); err == nil && !isSystemBash(bash) {
		id, label := "bash", "Bash"
		if strings.Contains(strings.ToLower(bash), `\git\`) {
			id, label = "git-bash", "Git Bash"
		}
		add(makeTerminalShell(id, label, bash, "--login", "-i"))
	}

	if wsl, err := exec.LookPath("wsl.exe"); err == nil {
		add(makeTerminalShell("wsl", "WSL", wsl))
	}
	if nu, err := exec.LookPath("nu.exe"); err == nil {
		add(makeTerminalShell("nu", "Nushell", nu))
	}
	if fish, err := exec.LookPath("fish.exe"); err == nil {
		add(makeTerminalShell("fish", "Fish", fish))
	}

	return finalizeTerminalShells(goruntime.GOOS, "cmd", shells)
}

func lookPathOrKnown(binary string, known ...string) string {
	if path, err := exec.LookPath(binary); err == nil {
		return path
	}
	for _, path := range known {
		if strings.TrimSpace(path) == "" {
			continue
		}
		if info, err := os.Stat(path); err == nil && !info.IsDir() {
			return path
		}
	}
	return ""
}

func findGitBash() string {
	if git, err := exec.LookPath("git.exe"); err == nil {
		dir := filepath.Dir(git)
		for _, rel := range []string{"../bin/bash.exe", "../usr/bin/bash.exe", "bash.exe"} {
			path := filepath.Clean(filepath.Join(dir, rel))
			if info, err := os.Stat(path); err == nil && !info.IsDir() {
				return path
			}
		}
	}
	var candidates []string
	if base := strings.TrimSpace(os.Getenv("ProgramFiles")); base != "" {
		candidates = append(candidates, filepath.Join(base, "Git", "bin", "bash.exe"))
	}
	if base := strings.TrimSpace(os.Getenv("ProgramFiles(x86)")); base != "" {
		candidates = append(candidates, filepath.Join(base, "Git", "bin", "bash.exe"))
	}
	if base := strings.TrimSpace(os.Getenv("LocalAppData")); base != "" {
		candidates = append(candidates, filepath.Join(base, "Programs", "Git", "bin", "bash.exe"))
	}
	for _, path := range candidates {
		if info, err := os.Stat(path); err == nil && !info.IsDir() {
			return path
		}
	}
	return ""
}

func isSystemBash(path string) bool {
	root := strings.TrimSpace(os.Getenv("SystemRoot"))
	if root == "" {
		return false
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		abs = path
	}
	return strings.EqualFold(filepath.Dir(abs), filepath.Join(root, "System32"))
}
