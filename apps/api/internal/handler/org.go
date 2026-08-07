package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/hris-app/api/internal/model"
	"github.com/hris-app/api/internal/repository"
)

type OrgHandler struct {
	orgs *repository.OrgUnitRepository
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
	h.audit.Log(r.Context(), getUserID(r), "create", "org_unit", created.ID, nil, nil)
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
	h.audit.Log(r.Context(), getUserID(r), "update", "org_unit", chi.URLParam(r, "id"), nil, nil)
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
	h.audit.Log(r.Context(), getUserID(r), "delete", "org_unit", chi.URLParam(r, "id"), nil, nil)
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
