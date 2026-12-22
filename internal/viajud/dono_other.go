//go:build !unix

package viajud

func ownLike(string, string) error { return nil }
