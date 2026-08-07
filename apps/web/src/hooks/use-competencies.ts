import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  Competency,
  CompetencyCategory,
  CompetencyMatrixRow,
} from "@/lib/types";

export function useCompetencyCategories() {
  return useQuery({
    queryKey: ["competency-categories"],
    queryFn: async () => {
      const res = await api.get<
        CompetencyCategory[] | { data: CompetencyCategory[] }
      >("/api/competency-categories");
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useCompetencies(categoryId?: string) {
  return useQuery({
    queryKey: ["competencies", categoryId],
    queryFn: async () => {
      const qs = categoryId ? `?category_id=${categoryId}` : "";
      const res = await api.get<Competency[] | { data: Competency[] }>(
        `/api/competencies${qs}`
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useCompetencyMatrix(filters: {
  department?: string;
  employee_id?: string;
} = {}) {
  return useQuery({
    queryKey: ["competency-matrix", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.department) params.set("department", filters.department);
      if (filters.employee_id) params.set("employee_id", filters.employee_id);
      const qs = params.toString();
      const res = await api.get<
        CompetencyMatrixRow[] | { data: CompetencyMatrixRow[] }
      >(`/api/competency-matrix${qs ? `?${qs}` : ""}`);
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useCreateCompetencyCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; description?: string }) =>
      api.post<CompetencyCategory>("/api/competency-categories", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["competency-categories"] });
    },
  });
}

export function useCreateCompetency() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      category_id: string;
      name: string;
      description?: string;
    }) => api.post<Competency>("/api/competencies", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["competencies"] });
    },
  });
}
