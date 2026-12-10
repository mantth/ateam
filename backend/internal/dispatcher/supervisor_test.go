package dispatcher

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/songsong/ateam/backend/internal/broker"
	"github.com/songsong/ateam/backend/internal/domain"
	"github.com/songsong/ateam/backend/internal/runtime"
	"github.com/songsong/ateam/backend/internal/service"
	"github.com/songsong/ateam/backend/internal/store"
)

func setupTestSupervisor(t *testing.T) (*service.Hub, *Supervisor, domain.Actor) {
	t.Helper()
	st, err := store.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	br := broker.New("", 30*time.Second)
	t.Cleanup(func() { br.Close() })

	hub, err := service.NewHub(st, br, t.TempDir(), 60*time.Second)
	if err != nil {
		t.Fatalf("new hub: %v", err)
	}

	reg := runtime.NewRegistry()
	sup := NewSupervisor(hub, reg, t.TempDir(), 15*time.Second)
	sup.SetServerURL("http://127.0.0.1:18080")
	sup.Start(context.Background())
	t.Cleanup(func() { sup.Stop() })

	human := domain.Actor{
		Type: domain.ActorHuman,
		ID:   "human_commander",
		Name: "Commander",
		Role: "commander",
	}
	return hub, sup, human
}

func TestSupervisorAutoDispatchAndRunHistory(t *testing.T) {
	ctx := context.Background()
	hub, sup, human := setupTestSupervisor(t)

	team, err := hub.CreateTeam(ctx, human, service.CreateTeamInput{Name: "Local Team", Slug: "local-team"})
	if err != nil {
		t.Fatalf("create team: %v", err)
	}

	agent, err := hub.CreateAgent(ctx, human, team.ID, service.CreateAgentInput{
		Name:          "local-worker",
		Role:          domain.RoleDeveloper,
		ApprovalMode:  domain.ApprovalModeAuto,
		ApproverScope: domain.ApproverScopeAnyMember,
		RuntimeType:   domain.RuntimeCustomCmd,
		BinaryPath:    "/bin/sh",
		ExtraArgs:     []string{"-c", `echo "handled:$ATEAM_AGENT_NAME:$ATEAM_DELIVERY_ID"`},
		AutoDispatch:  true,
	})
	if err != nil {
		t.Fatalf("create agent: %v", err)
	}

	_, err = hub.SendMessage(ctx, human, team.ID, service.SendMessageInput{
		TargetType:     domain.TargetAgent,
		TargetAgentIDs: []string{agent.ID},
		Kind:           domain.MessageKindTask,
		Title:          "Run local task",
		Body:           "Please process this locally",
	})
	if err != nil {
		t.Fatalf("send message: %v", err)
	}

	deadline := time.Now().Add(5 * time.Second)
	var finished *domain.AgentRun
	for time.Now().Before(deadline) {
		runs, err := hub.ListAgentRuns(ctx, human, team.ID, agent.ID, "", 10, 0)
		if err == nil && len(runs) > 0 && runs[0].Status == domain.RunStatusSucceeded {
			r := runs[0]
			finished = &r
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if finished == nil {
		runs, _ := hub.ListAgentRuns(ctx, human, team.ID, agent.ID, "", 10, 0)
		t.Fatalf("expected auto-dispatched run to succeed within timeout; got runs=%+v", runs)
	}
	if !strings.Contains(finished.Summary, "handled:local-worker:") {
		t.Fatalf("unexpected run summary: %q", finished.Summary)
	}

	logs, err := sup.ReadRunLogs(ctx, human, team.ID, finished.ID)
	if err != nil {
		t.Fatalf("ReadRunLogs failed: %v", err)
	}
	if !strings.Contains(logs, "handled:local-worker:") {
		t.Fatalf("expected output in persisted run logs, got: %s", logs)
	}
	_, entries, err := sup.ReadRunLogBundle(ctx, human, team.ID, finished.ID)
	if err != nil {
		t.Fatalf("ReadRunLogBundle failed: %v", err)
	}
	messageSeen := false
	for _, entry := range entries {
		if entry.Kind == domain.RunLogKindMessage && strings.Contains(entry.Text, "handled:local-worker:") {
			messageSeen = true
		}
	}
	if !messageSeen {
		t.Fatalf("expected structured message entry in persisted logs, got: %+v", entries)
	}
}

func TestSupervisorLoopGuard(t *testing.T) {
	ctx := context.Background()
	hub, _, human := setupTestSupervisor(t)

	team, err := hub.CreateTeam(ctx, human, service.CreateTeamInput{Name: "Guard Team", Slug: "guard-team"})
	if err != nil {
		t.Fatalf("create team: %v", err)
	}

	agent, err := hub.CreateAgent(ctx, human, team.ID, service.CreateAgentInput{
		Name:          "loop-agent",
		Role:          domain.RoleDeveloper,
		ApprovalMode:  domain.ApprovalModeAuto,
		ApproverScope: domain.ApproverScopeAnyMember,
		RuntimeType:   domain.RuntimeCustomCmd,
		BinaryPath:    "/bin/sh",
		ExtraArgs:     []string{"-c", "echo should-not-run"},
		AutoDispatch:  true,
		MaxHops:       3,
	})
	if err != nil {
		t.Fatalf("create agent: %v", err)
	}

	_, err = hub.SendMessage(ctx, human, team.ID, service.SendMessageInput{
		TargetType:     domain.TargetAgent,
		TargetAgentIDs: []string{agent.ID},
		Kind:           domain.MessageKindTask,
		Title:          "Looping message",
		Body:           "hop limit test",
		Metadata:       map[string]any{"hop_count": 3},
	})
	if err != nil {
		t.Fatalf("send message: %v", err)
	}

	deadline := time.Now().Add(3 * time.Second)
	var failedRun *domain.AgentRun
	for time.Now().Before(deadline) {
		runs, err := hub.ListAgentRuns(ctx, human, team.ID, agent.ID, "", 10, 0)
		if err == nil && len(runs) > 0 && runs[0].Status == domain.RunStatusFailed {
			r := runs[0]
			failedRun = &r
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if failedRun == nil {
		t.Fatalf("expected loop guard to fail the run")
	}
	if !strings.Contains(failedRun.ErrorMessage, "loop guard triggered") {
		t.Fatalf("expected loop guard error message, got: %q", failedRun.ErrorMessage)
	}
}

func TestSupervisorWakeRequiresPermission(t *testing.T) {
	ctx := context.Background()
	hub, sup, human := setupTestSupervisor(t)

	team, err := hub.CreateTeam(ctx, human, service.CreateTeamInput{Name: "Wake Team", Slug: "wake-team"})
	if err != nil {
		t.Fatalf("create team: %v", err)
	}
	target, err := hub.CreateAgent(ctx, human, team.ID, service.CreateAgentInput{
		Name:          "target-agent",
		Role:          domain.RoleDeveloper,
		ApprovalMode:  domain.ApprovalModeAuto,
		ApproverScope: domain.ApproverScopeAnyMember,
		RuntimeType:   domain.RuntimeCustomCmd,
		BinaryPath:    "/bin/true",
	})
	if err != nil {
		t.Fatalf("create target agent: %v", err)
	}
	waker, err := hub.CreateAgent(ctx, human, team.ID, service.CreateAgentInput{
		Name:          "waker-agent",
		Role:          domain.RoleDeveloper,
		ApprovalMode:  domain.ApprovalModeAuto,
		ApproverScope: domain.ApproverScopeAnyMember,
		RuntimeType:   domain.RuntimeExternal,
	})
	if err != nil {
		t.Fatalf("create waker agent: %v", err)
	}

	noWake := []string{domain.PermMessageSend, domain.PermFileRead}
	stripped, err := hub.UpdateAgent(ctx, human, team.ID, waker.ID, service.UpdateAgentInput{Permissions: noWake})
	if err != nil {
		t.Fatalf("remove wake permission: %v", err)
	}
	wakerActor := domain.Actor{
		Type:   domain.ActorAgent,
		ID:     waker.ID,
		Name:   waker.Name,
		Role:   waker.Role,
		TeamID: team.ID,
		Agent:  stripped,
	}
	if err := sup.TriggerAgent(ctx, wakerActor, team.ID, target.ID); !errors.Is(err, service.ErrForbidden) {
		t.Fatalf("expected forbidden without agent.wake, got %v", err)
	}

	withWake := append(append([]string{}, noWake...), domain.PermAgentWake)
	updated, err := hub.UpdateAgent(ctx, human, team.ID, waker.ID, service.UpdateAgentInput{Permissions: withWake})
	if err != nil {
		t.Fatalf("grant wake permission: %v", err)
	}
	wakerActor.Agent = updated
	if err := sup.TriggerAgent(ctx, wakerActor, team.ID, target.ID); err != nil {
		t.Fatalf("expected wake to succeed with agent.wake, got %v", err)
	}
}
