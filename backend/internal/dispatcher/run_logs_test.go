package dispatcher

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/songsong/ateam/backend/internal/domain"
)

func TestParseLegacyRunLogEntries(t *testing.T) {
	raw := strings.Join([]string{
		"[2026-12-10T10:00:00Z][system] Dispatching delivery",
		"[2026-12-10T10:00:01Z][stdout] [thought] inspecting the repository",
		" with more detail",
		"{\"nested\":true}",
		"[2026-12-10T10:00:02Z][stdout] [tool] Read src/main.ts (in_progress)",
		"[2026-12-10T10:00:03Z][stdout] [tool] Read src/main.ts (completed)",
		"[2026-12-10T10:00:04Z][stdout] [plan] updated execution plan",
		"[2026-12-10T10:00:05Z][stdout] [assistant] done",
		"[2026-12-10T10:00:06Z][stderr] boom",
	}, "\n")

	entries := parseLegacyRunLogEntries(raw)
	if len(entries) != 7 {
		t.Fatalf("expected 7 entries, got %d: %+v", len(entries), entries)
	}
	if entries[1].Kind != domain.RunLogKindThought || entries[1].Text != "inspecting the repository\n with more detail\n{\"nested\":true}" {
		t.Fatalf("unexpected thought entry: %+v", entries[1])
	}
	if entries[2].Kind != domain.RunLogKindTool || entries[2].Text != "Read src/main.ts" {
		t.Fatalf("unexpected tool entry: %+v", entries[2])
	}
	if status, _ := entries[2].Meta["status"].(string); status != "in_progress" {
		t.Fatalf("expected parsed tool status, got: %+v", entries[2].Meta)
	}
	if entries[3].Kind != domain.RunLogKindTool {
		t.Fatalf("expected tool update kind, got: %+v", entries[3])
	}
	if entries[4].Kind != domain.RunLogKindPlan {
		t.Fatalf("expected plan kind, got: %+v", entries[4])
	}
	if entries[5].Kind != domain.RunLogKindMessage || entries[5].Text != "done" {
		t.Fatalf("unexpected assistant entry: %+v", entries[5])
	}
	if entries[6].Kind != domain.RunLogKindStderr {
		t.Fatalf("expected stderr kind, got: %+v", entries[6])
	}
	if entries[0].Timestamp.IsZero() {
		t.Fatal("expected parsed timestamp")
	}
}

func TestParseStructuredRunLogEntries(t *testing.T) {
	entry := domain.RunLogChunk{
		RunID:   "run_1",
		AgentID: "agt_1",
		Stream:  "stdout",
		Kind:    domain.RunLogKindTool,
		Text:    "Edit app.tsx",
		Meta: map[string]any{
			"tool_call_id": "tool_1",
			"status":       "completed",
			"raw_input":    map[string]any{"path": "app.tsx"},
		},
		Timestamp: time.Date(2026, 12, 10, 10, 0, 0, 0, time.UTC),
	}
	raw, err := json.Marshal(entry)
	if err != nil {
		t.Fatalf("marshal entry: %v", err)
	}

	entries := parseStructuredRunLogEntries(string(raw) + "\n{\"partial\":")
	if len(entries) != 1 {
		t.Fatalf("expected partial lines to be skipped, got %+v", entries)
	}
	if entries[0].Kind != domain.RunLogKindTool || entries[0].Meta["tool_call_id"] != "tool_1" {
		t.Fatalf("unexpected parsed entry: %+v", entries[0])
	}
}

func TestFormatRunLogLine(t *testing.T) {
	ts := time.Date(2026, 12, 10, 10, 0, 0, 0, time.UTC)
	line := formatRunLogLine(domain.RunLogKindTool, "stdout", "Read file", map[string]any{"status": "completed"}, ts)
	if line != "[2026-12-10T10:00:00Z][stdout] [tool] Read file (completed)\n" {
		t.Fatalf("unexpected raw log line: %q", line)
	}
	line = formatRunLogLine(domain.RunLogKindThought, "stdout", "thinking", nil, ts)
	if line != "[2026-12-10T10:00:00Z][stdout] [thought] thinking\n" {
		t.Fatalf("unexpected thought log line: %q", line)
	}
}

func TestCompactRunLogEntries(t *testing.T) {
	ts := time.Date(2026, 12, 10, 10, 0, 0, 0, time.UTC)
	entries := []domain.RunLogChunk{
		{Kind: domain.RunLogKindMessage, Stream: "stdout", Text: "hello ", Timestamp: ts, Meta: map[string]any{"delta": true}},
		{Kind: domain.RunLogKindMessage, Stream: "stdout", Text: "world", Timestamp: ts, Meta: map[string]any{"delta": true}},
		{Kind: domain.RunLogKindThought, Stream: "stdout", Text: "think ", Timestamp: ts},
		{Kind: domain.RunLogKindThought, Stream: "stdout", Text: "more", Timestamp: ts},
		{Kind: domain.RunLogKindTool, Stream: "stdout", Text: "execute", Timestamp: ts, Meta: map[string]any{
			"tool_call_id": "tool_1", "title": "execute", "status": "pending",
		}},
		{Kind: domain.RunLogKindTool, Stream: "stdout", Text: "", Timestamp: ts, Meta: map[string]any{
			"tool_call_id": "tool_1", "status": "completed", "raw_output": "ok",
		}},
		{Kind: domain.RunLogKindMessage, Stream: "stdout", Text: "line one", Timestamp: ts},
		{Kind: domain.RunLogKindMessage, Stream: "stdout", Text: "line two", Timestamp: ts},
	}

	compacted := compactRunLogEntries(entries)
	if len(compacted) != 5 {
		t.Fatalf("expected 5 compacted entries, got %d: %+v", len(compacted), compacted)
	}
	if compacted[0].Text != "hello world" {
		t.Fatalf("expected delta messages to merge, got %q", compacted[0].Text)
	}
	if compacted[1].Text != "think more" {
		t.Fatalf("expected thoughts to merge, got %q", compacted[1].Text)
	}
	if status, _ := compacted[2].Meta["status"].(string); status != "completed" {
		t.Fatalf("expected tool update to merge status, got %+v", compacted[2].Meta)
	}
	if compacted[3].Text != "line one" || compacted[4].Text != "line two" {
		t.Fatalf("expected non-delta messages to stay separate, got %+v", compacted[3:])
	}
}
