package dispatcher

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/songsong/ateam/backend/internal/domain"
)

var legacyRunLogLine = regexp.MustCompile(`^\[([^\]]+)\]\[([^\]]+)\] ?(.*)$`)

var runLogToolStatuses = map[string]bool{
	"pending":     true,
	"in_progress": true,
	"completed":   true,
	"failed":      true,
	"canceled":    true,
	"cancelled":   true,
}

// runLogEntriesPath returns the structured JSONL sidecar next to a run's raw log.
func runLogEntriesPath(logPath string) string {
	if strings.TrimSpace(logPath) == "" {
		return ""
	}
	ext := filepath.Ext(logPath)
	if ext == "" {
		return logPath + ".jsonl"
	}
	return strings.TrimSuffix(logPath, ext) + ".jsonl"
}

// formatRunLogLine renders the human-readable raw log format while preserving
// the structured kind that was emitted by the adapter.
func formatRunLogLine(kind, stream, text string, meta map[string]any, ts time.Time) string {
	display := text
	switch domain.NormalizeRunLogKind(stream, kind) {
	case domain.RunLogKindThought:
		display = "[thought] " + text
	case domain.RunLogKindTool:
		display = "[tool] " + text
		if strings.TrimSpace(text) == "" {
			display = "[tool] tool call"
		}
		if status, _ := meta["status"].(string); status != "" {
			display += " (" + status + ")"
		}
	case domain.RunLogKindPlan:
		display = "[plan] " + text
	}
	return fmt.Sprintf("[%s][%s] %s\n", ts.Format(time.RFC3339), stream, display)
}

// parseStructuredRunLogEntries parses the JSONL sidecar written for new runs.
func parseStructuredRunLogEntries(raw string) []domain.RunLogChunk {
	raw = strings.TrimRight(raw, "\n")
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	lines := strings.Split(raw, "\n")
	entries := make([]domain.RunLogChunk, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimRight(line, "\r")
		if strings.TrimSpace(line) == "" {
			continue
		}
		var entry domain.RunLogChunk
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			continue
		}
		entry.Kind = domain.NormalizeRunLogKind(entry.Stream, entry.Kind)
		entries = append(entries, entry)
	}
	return entries
}

// parseLegacyRunLogEntries parses the original line-oriented log format.
func parseLegacyRunLogEntries(raw string) []domain.RunLogChunk {
	raw = strings.TrimRight(raw, "\n")
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	lines := strings.Split(raw, "\n")
	entries := make([]domain.RunLogChunk, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimRight(line, "\r")
		if strings.TrimSpace(line) == "" {
			if len(entries) > 0 {
				entries[len(entries)-1].Text += "\n"
			}
			continue
		}
		if legacyRunLogLine.MatchString(line) {
			entries = append(entries, parseLegacyRunLogLine(line))
			continue
		}
		// Multi-line chunk text is written verbatim to the raw log file.
		// Attach continuation lines to the previous entry instead of creating
		// synthetic entries without timestamps.
		if len(entries) > 0 {
			entries[len(entries)-1].Text += "\n" + line
		}
	}
	return entries
}

// compactRunLogEntries folds streamed ACP deltas into readable blocks and
// merges adjacent tool/plan updates before they are sent to the UI.
func compactRunLogEntries(entries []domain.RunLogChunk) []domain.RunLogChunk {
	if len(entries) == 0 {
		return entries
	}
	out := make([]domain.RunLogChunk, 0, len(entries))
	for _, entry := range entries {
		entry.Kind = domain.NormalizeRunLogKind(entry.Stream, entry.Kind)
		if len(out) > 0 {
			last := &out[len(out)-1]
			switch entry.Kind {
			case domain.RunLogKindMessage:
				if last.Kind == entry.Kind && runLogMetaBool(last.Meta, "delta") && runLogMetaBool(entry.Meta, "delta") {
					last.Text += entry.Text
					last.Timestamp = entry.Timestamp
					continue
				}
			case domain.RunLogKindThought:
				if last.Kind == entry.Kind {
					last.Text += entry.Text
					last.Timestamp = entry.Timestamp
					continue
				}
			case domain.RunLogKindTool:
				id := runLogMetaString(entry.Meta, "tool_call_id")
				if last.Kind == entry.Kind && id != "" && id == runLogMetaString(last.Meta, "tool_call_id") {
					mergeToolLogEntry(last, entry)
					last.Timestamp = entry.Timestamp
					continue
				}
			case domain.RunLogKindPlan:
				if last.Kind == entry.Kind {
					last.Text = entry.Text
					last.Meta = entry.Meta
					last.Timestamp = entry.Timestamp
					continue
				}
			}
		}
		out = append(out, entry)
	}
	return out
}

func runLogMetaString(meta map[string]any, key string) string {
	value, _ := meta[key].(string)
	return value
}

func runLogMetaBool(meta map[string]any, key string) bool {
	value, _ := meta[key].(bool)
	return value
}

func mergeToolLogEntry(last *domain.RunLogChunk, next domain.RunLogChunk) {
	if last.Meta == nil {
		last.Meta = make(map[string]any, len(next.Meta))
	}
	for key, value := range next.Meta {
		switch typed := value.(type) {
		case string:
			if typed != "" {
				last.Meta[key] = typed
			}
		default:
			if value != nil {
				last.Meta[key] = value
			}
		}
	}
	if next.Text != "" {
		last.Text = next.Text
	}
}

func parseLegacyRunLogLine(line string) domain.RunLogChunk {
	entry := domain.RunLogChunk{}
	text := line
	if match := legacyRunLogLine.FindStringSubmatch(line); match != nil {
		if ts, err := time.Parse(time.RFC3339Nano, match[1]); err == nil {
			entry.Timestamp = ts
		}
		entry.Stream = match[2]
		text = match[3]
	}

	switch {
	case strings.HasPrefix(text, "[thought] "):
		entry.Kind = domain.RunLogKindThought
		entry.Text = strings.TrimPrefix(text, "[thought] ")
	case strings.HasPrefix(text, "[tool] "):
		entry.Kind = domain.RunLogKindTool
		entry.Text = strings.TrimPrefix(text, "[tool] ")
		if idx := strings.LastIndex(entry.Text, " ("); idx > 0 && strings.HasSuffix(entry.Text, ")") {
			status := entry.Text[idx+2 : len(entry.Text)-1]
			if runLogToolStatuses[status] {
				entry.Meta = map[string]any{
					"title":  entry.Text[:idx],
					"status": status,
				}
				entry.Text = entry.Text[:idx]
			}
		}
	case strings.HasPrefix(text, "[plan] "):
		entry.Kind = domain.RunLogKindPlan
		entry.Text = strings.TrimPrefix(text, "[plan] ")
	case strings.HasPrefix(text, "[assistant] "):
		entry.Kind = domain.RunLogKindMessage
		entry.Text = strings.TrimPrefix(text, "[assistant] ")
	case strings.HasPrefix(text, "[result] "):
		entry.Kind = domain.RunLogKindMessage
		entry.Text = strings.TrimPrefix(text, "[result] ")
	case strings.HasPrefix(text, "[codex] "):
		entry.Kind = domain.RunLogKindMessage
		entry.Text = strings.TrimPrefix(text, "[codex] ")
	default:
		entry.Text = text
	}
	entry.Kind = domain.NormalizeRunLogKind(entry.Stream, entry.Kind)
	return entry
}
