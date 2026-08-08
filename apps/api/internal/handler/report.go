package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/hris-app/api/internal/repository"
)

type ReportHandler struct {
	payroll *repository.PayrollRepository
	users   *repository.UserRepository
	org     *repository.OrgUnitRepository
}

func NewReportHandler(payroll *repository.PayrollRepository, users *repository.UserRepository, org *repository.OrgUnitRepository) *ReportHandler {
	return &ReportHandler{payroll: payroll, users: users, org: org}
}

func (h *ReportHandler) Payslip(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	employeeID, runID := chi.URLParam(r, "employeeId"), chi.URLParam(r, "periodId")
	if getUserRole(r) == "employee" {
		mine, err := h.users.EmployeeID(r.Context(), getUserID(r))
		if err != nil || mine != employeeID {
			writeError(w, 403, "forbidden")
			return
		}
	}
	p, err := h.payroll.Payslip(r.Context(), employeeID, runID)
	if err != nil {
		writeError(w, 404, "payslip not found")
		return
	}
	writeJSON(w, 200, map[string]any{"employee": map[string]any{"id": p.EmployeeID, "name": p.EmployeeName, "employee_number": p.EmployeeNumber, "department": p.Department}, "period": map[string]string{"start": p.PeriodStart, "end": p.PeriodEnd}, "earnings": map[string]float64{"base_salary": moneyFromCents(p.Item.BaseSalary), "overtime_pay": moneyFromCents(p.Item.OvertimePay), "shift_allowance": moneyFromCents(p.Item.ShiftAllowance), "bonus": moneyFromCents(p.Item.Bonus), "other_earnings": moneyFromCents(p.Item.OtherEarnings), "total": moneyFromCents(p.Item.GrossPay)}, "deductions": map[string]float64{"tax": moneyFromCents(p.Item.TaxDeduction), "social_security": moneyFromCents(p.Item.SocialSecurity), "other_deductions": moneyFromCents(p.Item.OtherDeductions), "total": moneyFromCents(p.Item.TotalDeductions)}, "net_pay": moneyFromCents(p.Item.NetPay)})
}

func (h *ReportHandler) Payslips(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	rows, err := h.payroll.Payslips(r.Context(), chi.URLParam(r, "periodId"))
	if err != nil {
		logInternalError(r, "list payslips", err)
		writeError(w, 500, "could not list payslips")
		return
	}
	out := make([]map[string]any, 0, len(rows))
	for _, p := range rows {
		out = append(out, map[string]any{"employee_id": p.EmployeeID, "employee_name": p.EmployeeName, "employee_number": p.EmployeeNumber, "department": p.Department, "net_pay": moneyFromCents(p.Item.NetPay), "status": p.Status})
	}
	writeJSON(w, 200, out)
}

func (h *ReportHandler) PayrollSummary(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	runIDStr := r.URL.Query().Get("period")
	if runIDStr == "" {
		writeError(w, http.StatusBadRequest, "period (run ID) is required")
		return
	}
	runID, err := uuid.Parse(runIDStr)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid period (run ID) format")
		return
	}
	var managed []string
	if getUserRole(r) == "manager" {
		managerID, err := h.users.EmployeeID(r.Context(), getUserID(r))
		if err != nil {
			writeError(w, 400, "employee profile not found")
			return
		}
		managed, err = h.org.ManagedEmployeeIDs(r.Context(), managerID)
		if err != nil {
			logInternalError(r, "determine payroll team", err)
			writeError(w, 500, "could not determine team")
			return
		}
	}
	rows, err := h.payroll.Summary(r.Context(), runID, r.URL.Query().Get("dept"), managed)
	if err != nil {
		logInternalError(r, "build payroll summary", err)
		writeError(w, 500, "could not build payroll summary")
		return
	}
	out := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		out = append(out, map[string]any{"department": row.Department, "headcount": row.Headcount, "total_gross": moneyFromCents(row.TotalGross), "total_deductions": moneyFromCents(row.TotalDeductions), "total_net": moneyFromCents(row.TotalNet), "average": moneyFromCents(row.Average)})
	}
	writeJSON(w, 200, out)
}

func (h *ReportHandler) PayrollComparison(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	period1Str, period2Str := r.URL.Query().Get("period1"), r.URL.Query().Get("period2")
	if period1Str == "" || period2Str == "" {
		writeError(w, http.StatusBadRequest, "period1 and period2 are required")
		return
	}
	period1, err := uuid.Parse(period1Str)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid period1 (run ID) format")
		return
	}
	period2, err := uuid.Parse(period2Str)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid period2 (run ID) format")
		return
	}
	a, err := h.payroll.FindRun(r.Context(), period1)
	if err != nil {
		writeError(w, 404, "first payroll period not found")
		return
	}
	b, err := h.payroll.FindRun(r.Context(), period2)
	if err != nil {
		writeError(w, 404, "second payroll period not found")
		return
	}
	percentage := func(delta, base int64) float64 {
		if base == 0 {
			return 0
		}
		return float64(delta) / float64(base) * 100
	}
	dGross, dDed, dNet := b.TotalGross-a.TotalGross, b.TotalDeductions-a.TotalDeductions, b.TotalNet-a.TotalNet
	dHead := b.TotalEmployees - a.TotalEmployees
	writeJSON(w, 200, map[string]any{"period1": map[string]any{"start": a.PeriodStart, "end": a.PeriodEnd, "total_gross": moneyFromCents(a.TotalGross), "total_deductions": moneyFromCents(a.TotalDeductions), "total_net": moneyFromCents(a.TotalNet), "headcount": a.TotalEmployees}, "period2": map[string]any{"start": b.PeriodStart, "end": b.PeriodEnd, "total_gross": moneyFromCents(b.TotalGross), "total_deductions": moneyFromCents(b.TotalDeductions), "total_net": moneyFromCents(b.TotalNet), "headcount": b.TotalEmployees}, "deltas": map[string]any{"gross": map[string]any{"amount": moneyFromCents(dGross), "percentage": percentage(dGross, a.TotalGross)}, "deductions": map[string]any{"amount": moneyFromCents(dDed), "percentage": percentage(dDed, a.TotalDeductions)}, "net": map[string]any{"amount": moneyFromCents(dNet), "percentage": percentage(dNet, a.TotalNet)}, "headcount": map[string]any{"amount": dHead, "percentage": percentage(int64(dHead), int64(a.TotalEmployees))}}})
}

func (h *ReportHandler) Export(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]any{"type": chi.URLParam(r, "type"), "status": "stub", "params": r.URL.Query()})
}

func moneyFromCents(value int64) float64 { return float64(value) / 100 }
