package access

import (
	"os"
	"os/exec"
	"path/filepath"
	goruntime "runtime"
	"strings"
)

// AteamBinaryPath resolves the ATeam CLI that accompanies the running server.
// ATEAM_BINARY can override it; otherwise the sibling binary is preferred over
// a PATH lookup.
func AteamBinaryPath() string {
	if value := strings.TrimSpace(os.Getenv("ATEAM_BINARY")); value != "" {
		return value
	}
	if executable, err := os.Executable(); err == nil {
		dir := filepath.Dir(executable)
		candidates := []string{filepath.Join(dir, "ateam")}
		if goruntime.GOOS == "windows" {
			candidates = append(candidates, filepath.Join(dir, "ateam.exe"))
		}
		for _, candidate := range candidates {
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
				return candidate
			}
		}
	}
	if path, err := exec.LookPath("ateam"); err == nil {
		return path
	}
	return "ateam"
}
