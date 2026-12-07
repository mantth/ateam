//go:build windows

package main

import "syscall"

// Enable Per-Monitor v2 DPI awareness before Wails creates the WebView2 window
// so high-DPI Windows displays render crisp native fonts without bitmap scaling.
func init() {
	user32 := syscall.NewLazyDLL("user32.dll")
	if proc := user32.NewProc("SetProcessDpiAwarenessContext"); proc.Find() == nil {
		// DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (DPI_AWARENESS_CONTEXT)-4
		const dpiAwarenessContextPerMonitorAwareV2 = ^uintptr(3)
		_, _, _ = proc.Call(dpiAwarenessContextPerMonitorAwareV2)
		return
	}
	shcore := syscall.NewLazyDLL("shcore.dll")
	if proc := shcore.NewProc("SetProcessDpiAwareness"); proc.Find() == nil {
		// PROCESS_PER_MONITOR_DPI_AWARE = 2
		_, _, _ = proc.Call(2)
	}
}
