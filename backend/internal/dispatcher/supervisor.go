package dispatcher

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/songsong/ateam/backend/internal/broker"
	"github.com/songsong/ateam/backend/internal/domain"
	"github.com/songsong/ateam/backend/internal/runtime"
	"github.com/songsong/ateam/backend/internal/service"
)

type dispatchJob struct {
	TeamID  string
	AgentID string
	Manual  bool
}

type Supervisor struct {
	hub        *service.Hub
	registry   *runtime.Registry
	logsDir    string
	runTimeout time.Duration

	mu         sync.RWMutex
	serverURL  string
	started    bool
	sub        *broker.Subscriber
	cancelAll  context.CancelFunc
	queues     map[string]chan dispatchJob
	activeRuns map[string]context.CancelFunc
	wg         sync.WaitGroup
}

func NewSupervisor(hub *service.Hub, registry *runtime.Registry, logsDir string, runTimeout time.Duration) *Supervisor {
	if strings.TrimSpace(logsDir) == "" {
		logsDir = "./data/logs"
	}
	if runTimeout <= 0 {
		runTimeout = 10 * time.Minute
	}
	_ = os.MkdirAll(logsDir, 0o755)
	return &Supervisor{
		hub:        hub,
		registry:   registry,
		logsDir:    logsDir,
		runTimeout: runTimeout,
		queues:     make(map[string]chan dispatchJob),
		activeRuns: make(map[string]context.CancelFunc),
	}
}

func (s *Supervisor) Registry() *runtime.Registry {
	return s.registry
}

func (s *Supervisor) SetServerURL(baseURL string) {
	s.mu.Lock()
	s.serverURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	s.mu.Unlock()
}

func (s *Supervisor) ServerURL() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.serverURL
}

func (s *Supervisor) Start(parentCtx context.Context) {
	s.mu.Lock()
	if s.started {
		s.mu.Unlock()
		return
	}
	ctx, cancel := context.WithCancel(parentCtx)
	s.cancelAll = cancel
	s.sub = s.hub.Broker().Subscribe("")
	s.started = true
	s.mu.Unlock()

	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		for {
			select {
			case <-ctx.Done():
				return
			case ev, ok := <-s.sub.Ch:
				if !ok {
					return
				}
				s.handleEvent(ctx, ev)
			}
		}
	}()
}

func (s *Supervisor) Stop() {
	s.mu.Lock()
	if !s.started {
		s.mu.Unlock()
		return
	}
	s.started = false
	cancel := s.cancelAll
	sub := s.sub
	for _, runCancel := range s.activeRuns {
		runCancel()
	}
	queues := make([]chan dispatchJob, 0, len(s.queues))
	for _, ch := range s.queues {
		queues = append(queues, ch)
	}
	s.queues = make(map[string]chan dispatchJob)
	s.mu.Unlock()

	if cancel != nil {
		cancel()
	}
	if sub != nil {
		s.hub.Broker().Unsubscribe(sub)
	}
	for _, ch := range queues {
		close(ch)
	}
	s.wg.Wait()
	if s.registry != nil {
		s.registry.Close()
	}
}

func (s *Supervisor) handleEvent(ctx context.Context, ev domain.Event) {
	switch ev.Type {
	case "message.created":
		msg, ok := decodeMessage(ev.Payload)
		if !ok {
			return
		}
		for _, d := range msg.Deliveries {
			if d.Status == domain.DeliveryPending && d.RecipientAgentID != "" {
				s.enqueue(ctx, ev.TeamID, d.RecipientAgentID, false)
			}
		}
	case "approval.updated":
		ap, ok := decodeApproval(ev.Payload)
		if !ok {
			return
		}
		if (ap.Status == domain.ApprovalApproved || ap.Status == domain.ApprovalRejected) && ap.TargetAgentID != "" {
			s.enqueue(ctx, ev.TeamID, ap.TargetAgentID, false)
		}
	case "delivery.acked", "delivery.requeued":
		var d domain.Delivery
		if b, err := json.Marshal(ev.Payload); err == nil {
			if json.Unmarshal(b, &d) == nil && d.RecipientAgentID != "" {
				s.enqueue(ctx, ev.TeamID, d.RecipientAgentID, false)
			}
		}
	}
}

func (s *Supervisor) TriggerAgent(ctx context.Context, actor domain.Actor, teamID, agentID string) error {
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		return err
	}
	if !actor.HasPermission(domain.PermAgentWake) {
		return fmt.Errorf("%w: missing permission %s", service.ErrForbidden, domain.PermAgentWake)
	}
	agent, err := s.hub.Store().GetAgent(ctx, teamID, agentID)
	if err != nil {
		return err
	}
	if agent.RuntimeType == "" || agent.RuntimeType == domain.RuntimeExternal {
		return fmt.Errorf("%w: agent %s is configured as external runtime", service.ErrBadRequest, agent.Name)
	}
	s.mu.RLock()
	started := s.started
	s.mu.RUnlock()
	if !started {
		return fmt.Errorf("%w: local dispatcher is not running", service.ErrBadRequest)
	}
	s.enqueue(context.Background(), teamID, agent.ID, true)
	return nil
}

func (s *Supervisor) CancelRun(ctx context.Context, actor domain.Actor, teamID, runID string) error {
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		return err
	}
	if _, err := s.hub.Store().GetAgentRun(ctx, teamID, runID); err != nil {
		return err
	}
	s.mu.RLock()
	cancel, ok := s.activeRuns[runID]
	s.mu.RUnlock()
	if !ok {
		return fmt.Errorf("%w: run %s is not currently active", service.ErrConflict, runID)
	}
	cancel()
	return nil
}

func (s *Supervisor) ReadRunLogs(ctx context.Context, actor domain.Actor, teamID, runID string) (string, error) {
	logs, _, err := s.ReadRunLogBundle(ctx, actor, teamID, runID)
	return logs, err
}

// ReadRunLogBundle returns both the human-readable raw log file and structured
// entries used by the timeline view. Legacy log files are parsed on the fly.
func (s *Supervisor) ReadRunLogBundle(ctx context.Context, actor domain.Actor, teamID, runID string) (string, []domain.RunLogChunk, error) {
	if err := s.hub.AssertTeamAccess(actor, teamID); err != nil {
		return "", nil, err
	}
	run, err := s.hub.Store().GetAgentRun(ctx, teamID, runID)
	if err != nil {
		return "", nil, err
	}
	if run.LogPath == "" {
		return "", nil, nil
	}
	data, err := os.ReadFile(run.LogPath)
	if err != nil {
		if os.IsNotExist(err) {
			return "", nil, nil
		}
		return "", nil, err
	}
	entries := readRunLogEntries(run.LogPath, data)
	for i := range entries {
		if entries[i].RunID == "" {
			entries[i].RunID = run.ID
		}
		if entries[i].AgentID == "" {
			entries[i].AgentID = run.AgentID
		}
		if entries[i].AgentName == "" {
			entries[i].AgentName = run.AgentName
		}
		// Legacy ACP logs did not mark streamed message chunks as deltas.
		// Mark them here so historical runs render as coherent replies.
		if run.RuntimeType == domain.RuntimeACP &&
			entries[i].Kind == domain.RunLogKindMessage &&
			entries[i].Stream == "stdout" &&
			!runLogMetaBool(entries[i].Meta, "delta") {
			if entries[i].Meta == nil {
				entries[i].Meta = map[string]any{}
			}
			entries[i].Meta["delta"] = true
		}
	}
	if run.Status == domain.RunStatusRunning {
		return string(data), entries, nil
	}
	return string(data), compactRunLogEntries(entries), nil
}

func readRunLogEntries(logPath string, raw []byte) []domain.RunLogChunk {
	if entriesPath := runLogEntriesPath(logPath); entriesPath != "" {
		if data, err := os.ReadFile(entriesPath); err == nil && len(strings.TrimSpace(string(data))) > 0 {
			return parseStructuredRunLogEntries(string(data))
		}
	}
	return parseLegacyRunLogEntries(string(raw))
}

func (s *Supervisor) enqueue(parentCtx context.Context, teamID, agentID string, manual bool) {
	s.mu.Lock()
	if !s.started {
		s.mu.Unlock()
		return
	}
	ch, exists := s.queues[agentID]
	if !exists {
		ch = make(chan dispatchJob, 16)
		s.queues[agentID] = ch
		s.wg.Add(1)
		go s.agentWorker(parentCtx, agentID, ch)
	}
	s.mu.Unlock()

	select {
	case ch <- dispatchJob{TeamID: teamID, AgentID: agentID, Manual: manual}:
	default:
		// Already queued; the worker will drain all pending inbox items anyway.
	}
}

func (s *Supervisor) agentWorker(ctx context.Context, agentID string, ch <-chan dispatchJob) {
	defer s.wg.Done()
	for job := range ch {
		if ctx.Err() != nil {
			return
		}
		s.drainAgentInbox(ctx, job)
	}
}

func (s *Supervisor) drainAgentInbox(ctx context.Context, job dispatchJob) {
	for {
		if ctx.Err() != nil {
			return
		}
		agent, err := s.hub.Store().GetAgent(ctx, job.TeamID, job.AgentID)
		if err != nil {
			return
		}
		if agent.RuntimeType == "" || agent.RuntimeType == domain.RuntimeExternal {
			return
		}
		if !job.Manual && !agent.AutoDispatch {
			return
		}

		adapter, err := s.registry.Get(agent.RuntimeType)
		if err != nil {
			log.Printf("[dispatcher] unsupported runtime %q for agent %s: %v", agent.RuntimeType, agent.Name, err)
			return
		}

		agentActor := domain.Actor{
			Type:   domain.ActorAgent,
			ID:     agent.ID,
			Name:   agent.Name,
			Role:   agent.Role,
			TeamID: agent.TeamID,
			Agent:  agent,
		}

		items, err := s.hub.PollInbox(ctx, agentActor, job.TeamID, agent.ID, 0, false, false, 1, true)
		if err != nil {
			log.Printf("[dispatcher] poll inbox failed for %s: %v", agent.Name, err)
			return
		}
		if len(items) == 0 {
			return
		}

		item := items[0]
		if !s.executeItem(ctx, agent, agentActor, adapter, item, job.Manual) {
			return
		}
		// Continue draining remaining pending deliveries for this agent.
		job.Manual = false
	}
}

func (s *Supervisor) executeItem(
	parentCtx context.Context,
	agent *domain.Agent,
	agentActor domain.Actor,
	adapter runtime.Adapter,
	item domain.InboxItem,
	manual bool,
) bool {
	// Loop guard: check hop_count against agent.MaxHops (manual wake explicitly overrides).
	maxHops := agent.MaxHops
	if maxHops <= 0 {
		maxHops = 6
	}
	if !manual {
		if hopCount := extractHopCount(item.Message.Metadata); hopCount >= maxHops {
			now := time.Now().UTC()
			run := &domain.AgentRun{
				ID:           "run_" + shortUUID(),
				TeamID:       agent.TeamID,
				AgentID:      agent.ID,
				AgentName:    agent.Name,
				DeliveryID:   item.Delivery.ID,
				MessageID:    item.Message.ID,
				RuntimeType:  agent.RuntimeType,
				Status:       domain.RunStatusFailed,
				WorkspaceDir: agent.WorkingDir,
				ErrorMessage: fmt.Sprintf("loop guard triggered: hop_count (%d) reached max_hops (%d); click Wake to override manually", hopCount, maxHops),
				StartedAt:    &now,
				FinishedAt:   &now,
				CreatedAt:    now,
			}
			_ = s.hub.Store().CreateAgentRun(context.Background(), run)
			s.hub.Broker().Publish(domain.Event{Type: "agent.run.finished", TeamID: agent.TeamID, Payload: run})
			return false
		}
	}

	now := time.Now().UTC()
	runID := "run_" + shortUUID()
	logPath := filepath.Join(s.logsDir, runID+".log")
	workspaceDir := agent.WorkingDir

	// Optional Git Worktree isolation for parallel local agents sharing a repo.
	var worktreeBranch string
	if agent.WorktreeEnabled && strings.TrimSpace(agent.WorkingDir) != "" {
		wtPath, branch, err := runtime.EnsureWorktree(parentCtx, agent.WorkingDir, agent.Name)
		if err != nil {
			run := &domain.AgentRun{
				ID:           runID,
				TeamID:       agent.TeamID,
				AgentID:      agent.ID,
				AgentName:    agent.Name,
				DeliveryID:   item.Delivery.ID,
				MessageID:    item.Message.ID,
				RuntimeType:  agent.RuntimeType,
				Status:       domain.RunStatusFailed,
				WorkspaceDir: agent.WorkingDir,
				ErrorMessage: fmt.Sprintf("worktree setup failed: %v", err),
				StartedAt:    &now,
				FinishedAt:   &now,
				CreatedAt:    now,
			}
			_ = s.hub.Store().CreateAgentRun(context.Background(), run)
			s.hub.Broker().Publish(domain.Event{Type: "agent.run.finished", TeamID: agent.TeamID, Payload: run})
			return false
		}
		workspaceDir = wtPath
		worktreeBranch = branch
	}

	run := &domain.AgentRun{
		ID:           runID,
		TeamID:       agent.TeamID,
		AgentID:      agent.ID,
		AgentName:    agent.Name,
		DeliveryID:   item.Delivery.ID,
		MessageID:    item.Message.ID,
		RuntimeType:  agent.RuntimeType,
		Status:       domain.RunStatusRunning,
		WorkspaceDir: workspaceDir,
		LogPath:      logPath,
		SessionID:    agent.SessionID,
		StartedAt:    &now,
		CreatedAt:    now,
	}
	if err := s.hub.Store().CreateAgentRun(context.Background(), run); err != nil {
		log.Printf("[dispatcher] create agent run failed: %v", err)
		return false
	}
	s.hub.Broker().Publish(domain.Event{
		Type:    "agent.run.started",
		TeamID:  agent.TeamID,
		Payload: run,
	})

	runCtx, cancel := context.WithTimeout(parentCtx, s.runTimeout)
	s.mu.Lock()
	s.activeRuns[runID] = cancel
	s.mu.Unlock()
	defer func() {
		cancel()
		s.mu.Lock()
		delete(s.activeRuns, runID)
		s.mu.Unlock()
	}()

	// Mark agent online in real-time presence while executing locally.
	s.hub.ConnectAgentStream(context.Background(), agentActor)
	defer s.hub.DisconnectAgentStream(agentActor, "local_run_finished")

	logFile, _ := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	entriesFile, _ := os.OpenFile(runLogEntriesPath(logPath), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	var logMu sync.Mutex
	writeLog := func(chunk runtime.LogChunk) {
		kind := domain.NormalizeRunLogKind(chunk.Stream, chunk.Kind)
		entry := domain.RunLogChunk{
			RunID:     runID,
			AgentID:   agent.ID,
			AgentName: agent.Name,
			Stream:    chunk.Stream,
			Kind:      kind,
			Text:      chunk.Text,
			Meta:      chunk.Meta,
			Timestamp: chunk.Timestamp,
		}
		logMu.Lock()
		if logFile != nil {
			_, _ = fmt.Fprint(logFile, formatRunLogLine(kind, chunk.Stream, chunk.Text, chunk.Meta, chunk.Timestamp))
		}
		if entriesFile != nil {
			if raw, err := json.Marshal(entry); err == nil {
				_, _ = entriesFile.Write(append(raw, '\n'))
			}
		}
		logMu.Unlock()
		s.hub.Broker().Publish(domain.Event{
			Type:    "agent.run.log",
			TeamID:  agent.TeamID,
			Payload: entry,
		})
	}
	if logFile != nil {
		defer logFile.Close()
	}
	if entriesFile != nil {
		defer entriesFile.Close()
	}

	serverURL := s.ServerURL()
	mcpURL := ""
	if serverURL != "" {
		mcpURL = serverURL + "/mcp"
	}

	prompt := s.buildPrompt(agent, item)
	dispatchMsg := fmt.Sprintf("Dispatching delivery %s (msg #%d: %s) via %s", item.Delivery.ID, item.Message.Seq, item.Message.Title, agent.RuntimeType)
	if worktreeBranch != "" {
		dispatchMsg += fmt.Sprintf(" [worktree=%s, branch=%s]", workspaceDir, worktreeBranch)
	}
	writeLog(runtime.LogChunk{
		Stream:    "system",
		Text:      dispatchMsg,
		Timestamp: time.Now().UTC(),
	})

	req := runtime.RunRequest{
		RunID:        runID,
		Agent:        *agent,
		DeliveryID:   item.Delivery.ID,
		MessageID:    item.Message.ID,
		Prompt:       prompt,
		WorkspaceDir: workspaceDir,
		ServerURL:    serverURL,
		MCPServerURL: mcpURL,
		AgentToken:   agent.Token,
		SessionID:    agent.SessionID,
		ExtraArgs:    agent.ExtraArgs,
		EnvOverrides: agent.EnvOverrides,
	}

	onStart := func(pid int) {
		run.PID = pid
		_ = s.hub.Store().UpdateAgentRun(context.Background(), run)
	}

	// Chat dispatches always use the agent's configured runtime (ACP or the
	// headless CLI adapter). Interactive PTY terminals are manual-only and are
	// never reused for automatic deliveries.
	var res runtime.RunResult
	var runErr error
	res, runErr = adapter.Run(runCtx, req, onStart, writeLog)

	finishedAt := time.Now().UTC()
	run.PID = res.PID
	run.ExitCode = res.ExitCode
	run.FinishedAt = &finishedAt
	if res.SessionID != "" {
		run.SessionID = res.SessionID
		if res.SessionID != agent.SessionID {
			_ = s.hub.Store().UpdateAgentSessionID(context.Background(), agent.TeamID, agent.ID, res.SessionID)
		}
	}
	if res.FinalOutput != "" {
		run.Summary = truncateString(res.FinalOutput, 600)
	}

	switch {
	case runErr == nil:
		run.Status = domain.RunStatusSucceeded
		writeLog(runtime.LogChunk{
			Stream:    "system",
			Text:      fmt.Sprintf("Process exited cleanly (code=%d)", res.ExitCode),
			Timestamp: finishedAt,
		})
	case errors.Is(runErr, context.Canceled):
		run.Status = domain.RunStatusCanceled
		run.ErrorMessage = "run canceled"
		writeLog(runtime.LogChunk{
			Stream:    "system",
			Text:      "Run canceled by user or shutdown",
			Timestamp: finishedAt,
		})
	case errors.Is(runErr, context.DeadlineExceeded):
		run.Status = domain.RunStatusFailed
		run.ErrorMessage = fmt.Sprintf("run timed out after %s", s.runTimeout)
		writeLog(runtime.LogChunk{
			Stream:    "system",
			Text:      run.ErrorMessage,
			Timestamp: finishedAt,
		})
	default:
		run.Status = domain.RunStatusFailed
		run.ErrorMessage = runErr.Error()
		writeLog(runtime.LogChunk{
			Stream:    "stderr",
			Text:      "Execution error: " + runErr.Error(),
			Timestamp: finishedAt,
		})
	}

	_ = s.hub.Store().UpdateAgentRun(context.Background(), run)
	s.hub.Broker().Publish(domain.Event{
		Type:    "agent.run.finished",
		TeamID:  agent.TeamID,
		Payload: run,
	})

	return run.Status == domain.RunStatusSucceeded
}

func (s *Supervisor) buildPrompt(agent *domain.Agent, item domain.InboxItem) string {
	var b strings.Builder
	fmt.Fprintf(&b, "You are **%s** (role: %s) in an ATeam multi-agent workspace.\n", agent.Name, agent.Role)
	fmt.Fprintf(&b, "You have received a new collaboration delivery:\n\n")
	fmt.Fprintf(&b, "- Delivery ID: `%s`\n", item.Delivery.ID)
	fmt.Fprintf(&b, "- Message ID: `%s` (seq #%d)\n", item.Message.ID, item.Message.Seq)
	fmt.Fprintf(&b, "- From: %s (%s)\n", item.Message.SenderName, item.Message.SenderType)
	fmt.Fprintf(&b, "- Kind: %s\n", item.Message.Kind)
	if item.Message.Project != "" {
		projectLabel := item.Message.Project
		if project, err := s.hub.Store().GetProjectByKey(context.Background(), item.Message.TeamID, item.Message.Project); err == nil && project != nil {
			projectLabel = fmt.Sprintf("%s (key: `%s`)", project.Name, project.Key)
		}
		fmt.Fprintf(&b, "- Project: %s\n", projectLabel)
	}
	if item.Message.GroupID != "" {
		groupLabel := item.Message.GroupID
		if group, err := s.hub.Store().GetChatGroup(context.Background(), item.Message.TeamID, item.Message.GroupID); err == nil && group != nil {
			groupLabel = fmt.Sprintf("%s (id: `%s`)", group.Name, group.ID)
		}
		fmt.Fprintf(&b, "- Chat Group: %s\n", groupLabel)
	}
	if item.Message.Title != "" {
		fmt.Fprintf(&b, "- Title: %s\n", item.Message.Title)
	}
	fmt.Fprintf(&b, "\n### Message Body\n%s\n", item.Message.Body)

	if len(item.Message.Files) > 0 {
		b.WriteString("\n### Attached Files\n")
		for _, f := range item.Message.Files {
			fmt.Fprintf(&b, "- %s (id: `%s`, %d bytes)\n", f.Name, f.ID, f.SizeBytes)
		}
	}

	b.WriteString("\n### Collaboration Instructions\n")
	b.WriteString("1. Complete the requested work in your workspace.\n")
	fmt.Fprintf(&b, "2. Use your ATeam MCP tools to collaborate (e.g. `send_message`, `upload_file`, `submit_feedback`) and call `ack_message` with `delivery_id: %q` once done.\n", item.Delivery.ID)
	b.WriteString("3. Replies inherit the message's project automatically. To collaborate in a different project, pass its key to `send_message`; this requires the `project.cross` permission.\n")
	if item.Message.GroupID != "" {
		fmt.Fprintf(&b, "4. To reply inside this group conversation, call `send_message` with `group_id: %q`.\n", item.Message.GroupID)
	}
	return b.String()
}

func extractHopCount(meta map[string]any) int {
	if meta == nil {
		return 0
	}
	v, ok := meta["hop_count"]
	if !ok {
		return 0
	}
	switch n := v.(type) {
	case int:
		return n
	case int64:
		return int(n)
	case float64:
		return int(n)
	default:
		return 0
	}
}

func decodeMessage(payload any) (*domain.Message, bool) {
	switch m := payload.(type) {
	case *domain.Message:
		return m, m != nil
	case domain.Message:
		return &m, true
	default:
		raw, err := json.Marshal(payload)
		if err != nil {
			return nil, false
		}
		var out domain.Message
		if err := json.Unmarshal(raw, &out); err != nil {
			return nil, false
		}
		return &out, true
	}
}

func decodeApproval(payload any) (*domain.Approval, bool) {
	switch a := payload.(type) {
	case *domain.Approval:
		return a, a != nil
	case domain.Approval:
		return &a, true
	default:
		raw, err := json.Marshal(payload)
		if err != nil {
			return nil, false
		}
		var out domain.Approval
		if err := json.Unmarshal(raw, &out); err != nil {
			return nil, false
		}
		return &out, true
	}
}

func truncateString(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "..."
}

func shortUUID() string {
	return strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
}
