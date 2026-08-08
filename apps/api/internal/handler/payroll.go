package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"time"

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
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	r = r.WithContext(ctx)
	var req struct {
		PeriodStart string `json:"period_start"`
		PeriodEnd   string `json:"period_end"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.PeriodStart == "" || req.PeriodEnd == "" {
		writeError(w, http.StatusBadRequest, "period_start and period_end required")
		return
	}
	start, startErr := time.Parse("2006-01-02", req.PeriodStart)
	end, endErr := time.Parse("2006-01-02", req.PeriodEnd)
	if startErr != nil || endErr != nil || !end.After(start) {
		writeError(w, http.StatusBadRequest, "period_end must be after period_start")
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
		logInternalError(r, "process payroll run", err)
		writeError(w, http.StatusInternalServerError, "could not process payroll run")
		return
	}
	run, err = h.payroll.FindRunString(r.Context(), run.ID)
	if err != nil {
		logInternalError(r, "read payroll run", err)
		writeError(w, http.StatusInternalServerError, "could not read payroll run")
		return
	}
	logAudit(r.Context(), h.audit, "create", "payroll_run", run.ID, getUserID(r), auditIP(r), nil, run, nil)
	writeJSON(w, http.StatusCreated, payrollRunResponse(run))
}

func (h *PayrollHandler) process(r *http.Request, runID, from, to, processedBy string) error {
	return h.payroll.WithTx(r.Context(), func(tx *repository.PayrollRepository) error {
		if _, err := tx.ClaimRun(r.Context(), runID); err != nil {
			return fmt.Errorf("claim payroll run: %w", err)
		}
		employees, err := tx.GetActiveEmployees(r.Context())
		if err != nil {
			return err
		}
		for _, employee := range employees {
			salary, err := tx.GetLatestSalary(r.Context(), employee.ID, to)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			_, overtime, err := tx.GetAttendanceSummary(r.Context(), employee.ID, from, to)
			if err != nil {
				return err
			}
			leaveDays, err := tx.GetApprovedLeaveDays(r.Context(), employee.ID, from, to)
			if err != nil {
				return err
			}
			overtimePay := int64(math.Round(float64(salary) / 173.33 * 1.5 * overtime))
			otherDeductions := int64(math.Round(float64(salary) / 26 * leaveDays))
			gross := salary + overtimePay
			if otherDeductions > gross {
				otherDeductions = gross
			}
			item := &model.PayrollItem{PayrollRunID: runID, EmployeeID: employee.ID, BaseSalary: salary, OvertimePay: overtimePay, OtherDeductions: otherDeductions, GrossPay: gross, TotalDeductions: otherDeductions, NetPay: gross - otherDeductions}
			if _, err := tx.CreateItem(r.Context(), item); err != nil {
				return err
			}
		}
		if err := tx.UpdateRunTotals(r.Context(), runID); err != nil {
			return err
		}
		_, err = tx.UpdateRunStatus(r.Context(), runID, "processing", "pending_approval")
		return err
	})
}

func (h *PayrollHandler) ListRuns(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.ListRuns(r.Context(), r.URL.Query().Get("status"), r.URL.Query().Get("from"), r.URL.Query().Get("to"))
	if err != nil {
		logInternalError(r, "list payroll runs", err)
		writeError(w, 500, "could not list payroll runs")
		return
	}
	out := make([]map[string]any, 0, len(v))
	for i := range v {
		out = append(out, payrollRunResponse(&v[i]))
	}
	writeJSON(w, 200, out)
}
func (h *PayrollHandler) GetRun(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.FindRunString(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, 404, "payroll run not found")
		return
	}
	writeJSON(w, 200, payrollRunResponse(v))
}
func (h *PayrollHandler) Items(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.ListItems(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		logInternalError(r, "list payroll items", err)
		writeError(w, 500, "could not list payroll items")
		return
	}
	out := make([]map[string]any, 0, len(v))
	for i := range v {
		out = append(out, payrollItemResponse(&v[i]))
	}
	writeJSON(w, 200, out)
}

func (h *PayrollHandler) Process(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()
	r = r.WithContext(ctx)
	id := chi.URLParam(r, "id")
	run, err := h.payroll.FindRunString(r.Context(), id)
	if err != nil {
		writeError(w, 404, "payroll run not found")
		return
	}
	if run.Status != "draft" {
		writeError(w, http.StatusConflict, "payroll run can only be processed from draft or processing status")
		return
	}
	processedBy, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, 400, "employee profile not found")
		return
	}
	if err = h.process(r, id, run.PeriodStart, run.PeriodEnd, processedBy); err != nil {
		if errors.Is(err, repository.ErrInvalidTransition) {
			writeError(w, http.StatusConflict, "payroll run is already being processed or is not pending")
			return
		}
		writeError(w, 400, "could not process payroll run")
		return
	}
	v, _ := h.payroll.FindRunString(r.Context(), id)
	writeJSON(w, 200, payrollRunResponse(v))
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
	writeJSON(w, 200, payrollRunResponse(v))
}
func (h *PayrollHandler) Lock(w http.ResponseWriter, r *http.Request) {
	v, err := h.payroll.LockRun(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, 400, "could not lock payroll run")
		return
	}
	logAudit(r.Context(), h.audit, "lock", "payroll_run", v.ID, getUserID(r), auditIP(r), map[string]any{"status": "approved"}, v, nil)
	writeJSON(w, 200, payrollRunResponse(v))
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
	run, err := h.payroll.FindRunString(r.Context(), current.PayrollRunID)
	if err != nil {
		logInternalError(r, "verify payroll run status", err)
		writeError(w, http.StatusInternalServerError, "could not verify payroll run status")
		return
	}
	if run.Status == "locked" {
		writeError(w, http.StatusConflict, "cannot override items on a locked payroll run")
		return
	}
	*item = *current
	if req.BaseSalary != nil {
		item.BaseSalary = moneyToCents(*req.BaseSalary)
	}
	if req.OvertimePay != nil {
		item.OvertimePay = moneyToCents(*req.OvertimePay)
	}
	if req.ShiftAllowance != nil {
		item.ShiftAllowance = moneyToCents(*req.ShiftAllowance)
	}
	if req.Bonus != nil {
		item.Bonus = moneyToCents(*req.Bonus)
	}
	if req.OtherEarnings != nil {
		item.OtherEarnings = moneyToCents(*req.OtherEarnings)
	}
	if req.TaxDeduction != nil {
		item.TaxDeduction = moneyToCents(*req.TaxDeduction)
	}
	if req.SocialSecurity != nil {
		item.SocialSecurity = moneyToCents(*req.SocialSecurity)
	}
	if req.OtherDeductions != nil {
		item.OtherDeductions = moneyToCents(*req.OtherDeductions)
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
	if err := h.payroll.UpdateRunTotals(r.Context(), updated.PayrollRunID); err != nil {
		slog.Error("failed to update payroll totals", "run_id", updated.PayrollRunID, "error", err)
	}
	logAudit(r.Context(), h.audit, "override", "payroll_item", updated.ID, getUserID(r), auditIP(r), current, updated, nil)
	writeJSON(w, 200, payrollItemResponse(updated))
}

func moneyToCents(value float64) int64 { return int64(math.Round(value * 100)) }

func payrollRunResponse(run *model.PayrollRun) map[string]any {
	return map[string]any{"id": run.ID, "period_start": run.PeriodStart, "period_end": run.PeriodEnd, "status": run.Status, "total_employees": run.TotalEmployees, "total_gross": moneyFromCents(run.TotalGross), "total_deductions": moneyFromCents(run.TotalDeductions), "total_net": moneyFromCents(run.TotalNet), "processed_by": run.ProcessedBy, "approved_by": run.ApprovedBy, "approved_at": run.ApprovedAt, "locked_at": run.LockedAt}
}

func payrollItemResponse(item *model.PayrollItem) map[string]any {
	return map[string]any{"id": item.ID, "payroll_run_id": item.PayrollRunID, "employee_id": item.EmployeeID, "employee_name": item.EmployeeName, "employee_number": item.EmployeeNumber, "base_salary": moneyFromCents(item.BaseSalary), "overtime_pay": moneyFromCents(item.OvertimePay), "shift_allowance": moneyFromCents(item.ShiftAllowance), "bonus": moneyFromCents(item.Bonus), "other_earnings": moneyFromCents(item.OtherEarnings), "gross_pay": moneyFromCents(item.GrossPay), "tax_deduction": moneyFromCents(item.TaxDeduction), "social_security": moneyFromCents(item.SocialSecurity), "other_deductions": moneyFromCents(item.OtherDeductions), "total_deductions": moneyFromCents(item.TotalDeductions), "net_pay": moneyFromCents(item.NetPay), "notes": item.Notes}
}
