package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
)

type ShiftHandler struct {
	shifts *repository.ShiftRepository
	users  *repository.UserRepository
	audit  *repository.AuditRepository
}

func NewShiftHandler(s *repository.ShiftRepository, u *repository.UserRepository, a *repository.AuditRepository) *ShiftHandler {
	return &ShiftHandler{shifts: s, users: u, audit: a}
}
func (h *ShiftHandler) ListPatterns(w http.ResponseWriter, r *http.Request) {
	v, e := h.shifts.ListPatterns(r.Context())
	if e != nil {
		logInternalError(r, "list shift patterns", e)
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *ShiftHandler) GetPattern(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid pattern id")
		return
	}
	v, err := h.shifts.GetPattern(r.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusNotFound, "pattern not found")
			return
		}
		logInternalError(r, "get shift pattern", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, v)
}
func (h *ShiftHandler) CreatePattern(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Name   string `json:"name"`
		Start  string `json:"start_time"`
		End    string `json:"end_time"`
		Active bool   `json:"is_active"`
	}
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.Name == "" {
		writeError(w, 400, "invalid pattern")
		return
	}
	st, e := time.Parse("15:04", v.Start)
	if e != nil {
		writeError(w, 400, "invalid start_time")
		return
	}
	et, e := time.Parse("15:04", v.End)
	if e != nil {
		writeError(w, 400, "invalid end_time")
		return
	}
	out, e := h.shifts.CreatePattern(r.Context(), model.ShiftPattern{Name: v.Name, StartTime: st, EndTime: et, IsActive: v.Active})
	if e != nil {
		writeError(w, 400, "could not create pattern")
		return
	}
	logAudit(r.Context(), h.audit, "create", "shift_pattern", out.ID, getUserID(r), auditIP(r), nil, map[string]any{"name": out.Name}, nil)
	writeJSON(w, 201, out)
}
func (h *ShiftHandler) UpdatePattern(w http.ResponseWriter, r *http.Request) {
	var raw map[string]json.RawMessage
	if err := json.NewDecoder(r.Body).Decode(&raw); err != nil || len(raw) == 0 {
		writeError(w, 400, "at least one field must be provided")
		return
	}
	var v model.ShiftPattern
	b, err := json.Marshal(raw)
	if err != nil || json.Unmarshal(b, &v) != nil {
		writeError(w, 400, "invalid pattern")
		return
	}
	hasField := false
	for _, key := range []string{"name", "start_time", "end_time", "is_active"} {
		if _, ok := raw[key]; ok {
			hasField = true
			break
		}
	}
	if !hasField {
		writeError(w, 400, "at least one field must be provided")
		return
	}
	out, e := h.shifts.UpdatePattern(r.Context(), chi.URLParam(r, "id"), v)
	if e != nil {
		writeError(w, 404, "pattern not found")
		return
	}
	logAudit(r.Context(), h.audit, "update", "shift_pattern", out.ID, getUserID(r), auditIP(r), nil, out, nil)
	writeJSON(w, 200, out)
}
func (h *ShiftHandler) GetAssignment(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !h.selfOrStaff(r, id) {
		writeError(w, 403, "forbidden")
		return
	}
	v, e := h.shifts.GetAssignment(r.Context(), id)
	if e != nil {
		writeError(w, 404, "assignment not found")
		return
	}
	writeJSON(w, 200, v)
}
func (h *ShiftHandler) Assign(w http.ResponseWriter, r *http.Request) {
	var v model.EmployeeShiftAssignment
	if json.NewDecoder(r.Body).Decode(&v) != nil {
		writeError(w, 400, "invalid assignment")
		return
	}
	v.EmployeeID = chi.URLParam(r, "id")
	if v.EffectiveDate.IsZero() {
		v.EffectiveDate = time.Now()
	}
	out, e := h.shifts.Assign(r.Context(), v)
	if e != nil {
		writeError(w, 400, "could not assign shift")
		return
	}
	logAudit(r.Context(), h.audit, "assign", "employee_shift", out.ID, getUserID(r), auditIP(r), nil, out, nil)
	writeJSON(w, 201, out)
}
func (h *ShiftHandler) Roster(w http.ResponseWriter, r *http.Request) {
	start, err := time.Parse("2006-01-02", r.URL.Query().Get("start_date"))
	if err != nil {
		writeError(w, 400, "invalid start date format, use YYYY-MM-DD")
		return
	}
	end, err := time.Parse("2006-01-02", r.URL.Query().Get("end_date"))
	if err != nil {
		writeError(w, 400, "invalid end date format, use YYYY-MM-DD")
		return
	}
	if end.Before(start) {
		writeError(w, 400, "end date must be after start date")
		return
	}
	v, e := h.shifts.ListRoster(r.Context(), start, end)
	if e != nil {
		logInternalError(r, "list shift roster", e)
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *ShiftHandler) UpsertRoster(w http.ResponseWriter, r *http.Request) {
	var v model.RosterEntry
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.EmployeeID == "" || v.ShiftPatternID == "" || v.Date.IsZero() {
		writeError(w, 400, "employee_id, shift_pattern_id and date required")
		return
	}
	out, e := h.shifts.UpsertRoster(r.Context(), v)
	if e != nil {
		writeError(w, 400, "could not save roster")
		return
	}
	logAudit(r.Context(), h.audit, "upsert", "shift_roster", out.ID, getUserID(r), auditIP(r), nil, out, nil)
	writeJSON(w, 200, out)
}
func (h *ShiftHandler) selfOrStaff(r *http.Request, employee string) bool {
	role := getUserRole(r)
	if role == "admin" || role == "hr" {
		return true
	}
	mine, e := h.users.EmployeeID(r.Context(), getUserID(r))
	return e == nil && mine == employee
}
