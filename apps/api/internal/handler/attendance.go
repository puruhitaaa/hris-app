package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
)

type AttendanceHandler struct {
	attendance *repository.AttendanceRepository
	users      *repository.UserRepository
	org        *repository.OrgUnitRepository
	audit      *repository.AuditRepository
}

func NewAttendanceHandler(attendance *repository.AttendanceRepository, users *repository.UserRepository, org *repository.OrgUnitRepository, audit *repository.AuditRepository) *AttendanceHandler {
	return &AttendanceHandler{attendance: attendance, users: users, org: org, audit: audit}
}

func (h *AttendanceHandler) ClockIn(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	employeeID, ok := h.employeeID(w, r)
	if !ok {
		return
	}
	if _, err := h.attendance.FindTodayByEmployee(r.Context(), employeeID); err == nil {
		writeError(w, http.StatusConflict, "already clocked in today")
		return
	} else if !errors.Is(err, pgx.ErrNoRows) {
		logInternalError(r, "check today's attendance", err)
		writeError(w, http.StatusInternalServerError, "could not check today's attendance")
		return
	}
	v, err := h.attendance.ClockIn(r.Context(), employeeID)
	if err != nil {
		writeError(w, http.StatusConflict, "already clocked in today")
		return
	}
	logAudit(r.Context(), h.audit, "clock_in", "attendance_record", v.ID, getUserID(r), auditIP(r), nil, v, nil)
	writeJSON(w, http.StatusCreated, v)
}

func (h *AttendanceHandler) ClockOut(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	employeeID, ok := h.employeeID(w, r)
	if !ok {
		return
	}
	v, err := h.attendance.ClockOut(r.Context(), employeeID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusBadRequest, "no open attendance record for today")
			return
		}
		logInternalError(r, "clock out", err)
		writeError(w, http.StatusInternalServerError, "could not clock out")
		return
	}
	logAudit(r.Context(), h.audit, "clock_out", "attendance_record", v.ID, getUserID(r), auditIP(r), nil, v, nil)
	writeJSON(w, http.StatusOK, v)
}

func (h *AttendanceHandler) My(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	employeeID, ok := h.employeeID(w, r)
	if !ok {
		return
	}
	if !validRange(w, r) {
		return
	}
	v, err := h.attendance.ListMy(r.Context(), employeeID, r.URL.Query().Get("from"), r.URL.Query().Get("to"))
	if err != nil {
		logInternalError(r, "list attendance", err)
		writeError(w, http.StatusInternalServerError, "could not list attendance")
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *AttendanceHandler) Team(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	if !validRange(w, r) {
		return
	}
	var employeeIDs []string
	if getUserRole(r) == "manager" {
		manager, ok := h.employeeID(w, r)
		if !ok {
			return
		}
		var err error
		employeeIDs, err = h.org.ManagedEmployeeIDs(r.Context(), manager)
		if err != nil {
			logInternalError(r, "determine team", err)
			writeError(w, http.StatusInternalServerError, "could not determine team")
			return
		}
	}
	v, err := h.attendance.ListTeam(r.Context(), employeeIDs, r.URL.Query().Get("from"), r.URL.Query().Get("to"))
	if err != nil {
		logInternalError(r, "list team attendance", err)
		writeError(w, http.StatusInternalServerError, "could not list team attendance")
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *AttendanceHandler) All(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	if !validRange(w, r) {
		return
	}
	limit, offset := parsePagination(r)
	v, err := h.attendance.ListAll(r.Context(), r.URL.Query().Get("from"), r.URL.Query().Get("to"),
		r.URL.Query().Get("department"), r.URL.Query().Get("status"), r.URL.Query().Get("employee_id"), limit, offset)
	if err != nil {
		logInternalError(r, "list all attendance", err)
		writeError(w, http.StatusInternalServerError, "could not list attendance")
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *AttendanceHandler) SubmitCorrection(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	employeeID, ok := h.employeeID(w, r)
	if !ok {
		return
	}
	var req struct {
		AttendanceRecordID string  `json:"attendance_record_id"`
		RequestedClockIn   *string `json:"requested_clock_in"`
		RequestedClockOut  *string `json:"requested_clock_out"`
		Reason             string  `json:"reason"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.AttendanceRecordID == "" || strings.TrimSpace(req.Reason) == "" {
		writeError(w, http.StatusBadRequest, "attendance_record_id and reason required")
		return
	}
	if !validTimestamp(req.RequestedClockIn) || !validTimestamp(req.RequestedClockOut) {
		writeError(w, http.StatusBadRequest, "invalid requested clock time")
		return
	}
	if req.RequestedClockIn != nil && *req.RequestedClockIn != "" && req.RequestedClockOut != nil && *req.RequestedClockOut != "" {
		clockIn, _ := time.Parse(time.RFC3339, *req.RequestedClockIn)
		clockOut, _ := time.Parse(time.RFC3339, *req.RequestedClockOut)
		if clockOut.Before(clockIn) {
			writeError(w, http.StatusBadRequest, "clock_out must be after clock_in")
			return
		}
	}
	v, err := h.attendance.CreateCorrection(r.Context(), &model.AttendanceCorrection{
		AttendanceRecordID: req.AttendanceRecordID,
		RequestedBy:        employeeID,
		RequestedClockIn:   req.RequestedClockIn,
		RequestedClockOut:  req.RequestedClockOut,
		Reason:             strings.TrimSpace(req.Reason),
	})
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not submit correction")
		return
	}
	logAudit(r.Context(), h.audit, "correction_submit", "attendance_correction", v.ID, getUserID(r), auditIP(r), nil, v, nil)
	writeJSON(w, http.StatusCreated, v)
}

func (h *AttendanceHandler) Corrections(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	status, employeeID := r.URL.Query().Get("status"), r.URL.Query().Get("employee_id")
	v, err := h.attendance.ListCorrections(r.Context(), status, employeeID)
	if err != nil {
		logInternalError(r, "list attendance corrections", err)
		writeError(w, http.StatusInternalServerError, "could not list corrections")
		return
	}
	if getUserRole(r) == "manager" {
		managerID, ok := h.employeeID(w, r)
		if !ok {
			return
		}
		managed, err := h.org.ManagedEmployeeIDs(r.Context(), managerID)
		if err != nil {
			logInternalError(r, "determine correction team", err)
			writeError(w, http.StatusInternalServerError, "could not determine team")
			return
		}
		allowed := make(map[string]struct{}, len(managed))
		for _, id := range managed {
			allowed[id] = struct{}{}
		}
		filtered := v[:0]
		for _, correction := range v {
			if _, ok := allowed[correction.RequestedBy]; ok {
				filtered = append(filtered, correction)
			}
		}
		v = filtered
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *AttendanceHandler) ApproveCorrection(w http.ResponseWriter, r *http.Request) {
	h.reviewCorrection(w, r, true)
}

func (h *AttendanceHandler) RejectCorrection(w http.ResponseWriter, r *http.Request) {
	h.reviewCorrection(w, r, false)
}

func (h *AttendanceHandler) reviewCorrection(w http.ResponseWriter, r *http.Request, approve bool) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	reviewer, ok := h.employeeID(w, r)
	if !ok {
		return
	}
	var req struct {
		Comment string `json:"comment"`
	}
	if r.Body != nil && json.NewDecoder(r.Body).Decode(&req) != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	id := chi.URLParam(r, "id")
	correction, err := h.attendance.FindCorrection(r.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusNotFound, "pending correction not found")
			return
		}
		logInternalError(r, "load correction", err)
		writeError(w, http.StatusInternalServerError, "could not load correction")
		return
	}
	if getUserRole(r) == "manager" {
		allowed, err := h.org.IsManagerOf(r.Context(), reviewer, correction.RequestedBy)
		if err != nil {
			logInternalError(r, "determine correction team access", err)
			writeError(w, http.StatusInternalServerError, "could not determine team access")
			return
		}
		if !allowed {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}
	}
	var v *model.AttendanceCorrection
	if approve {
		v, err = h.attendance.ApproveCorrection(r.Context(), id, reviewer, req.Comment)
	} else {
		v, err = h.attendance.RejectCorrection(r.Context(), id, reviewer, req.Comment)
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusNotFound, "pending correction not found")
			return
		}
		writeError(w, http.StatusBadRequest, "could not review correction")
		return
	}
	action := "correction_reject"
	if approve {
		action = "correction_approve"
	}
	logAudit(r.Context(), h.audit, action, "attendance_correction", v.ID, getUserID(r), auditIP(r), nil, v, nil)
	writeJSON(w, http.StatusOK, v)
}

func (h *AttendanceHandler) Holidays(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	v, err := h.attendance.ListHolidays(r.Context())
	if err != nil {
		logInternalError(r, "list holidays", err)
		writeError(w, http.StatusInternalServerError, "could not list holidays")
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *AttendanceHandler) CreateHoliday(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	var hday model.Holiday
	if json.NewDecoder(r.Body).Decode(&hday) != nil || strings.TrimSpace(hday.Name) == "" {
		writeError(w, http.StatusBadRequest, "name required")
		return
	}
	if _, err := time.Parse("2006-01-02", hday.HolidayDate); err != nil {
		writeError(w, http.StatusBadRequest, "invalid holiday_date")
		return
	}
	v, err := h.attendance.CreateHoliday(r.Context(), &hday)
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not create holiday")
		return
	}
	logAudit(r.Context(), h.audit, "holiday_create", "company_holiday", v.ID, getUserID(r), auditIP(r), nil, v, nil)
	writeJSON(w, http.StatusCreated, v)
}

func (h *AttendanceHandler) DeleteHoliday(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	if err := h.attendance.DeleteHoliday(r.Context(), chi.URLParam(r, "id")); err != nil {
		writeError(w, http.StatusNotFound, "holiday not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AttendanceHandler) employeeID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id, err := h.users.EmployeeID(r.Context(), getUserID(r))
	if err != nil {
		writeError(w, http.StatusBadRequest, "employee profile not found")
		return "", false
	}
	return id, true
}

func validRange(w http.ResponseWriter, r *http.Request) bool {
	fromValue, toValue := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	var from, to time.Time
	if fromValue != "" {
		var err error
		from, err = time.Parse("2006-01-02", fromValue)
		if err != nil || from.IsZero() {
			writeError(w, http.StatusBadRequest, "invalid date format, use YYYY-MM-DD")
			return false
		}
	}
	if toValue != "" {
		var err error
		to, err = time.Parse("2006-01-02", toValue)
		if err != nil || to.IsZero() {
			writeError(w, http.StatusBadRequest, "invalid date format, use YYYY-MM-DD")
			return false
		}
	}
	if fromValue != "" && toValue != "" && to.Before(from) {
		writeError(w, http.StatusBadRequest, "end date must be after start date")
		return false
	}
	return true
}

func validTimestamp(value *string) bool {
	if value == nil || *value == "" {
		return true
	}
	_, err := time.Parse(time.RFC3339, *value)
	return err == nil
}
