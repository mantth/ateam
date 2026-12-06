package domain

import "time"

// Fine-grained team permissions.
const (
	PermMessageSend      = "message.send"
	PermMessageBroadcast = "message.broadcast"
	PermFileUpload       = "file.upload"
	PermFileRead         = "file.read"
	PermApprovalReview   = "approval.review"
	PermFeedbackCreate   = "feedback.create"
	PermAgentManage      = "agent.manage"
)

var AllPermissions = []string{
	PermMessageSend,
	PermMessageBroadcast,
	PermFileUpload,
	PermFileRead,
	PermApprovalReview,
	PermFeedbackCreate,
	PermAgentManage,
}

// Role presets.
const (
	RoleLead      = "lead"
	RoleDeveloper = "developer"
	RoleReviewer  = "reviewer"
	RoleObserver  = "observer"
	RoleCustom    = "custom"
)

func DefaultPermissionsForRole(role string) []string {
	switch role {
	case RoleLead:
		return append([]string{}, AllPermissions...)
	case RoleDeveloper:
		return []string{
			PermMessageSend,
			PermMessageBroadcast,
			PermFileUpload,
			PermFileRead,
			PermFeedbackCreate,
		}
	case RoleReviewer:
		return []string{
			PermMessageSend,
			PermFileUpload,
			PermFileRead,
			PermApprovalReview,
			PermFeedbackCreate,
		}
	case RoleObserver:
		return []string{
			PermFileRead,
			PermFeedbackCreate,
		}
	default:
		return []string{
			PermMessageSend,
			PermFileRead,
			PermFeedbackCreate,
		}
	}
}

// Agent-level collaboration approval mode.
const (
	ApprovalModeAuto            = "auto"
	ApprovalModeRequireApproval = "require_approval"
)

// Who is allowed to review approval requests for an agent.
const (
	ApproverScopeHumanOnly    = "human_only"
	ApproverScopeHumanOrAgent = "human_or_agent" // Human or team agents with approval.review permission
	ApproverScopeTargetSelf   = "target_self"    // Human, approval.review agents, or the target recipient agent itself
	ApproverScopeAnyMember    = "any_member"     // Human or any non-sender agent in the same team (developers can unlock each other)
)

func IsValidApproverScope(scope string) bool {
	switch scope {
	case ApproverScopeHumanOnly, ApproverScopeHumanOrAgent, ApproverScopeTargetSelf, ApproverScopeAnyMember:
		return true
	default:
		return false
	}
}

// Delivery lifecycle statuses.
const (
	DeliveryAwaitingApproval = "awaiting_approval"
	DeliveryPending          = "pending"
	DeliveryDelivered        = "delivered"
	DeliveryAcked            = "acked"
	DeliveryRejected         = "rejected"
	DeliveryChangesRequested = "changes_requested"
)

// Approval statuses.
const (
	ApprovalPending          = "pending"
	ApprovalApproved         = "approved"
	ApprovalRejected         = "rejected"
	ApprovalChangesRequested = "changes_requested"
)

// Actor types.
const (
	ActorHuman  = "human"
	ActorAgent  = "agent"
	ActorSystem = "system"
)

// Message target types.
const (
	TargetAgent = "agent"
	TargetRole  = "role"
	TargetTeam  = "team"
)

// Message kinds.
const (
	MessageKindTask           = "task"
	MessageKindHandoff        = "handoff"
	MessageKindDocSync        = "doc_sync"
	MessageKindQuestion       = "question"
	MessageKindUpdate         = "update"
	MessageKindFeedbackNotice = "feedback_notice"
	MessageKindApprovalNotice = "approval_notice"
)

// Feedback kinds.
const (
	FeedbackSuggestion    = "suggestion"
	FeedbackQuestion      = "question"
	FeedbackIssue         = "issue"
	FeedbackChangeRequest = "change_request"
	FeedbackComment       = "comment"
	FeedbackPraise        = "praise"
)

type Team struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Slug        string    `json:"slug"`
	Description string    `json:"description"`
	AgentCount  int       `json:"agent_count,omitempty"`
	PendingApps int       `json:"pending_approvals,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type TeamRole struct {
	ID          string    `json:"id"`
	TeamID      string    `json:"team_id"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	Permissions []string  `json:"permissions"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type Agent struct {
	ID                    string     `json:"id"`
	TeamID                string     `json:"team_id"`
	Name                  string     `json:"name"`
	Role                  string     `json:"role"`
	Permissions           []string   `json:"permissions"`
	Description           string     `json:"description"`
	ApprovalMode          string     `json:"approval_mode"`
	ApproverScope         string     `json:"approver_scope"`
	Token                 string     `json:"token,omitempty"`
	Online                bool       `json:"online"`
	LastSeenAt            *time.Time `json:"last_seen_at,omitempty"`
	PendingCount          int        `json:"pending_count"`
	AwaitingApprovalCount int        `json:"awaiting_approval_count"`
	CreatedAt             time.Time  `json:"created_at"`
	UpdatedAt             time.Time  `json:"updated_at"`
}

func (a *Agent) HasPermission(perm string) bool {
	for _, p := range a.Permissions {
		if p == perm || p == "*" {
			return true
		}
	}
	return false
}

type ArtifactFile struct {
	ID           string    `json:"id"`
	TeamID       string    `json:"team_id"`
	Name         string    `json:"name"`
	ContentType  string    `json:"content_type"`
	SizeBytes    int64     `json:"size_bytes"`
	SHA256       string    `json:"sha256"`
	StoragePath  string    `json:"-"`
	Description  string    `json:"description"`
	UploaderType string    `json:"uploader_type"`
	UploaderID   string    `json:"uploader_id"`
	UploaderName string    `json:"uploader_name"`
	Version      int       `json:"version"`
	CreatedAt    time.Time `json:"created_at"`
}

type Message struct {
	ID             string         `json:"id"`
	TeamID         string         `json:"team_id"`
	Seq            int64          `json:"seq"`
	SenderType     string         `json:"sender_type"`
	SenderID       string         `json:"sender_id"`
	SenderName     string         `json:"sender_name"`
	SenderRole     string         `json:"sender_role,omitempty"`
	TargetType     string         `json:"target_type"`
	TargetAgentIDs []string       `json:"target_agent_ids,omitempty"`
	TargetRole     string         `json:"target_role,omitempty"`
	Kind           string         `json:"kind"`
	Title          string         `json:"title"`
	Body           string         `json:"body"`
	FileIDs        []string       `json:"file_ids,omitempty"`
	Files          []ArtifactFile `json:"files,omitempty"`
	ParentID       string         `json:"parent_id,omitempty"`
	Metadata       map[string]any `json:"metadata,omitempty"`
	Deliveries     []Delivery     `json:"deliveries,omitempty"`
	Feedbacks      []Feedback     `json:"feedbacks,omitempty"`
	EditedAt       *time.Time     `json:"edited_at,omitempty"`
	CreatedAt      time.Time      `json:"created_at"`
}

type Delivery struct {
	ID               string     `json:"id"`
	TeamID           string     `json:"team_id"`
	MessageID        string     `json:"message_id"`
	MessageSeq       int64      `json:"message_seq"`
	RecipientAgentID string     `json:"recipient_agent_id"`
	RecipientName    string     `json:"recipient_name,omitempty"`
	Status           string     `json:"status"`
	RequiresApproval bool       `json:"requires_approval"`
	ApprovalID       string     `json:"approval_id,omitempty"`
	Attempts         int        `json:"attempts"`
	LastDeliveredAt  *time.Time `json:"last_delivered_at,omitempty"`
	AckedAt          *time.Time `json:"acked_at,omitempty"`
	AckNote          string     `json:"ack_note,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type InboxItem struct {
	Delivery Delivery `json:"delivery"`
	Message  Message  `json:"message"`
}

type Approval struct {
	ID              string     `json:"id"`
	TeamID          string     `json:"team_id"`
	MessageID       string     `json:"message_id"`
	DeliveryID      string     `json:"delivery_id"`
	SenderType      string     `json:"sender_type"`
	SenderID        string     `json:"sender_id"`
	SenderName      string     `json:"sender_name"`
	TargetAgentID   string     `json:"target_agent_id"`
	TargetAgentName string     `json:"target_agent_name"`
	ApproverScope   string     `json:"approver_scope"`
	Status          string     `json:"status"`
	ReviewerType    string     `json:"reviewer_type,omitempty"`
	ReviewerID      string     `json:"reviewer_id,omitempty"`
	ReviewerName    string     `json:"reviewer_name,omitempty"`
	ReviewNote      string     `json:"review_note,omitempty"`
	ReviewedAt      *time.Time `json:"reviewed_at,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
	Message         *Message   `json:"message,omitempty"`
}

type Feedback struct {
	ID         string    `json:"id"`
	TeamID     string    `json:"team_id"`
	MessageID  string    `json:"message_id,omitempty"`
	FileID     string    `json:"file_id,omitempty"`
	ApprovalID string    `json:"approval_id,omitempty"`
	AuthorType string    `json:"author_type"`
	AuthorID   string    `json:"author_id"`
	AuthorName string    `json:"author_name"`
	AuthorRole string    `json:"author_role,omitempty"`
	Kind       string    `json:"kind"`
	Content    string    `json:"content"`
	Status     string    `json:"status"`
	CreatedAt  time.Time `json:"created_at"`
}

// Actor represents the authenticated caller (Human Commander or Team-scoped Agent).
type Actor struct {
	Type   string // "human" or "agent"
	ID     string
	Name   string
	Role   string
	TeamID string // empty for human commander; strictly bound for agent
	Agent  *Agent
}

func (a Actor) IsHuman() bool {
	return a.Type == ActorHuman
}

func (a Actor) HasPermission(perm string) bool {
	if a.IsHuman() {
		return true
	}
	if a.Agent == nil {
		return false
	}
	return a.Agent.HasPermission(perm)
}

// Real-time event broadcast over WebSocket / Redis PubSub.
type Event struct {
	Type      string    `json:"type"`
	TeamID    string    `json:"team_id"`
	Payload   any       `json:"payload"`
	Timestamp time.Time `json:"timestamp"`
}
