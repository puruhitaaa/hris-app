package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
)

type EmployeeHandler struct {
	employees *repository.EmployeeRepository
	users     *repository.UserRepository
	audit     *repository.AuditRepository
}

func NewEmployeeHandler(employees *repository.EmployeeRepository, users *repository.UserRepository, audit *repository.AuditRepository) *EmployeeHandler {
	return &EmployeeHandler{employees: employees, users: users, audit: audit}
}

func auditIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func logAudit(ctx context.Context, audit *repository.AuditRepository, action, entityType, entityID, userID, ipAddress string, oldValue, newValue any, metadata map[string]any) {
	oldJSON, err := auditJSON(oldValue)
	if err != nil {
		slog.Error("audit value marshal failed", "action", action, "error", err)
		return
	}
	newJSON, err := auditJSON(newValue)
	if err != nil {
		slog.Error("audit value marshal failed", "action", action, "error", err)
		return
	}
	if err := audit.Log(ctx, action, entityType, entityID, userID, ipAddress, oldJSON, newJSON, metadata); err != nil {
		slog.Error("audit log write failed", "action", action, "error", err)
	}
}

func auditJSON(value any) (*string, error) {
	if value == nil {
		return nil, nil
	}
	b, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	v := string(b)
	return &v, nil
}

func (h *EmployeeHandler) List(w http.ResponseWriter, r *http.Request) {
	limit, offset := parsePagination(r)
	employees, total, err := h.employees.List(r.Context(), r.URL.Query().Get("search"), r.URL.Query().Get("status"), limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not list employees")
		return
	}
	writeJSON(w, http.StatusOK, employees)
	_ = total // The contract returns the employee array directly.
}

func (h *EmployeeHandler) Me(w http.ResponseWriter, r *http.Request) {
	emp, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, http.StatusNotFound, "employee profile not found")
		return
	}
	employee, err := h.employees.FindByID(r.Context(), emp)
	if err != nil {
		writeError(w, http.StatusNotFound, "employee not found")
		return
	}
	writeJSON(w, http.StatusOK, employee)
}

func (h *EmployeeHandler) Create(w http.ResponseWriter, r *http.Request) {
	var e model.Employee
	if err := json.NewDecoder(r.Body).Decode(&e); err != nil || e.FirstName == "" || e.LastName == "" || e.Email == "" || e.HireDate == "" {
		writeError(w, http.StatusBadRequest, "first_name, last_name, email and hire_date required")
		return
	}
	user, err := h.users.FindByEmail(r.Context(), e.Email)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusBadRequest, "user account not found for email")
			return
		}
		writeError(w, http.StatusInternalServerError, "could not find user account")
		return
	}
	e.UserID = &user.ID
	created, err := h.employees.Create(r.Context(), &e)
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not create employee")
		return
	}
	logAudit(r.Context(), h.audit, "create", "employee", created.ID, getUserID(r), auditIP(r), nil, created, nil)
	writeJSON(w, http.StatusCreated, created)
}

func (h *EmployeeHandler) Get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	e, err := h.employees.FindByID(r.Context(), id)
	if err != nil {
		notFoundOrInternal(w, err, "employee not found")
		return
	}
	role := getUserRole(r)
	if !strings.EqualFold(role, "admin") && !strings.EqualFold(role, "hr") && (e.UserID == nil || *e.UserID != getUserID(r)) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	writeJSON(w, http.StatusOK, e)
}

func (h *EmployeeHandler) Update(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var e model.Employee
	if err := json.NewDecoder(r.Body).Decode(&e); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if e.EmployeeNumber == "" && e.FirstName == "" && e.LastName == "" && e.Email == "" && e.DateOfBirth == nil &&
		e.Gender == nil && e.Phone == nil && e.Address == nil && e.EmergencyContactName == nil &&
		e.EmergencyContactPhone == nil && e.HireDate == "" && e.Status == "" {
		writeError(w, http.StatusBadRequest, "at least one field must be provided")
		return
	}
	current, err := h.employees.FindByID(r.Context(), id)
	if err != nil {
		notFoundOrInternal(w, err, "could not update employee")
		return
	}
	updated, err := h.employees.Update(r.Context(), id, &e)
	if err != nil {
		notFoundOrInternal(w, err, "could not update employee")
		return
	}
	logAudit(r.Context(), h.audit, "update", "employee", id, getUserID(r), auditIP(r), current, updated, nil)
	writeJSON(w, http.StatusOK, updated)
}

func (h *EmployeeHandler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.employees.Deactivate(r.Context(), chi.URLParam(r, "id")); err != nil {
		notFoundOrInternal(w, err, "could not deactivate employee")
		return
	}
	logAudit(r.Context(), h.audit, "deactivate", "employee", chi.URLParam(r, "id"), getUserID(r), auditIP(r), nil, map[string]any{"status": "terminated"}, nil)
	w.WriteHeader(http.StatusNoContent)
}

func (h *EmployeeHandler) History(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	e, err := h.employees.FindByID(r.Context(), id)
	if err != nil {
		notFoundOrInternal(w, err, "employee not found")
		return
	}
	role := getUserRole(r)
	if !strings.EqualFold(role, "admin") && !strings.EqualFold(role, "hr") && (e.UserID == nil || *e.UserID != getUserID(r)) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	history, err := h.employees.GetHistory(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not get employment history")
		return
	}
	writeJSON(w, http.StatusOK, history)
}

func notFoundOrInternal(w http.ResponseWriter, err error, notFound string) {
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, notFound)
		return
	}
	writeError(w, http.StatusInternalServerError, "internal error")
}
