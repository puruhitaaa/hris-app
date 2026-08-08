package server

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/hris-app/api/internal/handler"
	appmiddleware "github.com/hris-app/api/internal/middleware"
	"github.com/hris-app/api/internal/repository"
)

func New(pool *pgxpool.Pool, users *repository.UserRepository, refreshTokens *repository.RefreshTokenRepository, employees *repository.EmployeeRepository, orgs *repository.OrgUnitRepository, shifts *repository.ShiftRepository, competencies *repository.CompetencyRepository, leaves *repository.LeaveRepository, attendance *repository.AttendanceRepository, movements *repository.MovementRepository, payroll *repository.PayrollRepository, audits *repository.AuditRepository, jwtSecret, bootstrapSecret string, accessExpiry, refreshExpiry time.Duration) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(requestLogger)
	r.Use(recoveryLogger)
	r.Use(cors)
	r.Use(securityHeaders)
	r.Use(maxBodySize)

	healthHandler := handler.NewHealthHandler(pool)
	r.Get("/health", healthHandler.Health)

	authHandler := handler.NewAuthHandler(pool, users, refreshTokens, audits, jwtSecret, bootstrapSecret, accessExpiry, refreshExpiry)
	r.Post("/auth/register", authHandler.Register)
	r.Post("/auth/bootstrap", authHandler.Bootstrap)
	r.Post("/auth/login", authHandler.Login)
	r.Post("/auth/refresh", authHandler.Refresh)
	r.Post("/auth/logout", authHandler.Logout)

	employeeHandler := handler.NewEmployeeHandler(employees, users, audits)
	orgHandler := handler.NewOrgHandler(orgs, users, audits)
	shiftHandler := handler.NewShiftHandler(shifts, users, audits)
	competencyHandler := handler.NewCompetencyHandler(competencies, users, orgs, audits)
	leaveHandler := handler.NewLeaveHandler(leaves, users, orgs, audits)
	attendanceHandler := handler.NewAttendanceHandler(attendance, users, orgs, audits)
	movementHandler := handler.NewMovementHandler(movements, users, orgs, audits)
	payrollHandler := handler.NewPayrollHandler(payroll, users, audits)
	reportHandler := handler.NewReportHandler(payroll, users, orgs)
	userHandler := handler.NewUserHandler(users, audits, refreshTokens)
	r.Route("/api", func(api chi.Router) {
		api.Use(appmiddleware.JWT(jwtSecret, pool))
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/employees/me", employeeHandler.Me)
		api.With(appmiddleware.RequireRole("admin", "hr")).Get("/employees", employeeHandler.List)
		api.With(appmiddleware.RequireRole("admin", "hr")).Post("/employees", employeeHandler.Create)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/employees/{id}", employeeHandler.Get)
		api.With(appmiddleware.RequireRole("admin", "hr")).Put("/employees/{id}", employeeHandler.Update)
		api.With(appmiddleware.RequireRole("admin")).Delete("/employees/{id}", employeeHandler.Delete)
		api.With(appmiddleware.RequireRole("admin", "hr", "employee")).Get("/employees/{id}/history", employeeHandler.History)

		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/org-units", orgHandler.List)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/org-units/{id}", orgHandler.Get)
		api.With(appmiddleware.RequireRole("admin")).Post("/org-units", orgHandler.Create)
		api.With(appmiddleware.RequireRole("admin")).Put("/org-units/{id}", orgHandler.Update)
		api.With(appmiddleware.RequireRole("admin")).Delete("/org-units/{id}", orgHandler.Delete)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager")).Get("/org-units/{id}/members", orgHandler.Members)
		api.With(appmiddleware.RequireRole("admin")).Post("/org-units/{id}/assignments", orgHandler.Assign)

		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/shift-patterns", shiftHandler.ListPatterns)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/shift-patterns/{id}", shiftHandler.GetPattern)
		api.With(appmiddleware.RequireRole("admin")).Post("/shift-patterns", shiftHandler.CreatePattern)
		api.With(appmiddleware.RequireRole("admin")).Put("/shift-patterns/{id}", shiftHandler.UpdatePattern)
		api.With(appmiddleware.RequireRole("admin", "hr", "employee")).Get("/employees/{id}/shift", shiftHandler.GetAssignment)
		api.With(appmiddleware.RequireRole("admin", "hr")).Post("/employees/{id}/shift", shiftHandler.Assign)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager")).Get("/shift-roster", shiftHandler.Roster)
		api.With(appmiddleware.RequireRole("admin", "hr")).Post("/shift-roster", shiftHandler.UpsertRoster)

		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/competency-categories", competencyHandler.Categories)
		api.With(appmiddleware.RequireRole("admin")).Post("/competency-categories", competencyHandler.CreateCategory)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/competencies", competencyHandler.List)
		api.With(appmiddleware.RequireRole("admin")).Post("/competencies", competencyHandler.Create)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/employees/{id}/competencies", competencyHandler.Employee)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager")).Put("/employees/{id}/competencies", competencyHandler.Assess)
		api.With(appmiddleware.RequireRole("admin", "hr")).Get("/competency-matrix", competencyHandler.Matrix)

		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/leave-types", leaveHandler.Types)
		api.With(appmiddleware.RequireRole("admin")).Post("/leave-types", leaveHandler.CreateType)
		api.With(appmiddleware.RequireRole("admin")).Put("/leave-types/{id}", leaveHandler.UpdateType)
		api.With(appmiddleware.RequireRole("admin", "hr", "employee")).Get("/employees/{id}/leave-balance", leaveHandler.Balance)
		api.With(appmiddleware.RequireRole("admin")).Post("/employees/{id}/leave-balance", leaveHandler.SetBalance)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Post("/leave-requests", leaveHandler.CreateRequest)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/leave-requests", leaveHandler.Requests)
		api.With(appmiddleware.RequireRole("admin", "manager")).Put("/leave-requests/{id}/approve", leaveHandler.Approve)
		api.With(appmiddleware.RequireRole("admin", "manager")).Put("/leave-requests/{id}/reject", leaveHandler.Reject)
		api.With(appmiddleware.RequireRole("admin", "employee")).Put("/leave-requests/{id}/cancel", leaveHandler.Cancel)
		api.With(appmiddleware.RequireRole("hr", "manager")).Post("/movements", movementHandler.Create)
		api.With(appmiddleware.RequireRole("hr", "admin")).Get("/movements", movementHandler.List)
		api.With(appmiddleware.RequireRole("hr", "admin", "employee")).Get("/employees/{id}/movements", movementHandler.Employee)
		api.With(appmiddleware.RequireRole("admin")).Put("/movements/{id}/approve", movementHandler.Approve)
		api.With(appmiddleware.RequireRole("hr")).Post("/payroll/runs", payrollHandler.CreateRun)
		api.With(appmiddleware.RequireRole("hr", "admin")).Get("/payroll/runs", payrollHandler.ListRuns)
		api.With(appmiddleware.RequireRole("hr", "admin")).Get("/payroll/runs/{id}", payrollHandler.GetRun)
		api.With(appmiddleware.RequireRole("hr", "admin")).Get("/payroll/runs/{id}/items", payrollHandler.Items)
		api.With(appmiddleware.RequireRole("admin")).Put("/payroll/runs/{id}/approve", payrollHandler.Approve)
		api.With(appmiddleware.RequireRole("admin")).Put("/payroll/runs/{id}/lock", payrollHandler.Lock)
		api.With(appmiddleware.RequireRole("hr")).Put("/payroll/runs/{id}/process", payrollHandler.Process)
		api.With(appmiddleware.RequireRole("hr", "admin")).Put("/payroll/items/{id}/override", payrollHandler.Override)
		api.With(appmiddleware.RequireRole("employee", "hr", "admin")).Get("/reports/payslip/{employeeId}/{periodId}", reportHandler.Payslip)
		api.With(appmiddleware.RequireRole("hr", "admin")).Get("/reports/payslips/{periodId}", reportHandler.Payslips)
		api.With(appmiddleware.RequireRole("hr", "admin", "manager")).Get("/reports/payroll-summary", reportHandler.PayrollSummary)
		api.With(appmiddleware.RequireRole("hr", "admin")).Get("/reports/payroll-comparison", reportHandler.PayrollComparison)
		api.With(appmiddleware.RequireRole("hr", "admin")).Get("/reports/export/{type}", reportHandler.Export)

		api.With(appmiddleware.RequireRole("admin")).Get("/users", userHandler.List)
		api.With(appmiddleware.RequireRole("admin")).Post("/users", userHandler.Create)
		api.With(appmiddleware.RequireRole("admin")).Put("/users/{id}/role", userHandler.Role)
		api.With(appmiddleware.RequireRole("admin")).Put("/users/{id}/status", userHandler.Status)
		api.With(appmiddleware.RequireRole("admin")).Post("/users/{id}/reset-password", userHandler.Reset)
		api.With(appmiddleware.RequireRole("admin")).Get("/audit-logs", userHandler.Audit)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Put("/users/me/password", userHandler.Password)

		api.With(appmiddleware.RequireRole("employee")).Post("/attendance/clock-in", attendanceHandler.ClockIn)
		api.With(appmiddleware.RequireRole("employee")).Post("/attendance/clock-out", attendanceHandler.ClockOut)
		api.With(appmiddleware.RequireRole("employee")).Get("/attendance/my", attendanceHandler.My)
		api.With(appmiddleware.RequireRole("manager")).Get("/attendance/team", attendanceHandler.Team)
		api.With(appmiddleware.RequireRole("admin", "hr")).Get("/attendance/all", attendanceHandler.All)
		api.With(appmiddleware.RequireRole("employee")).Post("/attendance/corrections", attendanceHandler.SubmitCorrection)
		api.With(appmiddleware.RequireRole("manager", "admin", "hr")).Get("/attendance/corrections", attendanceHandler.Corrections)
		api.With(appmiddleware.RequireRole("manager", "admin")).Put("/attendance/corrections/{id}/approve", attendanceHandler.ApproveCorrection)
		api.With(appmiddleware.RequireRole("manager", "admin")).Put("/attendance/corrections/{id}/reject", attendanceHandler.RejectCorrection)
		api.With(appmiddleware.RequireRole("admin", "hr", "manager", "employee")).Get("/holidays", attendanceHandler.Holidays)
		api.With(appmiddleware.RequireRole("admin")).Post("/holidays", attendanceHandler.CreateHoliday)
		api.With(appmiddleware.RequireRole("admin")).Delete("/holidays/{id}", attendanceHandler.DeleteHoliday)
	})

	return r
}

func requestLogger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		requestID := middleware.GetReqID(r.Context())
		w.Header().Set("X-Request-Id", requestID)
		started := time.Now()
		next.ServeHTTP(ww, r)

		status := ww.Status()
		if status == 0 {
			status = http.StatusOK
		}
		userID, _ := appmiddleware.UserID(r.Context())
		slog.Info("http request",
			"request_id", requestID,
			"method", r.Method,
			"path", r.URL.Path,
			"status", status,
			"duration", time.Since(started),
			"user_id", userID,
		)
	})
}

func recoveryLogger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				requestID := middleware.GetReqID(r.Context())
				userID, _ := appmiddleware.UserID(r.Context())
				slog.Error("panic recovered",
					"error", fmt.Sprintf("%v", rec),
					"stack", string(debug.Stack()),
					"method", r.Method,
					"path", r.URL.Path,
					"request_id", requestID,
					"user_id", userID,
				)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusInternalServerError)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "internal error"})
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// ponytail: allow-all CORS, dev only — restrict origins when wiring production domains.
func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Accept, Authorization, Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("X-XSS-Protection", "0")
		next.ServeHTTP(w, r)
	})
}

func maxBodySize(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/health" {
			r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		}
		next.ServeHTTP(w, r)
	})
}
