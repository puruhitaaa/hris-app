import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Employee, OrgUnit, OrgUnitPayload } from "@/lib/types";

export function useOrgUnits() {
  return useQuery({
    queryKey: ["org-units"],
    queryFn: async () => {
      const res = await api.get<OrgUnit[] | { data: OrgUnit[] }>(
        "/api/org-units"
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useOrgUnit(id: string) {
  return useQuery({
    queryKey: ["org-units", id],
    queryFn: () => api.get<OrgUnit>(`/api/org-units/${id}`),
    enabled: !!id,
  });
}

export function useOrgUnitMembers(id: string) {
  return useQuery({
    queryKey: ["org-units", id, "members"],
    queryFn: async () => {
      const res = await api.get<Employee[] | { data: Employee[] }>(
        `/api/org-units/${id}/members`
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
    enabled: !!id,
  });
}

export function useCreateOrgUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: OrgUnitPayload) =>
      api.post<OrgUnit>("/api/org-units", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["org-units"] });
    },
  });
}

export function useUpdateOrgUnit(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<OrgUnitPayload>) =>
      api.put<OrgUnit>(`/api/org-units/${id}`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["org-units"] });
    },
  });
}

export function useDeleteOrgUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/org-units/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["org-units"] });
    },
  });
}
