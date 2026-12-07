package runtime

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/mantth/go-acp/acp"
	"github.com/songsong/ateam/backend/internal/domain"
)

// ACPAdapter drives any Agent Client Protocol (ACP v1) compatible coding agent
// using github.com/mantth/go-acp.
type ACPAdapter struct{}

func NewACPAdapter() *ACPAdapter {
	return &ACPAdapter{}
}

func (a *ACPAdapter) Type() string  { return domain.RuntimeACP }
func (a *ACPAdapter) Label() string { return "ACP Agent (Agent Client Protocol)" }
func (a *ACPAdapter) Description() string {
	return "Standard Agent Client Protocol (JSON-RPC 2.0 over stdio: Gemini CLI --acp, OpenCode acp, Claude/Codex ACP)"
}

func (a *ACPAdapter) Detect(ctx context.Context, binaryOverride string) domain.DetectedRuntime {
	bin := strings.TrimSpace(binaryOverride)
	dr := domain.DetectedRuntime{
		Type:        a.Type(),
		Label:       a.Label(),
		Description: a.Description(),
	}
	if bin != "" {
		resolved, version, err := detectBinaryVersion(ctx, bin, "--version")
		if err != nil {
			dr.Available = false
			dr.Error = err.Error()
			return dr
		}
		dr.Available = true
		dr.BinaryPath = resolved
		dr.Version = version
		return dr
	}

	candidates := []string{"gemini", "opencode", "claude-code-acp", "codex-acp"}
	for _, cand := range candidates {
		if resolved, ver, err := detectBinaryVersion(ctx, cand, "--version"); err == nil {
			dr.Available = true
			dr.BinaryPath = resolved
			dr.Version = ver
			return dr
		}
	}
	dr.Available = true
	dr.Version = "protocol-ready"
	return dr
}

func (a *ACPAdapter) Run(ctx context.Context, req RunRequest, onStart func(pid int), onLog func(LogChunk)) (RunResult, error) {
	bin := strings.TrimSpace(req.Agent.BinaryPath)
	if bin == "" {
		return RunResult{}, fmt.Errorf("acp runtime requires binary_path (e.g. gemini, opencode, claude-code-acp)")
	}

	cwd := strings.TrimSpace(req.WorkspaceDir)
	if cwd == "" {
		cwd, _ = os.Getwd()
	}
	if abs, err := filepath.Abs(cwd); err == nil {
		cwd = abs
	}

	args := make([]string, 0, len(req.ExtraArgs))
	for _, arg := range req.ExtraArgs {
		if strings.TrimSpace(arg) != "" {
			args = append(args, arg)
		}
	}

	var (
		outputMu    sync.Mutex
		finalOutput strings.Builder
	)

	emitLog := func(stream, text string) {
		if onLog == nil || strings.TrimSpace(text) == "" {
			return
		}
		onLog(LogChunk{
			Stream:    stream,
			Text:      RedactTokens(text),
			Timestamp: time.Now().UTC(),
		})
	}

	handler := acp.FuncClientHandler{
		SessionUpdate: func(_ context.Context, note acp.SessionNotification) {
			u := note.Update
			switch u.SessionUpdate {
			case acp.SessionUpdateAgentMessageChunk:
				if u.Content != nil {
					if u.Content.Text != "" {
						outputMu.Lock()
						finalOutput.WriteString(RedactTokens(u.Content.Text))
						outputMu.Unlock()
						emitLog("stdout", u.Content.Text)
					} else if u.Content.Type != "" && u.Content.Type != "text" {
						emitLog("stdout", fmt.Sprintf("[%s]", u.Content.Type))
					}
				}
			case acp.SessionUpdateAgentThoughtChunk:
				if u.Content != nil && u.Content.Text != "" {
					emitLog("stdout", "[thought] "+u.Content.Text)
				}
			case acp.SessionUpdateToolCall, acp.SessionUpdateToolCallUpdate:
				label := u.Title
				if label == "" {
					label = u.ToolCallID
				}
				if label != "" || u.Status != "" {
					emitLog("stdout", fmt.Sprintf("[tool] %s (%s)", label, u.Status))
				}
			case acp.SessionUpdatePlan:
				emitLog("stdout", "[plan] updated execution plan")
			}
		},
		RequestPermission: func(_ context.Context, permReq acp.RequestPermissionRequest) (acp.RequestPermissionResponse, error) {
			for _, opt := range permReq.Options {
				if opt.Kind == acp.PermissionAllowOnce || opt.Kind == acp.PermissionAllowAlways {
					emitLog("system", fmt.Sprintf("ACP permission auto-approved: %s (%s)", permReq.ToolCall.Title, opt.Name))
					return acp.SelectPermission(opt.OptionID), nil
				}
			}
			if len(permReq.Options) > 0 {
				return acp.SelectPermission(permReq.Options[0].OptionID), nil
			}
			return acp.CancelPermission(), nil
		},
	}

	spawned, err := acp.SpawnClient(ctx, acp.SpawnOptions{
		Command:  bin,
		Args:     args,
		Dir:      cwd,
		Env:      buildBaseEnv(req, ""),
		OnStderr: func(line string) { emitLog("stderr", line) },
	}, handler)
	if err != nil {
		return RunResult{}, err
	}
	pid := spawned.PID()
	if onStart != nil {
		onStart(pid)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = spawned.Shutdown(shutdownCtx)
	}()

	// 1. Initialize handshake
	initCtx, initCancel := context.WithTimeout(ctx, 15*time.Second)
	initResp, err := spawned.Initialize(initCtx, acp.InitializeRequest{
		ProtocolVersion: acp.ProtocolVersion,
		ClientInfo:      &acp.Implementation{Name: "ateam", Version: "0.1.0"},
	})
	initCancel()
	if err != nil {
		return RunResult{PID: pid, ExitCode: -1}, fmt.Errorf("acp initialize failed: %w", err)
	}

	supportsHTTPMCP := initResp.AgentCapabilities.SupportsHTTPMCP()
	mcpServers := buildACPMCPServers(req, supportsHTTPMCP)

	var systemPromptVal any
	if initResp.AgentCapabilities.SupportsSystemPrompt() {
		systemPromptVal = fmt.Sprintf(
			"You are %s (role: %s) collaborating inside ATeam. Use your ATeam MCP tools (send_message, upload_file, ack_message) to coordinate with teammates.",
			req.Agent.Name, req.Agent.Role,
		)
	}

	// 2. session/load (if resuming & supported) or session/new
	sessionID := strings.TrimSpace(req.SessionID)
	sessCtx, sessCancel := context.WithTimeout(ctx, 15*time.Second)
	var sessErr error
	if sessionID != "" && initResp.AgentCapabilities != nil && initResp.AgentCapabilities.LoadSession {
		_, sessErr = spawned.LoadSession(sessCtx, acp.LoadSessionRequest{
			SessionID:    sessionID,
			Cwd:          cwd,
			MCPServers:   mcpServers,
			SystemPrompt: systemPromptVal,
		})
		if sessErr != nil {
			sessionID = ""
		}
	}
	if sessionID == "" {
		newResp, err := spawned.NewSession(sessCtx, acp.NewSessionRequest{
			Cwd:          cwd,
			MCPServers:   mcpServers,
			SystemPrompt: systemPromptVal,
		})
		if err != nil {
			sessErr = err
		} else {
			sessionID = newResp.SessionID
			sessErr = nil
		}
	}
	sessCancel()
	if sessErr != nil {
		return RunResult{PID: pid, ExitCode: -1}, fmt.Errorf("acp session setup failed: %w", sessErr)
	}

	emitLog("system", fmt.Sprintf("ACP session established (sessionId=%s, mcp_http=%v, mcp_servers=%d)",
		sessionID, supportsHTTPMCP, len(mcpServers)))

	// Graceful session/cancel watcher
	promptDone := make(chan struct{})
	go func() {
		select {
		case <-ctx.Done():
			if sessionID != "" {
				_ = spawned.Cancel(sessionID)
			}
		case <-promptDone:
		}
	}()

	// 3. session/prompt
	promptResp, promptErr := spawned.PromptText(ctx, sessionID, req.Prompt)
	close(promptDone)

	outputMu.Lock()
	outText := strings.TrimSpace(finalOutput.String())
	outputMu.Unlock()

	if promptErr != nil {
		if ctx.Err() != nil {
			return RunResult{PID: pid, ExitCode: -1, SessionID: sessionID, FinalOutput: outText}, ctx.Err()
		}
		return RunResult{PID: pid, ExitCode: -1, SessionID: sessionID, FinalOutput: outText}, promptErr
	}

	if promptResp != nil && promptResp.StopReason != "" {
		emitLog("system", fmt.Sprintf("ACP turn finished (stopReason=%s)", promptResp.StopReason))
		if promptResp.StopReason == acp.StopReasonCancelled {
			return RunResult{PID: pid, ExitCode: -1, SessionID: sessionID, FinalOutput: outText}, context.Canceled
		}
		if promptResp.StopReason == acp.StopReasonRefusal {
			return RunResult{PID: pid, ExitCode: -1, SessionID: sessionID, FinalOutput: outText}, fmt.Errorf("acp agent refused prompt (stopReason=refusal)")
		}
	}

	return RunResult{
		PID:         pid,
		ExitCode:    0,
		SessionID:   sessionID,
		FinalOutput: outText,
	}, nil
}

func buildACPMCPServers(req RunRequest, supportsHTTP bool) []acp.MCPServer {
	serverName := "ateam-" + sanitizeServerKey(req.Agent.Name)

	if supportsHTTP && req.MCPServerURL != "" {
		return []acp.MCPServer{
			acp.NewHTTPMCPServer(serverName, req.MCPServerURL, acp.HTTPHeader{
				Name:  "Authorization",
				Value: "Bearer " + req.AgentToken,
			}),
		}
	}

	if req.ServerURL != "" {
		if ateamBin := resolveATeamCLIBinary(); ateamBin != "" {
			return []acp.MCPServer{
				acp.NewStdioMCPServer(
					serverName,
					ateamBin,
					[]string{"mcp", "--server", req.ServerURL, "--token", req.AgentToken},
				),
			}
		}
	}
	return []acp.MCPServer{}
}

func resolveATeamCLIBinary() string {
	if envBin := strings.TrimSpace(os.Getenv("ATEAM_CLI_BIN")); envBin != "" {
		if abs, err := filepath.Abs(envBin); err == nil {
			if _, err := os.Stat(abs); err == nil {
				return abs
			}
		}
	}
	if resolved, err := exec.LookPath("ateam"); err == nil {
		if abs, err := filepath.Abs(resolved); err == nil {
			return abs
		}
		return resolved
	}
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		for _, name := range []string{"ateam", "ateam.exe"} {
			cand := filepath.Join(dir, name)
			if _, err := os.Stat(cand); err == nil {
				return cand
			}
		}
	}
	return ""
}
