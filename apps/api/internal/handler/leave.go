package handler

import (
	"context"
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
	"net/http"
	"strconv"
	"time"
)

type LeaveHandler struct {
	repo  *repository.LeaveRepository
	users *repository.UserRepository
	org   *repository.OrgUnitRepository
	audit *repository.AuditRepository
}

func NewLeaveHandler(r *repository.LeaveRepository, u *repository.UserRepository, org *repository.OrgUnitRepository, a *repository.AuditRepository) *LeaveHandler {
	return &LeaveHandler{repo: r, users: u, org: org, audit: a}
}
func (h *LeaveHandler) Types(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	v, e := h.repo.ListTypes(r.Context())
	if e != nil {
		logInternalError(r, "list leave types", e)
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *LeaveHandler) CreateType(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	var v model.LeaveType
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.Name == "" || v.Code == "" {
		writeError(w, 400, "name and code required")
		return
	}
	o, e := h.repo.CreateType(r.Context(), v)
	if e != nil {
		writeError(w, 400, "could not create leave type")
		return
	}
	logAudit(r.Context(), h.audit, "create", "leave_type", o.ID, getUserID(r), auditIP(r), nil, o, nil)
	writeJSON(w, 201, o)
}
func (h *LeaveHandler) UpdateType(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	var v model.LeaveType
	if json.NewDecoder(r.Body).Decode(&v) != nil {
		writeError(w, 400, "invalid leave type")
		return
	}
	id := chi.URLParam(r, "id")
	old, e := h.repo.FindType(r.Context(), id)
	if e != nil {
		writeError(w, 404, "leave type not found")
		return
	}
	o, e := h.repo.UpdateType(r.Context(), id, v)
	if e != nil {
		writeError(w, 404, "leave type not found")
		return
	}
	logAudit(r.Context(), h.audit, "update", "leave_type", o.ID, getUserID(r), auditIP(r), old, o, nil)
	writeJSON(w, 200, o)
}
func (h *LeaveHandler) Balance(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	id := chi.URLParam(r, "id")
	if !h.selfOrStaff(r, id) {
		writeError(w, 403, "forbidden")
		return
	}
	year := time.Now().Year()
	if y := r.URL.Query().Get("year"); y != "" {
		if _, e := time.Parse("2006", y); e == nil {
			year, _ = strconv.Atoi(y)
		}
	}
	v, e := h.repo.Balances(r.Context(), id, year)
	if e != nil {
		logInternalError(r, "get leave balance", e)
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *LeaveHandler) SetBalance(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	var req struct {
		LeaveTypeID string  `json:"leave_type_id"`
		Year        int     `json:"year"`
		Balance     float64 `json:"balance"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.LeaveTypeID == "" || req.Balance < 0 {
		writeError(w, 400, "leave_type_id and a non-negative balance are required")
		return
	}
	if req.Year == 0 {
		req.Year = time.Now().Year()
	}
	if e := h.repo.SetBalance(r.Context(), chi.URLParam(r, "id"), req.LeaveTypeID, req.Year, req.Balance); e != nil {
		writeError(w, 400, "could not set leave balance")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
func (h *LeaveHandler) CreateRequest(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	var req struct {
		LeaveTypeID string   `json:"leave_type_id"`
		Start       string   `json:"start_date"`
		End         string   `json:"end_date"`
		Days        *float64 `json:"days"`
		HalfDay     *bool    `json:"half_day"`
		Reason      *string  `json:"reason"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.LeaveTypeID == "" {
		writeError(w, 400, "leave_type_id required")
		return
	}
	employee, e := h.users.EmployeeID(r.Context(), getUserID(r))
	if e != nil {
		writeError(w, 400, "employee profile not found")
		return
	}
	start, e := time.Parse("2006-01-02", req.Start)
	if e != nil {
		writeError(w, 400, "invalid start_date")
		return
	}
	today := time.Now().UTC()
	today = time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	if start.Before(today) {
		writeError(w, 400, "start_date cannot be in the past")
		return
	}
	end, e := time.Parse("2006-01-02", req.End)
	if e != nil || end.Before(start) {
		writeError(w, 400, "invalid end_date")
		return
	}
	if req.Days != nil && *req.Days <= 0 {
		writeError(w, 400, "days must be positive")
		return
	}
	days := end.Sub(start).Hours()/24 + 1
	if req.HalfDay != nil && *req.HalfDay {
		days = 0.5
	}
	ok, e := h.repo.HasBalance(r.Context(), employee, req.LeaveTypeID, start.Year(), days)
	if e != nil {
		logInternalError(r, "check leave balance", e)
		writeError(w, 500, "internal error")
		return
	}
	if !ok {
		writeError(w, 400, "insufficient leave balance")
		return
	}
	o, e := h.repo.CreateRequest(r.Context(), model.LeaveRequest{EmployeeID: employee, LeaveTypeID: req.LeaveTypeID, StartDate: start, EndDate: end, Days: days, Reason: req.Reason})
	if e != nil {
		writeError(w, 400, "could not submit request")
		return
	}
	logAudit(r.Context(), h.audit, "create", "leave_request", o.ID, getUserID(r), auditIP(r), nil, o, nil)
	writeJSON(w, 201, o)
}
func (h *LeaveHandler) Requests(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	employee := ""
	role := getUserRole(r)
	if role == "employee" {
		employee, _ = h.users.EmployeeID(r.Context(), getUserID(r))
	}
	if q := r.URL.Query().Get("employee_id"); q != "" && (role == "admin" || role == "hr") {
		employee = q
	}
	var v []model.LeaveRequest
	var e error
	if role == "manager" {
		manager, err := h.users.EmployeeID(r.Context(), getUserID(r))
		if err != nil {
			writeError(w, 400, "employee profile not found")
			return
		}
		employees, err := h.org.ManagedEmployeeIDs(r.Context(), manager)
		if err != nil {
			logInternalError(r, "list managed employees", err)
			writeError(w, 500, "internal error")
			return
		}
		if q := r.URL.Query().Get("employee_id"); q != "" {
			allowed, err := h.org.IsManagerOf(r.Context(), manager, q)
			if err != nil {
				logInternalError(r, "check leave request scope", err)
				writeError(w, 500, "internal error")
				return
			}
			if allowed {
				employees = []string{q}
			} else {
				employees = []string{}
			}
		}
		v, e = h.repo.ListRequestsForEmployees(r.Context(), r.URL.Query().Get("status"), employees)
	} else {
		v, e = h.repo.ListRequests(r.Context(), r.URL.Query().Get("status"), employee)
	}
	if e != nil {
		logInternalError(r, "list leave requests", e)
		writeError(w, 500, "internal error")
		return
	}
	writeJSON(w, 200, v)
}
func (h *LeaveHandler) Approve(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	employee, e := h.users.EmployeeID(r.Context(), getUserID(r))
	if e != nil {
		writeError(w, 400, "employee profile not found")
		return
	}
	if getUserRole(r) == "manager" {
		request, err := h.repo.FindRequest(r.Context(), chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, 404, "request not found")
			return
		}
		allowed, err := h.org.IsManagerOf(r.Context(), employee, request.EmployeeID)
		if err != nil {
			logInternalError(r, "check leave approval scope", err)
			writeError(w, 500, "internal error")
			return
		}
		if !allowed {
			writeError(w, 403, "forbidden")
			return
		}
	}
	o, e := h.repo.Approve(r.Context(), chi.URLParam(r, "id"), employee)
	if e != nil {
		writeError(w, 400, "could not approve request")
		return
	}
	logAudit(r.Context(), h.audit, "approve", "leave_request", o.ID, getUserID(r), auditIP(r), map[string]any{"status": "pending"}, o, nil)
	writeJSON(w, 200, o)
}
func (h *LeaveHandler) Reject(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	var v struct {
		Reason string `json:"rejection_reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		writeError(w, 400, "invalid request body")
		return
	}
	if getUserRole(r) == "manager" {
		manager, err := h.users.EmployeeID(r.Context(), getUserID(r))
		if err != nil {
			writeError(w, 400, "employee profile not found")
			return
		}
		request, err := h.repo.FindRequest(r.Context(), chi.URLParam(r, "id"))
		if err != nil {
			writeError(w, 404, "request not found")
			return
		}
		allowed, err := h.org.IsManagerOf(r.Context(), manager, request.EmployeeID)
		if err != nil {
			logInternalError(r, "check leave rejection scope", err)
			writeError(w, 500, "internal error")
			return
		}
		if !allowed {
			writeError(w, 403, "forbidden")
			return
		}
	}
	o, e := h.repo.Reject(r.Context(), chi.URLParam(r, "id"), v.Reason)
	if e != nil {
		writeError(w, 400, "could not reject request")
		return
	}
	logAudit(r.Context(), h.audit, "reject", "leave_request", o.ID, getUserID(r), auditIP(r), map[string]any{"status": "pending"}, o, nil)
	writeJSON(w, 200, o)
}
func (h *LeaveHandler) Cancel(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	id := chi.URLParam(r, "id")
	o, e := h.repo.FindRequest(r.Context(), id)
	if e != nil {
		writeError(w, 404, "request not found")
		return
	}
	employee, _ := h.users.EmployeeID(r.Context(), getUserID(r))
	if getUserRole(r) != "admin" && o.EmployeeID != employee {
		writeError(w, 403, "forbidden")
		return
	}
	out, e := h.repo.Cancel(r.Context(), id)
	if e != nil {
		writeError(w, 400, "could not cancel request")
		return
	}
	logAudit(r.Context(), h.audit, "cancel", "leave_request", out.ID, getUserID(r), auditIP(r), o, out, nil)
	writeJSON(w, 200, out)
}
func (h *LeaveHandler) selfOrStaff(r *http.Request, id string) bool {
	if getUserRole(r) == "admin" || getUserRole(r) == "hr" {
		return true
	}
	mine, e := h.users.EmployeeID(r.Context(), getUserID(r))
	return e == nil && mine == id
}
