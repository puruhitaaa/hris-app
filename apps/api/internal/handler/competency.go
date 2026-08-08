package handler

import (
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
	"net/http"
)

type CompetencyHandler struct {
	repo  *repository.CompetencyRepository
	users *repository.UserRepository
	audit *repository.AuditRepository
}

func NewCompetencyHandler(r *repository.CompetencyRepository, u *repository.UserRepository, a *repository.AuditRepository) *CompetencyHandler {
	return &CompetencyHandler{repo: r, users: u, audit: a}
}
func (h *CompetencyHandler) Categories(w http.ResponseWriter, r *http.Request) {
	v, e := h.repo.ListCategories(r.Context())
	if e != nil {
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *CompetencyHandler) CreateCategory(w http.ResponseWriter, r *http.Request) {
	var v model.CompetencyCategory
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.Name == "" {
		writeError(w, 400, "name required")
		return
	}
	o, e := h.repo.CreateCategory(r.Context(), v)
	if e != nil {
		writeError(w, 400, "could not create category")
		return
	}
	logAudit(r.Context(), h.audit, "create", "competency_category", o.ID, getUserID(r), auditIP(r), nil, o, nil)
	writeJSON(w, 201, o)
}
func (h *CompetencyHandler) List(w http.ResponseWriter, r *http.Request) {
	v, e := h.repo.List(r.Context(), r.URL.Query().Get("category_id"))
	if e != nil {
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *CompetencyHandler) Create(w http.ResponseWriter, r *http.Request) {
	var v model.Competency
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.Name == "" || v.CategoryID == "" {
		writeError(w, 400, "category_id and name required")
		return
	}
	o, e := h.repo.Create(r.Context(), v)
	if e != nil {
		writeError(w, 400, "could not create competency")
		return
	}
	logAudit(r.Context(), h.audit, "create", "competency", o.ID, getUserID(r), auditIP(r), nil, o, nil)
	writeJSON(w, 201, o)
}
func (h *CompetencyHandler) Employee(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	role := getUserRole(r)
	if role == "employee" {
		mine, e := h.users.EmployeeID(r.Context(), getUserID(r))
		if e != nil || mine != id {
			writeError(w, 403, "forbidden")
			return
		}
	}
	v, e := h.repo.Employee(r.Context(), id)
	if e != nil {
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *CompetencyHandler) Assess(w http.ResponseWriter, r *http.Request) {
	var v model.EmployeeCompetency
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.CompetencyID == "" {
		writeError(w, 400, "competency_id required")
		return
	}
	v.EmployeeID = chi.URLParam(r, "id")
	empID, e := h.users.EmployeeID(r.Context(), getUserID(r))
	if e != nil {
		writeError(w, 400, "employee profile not found")
		return
	}
	v.AssessedBy = &empID
	o, e := h.repo.UpsertEmployee(r.Context(), v)
	if e != nil {
		writeError(w, 400, "could not assess competency")
		return
	}
	logAudit(r.Context(), h.audit, "assess", "employee_competency", o.ID, getUserID(r), auditIP(r), nil, o, nil)
	writeJSON(w, 200, o)
}
func (h *CompetencyHandler) Matrix(w http.ResponseWriter, r *http.Request) {
	v, e := h.repo.Matrix(r.Context(), r.URL.Query().Get("department"), r.URL.Query().Get("employee_id"))
	if e != nil {
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
