package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
	"github.com/jackc/pgx/v5"
)

type PayrollHandler struct {
	payroll *repository.PayrollRepository
	users   *repository.UserRepository
	audit   *repository.AuditRepository
}

func NewPayrollHandler(payroll *repository.PayrollRepository, users *repository.UserRepository, audit *repository.AuditRepository) *PayrollHandler {
	return &PayrollHandler{payroll: payroll, users: users, audit: audit}
}

func (h *PayrollHandler) CreateRun(w http.ResponseWriter, r *http.Request) {
	var req struct {
		PeriodStart string `json:"period_start"`
		PeriodEnd   string `json:"period_end"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.PeriodStart == "" || req.PeriodEnd == "" {
		writeError(w, http.StatusBadRequest, "period_start and period_end required")
		return
	}
	processedBy, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, http.StatusBadRequest, "employee profile not found")
		return
	}
	run, err := h.payroll.CreateRun(r.Context(), &model.PayrollRun{PeriodStart: req.PeriodStart, PeriodEnd: req.PeriodEnd, ProcessedBy: &processedBy})
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not create payroll run")
		return
	}
	if err = h.process(r, run.ID, req.PeriodStart, req.PeriodEnd, processedBy); err != nil {
		writeError(w, http.StatusInternalServerError, "could not process payroll run")
		return
	}
	run, err = h.payroll.FindRun(r.Context(), run.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not read payroll run")
		return
	}
	logAudit(r.Context(), h.audit, "create", "payroll_run", run.ID, getUserID(r), auditIP(r), nil, run, nil)
	writeJSON(w, http.StatusCreated, run)
}

func (h *PayrollHandler) process(r *http.Request, runID, from, to, processedBy string) error {
	if _, err := h.payroll.UpdateRunStatus(r.Context(), runID, "processing"); err != nil {
		return err
	}
	employees, err := h.payroll.GetActiveEmployees(r.Context())
	if err != nil {
		return err
	}
	for _, employee := range employees {
		salary, err := h.payroll.GetLatestSalary(r.Context(), employee.ID, to)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		_, overtime, err := h.payroll.GetAttendanceSummary(r.Context(), employee.ID, from, to)
		if err != nil {
			return err
		}
		leaveDays, err := h.payroll.GetApprovedLeaveDays(r.Context(), employee.ID, from, to)
		if err != nil {
			return err
		}
		overtimePay := overtime * (salary / 173.33) * 1.5
		otherDeductions := leaveDays * (salary / 26)
		gross := salary + overtimePay
		if otherDeductions > gross {
			otherDeductions = gross
		}
		item := &model.PayrollItem{PayrollRunID: runID, EmployeeID: employee.ID, BaseSalary: salary, OvertimePay: overtimePay, OtherDeductions: otherDeductions, GrossPay: gross, TotalDeductions: otherDeductions, NetPay: gross - otherDeductions}
		if _, err := h.payroll.CreateItem(r.Context(), item); err != nil {
			return err
		}
	}
	if err := h.payroll.UpdateRunTotals(r.Context(), runID); err != nil {
		return err
	}
	_, err = h.payroll.UpdateRunStatus(r.Context(), runID, "pending_approval")
	return err
}

func (h *PayrollHandler) ListRuns(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.ListRuns(r.Context(), r.URL.Query().Get("status"), r.URL.Query().Get("from"), r.URL.Query().Get("to"))
	if err != nil {
		writeError(w, 500, "could not list payroll runs")
		return
	}
	writeJSON(w, 200, v)
}
func (h *PayrollHandler) GetRun(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.FindRun(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, 404, "payroll run not found")
		return
	}
	writeJSON(w, 200, v)
}
func (h *PayrollHandler) Items(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.ListItems(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, 500, "could not list payroll items")
		return
	}
	writeJSON(w, 200, v)
}

func (h *PayrollHandler) Process(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	run, err := h.payroll.FindRun(r.Context(), id)
	if err != nil {
		writeError(w, 404, "payroll run not found")
		return
	}
	if run.Status != "draft" && run.Status != "processing" {
		writeError(w, http.StatusConflict, "payroll run can only be processed from draft or processing status")
		return
	}
	processedBy, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, 400, "employee profile not found")
		return
	}
	if err = h.process(r, id, run.PeriodStart, run.PeriodEnd, processedBy); err != nil {
		writeError(w, 400, "could not process payroll run")
		return
	}
	v, _ := h.payroll.FindRun(r.Context(), id)
	writeJSON(w, 200, v)
}
func (h *PayrollHandler) Approve(w http.ResponseWriter, r *http.Request) {
	by, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, 400, "employee profile not found")
		return
	}
	v, err := h.payroll.ApproveRun(r.Context(), chi.URLParam(r, "id"), by)
	if err != nil {
		writeError(w, 400, "could not approve payroll run")
		return
	}
	logAudit(r.Context(), h.audit, "approve", "payroll_run", v.ID, getUserID(r), auditIP(r), map[string]any{"status": "pending_approval"}, v, nil)
	writeJSON(w, 200, v)
}
func (h *PayrollHandler) Lock(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.LockRun(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, 400, "could not lock payroll run")
		return
	}
	logAudit(r.Context(), h.audit, "lock", "payroll_run", v.ID, getUserID(r), auditIP(r), map[string]any{"status": "approved"}, v, nil)
	writeJSON(w, 200, v)
}

func (h *PayrollHandler) Override(w http.ResponseWriter, r *http.Request) {
	var req struct {
		BaseSalary      *float64 `json:"base_salary"`
		OvertimePay     *float64 `json:"overtime_pay"`
		ShiftAllowance  *float64 `json:"shift_allowance"`
		Bonus           *float64 `json:"bonus"`
		OtherEarnings   *float64 `json:"other_earnings"`
		TaxDeduction    *float64 `json:"tax_deduction"`
		SocialSecurity  *float64 `json:"social_security"`
		OtherDeductions *float64 `json:"other_deductions"`
		Notes           *string  `json:"notes"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil {
		writeError(w, 400, "invalid request body")
		return
	}
	id := chi.URLParam(r, "id")
	item := &model.PayrollItem{}
	current, err := h.payroll.FindItem(r.Context(), id)
	if err != nil {
		writeError(w, 404, "payroll item not found")
		return
	}
	// Check if the payroll run is locked
	run, err := h.payroll.FindRun(r.Context(), current.PayrollRunID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not verify payroll run status")
		return
	}
	if run.Status == "locked" {
		writeError(w, http.StatusConflict, "cannot override items on a locked payroll run")
		return
	}
	*item = *current
	if req.BaseSalary != nil {
		item.BaseSalary = *req.BaseSalary
	}
	if req.OvertimePay != nil {
		item.OvertimePay = *req.OvertimePay
	}
	if req.ShiftAllowance != nil {
		item.ShiftAllowance = *req.ShiftAllowance
	}
	if req.Bonus != nil {
		item.Bonus = *req.Bonus
	}
	if req.OtherEarnings != nil {
		item.OtherEarnings = *req.OtherEarnings
	}
	if req.TaxDeduction != nil {
		item.TaxDeduction = *req.TaxDeduction
	}
	if req.SocialSecurity != nil {
		item.SocialSecurity = *req.SocialSecurity
	}
	if req.OtherDeductions != nil {
		item.OtherDeductions = *req.OtherDeductions
	}
	if req.Notes != nil {
		item.Notes = req.Notes
	}
	item.GrossPay = item.BaseSalary + item.OvertimePay + item.ShiftAllowance + item.Bonus + item.OtherEarnings
	item.TotalDeductions = item.TaxDeduction + item.SocialSecurity + item.OtherDeductions
	item.NetPay = item.GrossPay - item.TotalDeductions
	updated, err := h.payroll.OverrideItem(r.Context(), id, item)
	if err != nil {
		writeError(w, 400, "could not override payroll item")
		return
	}
	_ = h.payroll.UpdateRunTotals(r.Context(), updated.PayrollRunID)
	logAudit(r.Context(), h.audit, "override", "payroll_item", updated.ID, getUserID(r), auditIP(r), current, updated, nil)
	writeJSON(w, 200, updated)
}
