package api

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"

	"github.com/songsong/ateam/backend/internal/domain"
	"github.com/songsong/ateam/backend/internal/service"
)

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":         "ok",
		"db_driver":      s.hub.Store().Driver(),
		"broker_backend": s.hub.Broker().Backend(),
	})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	actor := actorFromCtx(r.Context())
	resp := map[string]any{
		"type":    actor.Type,
		"id":      actor.ID,
		"name":    actor.Name,
		"role":    actor.Role,
		"team_id": actor.TeamID,
	}
	if actor.Agent != nil {
		a := *actor.Agent
		a.Token = ""
		a.Online = s.hub.Broker().IsOnline(a.ID, a.LastSeenAt)
		resp["agent"] = a
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleHeartbeat(w http.ResponseWriter, r *http.Request) {
	actor := actorFromCtx(r.Context())
	a, err := s.hub.Heartbeat(r.Context(), actor)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	a.Token = ""
	writeJSON(w, http.StatusOK, a)
}

func (s *Server) handleOffline(w http.ResponseWriter, r *http.Request) {
	actor := actorFromCtx(r.Context())
	var in struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	if err := s.hub.MarkAgentOffline(r.Context(), actor, in.Reason); err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"online": false, "agent_id": actor.ID})
}

// ---------- Teams ----------

func (s *Server) handleListTeams(w http.ResponseWriter, r *http.Request) {
	teams, err := s.hub.ListTeams(r.Context(), actorFromCtx(r.Context()))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"teams": teams})
}

func (s *Server) handleCreateTeam(w http.ResponseWriter, r *http.Request) {
	var in service.CreateTeamInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	team, err := s.hub.CreateTeam(r.Context(), actorFromCtx(r.Context()), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, team)
}

func (s *Server) handleGetTeam(w http.ResponseWriter, r *http.Request) {
	team, err := s.hub.GetTeam(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, team)
}

func (s *Server) handleDeleteTeam(w http.ResponseWriter, r *http.Request) {
	if err := s.hub.DeleteTeam(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID")); err != nil {
		writeServiceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- Team Custom Roles ----------

func (s *Server) handleListTeamRoles(w http.ResponseWriter, r *http.Request) {
	roles, err := s.hub.ListTeamRoles(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"roles": roles})
}

func (s *Server) handleCreateTeamRole(w http.ResponseWriter, r *http.Request) {
	var in service.UpsertTeamRoleInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	role, err := s.hub.CreateTeamRole(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, role)
}

func (s *Server) handleUpdateTeamRole(w http.ResponseWriter, r *http.Request) {
	var in service.UpsertTeamRoleInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	role, err := s.hub.UpdateTeamRole(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("roleID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, role)
}

func (s *Server) handleDeleteTeamRole(w http.ResponseWriter, r *http.Request) {
	if err := s.hub.DeleteTeamRole(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("roleID")); err != nil {
		writeServiceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- Agents ----------

func (s *Server) handleListAgents(w http.ResponseWriter, r *http.Request) {
	agents, err := s.hub.ListAgents(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"agents": agents})
}

func (s *Server) handleCreateAgent(w http.ResponseWriter, r *http.Request) {
	var in service.CreateAgentInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	agent, err := s.hub.CreateAgent(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, agent)
}

func (s *Server) handleUpdateAgent(w http.ResponseWriter, r *http.Request) {
	var in service.UpdateAgentInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	agent, err := s.hub.UpdateAgent(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("agentID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, agent)
}

func (s *Server) handleRotateAgentToken(w http.ResponseWriter, r *http.Request) {
	agent, err := s.hub.RotateAgentToken(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("agentID"))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, agent)
}

func (s *Server) handleDeleteAgent(w http.ResponseWriter, r *http.Request) {
	if err := s.hub.DeleteAgent(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("agentID")); err != nil {
		writeServiceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- Files ----------

func (s *Server) handleListFiles(w http.ResponseWriter, r *http.Request) {
	files, err := s.hub.ListFiles(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), service.ListFilesInput{
		Query:    r.URL.Query().Get("q"),
		Name:     r.URL.Query().Get("name"),
		Uploader: r.URL.Query().Get("uploader"),
		Limit:    parseIntQuery(r, "limit", 100),
	})
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"files": files})
}

func (s *Server) handleUploadFile(w http.ResponseWriter, r *http.Request) {
	actor := actorFromCtx(r.Context())
	teamID := r.PathValue("teamID")
	ct := r.Header.Get("Content-Type")

	// Support both multipart/form-data AND JSON payload (handy for CLI & MCP text/base64 uploads).
	if strings.HasPrefix(ct, "multipart/form-data") {
		if err := r.ParseMultipartForm(32 << 20); err != nil {
			writeError(w, http.StatusBadRequest, "failed to parse multipart form: "+err.Error())
			return
		}
		file, header, err := r.FormFile("file")
		if err != nil {
			writeError(w, http.StatusBadRequest, "missing 'file' form field")
			return
		}
		defer file.Close()
		name := r.FormValue("name")
		if name == "" {
			name = header.Filename
		}
		desc := r.FormValue("description")
		mime := header.Header.Get("Content-Type")
		if mime == "" {
			mime = "application/octet-stream"
		}
		af, err := s.hub.UploadFile(r.Context(), actor, teamID, name, mime, desc, file)
		if err != nil {
			writeServiceError(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, af)
		return
	}

	var in struct {
		Name          string `json:"name"`
		ContentType   string `json:"content_type"`
		Description   string `json:"description"`
		Content       string `json:"content"`
		ContentBase64 string `json:"content_base64"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 32<<20)).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json file upload payload")
		return
	}
	if strings.TrimSpace(in.Name) == "" {
		writeError(w, http.StatusBadRequest, "file name is required")
		return
	}
	var data []byte
	if in.ContentBase64 != "" {
		var err error
		data, err = base64.StdEncoding.DecodeString(in.ContentBase64)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid base64 content")
			return
		}
	} else {
		data = []byte(in.Content)
	}
	mime := in.ContentType
	if mime == "" {
		mime = "text/plain; charset=utf-8"
	}
	af, err := s.hub.UploadFile(r.Context(), actor, teamID, in.Name, mime, in.Description, bytes.NewReader(data))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, af)
}

func (s *Server) handleGetFileMeta(w http.ResponseWriter, r *http.Request) {
	af, err := s.hub.GetFile(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("fileID"))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, af)
}

func (s *Server) handleDownloadFile(w http.ResponseWriter, r *http.Request) {
	af, err := s.hub.GetFile(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("fileID"))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	f, err := os.Open(af.StoragePath)
	if err != nil {
		writeError(w, http.StatusNotFound, "stored file content missing")
		return
	}
	defer f.Close()

	w.Header().Set("Content-Type", af.ContentType)
	if r.URL.Query().Get("download") == "1" {
		w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", af.Name))
	} else {
		w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename=%q", af.Name))
	}
	_, _ = io.Copy(w, f)
}

func (s *Server) handleDeleteFile(w http.ResponseWriter, r *http.Request) {
	if err := s.hub.DeleteFile(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("fileID")); err != nil {
		writeServiceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- Messages ----------

func (s *Server) handleListMessages(w http.ResponseWriter, r *http.Request) {
	msgs, err := s.hub.ListMessages(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), service.ListMessagesInput{
		Query:    r.URL.Query().Get("q"),
		Kind:     r.URL.Query().Get("kind"),
		Sender:   r.URL.Query().Get("sender"),
		SinceSeq: parseInt64Query(r, "since_seq", 0),
		Limit:    parseIntQuery(r, "limit", 50),
		ParentID: r.URL.Query().Get("parent_id"),
	})
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"messages": msgs})
}

func (s *Server) handleSendMessage(w http.ResponseWriter, r *http.Request) {
	var in service.SendMessageInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	msg, err := s.hub.SendMessage(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, msg)
}

func (s *Server) handleGetMessage(w http.ResponseWriter, r *http.Request) {
	msg, err := s.hub.GetMessage(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("messageID"))
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, msg)
}

func (s *Server) handleUpdateMessage(w http.ResponseWriter, r *http.Request) {
	var in service.UpdateMessageInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	msg, err := s.hub.UpdateMessage(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("messageID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, msg)
}

func (s *Server) handleDeleteMessage(w http.ResponseWriter, r *http.Request) {
	if err := s.hub.DeleteMessage(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("messageID")); err != nil {
		writeServiceError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- Durable Inbox ----------

func (s *Server) handlePollInbox(w http.ResponseWriter, r *http.Request) {
	actor := actorFromCtx(r.Context())
	teamID := r.PathValue("teamID")
	targetAgentID := r.URL.Query().Get("agent_id")
	sinceSeq := parseInt64Query(r, "since_seq", 0)
	limit := parseIntQuery(r, "limit", 30)
	includeAcked := r.URL.Query().Get("include_acked") == "true" || r.URL.Query().Get("replay") == "true"
	includeLeased := r.URL.Query().Get("include_leased") != "false" // default true so reconnects immediately redeliver unacked messages!
	peek := r.URL.Query().Get("peek") == "true"

	items, err := s.hub.PollInbox(
		r.Context(), actor, teamID, targetAgentID,
		sinceSeq, includeAcked, includeLeased, limit, !peek && !actor.IsHuman(),
	)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"count": len(items),
	})
}

func (s *Server) handleAckDelivery(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	d, err := s.hub.AckDelivery(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("deliveryID"), in.Note)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, d)
}

func (s *Server) handleNackDelivery(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	d, err := s.hub.NackDelivery(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("deliveryID"), in.Note)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, d)
}

// ---------- Approvals ----------

func (s *Server) handleListApprovals(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	limit := parseIntQuery(r, "limit", 50)
	apps, err := s.hub.ListApprovals(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), status, limit)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"approvals": apps})
}

func (s *Server) handleReviewApproval(w http.ResponseWriter, r *http.Request) {
	var in service.ReviewApprovalInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	ap, err := s.hub.ReviewApproval(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), r.PathValue("approvalID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ap)
}

// ---------- Bidirectional Feedback ----------

func (s *Server) handleListFeedbacks(w http.ResponseWriter, r *http.Request) {
	fbs, err := s.hub.ListFeedbacks(
		r.Context(), actorFromCtx(r.Context()),
		r.PathValue("teamID"),
		r.URL.Query().Get("message_id"),
		r.URL.Query().Get("file_id"),
	)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"feedbacks": fbs})
}

func (s *Server) handleCreateFeedback(w http.ResponseWriter, r *http.Request) {
	var in service.CreateFeedbackInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	fb, err := s.hub.CreateFeedback(r.Context(), actorFromCtx(r.Context()), r.PathValue("teamID"), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, fb)
}

// ---------- Helpers ----------

func parseIntQuery(r *http.Request, key string, fallback int) int {
	if v := r.URL.Query().Get(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}

func parseInt64Query(r *http.Request, key string, fallback int64) int64 {
	if v := r.URL.Query().Get(key); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			return n
		}
	}
	return fallback
}

// Unused import guard
var _ = domain.ActorHuman
