import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Employee, EmployeePayload } from "@/lib/types";

export interface EmployeeFilters {
  search?: string;
  status?: string;
}

export function useEmployees(filters: EmployeeFilters = {}) {
  return useQuery({
    queryKey: ["employees", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.search) params.set("search", filters.search);
      if (filters.status) params.set("status", filters.status);
      const qs = params.toString();
      const res = await api.get<Employee[] | { data: Employee[] }>(
        `/api/employees${qs ? `?${qs}` : ""}`
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useEmployee(id: string) {
  return useQuery({
    queryKey: ["employees", id],
    queryFn: () => api.get<Employee>(`/api/employees/${id}`),
    enabled: !!id,
  });
}

export function useMyEmployee() {
  return useQuery({
    queryKey: ["employees", "me"],
    queryFn: () => api.get<Employee>("/api/employees/me"),
  });
}

export function useCreateEmployee() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: EmployeePayload) =>
      api.post<Employee>("/api/employees", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employees"] });
    },
  });
}

export function useUpdateEmployee(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<EmployeePayload>) =>
      api.put<Employee>(`/api/employees/${id}`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employees"] });
      qc.invalidateQueries({ queryKey: ["employees", id] });
    },
  });
}

export function useDeleteEmployee() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/employees/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employees"] });
    },
  });
}
