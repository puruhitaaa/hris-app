package repository

import (
	"context"
	"encoding/json"
	"github.com/hris-app/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
	"log/slog"
	"strconv"
)

type AuditRepository struct{ pool *pgxpool.Pool }

func NewAuditRepository(pool *pgxpool.Pool) *AuditRepository { return &AuditRepository{pool: pool} }
func (r *AuditRepository) Log(ctx context.Context, action string, args ...any) error {
	var entityType, entityID, userID, ipAddress string
	var oldValue, newValue *string
	var metadata map[string]any
	if len(args) == 5 {
		userID, _ = args[0].(string)
		entityType, _ = args[1].(string)
		entityID, _ = args[2].(string)
		oldValue = auditString(args[3])
		newValue = auditString(args[4])
	} else if len(args) == 7 {
		entityType, _ = args[0].(string)
		entityID, _ = args[1].(string)
		userID, _ = args[2].(string)
		ipAddress, _ = args[3].(string)
		oldValue, _ = args[4].(*string)
		newValue, _ = args[5].(*string)
		metadata, _ = args[6].(map[string]any)
	} else {
		slog.Error("audit log write failed", "action", action, "error", "invalid audit arguments")
		return nil
	}
	// The current schema has no separate metadata column; retain it in new_values
	// when no explicit new value was supplied.
	if newValue == nil && metadata != nil {
		if b, err := json.Marshal(metadata); err == nil {
			v := string(b)
			newValue = &v
		}
	}
	_, err := r.pool.Exec(ctx, `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,old_values,new_values,ip_address) VALUES(NULLIF($1,'')::uuid,$2,$3,NULLIF($4,'')::uuid,$5::jsonb,$6::jsonb,NULLIF($7,'')::inet)`, userID, action, entityType, entityID, oldValue, newValue, ipAddress)
	if err != nil {
		slog.Error("audit log write failed", "action", action, "error", err)
	}
	return err
}

func auditString(value any) *string {
	if value == nil {
		return nil
	}
	b, err := json.Marshal(value)
	if err != nil {
		return nil
	}
	v := string(b)
	return &v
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
