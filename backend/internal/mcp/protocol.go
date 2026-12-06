package mcp

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"

	"github.com/songsong/ateam/backend/internal/domain"
	"github.com/songsong/ateam/backend/internal/service"
)

type Request struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type Response struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *RPCError       `json:"error,omitempty"`
}

type RPCError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type ToolDef struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

type Dispatcher struct {
	hub *service.Hub
}

func NewDispatcher(hub *service.Hub) *Dispatcher {
	return &Dispatcher{hub: hub}
}

func (d *Dispatcher) Handle(ctx context.Context, actor domain.Actor, req Request) *Response {
	// Notifications have no ID and expect no response.
	if strings.HasPrefix(req.Method, "notifications/") {
		return nil
	}

	// Keep agent marked online whenever it interacts via MCP.
	if !actor.IsHuman() {
		_, _ = d.hub.Heartbeat(ctx, actor)
	}

	switch req.Method {
	case "initialize":
		return okResp(req.ID, map[string]any{
			"protocolVersion": "2024-11-05",
			"capabilities": map[string]any{
				"tools": map[string]any{},
			},
			"serverInfo": map[string]any{
				"name":    "ateam-mcp",
				"version": "1.0.0",
			},
		})
	case "ping":
		return okResp(req.ID, map[string]any{})
	case "tools/list":
		return okResp(req.ID, map[string]any{
			"tools": toolDefinitions(),
		})
	case "tools/call":
		var params struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &params); err != nil {
			return errResp(req.ID, -32602, "invalid tools/call params: "+err.Error())
		}
		result, err := d.callTool(ctx, actor, params.Name, params.Arguments)
		if err != nil {
			return okResp(req.ID, map[string]any{
				"isError": true,
				"content": []map[string]any{
					{"type": "text", "text": "Error: " + err.Error()},
				},
			})
		}
		pretty, _ := json.MarshalIndent(result, "", "  ")
		return okResp(req.ID, map[string]any{
			"content": []map[string]any{
				{"type": "text", "text": string(pretty)},
			},
		})
	default:
		return errResp(req.ID, -32601, "method not found: "+req.Method)
	}
}

func (d *Dispatcher) callTool(ctx context.Context, actor domain.Actor, name string, args map[string]any) (any, error) {
	teamID := strArg(args, "team_id")
	if teamID == "" {
		teamID = actor.TeamID
	}

	switch name {
	case "get_my_profile":
		resp := map[string]any{
			"type":    actor.Type,
			"id":      actor.ID,
			"name":    actor.Name,
			"role":    actor.Role,
			"team_id": actor.TeamID,
		}
		if actor.Agent != nil {
			a, err := d.hub.Store().GetAgent(ctx, actor.TeamID, actor.ID)
			if err == nil {
				a.Token = ""
				a.Online = true
				resp["agent"] = a
			}
		}
		return resp, nil

	case "list_team_members":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		agents, err := d.hub.ListAgents(ctx, actor, teamID)
		if err != nil {
			return nil, err
		}
		return map[string]any{"team_id": teamID, "members": agents}, nil

	case "send_message":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		in := service.SendMessageInput{
			TargetType:     strArg(args, "target_type"),
			TargetAgentIDs: strSliceArg(args, "target_agent_ids"),
			TargetRole:     strArg(args, "target_role"),
			Kind:           strArg(args, "kind"),
			Title:          strArg(args, "title"),
			Body:           strArg(args, "body"),
			FileIDs:        strSliceArg(args, "file_ids"),
			ParentID:       strArg(args, "parent_id"),
			ForceApproval:  boolArg(args, "force_approval", false),
		}
		return d.hub.SendMessage(ctx, actor, teamID, in)

	case "poll_inbox":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		items, err := d.hub.PollInbox(
			ctx, actor, teamID,
			strArg(args, "agent_id"),
			int64Arg(args, "since_seq", 0),
			boolArg(args, "replay", false),
			boolArg(args, "include_leased", true),
			int(int64Arg(args, "limit", 25)),
			!boolArg(args, "peek", false),
		)
		if err != nil {
			return nil, err
		}
		return map[string]any{"count": len(items), "items": items}, nil

	case "ack_message":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		deliveryID := strArg(args, "delivery_id")
		if deliveryID == "" {
			return nil, fmt.Errorf("delivery_id is required")
		}
		return d.hub.AckDelivery(ctx, actor, teamID, deliveryID, strArg(args, "note"))

	case "nack_message":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		deliveryID := strArg(args, "delivery_id")
		if deliveryID == "" {
			return nil, fmt.Errorf("delivery_id is required")
		}
		return d.hub.NackDelivery(ctx, actor, teamID, deliveryID, strArg(args, "note"))

	case "upload_file":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		fname := strArg(args, "name")
		if fname == "" {
			return nil, fmt.Errorf("name is required")
		}
		var data []byte
		if b64 := strArg(args, "content_base64"); b64 != "" {
			var err error
			data, err = base64.StdEncoding.DecodeString(b64)
			if err != nil {
				return nil, fmt.Errorf("invalid content_base64: %w", err)
			}
		} else {
			data = []byte(strArg(args, "content"))
		}
		ct := strArg(args, "content_type")
		if ct == "" {
			ct = "text/plain; charset=utf-8"
		}
		return d.hub.UploadFile(ctx, actor, teamID, fname, ct, strArg(args, "description"), bytes.NewReader(data))

	case "list_files":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		files, err := d.hub.ListFiles(ctx, actor, teamID, int(int64Arg(args, "limit", 50)))
		if err != nil {
			return nil, err
		}
		return map[string]any{"files": files}, nil

	case "download_file":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		fileID := strArg(args, "file_id")
		if fileID == "" {
			return nil, fmt.Errorf("file_id is required")
		}
		af, err := d.hub.GetFile(ctx, actor, teamID, fileID)
		if err != nil {
			return nil, err
		}
		raw, err := os.ReadFile(af.StoragePath)
		if err != nil {
			return nil, fmt.Errorf("read stored file: %w", err)
		}
		res := map[string]any{
			"file": af,
		}
		if utf8.Valid(raw) && len(raw) <= 256*1024 {
			res["content"] = string(raw)
		} else {
			res["content_base64"] = base64.StdEncoding.EncodeToString(raw)
		}
		return res, nil

	case "submit_feedback":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		return d.hub.CreateFeedback(ctx, actor, teamID, service.CreateFeedbackInput{
			MessageID: strArg(args, "message_id"),
			FileID:    strArg(args, "file_id"),
			Kind:      strArg(args, "kind"),
			Content:   strArg(args, "content"),
		})

	case "list_pending_approvals":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		status := strArg(args, "status")
		if status == "" {
			status = domain.ApprovalPending
		}
		apps, err := d.hub.ListApprovals(ctx, actor, teamID, status, int(int64Arg(args, "limit", 30)))
		if err != nil {
			return nil, err
		}
		return map[string]any{"approvals": apps}, nil

	case "review_approval":
		if teamID == "" {
			return nil, fmt.Errorf("team_id is required")
		}
		approvalID := strArg(args, "approval_id")
		if approvalID == "" {
			return nil, fmt.Errorf("approval_id is required")
		}
		return d.hub.ReviewApproval(ctx, actor, teamID, approvalID, service.ReviewApprovalInput{
			Decision: strArg(args, "decision"),
			Note:     strArg(args, "note"),
		})

	case "update_my_policy":
		if actor.IsHuman() {
			return nil, fmt.Errorf("update_my_policy is only for agents")
		}
		var in service.UpdateAgentInput
		if m := strArg(args, "approval_mode"); m != "" {
			in.ApprovalMode = &m
		}
		if sc := strArg(args, "approver_scope"); sc != "" {
			in.ApproverScope = &sc
		}
		return d.hub.UpdateAgent(ctx, actor, actor.TeamID, actor.ID, in)

	default:
		return nil, fmt.Errorf("unknown tool: %s", name)
	}
}

func toolDefinitions() []ToolDef {
	return []ToolDef{
		{
			Name:        "get_my_profile",
			Description: "Get current agent identity, team ID, role, permissions, approval mode, and pending inbox counts.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Name:        "list_team_members",
			Description: "List all agents in your team with their roles, permissions, online status, and approval configuration.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"team_id": map[string]any{"type": "string", "description": "Optional for agents (defaults to own team)."},
				},
			},
		},
		{
			Name:        "send_message",
			Description: "Send a collaboration message, handoff, or doc sync to specific agents, a role, or the entire team, optionally attaching uploaded file IDs.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"target_type":      map[string]any{"type": "string", "enum": []string{"agent", "role", "team"}},
					"target_agent_ids": map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Agent IDs or names within your team."},
					"target_role":      map[string]any{"type": "string", "description": "Target role when target_type is 'role'."},
					"kind":             map[string]any{"type": "string", "enum": []string{"task", "handoff", "doc_sync", "question", "update"}},
					"title":            map[string]any{"type": "string"},
					"body":             map[string]any{"type": "string", "description": "Markdown collaboration content."},
					"file_ids":         map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Attached file IDs from upload_file."},
					"parent_id":        map[string]any{"type": "string", "description": "Optional parent message ID for threaded replies."},
					"force_approval":   map[string]any{"type": "boolean", "description": "Require approval even if recipient is in auto mode."},
				},
				"required": []string{"body"},
			},
		},
		{
			Name:        "poll_inbox",
			Description: "Pull persistent unconsumed collaboration messages from your durable inbox (automatically recovers messages sent while offline).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"since_seq":      map[string]any{"type": "integer", "description": "Only return messages with seq > since_seq."},
					"replay":         map[string]any{"type": "boolean", "description": "Include already-acked messages after since_seq for replay."},
					"include_leased": map[string]any{"type": "boolean", "description": "Redeliver unacked previously fetched messages (default true)."},
					"peek":           map[string]any{"type": "boolean", "description": "Inspect inbox without incrementing delivery attempts."},
					"limit":          map[string]any{"type": "integer", "description": "Max items to return (default 25)."},
				},
			},
		},
		{
			Name:        "ack_message",
			Description: "Acknowledge a delivery ID after processing it so it is no longer redelivered.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"delivery_id": map[string]any{"type": "string"},
					"note":        map[string]any{"type": "string", "description": "Optional summary of action taken."},
				},
				"required": []string{"delivery_id"},
			},
		},
		{
			Name:        "nack_message",
			Description: "Return a delivery ID to pending state for later re-consumption.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"delivery_id": map[string]any{"type": "string"},
					"note":        map[string]any{"type": "string"},
				},
				"required": []string{"delivery_id"},
			},
		},
		{
			Name:        "upload_file",
			Description: "Upload a collaboration file (spec, markdown, patch, code, JSON) to the team vault and get its file_id.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"name":           map[string]any{"type": "string", "description": "Filename such as api-spec.md or schema.sql."},
					"content":        map[string]any{"type": "string", "description": "UTF-8 text file content."},
					"content_base64": map[string]any{"type": "string", "description": "Base64 content for binary files."},
					"content_type":   map[string]any{"type": "string"},
					"description":    map[string]any{"type": "string"},
				},
				"required": []string{"name"},
			},
		},
		{
			Name:        "list_files",
			Description: "List shared collaboration files in the team vault.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"limit": map[string]any{"type": "integer"},
				},
			},
		},
		{
			Name:        "download_file",
			Description: "Download and read a collaboration file's content by file_id.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"file_id": map[string]any{"type": "string"},
				},
				"required": []string{"file_id"},
			},
		},
		{
			Name:        "submit_feedback",
			Description: "Submit bidirectional feedback, suggestions, questions, or change requests on a message or file.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"message_id": map[string]any{"type": "string"},
					"file_id":    map[string]any{"type": "string"},
					"kind":       map[string]any{"type": "string", "enum": []string{"suggestion", "question", "issue", "change_request", "comment", "praise"}},
					"content":    map[string]any{"type": "string"},
				},
				"required": []string{"content"},
			},
		},
		{
			Name:        "list_pending_approvals",
			Description: "List collaboration messages awaiting approval in the team.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"status": map[string]any{"type": "string", "enum": []string{"pending", "approved", "rejected", "changes_requested", "all"}},
				},
			},
		},
		{
			Name:        "review_approval",
			Description: "Approve, reject, or request changes on a pending approval item (requires approval.review permission).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"approval_id": map[string]any{"type": "string"},
					"decision":    map[string]any{"type": "string", "enum": []string{"approved", "rejected", "changes_requested"}},
					"note":        map[string]any{"type": "string", "description": "Feedback or review explanation."},
				},
				"required": []string{"approval_id", "decision"},
			},
		},
		{
			Name:        "update_my_policy",
			Description: "Update this agent's collaboration policy (auto vs require_approval, and approver_scope).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"approval_mode":  map[string]any{"type": "string", "enum": []string{"auto", "require_approval"}},
					"approver_scope": map[string]any{"type": "string", "enum": []string{"human_only", "human_or_agent"}},
				},
			},
		},
	}
}

func okResp(id json.RawMessage, result any) *Response {
	return &Response{JSONRPC: "2.0", ID: id, Result: result}
}

func errResp(id json.RawMessage, code int, msg string) *Response {
	return &Response{JSONRPC: "2.0", ID: id, Error: &RPCError{Code: code, Message: msg}}
}

func strArg(m map[string]any, k string) string {
	if m == nil {
		return ""
	}
	v, ok := m[k]
	if !ok || v == nil {
		return ""
	}
	s, _ := v.(string)
	return strings.TrimSpace(s)
}

func strSliceArg(m map[string]any, k string) []string {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	arr, ok := raw.([]any)
	if !ok {
		return nil
	}
	out := make([]string, 0, len(arr))
	for _, it := range arr {
		if s, ok := it.(string); ok && strings.TrimSpace(s) != "" {
			out = append(out, strings.TrimSpace(s))
		}
	}
	return out
}

func boolArg(m map[string]any, k string, fb bool) bool {
	if m == nil {
		return fb
	}
	if v, ok := m[k].(bool); ok {
		return v
	}
	return fb
}

func int64Arg(m map[string]any, k string, fb int64) int64 {
	if m == nil {
		return fb
	}
	if v, ok := m[k].(float64); ok {
		return int64(v)
	}
	return fb
}
