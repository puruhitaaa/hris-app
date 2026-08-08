package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
)

type OrgHandler struct {
	orgs  *repository.OrgUnitRepository
	audit *repository.AuditRepository
}

func NewOrgHandler(orgs *repository.OrgUnitRepository, audit *repository.AuditRepository) *OrgHandler {
	return &OrgHandler{orgs: orgs, audit: audit}
}

func (h *OrgHandler) List(w http.ResponseWriter, r *http.Request) {
	units, err := h.orgs.ListTree(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not list organizational units")
		return
	}
	writeJSON(w, http.StatusOK, units)
}

func (h *OrgHandler) Get(w http.ResponseWriter, r *http.Request) {
	u, err := h.orgs.FindByID(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		notFoundOrInternal(w, err, "organizational unit not found")
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (h *OrgHandler) Create(w http.ResponseWriter, r *http.Request) {
	var u model.OrgUnit
	if err := json.NewDecoder(r.Body).Decode(&u); err != nil || u.Name == "" {
		writeError(w, http.StatusBadRequest, "name required")
		return
	}
	created, err := h.orgs.Create(r.Context(), &u)
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not create organizational unit")
		return
	}
	logAudit(r.Context(), h.audit, "create", "org_unit", created.ID, getUserID(r), auditIP(r), nil, created, nil)
	writeJSON(w, http.StatusCreated, created)
}

func (h *OrgHandler) Update(w http.ResponseWriter, r *http.Request) {
	var u model.OrgUnit
	if err := json.NewDecoder(r.Body).Decode(&u); err != nil || u.Name == "" {
		writeError(w, http.StatusBadRequest, "name required")
		return
	}
	updated, err := h.orgs.Update(r.Context(), chi.URLParam(r, "id"), &u)
	if err != nil {
		notFoundOrInternal(w, err, "could not update organizational unit")
		return
	}
	logAudit(r.Context(), h.audit, "update", "org_unit", chi.URLParam(r, "id"), getUserID(r), auditIP(r), nil, updated, nil)
	writeJSON(w, http.StatusOK, updated)
}

func (h *OrgHandler) Delete(w http.ResponseWriter, r *http.Request) {
	err := h.orgs.Delete(r.Context(), chi.URLParam(r, "id"))
	if errors.Is(err, repository.ErrOrgUnitNotEmpty) {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		notFoundOrInternal(w, err, "could not delete organizational unit")
		return
	}
	logAudit(r.Context(), h.audit, "delete", "org_unit", chi.URLParam(r, "id"), getUserID(r), auditIP(r), nil, nil, nil)
	w.WriteHeader(http.StatusNoContent)
}

func (h *OrgHandler) Members(w http.ResponseWriter, r *http.Request) {
	members, err := h.orgs.GetMembers(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not list members")
		return
	}
	writeJSON(w, http.StatusOK, members)
}

func (h *OrgHandler) Assign(w http.ResponseWriter, r *http.Request) {
	var req struct {
		EmployeeID    string `json:"employee_id"`
		Position      string `json:"position"`
		EffectiveDate string `json:"effective_date"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.EmployeeID == "" || req.Position == "" || req.EffectiveDate == "" {
		writeError(w, http.StatusBadRequest, "employee_id, position and effective_date required")
		return
	}
	if _, err := time.Parse("2006-01-02", req.EffectiveDate); err != nil {
		writeError(w, http.StatusBadRequest, "invalid effective_date")
		return
	}
	assignment, err := h.orgs.Assign(r.Context(), chi.URLParam(r, "id"), req.EmployeeID, req.Position, req.EffectiveDate)
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not assign employee")
		return
	}
	logAudit(r.Context(), h.audit, "assign", "org_assignment", assignment.ID, getUserID(r), auditIP(r), nil, assignment, nil)
	writeJSON(w, http.StatusCreated, assignment)
}
