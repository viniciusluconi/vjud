//go:build unix

package viajud

import (
	"os"
	"syscall"
)

// ownLike gives dir the owner of parent when the app runs as root.
func ownLike(dir, parent string) error {
	st, err := os.Stat(parent)
	if err != nil {
		return err
	}
	if owner, ok := st.Sys().(*syscall.Stat_t); ok && os.Geteuid() == 0 && owner.Uid != 0 {
		return os.Chown(dir, int(owner.Uid), int(owner.Gid))
	}
	return nil
}
