package models

// SidebarCounts holds open-conversation counts for inbox sidebar badges.
type SidebarCounts struct {
	Assigned   int `json:"assigned"`
	Mentioned  int `json:"mentioned"`
	Unassigned int `json:"unassigned"`
	All        int `json:"all"`
	// Unread is of the conversations the agent may read, whatever their status, with something they have not read.
	Unread int         `json:"unread"`
	Views  map[int]int `json:"views"`
}
