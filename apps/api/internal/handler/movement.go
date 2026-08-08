package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
)

type MovementHandler struct {
	movements *repository.MovementRepository
	users     *repository.UserRepository
	audit     *repository.AuditRepository
}

func NewMovementHandler(movements *repository.MovementRepository, users *repository.UserRepository, audit *repository.AuditRepository) *MovementHandler {
	return &MovementHandler{movements: movements, users: users, audit: audit}
}

func (h *MovementHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		EmployeeID    string         `json:"employee_id"`
		MovementType  string         `json:"movement_type"`
		EffectiveDate string         `json:"effective_date"`
		OldValue      map[string]any `json:"old_value"`
		NewValue      map[string]any `json:"new_value"`
		Reason        *string        `json:"reason"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.EmployeeID == "" || req.MovementType == "" || req.EffectiveDate == "" {
		writeError(w, http.StatusBadRequest, "employee_id, movement_type and effective_date required")
		return
	}
	requestedBy, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, http.StatusBadRequest, "employee profile not found")
		return
	}
	oldValue, _ := json.Marshal(req.OldValue)
	newValue, err := json.Marshal(req.NewValue)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid new_value")
		return
	}
	v, err := h.movements.Create(r.Context(), &model.EmployeeMovement{EmployeeID: req.EmployeeID, MovementType: req.MovementType, EffectiveDate: req.EffectiveDate, OldValue: oldValue, NewValue: newValue, Reason: req.Reason, RequestedBy: &requestedBy})
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not create movement")
		return
	}
	logAudit(r.Context(), h.audit, "create", "employee_movement", v.ID, getUserID(r), auditIP(r), nil, v, nil)
	writeJSON(w, http.StatusCreated, v)
}

func (h *MovementHandler) List(w http.ResponseWriter, r *http.Request) {
	v, err := h.movements.List(r.Context(), r.URL.Query().Get("employee_id"), r.URL.Query().Get("movement_type"), r.URL.Query().Get("status"))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not list movements")
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *MovementHandler) Employee(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if getUserRole(r) == "employee" {
		mine, err := h.users.EmployeeID(r.Context(), getUserID(r))
		if err != nil || mine != id {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}
	}
	v, err := h.movements.ListByEmployee(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not list movements")
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *MovementHandler) Approve(w http.ResponseWriter, r *http.Request) {
	approvedBy, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, http.StatusBadRequest, "employee profile not found")
		return
	}
	v, err := h.movements.Approve(r.Context(), chi.URLParam(r, "id"), approvedBy)
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not approve movement")
		return
	}
	logAudit(r.Context(), h.audit, "approve", "employee_movement", v.ID, getUserID(r), auditIP(r), map[string]any{"status": "pending"}, v, nil)
	writeJSON(w, http.StatusOK, v)
}
