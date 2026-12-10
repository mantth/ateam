package domain

import (
	"regexp"
	"strings"
)

var nonProjectKey = regexp.MustCompile(`[^a-z0-9]+`)

// NormalizeProjectKey converts a human-readable value into a stable project key.
// It returns an empty string when the input contains no ASCII letters or digits;
// callers should then generate a fallback key.
func NormalizeProjectKey(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = nonProjectKey.ReplaceAllString(s, "-")
	return strings.Trim(s, "-")
}
