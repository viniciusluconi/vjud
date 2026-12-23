package migrations

import (
	"github.com/jmoiron/sqlx"
	"github.com/knadh/koanf/v2"
	"github.com/knadh/stuffbin"
)

// V2_10_0_RC12 replaces the surnames of the fictitious teammates with the area they work in, in turns within each inbox.
func V2_10_0_RC12(db *sqlx.DB, fs stuffbin.FileSystem, ko *koanf.Koanf) error {
	_, err := db.Exec(`
		UPDATE inbox_personas p
		SET last_name = CASE WHEN o.n % 2 = 1 THEN 'Suporte/TI' ELSE 'Vendas' END
		FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY inbox_id ORDER BY id) AS n FROM inbox_personas) o
		WHERE o.id = p.id;
	`)
	return err
}
