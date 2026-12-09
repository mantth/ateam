//go:build windows

package runtime

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestResolvePTYExecutableResolvesBareNameFromPATH(t *testing.T) {
	dir := t.TempDir()
	shim := filepath.Join(dir, "acode.cmd")
	if err := os.WriteFile(shim, []byte("@echo off\r\n"), 0o644); err != nil {
		t.Fatalf("write shim: %v", err)
	}
	t.Setenv("PATH", dir)
	t.Setenv("PATHEXT", ".COM;.EXE;.BAT;.CMD")

	got, script, err := resolvePTYExecutable("acode", "")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if !script {
		t.Fatal("expected the .cmd shim to be reported as a script")
	}
	if !strings.EqualFold(got, shim) {
		t.Fatalf("resolved = %q, want %q", got, shim)
	}
}

func TestResolvePTYExecutableResolvesRelativePathAgainstWorkDir(t *testing.T) {
	workDir := t.TempDir()
	got, script, err := resolvePTYExecutable(filepath.Join("scripts", "agent.cmd"), workDir)
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if !script {
		t.Fatal("expected the .cmd path to be reported as a script")
	}
	want := filepath.Join(workDir, "scripts", "agent.cmd")
	if !strings.EqualFold(got, want) {
		t.Fatalf("resolved = %q, want %q", got, want)
	}
}

func TestResolvePTYExecutableKeepsAbsolutePath(t *testing.T) {
	exe := filepath.Join(t.TempDir(), "acode.exe")
	got, script, err := resolvePTYExecutable(exe, t.TempDir())
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if script {
		t.Fatal("expected .exe not to be treated as a script")
	}
	if !strings.EqualFold(got, exe) {
		t.Fatalf("resolved = %q, want %q", got, exe)
	}
}

func TestResolvePTYExecutableReportsMissingBareName(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	_, _, err := resolvePTYExecutable("definitely-not-installed-agent", "")
	if err == nil {
		t.Fatal("expected an error for a missing binary")
	}
	if !strings.Contains(err.Error(), "not found in PATH") {
		t.Fatalf("unexpected error: %v", err)
	}
}
