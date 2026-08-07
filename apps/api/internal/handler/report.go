package handler

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/hris-app/api/internal/repository"
)

type ReportHandler struct {
	payroll *repository.PayrollRepository
	users   *repository.UserRepository
}

func NewReportHandler(payroll *repository.PayrollRepository, users *repository.UserRepository) *ReportHandler {
	return &ReportHandler{payroll: payroll, users: users}
}

func (h *ReportHandler) Payslip(w http.ResponseWriter, r *http.Request) {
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
	writeJSON(w, 200, map[string]any{"employee": map[string]any{"id": p.EmployeeID, "name": p.EmployeeName, "employee_number": p.EmployeeNumber, "department": p.Department}, "period": map[string]string{"start": p.PeriodStart, "end": p.PeriodEnd}, "earnings": map[string]float64{"base_salary": p.Item.BaseSalary, "overtime_pay": p.Item.OvertimePay, "shift_allowance": p.Item.ShiftAllowance, "bonus": p.Item.Bonus, "other_earnings": p.Item.OtherEarnings, "total": p.Item.GrossPay}, "deductions": map[string]float64{"tax": p.Item.TaxDeduction, "social_security": p.Item.SocialSecurity, "other_deductions": p.Item.OtherDeductions, "total": p.Item.TotalDeductions}, "net_pay": p.Item.NetPay})
}

func (h *ReportHandler) Payslips(w http.ResponseWriter, r *http.Request) {
	rows, err := h.payroll.Payslips(r.Context(), chi.URLParam(r, "periodId"))
	if err != nil {
		writeError(w, 500, "could not list payslips")
		return
	}
	out := make([]map[string]any, 0, len(rows))
	for _, p := range rows {
		out = append(out, map[string]any{"employee_id": p.EmployeeID, "employee_name": p.EmployeeName, "employee_number": p.EmployeeNumber, "department": p.Department, "net_pay": p.Item.NetPay, "status": p.Status})
	}
	writeJSON(w, 200, out)
}

func (h *ReportHandler) PayrollSummary(w http.ResponseWriter, r *http.Request) {
	rows, err := h.payroll.Summary(r.Context(), r.URL.Query().Get("period"), r.URL.Query().Get("dept"))
	if err != nil {
		writeError(w, 500, "could not build payroll summary")
		return
	}
	writeJSON(w, 200, rows)
}

func (h *ReportHandler) PayrollComparison(w http.ResponseWriter, r *http.Request) {
	a, err := h.payroll.FindRun(r.Context(), r.URL.Query().Get("period1"))
	if err != nil {
		writeError(w, 404, "first payroll period not found")
		return
	}
	b, err := h.payroll.FindRun(r.Context(), r.URL.Query().Get("period2"))
	if err != nil {
		writeError(w, 404, "second payroll period not found")
		return
	}
	percentage := func(delta, base float64) float64 {
		if base == 0 {
			return 0
		}
		return delta / base * 100
	}
	dGross, dDed, dNet := b.TotalGross-a.TotalGross, b.TotalDeductions-a.TotalDeductions, b.TotalNet-a.TotalNet
	dHead := b.TotalEmployees - a.TotalEmployees
	writeJSON(w, 200, map[string]any{"period1": map[string]any{"start": a.PeriodStart, "end": a.PeriodEnd, "total_gross": a.TotalGross, "total_deductions": a.TotalDeductions, "total_net": a.TotalNet, "headcount": a.TotalEmployees}, "period2": map[string]any{"start": b.PeriodStart, "end": b.PeriodEnd, "total_gross": b.TotalGross, "total_deductions": b.TotalDeductions, "total_net": b.TotalNet, "headcount": b.TotalEmployees}, "deltas": map[string]any{"gross": map[string]float64{"amount": dGross, "percentage": percentage(dGross, a.TotalGross)}, "deductions": map[string]float64{"amount": dDed, "percentage": percentage(dDed, a.TotalDeductions)}, "net": map[string]float64{"amount": dNet, "percentage": percentage(dNet, a.TotalNet)}, "headcount": map[string]float64{"amount": float64(dHead), "percentage": percentage(float64(dHead), float64(a.TotalEmployees))}}})
}

func (h *ReportHandler) Export(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]any{"type": chi.URLParam(r, "type"), "status": "stub", "params": r.URL.Query()})
}
