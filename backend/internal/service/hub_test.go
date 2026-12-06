package service_test

import (
	"context"
	"encoding/json"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/songsong/ateam/backend/internal/broker"
	"github.com/songsong/ateam/backend/internal/domain"
	"github.com/songsong/ateam/backend/internal/mcp"
	"github.com/songsong/ateam/backend/internal/service"
	"github.com/songsong/ateam/backend/internal/store"
)

func setupTestHub(t *testing.T, dbPath string) (*service.Hub, func()) {
	t.Helper()
	st, err := store.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	br := broker.New("", 30*time.Second)
	storageDir := filepath.Join(filepath.Dir(dbPath), "files")
	hub, err := service.NewHub(st, br, storageDir, 5*time.Minute)
	if err != nil {
		t.Fatalf("new hub: %v", err)
	}
	return hub, func() {
		br.Close()
		_ = st.Close()
	}
}

func humanActor() domain.Actor {
	return domain.Actor{Type: domain.ActorHuman, ID: "human_1", Name: "Commander", Role: "commander"}
}

func agentActor(a *domain.Agent) domain.Actor {
	return domain.Actor{Type: domain.ActorAgent, ID: a.ID, Name: a.Name, Role: a.Role, TeamID: a.TeamID, Agent: a}
}

func TestTeamIsolationAndRBAC(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "ateam.db")
	hub, cleanup := setupTestHub(t, dbPath)
	defer cleanup()

	teamA, err := hub.CreateTeam(ctx, humanActor(), service.CreateTeamInput{Name: "Team Alpha"})
	if err != nil {
		t.Fatalf("create team A: %v", err)
	}
	teamB, err := hub.CreateTeam(ctx, humanActor(), service.CreateTeamInput{Name: "Team Beta"})
	if err != nil {
		t.Fatalf("create team B: %v", err)
	}

	devA, err := hub.CreateAgent(ctx, humanActor(), teamA.ID, service.CreateAgentInput{
		Name:         "dev-alpha",
		Role:         domain.RoleDeveloper,
		ApprovalMode: domain.ApprovalModeAuto,
	})
	if err != nil {
		t.Fatalf("create devA: %v", err)
	}
	obsA, err := hub.CreateAgent(ctx, humanActor(), teamA.ID, service.CreateAgentInput{
		Name:         "obs-alpha",
		Role:         domain.RoleObserver,
		ApprovalMode: domain.ApprovalModeAuto,
	})
	if err != nil {
		t.Fatalf("create obsA: %v", err)
	}
	devB, err := hub.CreateAgent(ctx, humanActor(), teamB.ID, service.CreateAgentInput{
		Name:         "dev-beta",
		Role:         domain.RoleDeveloper,
		ApprovalMode: domain.ApprovalModeAuto,
	})
	if err != nil {
		t.Fatalf("create devB: %v", err)
	}

	// Cross-team isolation: devA cannot list Team B's agents or send messages to Team B.
	if _, err := hub.ListAgents(ctx, agentActor(devA), teamB.ID); !errors.Is(err, service.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for cross-team ListAgents, got %v", err)
	}
	if _, err := hub.SendMessage(ctx, agentActor(devA), teamB.ID, service.SendMessageInput{
		TargetType:     domain.TargetAgent,
		TargetAgentIDs: []string{devB.ID},
		Body:           "intrusion",
	}); !errors.Is(err, service.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for cross-team SendMessage, got %v", err)
	}

	// RBAC: Observer cannot send messages or upload files, but CAN submit feedback.
	if _, err := hub.SendMessage(ctx, agentActor(obsA), teamA.ID, service.SendMessageInput{
		TargetType:     domain.TargetAgent,
		TargetAgentIDs: []string{devA.ID},
		Body:           "should fail",
	}); !errors.Is(err, service.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for observer SendMessage, got %v", err)
	}
	if _, err := hub.UploadFile(ctx, agentActor(obsA), teamA.ID, "a.txt", "text/plain", "", strings.NewReader("hi")); !errors.Is(err, service.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for observer UploadFile, got %v", err)
	}
}

func TestApprovalFlowAndBidirectionalFeedback(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "ateam.db")
	hub, cleanup := setupTestHub(t, dbPath)
	defer cleanup()

	team, _ := hub.CreateTeam(ctx, humanActor(), service.CreateTeamInput{Name: "Core"})
	fe, _ := hub.CreateAgent(ctx, humanActor(), team.ID, service.CreateAgentInput{
		Name:         "frontend-agent",
		Role:         domain.RoleDeveloper,
		ApprovalMode: domain.ApprovalModeAuto,
	})
	be, _ := hub.CreateAgent(ctx, humanActor(), team.ID, service.CreateAgentInput{
		Name:          "backend-agent",
		Role:          domain.RoleDeveloper,
		ApprovalMode:  domain.ApprovalModeRequireApproval,
		ApproverScope: domain.ApproverScopeHumanOrAgent,
	})
	reviewer, _ := hub.CreateAgent(ctx, humanActor(), team.ID, service.CreateAgentInput{
		Name:         "reviewer-agent",
		Role:         domain.RoleReviewer,
		ApprovalMode: domain.ApprovalModeAuto,
	})

	// Frontend uploads a spec file and sends a handoff to Backend (require_approval).
	file, err := hub.UploadFile(ctx, agentActor(fe), team.ID, "spec.md", "text/markdown", "API spec", strings.NewReader("# Spec v1"))
	if err != nil {
		t.Fatalf("upload file: %v", err)
	}
	msg, err := hub.SendMessage(ctx, agentActor(fe), team.ID, service.SendMessageInput{
		TargetType:     domain.TargetAgent,
		TargetAgentIDs: []string{be.Name},
		Kind:           domain.MessageKindHandoff,
		Title:          "Implement Spec v1",
		Body:           "Please implement endpoints in spec.md",
		FileIDs:        []string{file.ID},
	})
	if err != nil {
		t.Fatalf("send message: %v", err)
	}

	// Backend should NOT see the message yet because it awaits approval.
	inboxBefore, err := hub.PollInbox(ctx, agentActor(be), team.ID, "", 0, false, true, 10, true)
	if err != nil {
		t.Fatalf("poll inbox before approval: %v", err)
	}
	if len(inboxBefore) != 0 {
		t.Fatalf("expected 0 inbox items before approval, got %d", len(inboxBefore))
	}

	// Developer cannot approve; Reviewer agent CAN approve (human_or_agent).
	apps, err := hub.ListApprovals(ctx, humanActor(), team.ID, domain.ApprovalPending, 10)
	if err != nil || len(apps) != 1 {
		t.Fatalf("expected 1 pending approval, got %d (err=%v)", len(apps), err)
	}
	if _, err := hub.ReviewApproval(ctx, agentActor(fe), team.ID, apps[0].ID, service.ReviewApprovalInput{
		Decision: domain.ApprovalApproved,
	}); !errors.Is(err, service.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for developer reviewing approval, got %v", err)
	}
	if _, err := hub.ReviewApproval(ctx, agentActor(reviewer), team.ID, apps[0].ID, service.ReviewApprovalInput{
		Decision: domain.ApprovalApproved,
		Note:     "Looks solid, go ahead!",
	}); err != nil {
		t.Fatalf("reviewer approve failed: %v", err)
	}

	// Now Backend sees the message + attachment in inbox!
	inboxAfter, err := hub.PollInbox(ctx, agentActor(be), team.ID, "", 0, false, true, 10, true)
	if err != nil || len(inboxAfter) != 1 {
		t.Fatalf("expected 1 inbox item after approval, got %d (err=%v)", len(inboxAfter), err)
	}
	if len(inboxAfter[0].Message.Files) != 1 || inboxAfter[0].Message.Files[0].ID != file.ID {
		t.Fatalf("expected attached file %s on delivered message", file.ID)
	}

	// Bidirectional feedback: Human leaves a suggestion on the message -> Frontend receives durable notice.
	if _, err := hub.CreateFeedback(ctx, humanActor(), team.ID, service.CreateFeedbackInput{
		MessageID: msg.ID,
		Kind:      domain.FeedbackSuggestion,
		Content:   "Also add pagination cursor to GET /items",
	}); err != nil {
		t.Fatalf("create feedback: %v", err)
	}

	feInbox, err := hub.PollInbox(ctx, agentActor(fe), team.ID, "", 0, false, true, 10, true)
	if err != nil {
		t.Fatalf("poll fe inbox: %v", err)
	}
	// Expect both approval_notice and feedback_notice!
	if len(feInbox) < 2 {
		t.Fatalf("expected at least 2 durable notices (approval + feedback) in frontend inbox, got %d", len(feInbox))
	}
}

func TestPersistenceAndOfflineRedelivery(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "persist.db")

	// Phase 1: Send message while recipient is offline, then simulate full server restart!
	hub1, cleanup1 := setupTestHub(t, dbPath)
	team, _ := hub1.CreateTeam(ctx, humanActor(), service.CreateTeamInput{Name: "PersistTeam"})
	sender, _ := hub1.CreateAgent(ctx, humanActor(), team.ID, service.CreateAgentInput{Name: "sender", Role: domain.RoleLead, ApprovalMode: domain.ApprovalModeAuto})
	worker, _ := hub1.CreateAgent(ctx, humanActor(), team.ID, service.CreateAgentInput{Name: "worker", Role: domain.RoleDeveloper, ApprovalMode: domain.ApprovalModeAuto})

	_, err := hub1.SendMessage(ctx, agentActor(sender), team.ID, service.SendMessageInput{
		TargetType:     domain.TargetAgent,
		TargetAgentIDs: []string{worker.ID},
		Kind:           domain.MessageKindTask,
		Title:          "Offline Task",
		Body:           "Must survive restart and offline reconnect",
	})
	if err != nil {
		t.Fatalf("send offline msg: %v", err)
	}
	cleanup1()

	// Phase 2: Reopen DB from disk; worker comes online and pulls inbox.
	hub2, cleanup2 := setupTestHub(t, dbPath)
	defer cleanup2()

	reloadedWorker, err := hub2.Store().GetAgentByToken(ctx, worker.Token)
	if err != nil {
		t.Fatalf("reload worker by token: %v", err)
	}

	// First poll (simulates agent fetching and crashing before ack).
	items1, err := hub2.PollInbox(ctx, agentActor(reloadedWorker), team.ID, "", 0, false, true, 10, true)
	if err != nil || len(items1) != 1 {
		t.Fatalf("expected 1 persisted item on first reconnect, got %d (err=%v)", len(items1), err)
	}
	if items1[0].Delivery.Attempts != 1 {
		t.Fatalf("expected attempts=1, got %d", items1[0].Delivery.Attempts)
	}

	// Second poll after reconnect WITHOUT ack -> must redeliver!
	items2, err := hub2.PollInbox(ctx, agentActor(reloadedWorker), team.ID, "", 0, false, true, 10, true)
	if err != nil || len(items2) != 1 {
		t.Fatalf("expected redelivery of unacked item, got %d", len(items2))
	}
	if items2[0].Delivery.Attempts != 2 {
		t.Fatalf("expected attempts=2 on redelivery, got %d", items2[0].Delivery.Attempts)
	}

	// Ack delivery -> no longer returned in normal poll, but still replayable!
	if _, err := hub2.AckDelivery(ctx, agentActor(reloadedWorker), team.ID, items2[0].Delivery.ID, "completed"); err != nil {
		t.Fatalf("ack failed: %v", err)
	}
	items3, _ := hub2.PollInbox(ctx, agentActor(reloadedWorker), team.ID, "", 0, false, true, 10, true)
	if len(items3) != 0 {
		t.Fatalf("expected 0 items after ack, got %d", len(items3))
	}
	replayed, _ := hub2.PollInbox(ctx, agentActor(reloadedWorker), team.ID, "", 0, true, true, 10, false)
	if len(replayed) != 1 {
		t.Fatalf("expected 1 replayed item with includeAcked=true, got %d", len(replayed))
	}
}

func TestMCPProtocolFlow(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "mcp.db")
	hub, cleanup := setupTestHub(t, dbPath)
	defer cleanup()

	team, _ := hub.CreateTeam(ctx, humanActor(), service.CreateTeamInput{Name: "MCPTeam"})
	a1, _ := hub.CreateAgent(ctx, humanActor(), team.ID, service.CreateAgentInput{Name: "agent-one", Role: domain.RoleLead, ApprovalMode: domain.ApprovalModeAuto})
	a2, _ := hub.CreateAgent(ctx, humanActor(), team.ID, service.CreateAgentInput{Name: "agent-two", Role: domain.RoleDeveloper, ApprovalMode: domain.ApprovalModeAuto})

	disp := mcp.NewDispatcher(hub)

	// 1. tools/list
	listResp := disp.Handle(ctx, agentActor(a1), mcp.Request{
		JSONRPC: "2.0",
		ID:      json.RawMessage(`1`),
		Method:  "tools/list",
	})
	if listResp == nil || listResp.Error != nil {
		t.Fatalf("tools/list failed: %+v", listResp)
	}

	// 2. agent-one calls send_message via MCP
	params, _ := json.Marshal(map[string]any{
		"name": "send_message",
		"arguments": map[string]any{
			"target_type":      "agent",
			"target_agent_ids": []string{"agent-two"},
			"title":            "Hello via MCP",
			"body":             "Direct agent-to-agent sync over MCP!",
		},
	})
	sendResp := disp.Handle(ctx, agentActor(a1), mcp.Request{
		JSONRPC: "2.0",
		ID:      json.RawMessage(`2`),
		Method:  "tools/call",
		Params:  params,
	})
	if sendResp == nil || sendResp.Error != nil {
		t.Fatalf("mcp send_message failed: %+v", sendResp)
	}

	// 3. agent-two polls inbox via MCP
	pollParams, _ := json.Marshal(map[string]any{
		"name":      "poll_inbox",
		"arguments": map[string]any{},
	})
	pollResp := disp.Handle(ctx, agentActor(a2), mcp.Request{
		JSONRPC: "2.0",
		ID:      json.RawMessage(`3`),
		Method:  "tools/call",
		Params:  pollParams,
	})
	if pollResp == nil || pollResp.Error != nil {
		t.Fatalf("mcp poll_inbox failed: %+v", pollResp)
	}
	b, _ := json.Marshal(pollResp.Result)
	if !strings.Contains(string(b), "Hello via MCP") {
		t.Fatalf("expected MCP poll_inbox to contain 'Hello via MCP', got %s", string(b))
	}
}
