package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/songsong/ateam/backend/internal/domain"
	"gorm.io/gorm"
)

var (
	ErrNotFound = errors.New("not found")
	ErrConflict = errors.New("conflict")
)

// ---------- Teams ----------

func (s *Store) CreateTeam(ctx context.Context, t *domain.Team) error {
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		tm := TeamModel{
			ID:          t.ID,
			Name:        t.Name,
			Slug:        t.Slug,
			Description: t.Description,
			CreatedAt:   t.CreatedAt.UTC(),
			UpdatedAt:   t.UpdatedAt.UTC(),
		}
		if err := tx.Create(&tm).Error; err != nil {
			return err
		}
		seq := TeamSequenceModel{
			TeamID:  t.ID,
			LastSeq: 0,
		}
		return tx.Create(&seq).Error
	})
}

func (s *Store) ListTeams(ctx context.Context) ([]domain.Team, error) {
	var models []TeamModel
	if err := s.db.WithContext(ctx).Order("created_at ASC").Find(&models).Error; err != nil {
		return nil, err
	}

	out := make([]domain.Team, 0, len(models))
	for _, m := range models {
		var agentCount, pendingApps int64
		s.db.WithContext(ctx).Model(&AgentModel{}).Where("team_id = ?", m.ID).Count(&agentCount)
		s.db.WithContext(ctx).Model(&ApprovalModel{}).
			Where("team_id = ? AND status = ?", m.ID, domain.ApprovalPending).
			Count(&pendingApps)
		out = append(out, m.toDomain(int(agentCount), int(pendingApps)))
	}
	return out, nil
}

func (s *Store) GetTeam(ctx context.Context, id string) (*domain.Team, error) {
	var m TeamModel
	err := s.db.WithContext(ctx).Where("id = ? OR slug = ?", id, id).First(&m).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	var agentCount, pendingApps int64
	s.db.WithContext(ctx).Model(&AgentModel{}).Where("team_id = ?", m.ID).Count(&agentCount)
	s.db.WithContext(ctx).Model(&ApprovalModel{}).
		Where("team_id = ? AND status = ?", m.ID, domain.ApprovalPending).
		Count(&pendingApps)

	t := m.toDomain(int(agentCount), int(pendingApps))
	return &t, nil
}

func (s *Store) DeleteTeam(ctx context.Context, id string) error {
	res := s.db.WithContext(ctx).Where("id = ?", id).Delete(&TeamModel{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

// ---------- Team Custom Roles ----------

func (s *Store) CreateTeamRole(ctx context.Context, r *domain.TeamRole) error {
	permsJSON, _ := json.Marshal(r.Permissions)
	m := TeamRoleModel{
		ID:              r.ID,
		TeamID:          r.TeamID,
		Name:            r.Name,
		Description:     r.Description,
		PermissionsJSON: string(permsJSON),
		CreatedAt:       r.CreatedAt.UTC(),
		UpdatedAt:       r.UpdatedAt.UTC(),
	}
	return s.db.WithContext(ctx).Create(&m).Error
}

func (s *Store) ListTeamRoles(ctx context.Context, teamID string) ([]domain.TeamRole, error) {
	var models []TeamRoleModel
	if err := s.db.WithContext(ctx).
		Where("team_id = ?", teamID).
		Order("created_at ASC").
		Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.TeamRole, 0, len(models))
	for _, m := range models {
		out = append(out, m.toDomain())
	}
	return out, nil
}

func (s *Store) GetTeamRoleByName(ctx context.Context, teamID, name string) (*domain.TeamRole, error) {
	var m TeamRoleModel
	err := s.db.WithContext(ctx).
		Where("team_id = ? AND LOWER(name) = ?", teamID, strings.ToLower(strings.TrimSpace(name))).
		First(&m).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	r := m.toDomain()
	return &r, nil
}

func (s *Store) UpdateTeamRole(ctx context.Context, r *domain.TeamRole) error {
	permsJSON, _ := json.Marshal(r.Permissions)
	res := s.db.WithContext(ctx).Model(&TeamRoleModel{}).
		Where("id = ? AND team_id = ?", r.ID, r.TeamID).
		Updates(map[string]any{
			"name":             r.Name,
			"description":      r.Description,
			"permissions_json": string(permsJSON),
			"updated_at":       r.UpdatedAt.UTC(),
		})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteTeamRole(ctx context.Context, teamID, roleID string) error {
	res := s.db.WithContext(ctx).Where("id = ? AND team_id = ?", roleID, teamID).Delete(&TeamRoleModel{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

// ---------- Agents ----------

func (s *Store) CreateAgent(ctx context.Context, a *domain.Agent) error {
	permsJSON, _ := json.Marshal(a.Permissions)
	extraArgsJSON, _ := json.Marshal(a.ExtraArgs)
	if a.ExtraArgs == nil {
		extraArgsJSON = []byte("[]")
	}
	envOverridesJSON, _ := json.Marshal(a.EnvOverrides)
	if a.EnvOverrides == nil {
		envOverridesJSON = []byte("{}")
	}
	rt := a.RuntimeType
	if rt == "" {
		rt = domain.RuntimeExternal
	}
	maxHops := a.MaxHops
	if maxHops <= 0 {
		maxHops = 6
	}
	m := AgentModel{
		ID:               a.ID,
		TeamID:           a.TeamID,
		Name:             a.Name,
		Role:             a.Role,
		PermissionsJSON:  string(permsJSON),
		Description:      a.Description,
		ApprovalMode:     a.ApprovalMode,
		ApproverScope:    a.ApproverScope,
		Token:            a.Token,
		LastSeenAt:       a.LastSeenAt,
		RuntimeType:      rt,
		BinaryPath:       a.BinaryPath,
		WorkingDir:       a.WorkingDir,
		WorktreeEnabled:  a.WorktreeEnabled,
		AutoDispatch:     a.AutoDispatch,
		ExtraArgsJSON:    string(extraArgsJSON),
		EnvOverridesJSON: string(envOverridesJSON),
		SessionID:        a.SessionID,
		MaxHops:          maxHops,
		CreatedAt:        a.CreatedAt.UTC(),
		UpdatedAt:        a.UpdatedAt.UTC(),
	}
	return s.db.WithContext(ctx).Create(&m).Error
}

func (s *Store) UpdateAgent(ctx context.Context, a *domain.Agent) error {
	permsJSON, _ := json.Marshal(a.Permissions)
	extraArgsJSON, _ := json.Marshal(a.ExtraArgs)
	if a.ExtraArgs == nil {
		extraArgsJSON = []byte("[]")
	}
	envOverridesJSON, _ := json.Marshal(a.EnvOverrides)
	if a.EnvOverrides == nil {
		envOverridesJSON = []byte("{}")
	}
	rt := a.RuntimeType
	if rt == "" {
		rt = domain.RuntimeExternal
	}
	maxHops := a.MaxHops
	if maxHops <= 0 {
		maxHops = 6
	}
	res := s.db.WithContext(ctx).Model(&AgentModel{}).
		Where("id = ? AND team_id = ?", a.ID, a.TeamID).
		Updates(map[string]any{
			"name":               a.Name,
			"role":               a.Role,
			"permissions_json":   string(permsJSON),
			"description":        a.Description,
			"approval_mode":      a.ApprovalMode,
			"approver_scope":     a.ApproverScope,
			"runtime_type":       rt,
			"binary_path":        a.BinaryPath,
			"working_dir":        a.WorkingDir,
			"worktree_enabled":   a.WorktreeEnabled,
			"auto_dispatch":      a.AutoDispatch,
			"extra_args_json":    string(extraArgsJSON),
			"env_overrides_json": string(envOverridesJSON),
			"session_id":         a.SessionID,
			"max_hops":           maxHops,
			"updated_at":         a.UpdatedAt.UTC(),
		})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) UpdateAgentSessionID(ctx context.Context, teamID, agentID, sessionID string) error {
	return s.db.WithContext(ctx).Model(&AgentModel{}).
		Where("id = ? AND team_id = ?", agentID, teamID).
		Updates(map[string]any{
			"session_id": sessionID,
			"updated_at": time.Now().UTC(),
		}).Error
}

func (s *Store) UpdateAgentToken(ctx context.Context, teamID, agentID, newToken string, now time.Time) error {
	res := s.db.WithContext(ctx).Model(&AgentModel{}).
		Where("id = ? AND team_id = ?", agentID, teamID).
		Updates(map[string]any{
			"token":      newToken,
			"updated_at": now.UTC(),
		})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) TouchAgentLastSeen(ctx context.Context, agentID string, now time.Time) error {
	t := now.UTC()
	return s.db.WithContext(ctx).Model(&AgentModel{}).
		Where("id = ?", agentID).
		Update("last_seen_at", &t).Error
}

func (s *Store) DeleteAgent(ctx context.Context, teamID, agentID string) error {
	res := s.db.WithContext(ctx).Where("id = ? AND team_id = ?", agentID, teamID).Delete(&AgentModel{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) GetAgentByToken(ctx context.Context, token string) (*domain.Agent, error) {
	var m AgentModel
	err := s.db.WithContext(ctx).Where("token = ?", token).First(&m).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return s.hydrateAgentStats(ctx, m), nil
}

func (s *Store) GetAgent(ctx context.Context, teamID, agentID string) (*domain.Agent, error) {
	var m AgentModel
	err := s.db.WithContext(ctx).
		Where("team_id = ? AND (id = ? OR name = ?)", teamID, agentID, agentID).
		First(&m).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return s.hydrateAgentStats(ctx, m), nil
}

func (s *Store) ListAgents(ctx context.Context, teamID string) ([]domain.Agent, error) {
	var models []AgentModel
	if err := s.db.WithContext(ctx).
		Where("team_id = ?", teamID).
		Order("created_at ASC").
		Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.Agent, 0, len(models))
	for _, m := range models {
		out = append(out, *s.hydrateAgentStats(ctx, m))
	}
	return out, nil
}

func (s *Store) hydrateAgentStats(ctx context.Context, m AgentModel) *domain.Agent {
	var pendingCount, awaitingCount int64
	s.db.WithContext(ctx).Model(&DeliveryModel{}).
		Where("recipient_agent_id = ? AND status IN ?", m.ID, []string{domain.DeliveryPending, domain.DeliveryDelivered}).
		Count(&pendingCount)
	s.db.WithContext(ctx).Model(&DeliveryModel{}).
		Where("recipient_agent_id = ? AND status = ?", m.ID, domain.DeliveryAwaitingApproval).
		Count(&awaitingCount)
	a := m.toDomain(int(pendingCount), int(awaitingCount))
	return &a
}

// ---------- Files ----------

func (s *Store) NextFileVersion(ctx context.Context, teamID, name string) (int, error) {
	var maxVer int
	err := s.db.WithContext(ctx).Model(&FileModel{}).
		Select("COALESCE(MAX(version), 0)").
		Where("team_id = ? AND name = ?", teamID, name).
		Scan(&maxVer).Error
	if err != nil {
		return 1, err
	}
	return maxVer + 1, nil
}

func (s *Store) CreateFile(ctx context.Context, f *domain.ArtifactFile) error {
	m := FileModel{
		ID:           f.ID,
		TeamID:       f.TeamID,
		Name:         f.Name,
		ContentType:  f.ContentType,
		SizeBytes:    f.SizeBytes,
		SHA256:       f.SHA256,
		StoragePath:  f.StoragePath,
		Description:  f.Description,
		UploaderType: f.UploaderType,
		UploaderID:   f.UploaderID,
		UploaderName: f.UploaderName,
		Version:      f.Version,
		CreatedAt:    f.CreatedAt.UTC(),
	}
	return s.db.WithContext(ctx).Create(&m).Error
}

func (s *Store) GetFile(ctx context.Context, teamID, fileID string) (*domain.ArtifactFile, error) {
	var m FileModel
	err := s.db.WithContext(ctx).Where("team_id = ? AND id = ?", teamID, fileID).First(&m).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	f := m.toDomain()
	return &f, nil
}

type FileFilter struct {
	TeamID   string
	Query    string
	Name     string
	Uploader string
	Limit    int
}

func (s *Store) ListFiles(ctx context.Context, f FileFilter) ([]domain.ArtifactFile, error) {
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	q := s.db.WithContext(ctx).Where("team_id = ?", f.TeamID)
	if kw := strings.TrimSpace(strings.ToLower(f.Query)); kw != "" {
		like := "%" + kw + "%"
		q = q.Where(
			"LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(uploader_name) LIKE ? OR LOWER(content_type) LIKE ?",
			like, like, like, like,
		)
	}
	if name := strings.TrimSpace(strings.ToLower(f.Name)); name != "" {
		q = q.Where("LOWER(name) LIKE ?", "%"+name+"%")
	}
	if up := strings.TrimSpace(strings.ToLower(f.Uploader)); up != "" {
		q = q.Where("LOWER(uploader_name) = ? OR uploader_id = ?", up, f.Uploader)
	}

	var models []FileModel
	if err := q.Order("created_at DESC").Limit(limit).Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.ArtifactFile, 0, len(models))
	for _, m := range models {
		out = append(out, m.toDomain())
	}
	return out, nil
}

func (s *Store) GetFilesByIDs(ctx context.Context, teamID string, ids []string) ([]domain.ArtifactFile, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	var models []FileModel
	if err := s.db.WithContext(ctx).
		Where("team_id = ? AND id IN ?", teamID, ids).
		Find(&models).Error; err != nil {
		return nil, err
	}
	byID := make(map[string]domain.ArtifactFile, len(models))
	for _, m := range models {
		byID[m.ID] = m.toDomain()
	}
	out := make([]domain.ArtifactFile, 0, len(ids))
	for _, id := range ids {
		if f, ok := byID[id]; ok {
			out = append(out, f)
		}
	}
	return out, nil
}

func (s *Store) DeleteFile(ctx context.Context, teamID, fileID string) error {
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("team_id = ? AND file_id = ?", teamID, fileID).Delete(&FeedbackModel{}).Error; err != nil {
			return err
		}
		res := tx.Where("team_id = ? AND id = ?", teamID, fileID).Delete(&FileModel{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return ErrNotFound
		}
		return nil
	})
}

// ---------- Messages + Deliveries + Approvals (Atomic GORM Transaction) ----------

func (s *Store) CreateMessageWithDeliveries(
	ctx context.Context,
	msg *domain.Message,
	deliveries []domain.Delivery,
	approvals []domain.Approval,
) error {
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Atomically allocate next per-team monotonic sequence number.
		if err := tx.Model(&TeamSequenceModel{}).
			Where("team_id = ?", msg.TeamID).
			Update("last_seq", gorm.Expr("last_seq + ?", 1)).Error; err != nil {
			return fmt.Errorf("increment team seq: %w", err)
		}
		var seqRow TeamSequenceModel
		if err := tx.Where("team_id = ?", msg.TeamID).First(&seqRow).Error; err != nil {
			return fmt.Errorf("read team seq: %w", err)
		}
		msg.Seq = seqRow.LastSeq

		targetIDsJSON, _ := json.Marshal(msg.TargetAgentIDs)
		fileIDsJSON, _ := json.Marshal(msg.FileIDs)
		metaJSON, _ := json.Marshal(msg.Metadata)
		if msg.Metadata == nil {
			metaJSON = []byte("{}")
		}

		mm := MessageModel{
			ID:                 msg.ID,
			TeamID:             msg.TeamID,
			Seq:                msg.Seq,
			SenderType:         msg.SenderType,
			SenderID:           msg.SenderID,
			SenderName:         msg.SenderName,
			SenderRole:         msg.SenderRole,
			TargetType:         msg.TargetType,
			TargetAgentIDsJSON: string(targetIDsJSON),
			TargetRole:         msg.TargetRole,
			Kind:               msg.Kind,
			Title:              msg.Title,
			Body:               msg.Body,
			FileIDsJSON:        string(fileIDsJSON),
			ParentID:           msg.ParentID,
			MetadataJSON:       string(metaJSON),
			CreatedAt:          msg.CreatedAt.UTC(),
		}
		if err := tx.Create(&mm).Error; err != nil {
			return fmt.Errorf("insert message: %w", err)
		}

		for i := range deliveries {
			deliveries[i].MessageSeq = msg.Seq
			d := deliveries[i]
			dm := DeliveryModel{
				ID:               d.ID,
				TeamID:           d.TeamID,
				MessageID:        d.MessageID,
				MessageSeq:       d.MessageSeq,
				RecipientAgentID: d.RecipientAgentID,
				Status:           d.Status,
				RequiresApproval: d.RequiresApproval,
				ApprovalID:       d.ApprovalID,
				Attempts:         d.Attempts,
				LastDeliveredAt:  d.LastDeliveredAt,
				AckedAt:          d.AckedAt,
				AckNote:          d.AckNote,
				CreatedAt:        d.CreatedAt.UTC(),
				UpdatedAt:        d.UpdatedAt.UTC(),
			}
			if err := tx.Create(&dm).Error; err != nil {
				return fmt.Errorf("insert delivery: %w", err)
			}
		}

		for _, ap := range approvals {
			am := ApprovalModel{
				ID:              ap.ID,
				TeamID:          ap.TeamID,
				MessageID:       ap.MessageID,
				DeliveryID:      ap.DeliveryID,
				SenderType:      ap.SenderType,
				SenderID:        ap.SenderID,
				SenderName:      ap.SenderName,
				TargetAgentID:   ap.TargetAgentID,
				TargetAgentName: ap.TargetAgentName,
				ApproverScope:   ap.ApproverScope,
				Status:          ap.Status,
				ReviewerType:    ap.ReviewerType,
				ReviewerID:      ap.ReviewerID,
				ReviewerName:    ap.ReviewerName,
				ReviewNote:      ap.ReviewNote,
				ReviewedAt:      ap.ReviewedAt,
				CreatedAt:       ap.CreatedAt.UTC(),
				UpdatedAt:       ap.UpdatedAt.UTC(),
			}
			if err := tx.Create(&am).Error; err != nil {
				return fmt.Errorf("insert approval: %w", err)
			}
		}

		msg.Deliveries = deliveries
		return nil
	})
}

func (s *Store) GetMessage(ctx context.Context, teamID, messageID string) (*domain.Message, error) {
	var mm MessageModel
	err := s.db.WithContext(ctx).Where("team_id = ? AND id = ?", teamID, messageID).First(&mm).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	msg := mm.toDomain()
	_ = s.hydrateMessage(ctx, &msg)
	return &msg, nil
}

type MessageFilter struct {
	TeamID        string
	Query         string
	Kind          string
	Sender        string
	SinceSeq      int64
	BeforeSeq     int64
	Limit         int
	ParentID      string
	ViewerAgentID string // when non-empty, pre-filters private DMs at SQL level for pagination accuracy
	ViewerRole    string
}

func (s *Store) ListMessages(ctx context.Context, f MessageFilter) ([]domain.Message, error) {
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	q := s.db.WithContext(ctx).Where("team_id = ?", f.TeamID)
	if f.ViewerAgentID != "" {
		quotedID := `%"` + f.ViewerAgentID + `"%`
		approvalSub := s.db.WithContext(ctx).Model(&ApprovalModel{}).Select("message_id").Where("team_id = ?", f.TeamID)
		q = q.Where(
			"target_type = ? OR (sender_type = ? AND sender_id = ?) OR (target_type = ? AND LOWER(target_role) = ?) OR target_agent_ids_json LIKE ? OR id IN (?)",
			domain.TargetTeam,
			domain.ActorAgent, f.ViewerAgentID,
			domain.TargetRole, strings.ToLower(strings.TrimSpace(f.ViewerRole)),
			quotedID,
			approvalSub,
		)
	}
	if kw := strings.TrimSpace(strings.ToLower(f.Query)); kw != "" {
		like := "%" + kw + "%"
		q = q.Where(
			"LOWER(title) LIKE ? OR LOWER(body) LIKE ? OR LOWER(sender_name) LIKE ?",
			like, like, like,
		)
	}
	if kind := strings.TrimSpace(f.Kind); kind != "" && kind != "all" {
		q = q.Where("kind = ?", kind)
	}
	if sender := strings.TrimSpace(strings.ToLower(f.Sender)); sender != "" {
		q = q.Where("LOWER(sender_name) = ? OR sender_id = ?", sender, f.Sender)
	}

	switch {
	case f.ParentID != "":
		q = q.Where("parent_id = ? AND seq > ?", f.ParentID, f.SinceSeq).Order("seq ASC")
	case f.BeforeSeq > 0:
		q = q.Where("seq < ?", f.BeforeSeq).Order("seq DESC")
	case f.SinceSeq > 0:
		q = q.Where("seq > ?", f.SinceSeq).Order("seq ASC")
	default:
		q = q.Order("seq DESC")
	}

	var models []MessageModel
	if err := q.Limit(limit).Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.Message, 0, len(models))
	for _, mm := range models {
		msg := mm.toDomain()
		_ = s.hydrateMessage(ctx, &msg)
		out = append(out, msg)
	}
	return out, nil
}

func (s *Store) UpdateMessage(ctx context.Context, msg *domain.Message) error {
	fileIDsJSON, _ := json.Marshal(msg.FileIDs)
	res := s.db.WithContext(ctx).Model(&MessageModel{}).
		Where("team_id = ? AND id = ?", msg.TeamID, msg.ID).
		Updates(map[string]any{
			"title":         msg.Title,
			"body":          msg.Body,
			"kind":          msg.Kind,
			"file_ids_json": string(fileIDsJSON),
			"edited_at":     msg.EditedAt,
		})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteMessage(ctx context.Context, teamID, messageID string) error {
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("team_id = ? AND message_id = ?", teamID, messageID).Delete(&FeedbackModel{}).Error; err != nil {
			return err
		}
		if err := tx.Where("team_id = ? AND message_id = ?", teamID, messageID).Delete(&ApprovalModel{}).Error; err != nil {
			return err
		}
		if err := tx.Where("team_id = ? AND message_id = ?", teamID, messageID).Delete(&DeliveryModel{}).Error; err != nil {
			return err
		}
		res := tx.Where("team_id = ? AND id = ?", teamID, messageID).Delete(&MessageModel{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return ErrNotFound
		}
		return nil
	})
}

func (s *Store) hydrateMessage(ctx context.Context, m *domain.Message) error {
	if deliveries, err := s.ListDeliveriesByMessage(ctx, m.TeamID, m.ID); err == nil {
		m.Deliveries = deliveries
	}
	if feedbacks, err := s.ListFeedbacks(ctx, m.TeamID, m.ID, ""); err == nil {
		m.Feedbacks = feedbacks
	}
	if len(m.FileIDs) > 0 {
		if files, err := s.GetFilesByIDs(ctx, m.TeamID, m.FileIDs); err == nil {
			m.Files = files
		}
	}
	return nil
}

func (s *Store) ListDeliveriesByMessage(ctx context.Context, teamID, messageID string) ([]domain.Delivery, error) {
	var models []DeliveryModel
	if err := s.db.WithContext(ctx).
		Preload("Recipient").
		Where("team_id = ? AND message_id = ?", teamID, messageID).
		Order("created_at ASC").
		Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.Delivery, 0, len(models))
	for _, m := range models {
		out = append(out, m.toDomain(m.Recipient.Name))
	}
	return out, nil
}

// ---------- Durable Inbox & Offline/Online Redelivery ----------

type InboxQuery struct {
	TeamID        string
	AgentID       string
	SinceSeq      int64
	IncludeAcked  bool
	IncludeLeased bool
	Limit         int
	LeaseTimeout  time.Duration
	MarkDelivered bool
}

func (s *Store) PollInbox(ctx context.Context, q InboxQuery) ([]domain.InboxItem, error) {
	if q.Limit <= 0 || q.Limit > 100 {
		q.Limit = 30
	}

	now := time.Now().UTC()
	leaseCutoff := now.Add(-q.LeaseTimeout)

	tx := s.db.WithContext(ctx).
		Preload("Recipient").
		Where("team_id = ? AND recipient_agent_id = ? AND message_seq > ?", q.TeamID, q.AgentID, q.SinceSeq)

	switch {
	case q.IncludeAcked:
		tx = tx.Where("status IN ?", []string{domain.DeliveryPending, domain.DeliveryDelivered, domain.DeliveryAcked})
	case q.IncludeLeased:
		tx = tx.Where("status IN ?", []string{domain.DeliveryPending, domain.DeliveryDelivered})
	default:
		tx = tx.Where(
			"status = ? OR (status = ? AND (last_delivered_at IS NULL OR last_delivered_at < ?))",
			domain.DeliveryPending, domain.DeliveryDelivered, leaseCutoff,
		)
	}

	var models []DeliveryModel
	if err := tx.Order("message_seq ASC").Limit(q.Limit).Find(&models).Error; err != nil {
		return nil, err
	}

	items := make([]domain.InboxItem, 0, len(models))
	for _, dm := range models {
		d := dm.toDomain(dm.Recipient.Name)
		if q.MarkDelivered && d.Status != domain.DeliveryAcked {
			d.Attempts++
			d.Status = domain.DeliveryDelivered
			t := now
			d.LastDeliveredAt = &t
			d.UpdatedAt = now
			_ = s.db.WithContext(ctx).Model(&DeliveryModel{}).
				Where("id = ? AND team_id = ?", d.ID, d.TeamID).
				Updates(map[string]any{
					"status":            d.Status,
					"attempts":          d.Attempts,
					"last_delivered_at": &t,
					"updated_at":        now,
				}).Error
		}
		msg, err := s.GetMessage(ctx, d.TeamID, d.MessageID)
		if err != nil {
			continue
		}
		items = append(items, domain.InboxItem{
			Delivery: d,
			Message:  *msg,
		})
	}
	return items, nil
}

func (s *Store) AckDelivery(ctx context.Context, teamID, agentID, deliveryID, note string, now time.Time) (*domain.Delivery, error) {
	t := now.UTC()
	res := s.db.WithContext(ctx).Model(&DeliveryModel{}).
		Where("id = ? AND team_id = ? AND recipient_agent_id = ? AND status IN ?",
			deliveryID, teamID, agentID, []string{domain.DeliveryPending, domain.DeliveryDelivered, domain.DeliveryAcked}).
		Updates(map[string]any{
			"status":     domain.DeliveryAcked,
			"acked_at":   &t,
			"ack_note":   note,
			"updated_at": t,
		})
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return nil, ErrNotFound
	}
	return s.GetDelivery(ctx, teamID, deliveryID)
}

func (s *Store) NackDelivery(ctx context.Context, teamID, agentID, deliveryID, note string, now time.Time) (*domain.Delivery, error) {
	t := now.UTC()
	res := s.db.WithContext(ctx).Model(&DeliveryModel{}).
		Where("id = ? AND team_id = ? AND recipient_agent_id = ? AND status IN ?",
			deliveryID, teamID, agentID, []string{domain.DeliveryPending, domain.DeliveryDelivered}).
		Updates(map[string]any{
			"status":     domain.DeliveryPending,
			"ack_note":   note,
			"updated_at": t,
		})
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return nil, ErrNotFound
	}
	return s.GetDelivery(ctx, teamID, deliveryID)
}

func (s *Store) GetDelivery(ctx context.Context, teamID, deliveryID string) (*domain.Delivery, error) {
	var dm DeliveryModel
	err := s.db.WithContext(ctx).
		Preload("Recipient").
		Where("team_id = ? AND id = ?", teamID, deliveryID).
		First(&dm).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	d := dm.toDomain(dm.Recipient.Name)
	return &d, nil
}

// ---------- Approvals ----------

func (s *Store) ListApprovals(ctx context.Context, teamID, status string, limit int) ([]domain.Approval, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	q := s.db.WithContext(ctx).Where("team_id = ?", teamID)
	if status != "" && status != "all" {
		q = q.Where("status = ?", status)
	}
	var models []ApprovalModel
	if err := q.Order("created_at DESC").Limit(limit).Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.Approval, 0, len(models))
	for _, am := range models {
		ap := am.toDomain()
		if msg, err := s.GetMessage(ctx, ap.TeamID, ap.MessageID); err == nil {
			ap.Message = msg
		}
		out = append(out, ap)
	}
	return out, nil
}

func (s *Store) GetApproval(ctx context.Context, teamID, approvalID string) (*domain.Approval, error) {
	var am ApprovalModel
	err := s.db.WithContext(ctx).Where("team_id = ? AND id = ?", teamID, approvalID).First(&am).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	ap := am.toDomain()
	if msg, err := s.GetMessage(ctx, ap.TeamID, ap.MessageID); err == nil {
		ap.Message = msg
	}
	return &ap, nil
}

func (s *Store) DecideApproval(
	ctx context.Context,
	teamID, approvalID, decision, reviewerType, reviewerID, reviewerName, note string,
	now time.Time,
) (*domain.Approval, error) {
	t := now.UTC()
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var am ApprovalModel
		if err := tx.Where("team_id = ? AND id = ?", teamID, approvalID).First(&am).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrNotFound
			}
			return err
		}
		if am.Status != domain.ApprovalPending && am.Status != domain.ApprovalChangesRequested {
			return fmt.Errorf("%w: approval already finalized (%s)", ErrConflict, am.Status)
		}

		var deliveryStatus string
		switch decision {
		case domain.ApprovalApproved:
			deliveryStatus = domain.DeliveryPending
		case domain.ApprovalRejected:
			deliveryStatus = domain.DeliveryRejected
		case domain.ApprovalChangesRequested:
			deliveryStatus = domain.DeliveryChangesRequested
		default:
			return fmt.Errorf("invalid decision: %s", decision)
		}

		if err := tx.Model(&ApprovalModel{}).
			Where("team_id = ? AND id = ?", teamID, approvalID).
			Updates(map[string]any{
				"status":        decision,
				"reviewer_type": reviewerType,
				"reviewer_id":   reviewerID,
				"reviewer_name": reviewerName,
				"review_note":   note,
				"reviewed_at":   &t,
				"updated_at":    t,
			}).Error; err != nil {
			return err
		}

		return tx.Model(&DeliveryModel{}).
			Where("team_id = ? AND id = ?", teamID, am.DeliveryID).
			Updates(map[string]any{
				"status":     deliveryStatus,
				"updated_at": t,
			}).Error
	})
	if err != nil {
		return nil, err
	}
	return s.GetApproval(ctx, teamID, approvalID)
}

// ---------- Feedbacks ----------

func (s *Store) CreateFeedback(ctx context.Context, fb *domain.Feedback) error {
	m := FeedbackModel{
		ID:         fb.ID,
		TeamID:     fb.TeamID,
		MessageID:  fb.MessageID,
		FileID:     fb.FileID,
		ApprovalID: fb.ApprovalID,
		AuthorType: fb.AuthorType,
		AuthorID:   fb.AuthorID,
		AuthorName: fb.AuthorName,
		AuthorRole: fb.AuthorRole,
		Kind:       fb.Kind,
		Content:    fb.Content,
		Status:     fb.Status,
		CreatedAt:  fb.CreatedAt.UTC(),
	}
	return s.db.WithContext(ctx).Create(&m).Error
}

func (s *Store) ListFeedbacks(ctx context.Context, teamID, messageID, fileID string) ([]domain.Feedback, error) {
	q := s.db.WithContext(ctx).Where("team_id = ?", teamID)
	switch {
	case messageID != "":
		q = q.Where("message_id = ?", messageID).Order("created_at ASC")
	case fileID != "":
		q = q.Where("file_id = ?", fileID).Order("created_at ASC")
	default:
		q = q.Order("created_at DESC").Limit(100)
	}
	var models []FeedbackModel
	if err := q.Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.Feedback, 0, len(models))
	for _, m := range models {
		out = append(out, m.toDomain())
	}
	return out, nil
}

// ---------- Agent Runs (Local Direct Execution) ----------

func (s *Store) CreateAgentRun(ctx context.Context, run *domain.AgentRun) error {
	m := AgentRunModel{
		ID:           run.ID,
		TeamID:       run.TeamID,
		AgentID:      run.AgentID,
		AgentName:    run.AgentName,
		DeliveryID:   run.DeliveryID,
		MessageID:    run.MessageID,
		RuntimeType:  run.RuntimeType,
		Status:       run.Status,
		PID:          run.PID,
		ExitCode:     run.ExitCode,
		WorkspaceDir: run.WorkspaceDir,
		LogPath:      run.LogPath,
		SessionID:    run.SessionID,
		Summary:      run.Summary,
		ErrorMessage: run.ErrorMessage,
		StartedAt:    run.StartedAt,
		FinishedAt:   run.FinishedAt,
		CreatedAt:    run.CreatedAt.UTC(),
	}
	return s.db.WithContext(ctx).Create(&m).Error
}

func (s *Store) UpdateAgentRun(ctx context.Context, run *domain.AgentRun) error {
	res := s.db.WithContext(ctx).Model(&AgentRunModel{}).
		Where("id = ? AND team_id = ?", run.ID, run.TeamID).
		Updates(map[string]any{
			"status":        run.Status,
			"pid":           run.PID,
			"exit_code":     run.ExitCode,
			"workspace_dir": run.WorkspaceDir,
			"log_path":      run.LogPath,
			"session_id":    run.SessionID,
			"summary":       run.Summary,
			"error_message": run.ErrorMessage,
			"started_at":    run.StartedAt,
			"finished_at":   run.FinishedAt,
		})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) GetAgentRun(ctx context.Context, teamID, runID string) (*domain.AgentRun, error) {
	var m AgentRunModel
	err := s.db.WithContext(ctx).
		Where("team_id = ? AND id = ?", teamID, runID).
		First(&m).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	out := m.toDomain()
	return &out, nil
}

func (s *Store) ListAgentRuns(ctx context.Context, teamID, agentID, status string, limit int) ([]domain.AgentRun, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	q := s.db.WithContext(ctx).Where("team_id = ?", teamID)
	if agentID != "" {
		q = q.Where("agent_id = ?", agentID)
	}
	if status != "" {
		q = q.Where("status = ?", status)
	}
	var models []AgentRunModel
	if err := q.Order("created_at DESC").Limit(limit).Find(&models).Error; err != nil {
		return nil, err
	}
	out := make([]domain.AgentRun, 0, len(models))
	for _, m := range models {
		out = append(out, m.toDomain())
	}
	return out, nil
}

