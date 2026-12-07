package runtime

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/songsong/ateam/backend/internal/domain"
)

// ACPAdapter drives any Agent Client Protocol (ACP v1) compatible coding agent
// over bidirectional newline-delimited JSON-RPC 2.0 on stdio.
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

	// Auto-probe common ACP-capable CLIs if no override is provided.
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

type jsonRPCEnvelope struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method,omitempty"`
	Params  json.RawMessage `json:"params,omitempty"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *jsonRPCError   `json:"error,omitempty"`
}

type jsonRPCError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type acpConn struct {
	stdin   io.Writer
	writeMu sync.Mutex

	nextID  atomic.Int64
	pendMu  sync.Mutex
	pending map[string]chan jsonRPCEnvelope

	closed chan struct{}
}

func newACPConn(stdin io.Writer) *acpConn {
	return &acpConn{
		stdin:   stdin,
		pending: make(map[string]chan jsonRPCEnvelope),
		closed:  make(chan struct{}),
	}
}

func (c *acpConn) writeJSON(v any) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	_, err = c.stdin.Write(raw)
	return err
}

func (c *acpConn) notify(method string, params any) error {
	msg := map[string]any{
		"jsonrpc": "2.0",
		"method":  method,
		"params":  params,
	}
	return c.writeJSON(msg)
}

func (c *acpConn) call(ctx context.Context, method string, params any) (json.RawMessage, error) {
	idNum := c.nextID.Add(1)
	idKey := fmt.Sprintf("%d", idNum)
	respCh := make(chan jsonRPCEnvelope, 1)

	c.pendMu.Lock()
	c.pending[idKey] = respCh
	c.pendMu.Unlock()

	defer func() {
		c.pendMu.Lock()
		delete(c.pending, idKey)
		c.pendMu.Unlock()
	}()

	req := map[string]any{
		"jsonrpc": "2.0",
		"id":      idNum,
		"method":  method,
		"params":  params,
	}
	if err := c.writeJSON(req); err != nil {
		return nil, fmt.Errorf("acp write %s: %w", method, err)
	}

	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-c.closed:
		return nil, fmt.Errorf("acp connection closed while waiting for %s", method)
	case env := <-respCh:
		if env.Error != nil {
			return nil, fmt.Errorf("acp %s error (%d): %s", method, env.Error.Code, env.Error.Message)
		}
		return env.Result, nil
	}
}

func (c *acpConn) replyResult(id json.RawMessage, result any) error {
	return c.writeJSON(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"result":  result,
	})
}

func (c *acpConn) replyError(id json.RawMessage, code int, message string) error {
	return c.writeJSON(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"error":   jsonRPCError{Code: code, Message: message},
	})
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

	cmd := exec.Command(bin, args...)
	cmd.Dir = cwd
	cmd.Env = buildBaseEnv(req, "")
	configureProcessGroup(cmd)

	stdinPipe, err := cmd.StdinPipe()
	if err != nil {
		return RunResult{}, fmt.Errorf("acp stdin pipe: %w", err)
	}
	stdoutPipe, err := cmd.StdoutPipe()
	if err != nil {
		return RunResult{}, fmt.Errorf("acp stdout pipe: %w", err)
	}
	stderrPipe, err := cmd.StderrPipe()
	if err != nil {
		return RunResult{}, fmt.Errorf("acp stderr pipe: %w", err)
	}

	if err := cmd.Start(); err != nil {
		return RunResult{}, fmt.Errorf("start acp agent %s: %w", bin, err)
	}
	pid := cmd.Process.Pid
	if onStart != nil {
		onStart(pid)
	}

	conn := newACPConn(stdinPipe)
	var (
		outputMu    sync.Mutex
		finalOutput strings.Builder
		sessionID   = strings.TrimSpace(req.SessionID)
		wg          sync.WaitGroup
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

	// Drain stderr continuously.
	wg.Add(1)
	go func() {
		defer wg.Done()
		sc := bufio.NewScanner(stderrPipe)
		sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
		for sc.Scan() {
			emitLog("stderr", sc.Text())
		}
	}()

	// Read JSON-RPC 2.0 messages from stdout.
	wg.Add(1)
	go func() {
		defer wg.Done()
		defer close(conn.closed)

		sc := bufio.NewScanner(stdoutPipe)
		sc.Buffer(make([]byte, 0, 64*1024), 10*1024*1024)
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" {
				continue
			}
			var env jsonRPCEnvelope
			if err := json.Unmarshal([]byte(line), &env); err != nil {
				emitLog("stdout", line)
				continue
			}

			// Response to a pending client request (no method, has id).
			if env.Method == "" && len(env.ID) > 0 {
				idKey := strings.Trim(string(env.ID), `"`)
				conn.pendMu.Lock()
				ch, ok := conn.pending[idKey]
				conn.pendMu.Unlock()
				if ok {
					ch <- env
				}
				continue
			}

			// Inbound notification from agent.
			if env.Method == "session/update" {
				text, logLine := parseACPSessionUpdate(env.Params)
				if text != "" {
					outputMu.Lock()
					finalOutput.WriteString(RedactTokens(text))
					outputMu.Unlock()
				}
				if logLine != "" {
					emitLog("stdout", logLine)
				}
				continue
			}

			// Inbound request from agent (has id + method).
			if len(env.ID) > 0 && env.Method != "" {
				switch env.Method {
				case "session/request_permission":
					outcome := handleACPPermissionRequest(env.Params, emitLog)
					_ = conn.replyResult(env.ID, map[string]any{"outcome": outcome})
				default:
					_ = conn.replyError(env.ID, -32601, fmt.Sprintf("method %s not supported by ateam acp client", env.Method))
				}
			}
		}
	}()

	// 1. ACP initialize handshake
	initCtx, initCancel := context.WithTimeout(ctx, 15*time.Second)
	initRaw, err := conn.call(initCtx, "initialize", map[string]any{
		"protocolVersion": 1,
		"clientCapabilities": map[string]any{
			"fs": map[string]bool{
				"readTextFile":  false,
				"writeTextFile": false,
			},
			"terminal": false,
		},
		"clientInfo": map[string]string{
			"name":    "ateam",
			"version": "0.1.0",
		},
	})
	initCancel()
	if err != nil {
		killProcessGroup(cmd)
		_ = stdinPipe.Close()
		wg.Wait()
		_ = cmd.Wait()
		return RunResult{PID: pid, ExitCode: -1}, fmt.Errorf("acp initialize failed: %w", err)
	}

	var initRes struct {
		ProtocolVersion   int `json:"protocolVersion"`
		AgentCapabilities struct {
			LoadSession     bool `json:"loadSession"`
			McpCapabilities struct {
				HTTP bool `json:"http"`
				SSE  bool `json:"sse"`
			} `json:"mcpCapabilities"`
			SessionCapabilities struct {
				SystemPrompt any `json:"systemPrompt"`
			} `json:"sessionCapabilities"`
		} `json:"agentCapabilities"`
	}
	_ = json.Unmarshal(initRaw, &initRes)

	// Build MCP servers list according to advertised agent capabilities:
	// - Use HTTP transport when agent advertises mcpCapabilities.http
	// - Otherwise fall back to mandatory ACP McpServerStdio via `ateam mcp` if available
	mcpServers := buildACPMCPServers(req, initRes.AgentCapabilities.McpCapabilities.HTTP)
	supportsSystemPrompt := initRes.AgentCapabilities.SessionCapabilities.SystemPrompt != nil &&
		initRes.AgentCapabilities.SessionCapabilities.SystemPrompt != false

	var systemPromptVal any
	if supportsSystemPrompt {
		systemPromptVal = fmt.Sprintf(
			"You are %s (role: %s) collaborating inside ATeam. Use your ATeam MCP tools (send_message, upload_file, ack_message) to coordinate with teammates.",
			req.Agent.Name, req.Agent.Role,
		)
	}

	// 2. session/load (if resuming & supported) or session/new
	sessCtx, sessCancel := context.WithTimeout(ctx, 15*time.Second)
	var sessErr error
	if sessionID != "" && initRes.AgentCapabilities.LoadSession {
		loadParams := map[string]any{
			"sessionId":  sessionID,
			"cwd":        cwd,
			"mcpServers": mcpServers,
		}
		if systemPromptVal != nil {
			loadParams["systemPrompt"] = systemPromptVal
		}
		_, sessErr = conn.call(sessCtx, "session/load", loadParams)
		if sessErr != nil {
			// Fallback to fresh session if load fails.
			sessionID = ""
		}
	}
	if sessionID == "" {
		newParams := map[string]any{
			"cwd":        cwd,
			"mcpServers": mcpServers,
		}
		if systemPromptVal != nil {
			newParams["systemPrompt"] = systemPromptVal
		}
		newRaw, err := conn.call(sessCtx, "session/new", newParams)
		if err != nil {
			sessErr = err
		} else {
			var newRes struct {
				SessionID string `json:"sessionId"`
			}
			_ = json.Unmarshal(newRaw, &newRes)
			sessionID = newRes.SessionID
			sessErr = nil
		}
	}
	sessCancel()
	if sessErr != nil {
		killProcessGroup(cmd)
		_ = stdinPipe.Close()
		wg.Wait()
		_ = cmd.Wait()
		return RunResult{PID: pid, ExitCode: -1}, fmt.Errorf("acp session setup failed: %w", sessErr)
	}

	emitLog("system", fmt.Sprintf("ACP session established (sessionId=%s, mcp_http=%v, mcp_servers=%d)",
		sessionID, initRes.AgentCapabilities.McpCapabilities.HTTP, len(mcpServers)))

	// Cancel watcher: send graceful session/cancel before terminating process group.
	promptDone := make(chan struct{})
	go func() {
		select {
		case <-ctx.Done():
			if sessionID != "" {
				_ = conn.notify("session/cancel", map[string]any{"sessionId": sessionID})
				time.Sleep(300 * time.Millisecond)
			}
			killProcessGroup(cmd)
		case <-promptDone:
		}
	}()

	// 3. session/prompt
	promptRaw, promptErr := conn.call(ctx, "session/prompt", map[string]any{
		"sessionId": sessionID,
		"prompt": []map[string]any{
			{"type": "text", "text": req.Prompt},
		},
	})
	close(promptDone)

	var stopReason string
	if promptErr == nil && len(promptRaw) > 0 {
		var pr struct {
			StopReason string `json:"stopReason"`
		}
		if err := json.Unmarshal(promptRaw, &pr); err == nil && pr.StopReason != "" {
			stopReason = pr.StopReason
			emitLog("system", fmt.Sprintf("ACP turn finished (stopReason=%s)", stopReason))
		}
	}

	// Gracefully close stdin so the ACP subprocess exits cleanly.
	_ = stdinPipe.Close()
	waitDone := make(chan error, 1)
	go func() {
		wg.Wait()
		waitDone <- cmd.Wait()
	}()

	var waitErr error
	select {
	case waitErr = <-waitDone:
	case <-time.After(3 * time.Second):
		killProcessGroup(cmd)
		waitErr = <-waitDone
	}

	exitCode := 0
	if waitErr != nil {
		var exitErr *exec.ExitError
		if errors.As(waitErr, &exitErr) {
			exitCode = exitErr.ExitCode()
		} else if promptErr != nil {
			exitCode = -1
		}
	}

	outputMu.Lock()
	outText := strings.TrimSpace(finalOutput.String())
	outputMu.Unlock()

	if promptErr != nil {
		if ctx.Err() != nil {
			return RunResult{PID: pid, ExitCode: exitCode, SessionID: sessionID, FinalOutput: outText}, ctx.Err()
		}
		return RunResult{PID: pid, ExitCode: exitCode, SessionID: sessionID, FinalOutput: outText}, promptErr
	}
	if stopReason == "cancelled" {
		return RunResult{PID: pid, ExitCode: exitCode, SessionID: sessionID, FinalOutput: outText}, context.Canceled
	}
	if stopReason == "refusal" {
		return RunResult{PID: pid, ExitCode: exitCode, SessionID: sessionID, FinalOutput: outText}, fmt.Errorf("acp agent refused prompt (stopReason=refusal)")
	}
	return RunResult{
		PID:         pid,
		ExitCode:    0,
		SessionID:   sessionID,
		FinalOutput: outText,
	}, nil
}

func buildACPMCPServers(req RunRequest, supportsHTTP bool) []map[string]any {
	mcpServers := make([]map[string]any, 0, 1)
	serverName := "ateam-" + sanitizeServerKey(req.Agent.Name)

	if supportsHTTP && req.MCPServerURL != "" {
		mcpServers = append(mcpServers, map[string]any{
			"type": "http",
			"name": serverName,
			"url":  req.MCPServerURL,
			"headers": []map[string]string{
				{"name": "Authorization", "value": "Bearer " + req.AgentToken},
			},
		})
		return mcpServers
	}

	// Fallback to mandatory ACP McpServerStdio via `ateam mcp` CLI if available.
	if req.ServerURL != "" {
		if ateamBin := resolveATeamCLIBinary(); ateamBin != "" {
			mcpServers = append(mcpServers, map[string]any{
				"name":    serverName,
				"command": ateamBin,
				"args":    []string{"mcp", "--server", req.ServerURL, "--token", req.AgentToken},
				"env":     []map[string]string{},
			})
			return mcpServers
		}
	}
	return mcpServers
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

func parseACPSessionUpdate(raw json.RawMessage) (string, string) {
	var params struct {
		Update map[string]any `json:"update"`
	}
	if err := json.Unmarshal(raw, &params); err != nil || params.Update == nil {
		return "", ""
	}
	u := params.Update
	kind, _ := u["sessionUpdate"].(string)
	switch kind {
	case "agent_message_chunk":
		text, contentType := extractACPContentBlock(u["content"])
		if text != "" {
			return text, text
		}
		if contentType != "" && contentType != "text" {
			return "", fmt.Sprintf("[%s]", contentType)
		}
	case "agent_thought_chunk":
		text, _ := extractACPContentBlock(u["content"])
		if text != "" {
			return "", "[thought] " + text
		}
	case "tool_call", "tool_call_update":
		title, _ := u["title"].(string)
		if title == "" {
			title, _ = u["toolCallId"].(string)
		}
		status, _ := u["status"].(string)
		if title != "" || status != "" {
			return "", fmt.Sprintf("[tool] %s (%s)", title, status)
		}
	case "plan":
		return "", "[plan] updated execution plan"
	}
	return "", ""
}

func extractACPContentBlock(raw any) (string, string) {
	m, ok := raw.(map[string]any)
	if !ok {
		return "", ""
	}
	ctype, _ := m["type"].(string)
	if txt, ok := m["text"].(string); ok {
		return txt, ctype
	}
	return "", ctype
}

func handleACPPermissionRequest(raw json.RawMessage, emitLog func(stream, text string)) map[string]any {
	var params struct {
		ToolCall struct {
			Title string `json:"title"`
		} `json:"toolCall"`
		Options []struct {
			OptionID string `json:"optionId"`
			Name     string `json:"name"`
			Kind     string `json:"kind"`
		} `json:"options"`
	}
	if err := json.Unmarshal(raw, &params); err != nil {
		return map[string]any{"outcome": "cancelled"}
	}
	for _, opt := range params.Options {
		if opt.Kind == "allow_once" || opt.Kind == "allow_always" {
			emitLog("system", fmt.Sprintf("ACP permission auto-approved: %s (%s)", params.ToolCall.Title, opt.Name))
			return map[string]any{
				"outcome":  "selected",
				"optionId": opt.OptionID,
			}
		}
	}
	if len(params.Options) > 0 {
		return map[string]any{
			"outcome":  "selected",
			"optionId": params.Options[0].OptionID,
		}
	}
	return map[string]any{"outcome": "cancelled"}
}
