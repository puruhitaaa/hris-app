package repository

import (
	"context"
	"encoding/json"
	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
	"strconv"
)

type AuditRepository struct{ pool *pgxpool.Pool }

func NewAuditRepository(pool *pgxpool.Pool) *AuditRepository { return &AuditRepository{pool: pool} }
func (r *AuditRepository) Log(ctx context.Context, userID, action, entityType, entityID string, oldValues, newValues map[string]any) error {
	oldJSON, _ := json.Marshal(oldValues)
	newJSON, _ := json.Marshal(newValues)
	_, e := r.pool.Exec(ctx, `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,old_values,new_values) VALUES($1,$2,$3,NULLIF($4,'')::uuid,$5,$6)`, userID, action, entityType, entityID, oldJSON, newJSON)
	return e
}
func (r *AuditRepository) List(ctx context.Context, userID, action, entityType, start, end string, limit, offset int) ([]model.AuditLog, error) {
	q := `SELECT a.id,a.user_id,u.email,a.action,a.entity_type,a.entity_id,a.old_values,a.new_values,a.ip_address,a.created_at FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id WHERE 1=1`
	args := []any{}
	for _, f := range []struct{ v, s string }{{userID, "a.user_id=$"}, {action, "a.action=$"}, {entityType, "a.entity_type=$"}, {start, "a.created_at >= $"}, {end, "a.created_at < $"}} {
		if f.v != "" {
			args = append(args, f.v)
			q += f.s + num(len(args))
		}
	}
	q += ` ORDER BY a.created_at DESC LIMIT $` + num(len(args)+1) + ` OFFSET $` + num(len(args)+2)
	args = append(args, limit, offset)
	rows, e := r.pool.Query(ctx, q, args...)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var o []model.AuditLog
	for rows.Next() {
		var v model.AuditLog
		if e = rows.Scan(&v.ID, &v.UserID, &v.UserEmail, &v.Action, &v.EntityType, &v.EntityID, &v.OldValues, &v.NewValues, &v.IPAddress, &v.CreatedAt); e != nil {
			return nil, e
		}
		o = append(o, v)
	}
	return o, rows.Err()
}
func num(n int) string { return strconv.Itoa(n) }
