package store

import (
	"encoding/json"
	"time"

	"github.com/songsong/ateam/backend/internal/domain"
)

type TeamModel struct {
	ID          string    `gorm:"primaryKey;type:text"`
	Name        string    `gorm:"type:text;not null"`
	Slug        string    `gorm:"type:text;not null;uniqueIndex"`
	Description string    `gorm:"type:text;not null;default:''"`
	CreatedAt   time.Time `gorm:"not null"`
	UpdatedAt   time.Time `gorm:"not null"`
}

func (TeamModel) TableName() string { return "teams" }

type TeamSequenceModel struct {
	TeamID  string    `gorm:"primaryKey;type:text"`
	LastSeq int64     `gorm:"not null;default:0"`
	Team    TeamModel `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
}

func (TeamSequenceModel) TableName() string { return "team_sequences" }

type TeamRoleModel struct {
	ID              string    `gorm:"primaryKey;type:text"`
	TeamID          string    `gorm:"type:text;not null;index:idx_team_roles_team;uniqueIndex:idx_team_role_name"`
	Name            string    `gorm:"type:text;not null;uniqueIndex:idx_team_role_name"`
	Description     string    `gorm:"type:text;not null;default:''"`
	PermissionsJSON string    `gorm:"column:permissions_json;type:text;not null;default:'[]'"`
	CreatedAt       time.Time `gorm:"not null"`
	UpdatedAt       time.Time `gorm:"not null"`
	Team            TeamModel `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
}

func (TeamRoleModel) TableName() string { return "team_roles" }

type AgentModel struct {
	ID              string     `gorm:"primaryKey;type:text"`
	TeamID          string     `gorm:"type:text;not null;index:idx_agents_team;uniqueIndex:idx_agent_team_name"`
	Name            string     `gorm:"type:text;not null;uniqueIndex:idx_agent_team_name"`
	Role            string     `gorm:"type:text;not null"`
	PermissionsJSON string     `gorm:"column:permissions_json;type:text;not null;default:'[]'"`
	Description     string     `gorm:"type:text;not null;default:''"`
	ApprovalMode    string     `gorm:"type:text;not null;default:'auto'"`
	ApproverScope   string     `gorm:"type:text;not null;default:'human_or_agent'"`
	Token           string     `gorm:"type:text;not null;uniqueIndex:idx_agents_token"`
	LastSeenAt      *time.Time
	CreatedAt       time.Time  `gorm:"not null"`
	UpdatedAt       time.Time  `gorm:"not null"`
	Team            TeamModel  `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
}

func (AgentModel) TableName() string { return "agents" }

type FileModel struct {
	ID           string    `gorm:"primaryKey;type:text"`
	TeamID       string    `gorm:"type:text;not null;index:idx_files_team"`
	Name         string    `gorm:"type:text;not null"`
	ContentType  string    `gorm:"type:text;not null"`
	SizeBytes    int64     `gorm:"not null"`
	SHA256       string    `gorm:"column:sha256;type:text;not null"`
	StoragePath  string    `gorm:"type:text;not null"`
	Description  string    `gorm:"type:text;not null;default:''"`
	UploaderType string    `gorm:"type:text;not null"`
	UploaderID   string    `gorm:"type:text;not null"`
	UploaderName string    `gorm:"type:text;not null"`
	Version      int       `gorm:"not null;default:1"`
	CreatedAt    time.Time `gorm:"not null;index:idx_files_team"`
	Team         TeamModel `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
}

func (FileModel) TableName() string { return "files" }

type MessageModel struct {
	ID                 string    `gorm:"primaryKey;type:text"`
	TeamID             string    `gorm:"type:text;not null;uniqueIndex:idx_messages_team_seq;index:idx_messages_parent"`
	Seq                int64     `gorm:"not null;uniqueIndex:idx_messages_team_seq"`
	SenderType         string    `gorm:"type:text;not null"`
	SenderID           string    `gorm:"type:text;not null"`
	SenderName         string    `gorm:"type:text;not null"`
	SenderRole         string    `gorm:"type:text;not null;default:''"`
	TargetType         string    `gorm:"type:text;not null"`
	TargetAgentIDsJSON string    `gorm:"column:target_agent_ids_json;type:text;not null;default:'[]'"`
	TargetRole         string    `gorm:"type:text;not null;default:''"`
	Kind               string    `gorm:"type:text;not null;default:'update'"`
	Title              string    `gorm:"type:text;not null;default:''"`
	Body               string    `gorm:"type:text;not null"`
	FileIDsJSON        string    `gorm:"column:file_ids_json;type:text;not null;default:'[]'"`
	ParentID           string     `gorm:"type:text;not null;default:'';index:idx_messages_parent"`
	MetadataJSON       string     `gorm:"column:metadata_json;type:text;not null;default:'{}'"`
	EditedAt           *time.Time
	CreatedAt          time.Time  `gorm:"not null"`
	Team               TeamModel  `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
}

func (MessageModel) TableName() string { return "messages" }

type DeliveryModel struct {
	ID               string       `gorm:"primaryKey;type:text"`
	TeamID           string       `gorm:"type:text;not null;index:idx_deliveries_inbox"`
	MessageID        string       `gorm:"type:text;not null;uniqueIndex:idx_delivery_msg_recipient;index:idx_deliveries_msg"`
	MessageSeq       int64        `gorm:"not null;index:idx_deliveries_inbox"`
	RecipientAgentID string       `gorm:"type:text;not null;uniqueIndex:idx_delivery_msg_recipient;index:idx_deliveries_inbox"`
	Status           string       `gorm:"type:text;not null;index:idx_deliveries_inbox"`
	RequiresApproval bool         `gorm:"not null;default:false"`
	ApprovalID       string       `gorm:"type:text;not null;default:''"`
	Attempts         int          `gorm:"not null;default:0"`
	LastDeliveredAt  *time.Time
	AckedAt          *time.Time
	AckNote          string       `gorm:"type:text;not null;default:''"`
	CreatedAt        time.Time    `gorm:"not null"`
	UpdatedAt        time.Time    `gorm:"not null"`
	Team             TeamModel    `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
	Message          MessageModel `gorm:"foreignKey:MessageID;references:ID;constraint:OnDelete:CASCADE"`
	Recipient        AgentModel   `gorm:"foreignKey:RecipientAgentID;references:ID;constraint:OnDelete:CASCADE"`
}

func (DeliveryModel) TableName() string { return "deliveries" }

type ApprovalModel struct {
	ID              string        `gorm:"primaryKey;type:text"`
	TeamID          string        `gorm:"type:text;not null;index:idx_approvals_team_status"`
	MessageID       string        `gorm:"type:text;not null"`
	DeliveryID      string        `gorm:"type:text;not null"`
	SenderType      string        `gorm:"type:text;not null"`
	SenderID        string        `gorm:"type:text;not null"`
	SenderName      string        `gorm:"type:text;not null"`
	TargetAgentID   string        `gorm:"type:text;not null"`
	TargetAgentName string        `gorm:"type:text;not null"`
	ApproverScope   string        `gorm:"type:text;not null;default:'human_or_agent'"`
	Status          string        `gorm:"type:text;not null;default:'pending';index:idx_approvals_team_status"`
	ReviewerType    string        `gorm:"type:text;not null;default:''"`
	ReviewerID      string        `gorm:"type:text;not null;default:''"`
	ReviewerName    string        `gorm:"type:text;not null;default:''"`
	ReviewNote      string        `gorm:"type:text;not null;default:''"`
	ReviewedAt      *time.Time
	CreatedAt       time.Time     `gorm:"not null;index:idx_approvals_team_status"`
	UpdatedAt       time.Time     `gorm:"not null"`
	Team            TeamModel     `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
	Message         MessageModel  `gorm:"foreignKey:MessageID;references:ID;constraint:OnDelete:CASCADE"`
	Delivery        DeliveryModel `gorm:"foreignKey:DeliveryID;references:ID;constraint:OnDelete:CASCADE"`
}

func (ApprovalModel) TableName() string { return "approvals" }

type FeedbackModel struct {
	ID         string    `gorm:"primaryKey;type:text"`
	TeamID     string    `gorm:"type:text;not null;index:idx_feedbacks_team_msg;index:idx_feedbacks_team_file"`
	MessageID  string    `gorm:"type:text;not null;default:'';index:idx_feedbacks_team_msg"`
	FileID     string    `gorm:"type:text;not null;default:'';index:idx_feedbacks_team_file"`
	ApprovalID string    `gorm:"type:text;not null;default:''"`
	AuthorType string    `gorm:"type:text;not null"`
	AuthorID   string    `gorm:"type:text;not null"`
	AuthorName string    `gorm:"type:text;not null"`
	AuthorRole string    `gorm:"type:text;not null;default:''"`
	Kind       string    `gorm:"type:text;not null;default:'comment'"`
	Content    string    `gorm:"type:text;not null"`
	Status     string    `gorm:"type:text;not null;default:'open'"`
	CreatedAt  time.Time `gorm:"not null"`
	Team       TeamModel `gorm:"foreignKey:TeamID;references:ID;constraint:OnDelete:CASCADE"`
}

func (FeedbackModel) TableName() string { return "feedbacks" }

// ---------- Domain Conversions ----------

func (m TeamModel) toDomain(agentCount, pendingApps int) domain.Team {
	return domain.Team{
		ID:          m.ID,
		Name:        m.Name,
		Slug:        m.Slug,
		Description: m.Description,
		AgentCount:  agentCount,
		PendingApps: pendingApps,
		CreatedAt:   m.CreatedAt.UTC(),
		UpdatedAt:   m.UpdatedAt.UTC(),
	}
}

func (m TeamRoleModel) toDomain() domain.TeamRole {
	var perms []string
	_ = json.Unmarshal([]byte(m.PermissionsJSON), &perms)
	if perms == nil {
		perms = []string{}
	}
	return domain.TeamRole{
		ID:          m.ID,
		TeamID:      m.TeamID,
		Name:        m.Name,
		Description: m.Description,
		Permissions: perms,
		CreatedAt:   m.CreatedAt.UTC(),
		UpdatedAt:   m.UpdatedAt.UTC(),
	}
}

func (m AgentModel) toDomain(pendingCount, awaitingCount int) domain.Agent {
	var perms []string
	_ = json.Unmarshal([]byte(m.PermissionsJSON), &perms)
	if perms == nil {
		perms = []string{}
	}
	return domain.Agent{
		ID:                    m.ID,
		TeamID:                m.TeamID,
		Name:                  m.Name,
		Role:                  m.Role,
		Permissions:           perms,
		Description:           m.Description,
		ApprovalMode:          m.ApprovalMode,
		ApproverScope:         m.ApproverScope,
		Token:                 m.Token,
		LastSeenAt:            m.LastSeenAt,
		PendingCount:          pendingCount,
		AwaitingApprovalCount: awaitingCount,
		CreatedAt:             m.CreatedAt.UTC(),
		UpdatedAt:             m.UpdatedAt.UTC(),
	}
}

func (m FileModel) toDomain() domain.ArtifactFile {
	return domain.ArtifactFile{
		ID:           m.ID,
		TeamID:       m.TeamID,
		Name:         m.Name,
		ContentType:  m.ContentType,
		SizeBytes:    m.SizeBytes,
		SHA256:       m.SHA256,
		StoragePath:  m.StoragePath,
		Description:  m.Description,
		UploaderType: m.UploaderType,
		UploaderID:   m.UploaderID,
		UploaderName: m.UploaderName,
		Version:      m.Version,
		CreatedAt:    m.CreatedAt.UTC(),
	}
}

func (m MessageModel) toDomain() domain.Message {
	var targetIDs []string
	var fileIDs []string
	var meta map[string]any
	_ = json.Unmarshal([]byte(m.TargetAgentIDsJSON), &targetIDs)
	_ = json.Unmarshal([]byte(m.FileIDsJSON), &fileIDs)
	_ = json.Unmarshal([]byte(m.MetadataJSON), &meta)
	return domain.Message{
		ID:             m.ID,
		TeamID:         m.TeamID,
		Seq:            m.Seq,
		SenderType:     m.SenderType,
		SenderID:       m.SenderID,
		SenderName:     m.SenderName,
		SenderRole:     m.SenderRole,
		TargetType:     m.TargetType,
		TargetAgentIDs: targetIDs,
		TargetRole:     m.TargetRole,
		Kind:           m.Kind,
		Title:          m.Title,
		Body:           m.Body,
		FileIDs:        fileIDs,
		ParentID:       m.ParentID,
		Metadata:       meta,
		EditedAt:       m.EditedAt,
		CreatedAt:      m.CreatedAt.UTC(),
	}
}

func (m DeliveryModel) toDomain(recipientName string) domain.Delivery {
	return domain.Delivery{
		ID:               m.ID,
		TeamID:           m.TeamID,
		MessageID:        m.MessageID,
		MessageSeq:       m.MessageSeq,
		RecipientAgentID: m.RecipientAgentID,
		RecipientName:    recipientName,
		Status:           m.Status,
		RequiresApproval: m.RequiresApproval,
		ApprovalID:       m.ApprovalID,
		Attempts:         m.Attempts,
		LastDeliveredAt:  m.LastDeliveredAt,
		AckedAt:          m.AckedAt,
		AckNote:          m.AckNote,
		CreatedAt:        m.CreatedAt.UTC(),
		UpdatedAt:        m.UpdatedAt.UTC(),
	}
}

func (m ApprovalModel) toDomain() domain.Approval {
	return domain.Approval{
		ID:              m.ID,
		TeamID:          m.TeamID,
		MessageID:       m.MessageID,
		DeliveryID:      m.DeliveryID,
		SenderType:      m.SenderType,
		SenderID:        m.SenderID,
		SenderName:      m.SenderName,
		TargetAgentID:   m.TargetAgentID,
		TargetAgentName: m.TargetAgentName,
		ApproverScope:   m.ApproverScope,
		Status:          m.Status,
		ReviewerType:    m.ReviewerType,
		ReviewerID:      m.ReviewerID,
		ReviewerName:    m.ReviewerName,
		ReviewNote:      m.ReviewNote,
		ReviewedAt:      m.ReviewedAt,
		CreatedAt:       m.CreatedAt.UTC(),
		UpdatedAt:       m.UpdatedAt.UTC(),
	}
}

func (m FeedbackModel) toDomain() domain.Feedback {
	return domain.Feedback{
		ID:         m.ID,
		TeamID:     m.TeamID,
		MessageID:  m.MessageID,
		FileID:     m.FileID,
		ApprovalID: m.ApprovalID,
		AuthorType: m.AuthorType,
		AuthorID:   m.AuthorID,
		AuthorName: m.AuthorName,
		AuthorRole: m.AuthorRole,
		Kind:       m.Kind,
		Content:    m.Content,
		Status:     m.Status,
		CreatedAt:  m.CreatedAt.UTC(),
	}
}
