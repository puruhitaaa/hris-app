import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  EmployeeMovement,
  PayrollItem,
  PayrollRun,
} from "@/lib/types";

function toQuery(params: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) p.set(k, v);
  }
  const qs = p.toString();
  return qs ? `?${qs}` : "";
}

function normalize<T>(res: T[] | { data: T[] }): T[] {
  return Array.isArray(res) ? res : (res.data ?? []);
}

// ─── Movements ─────────────────────────────────────────────────────────────

export interface MovementFilters {
  employee_id?: string;
  movement_type?: string;
  status?: string;
}

export function useMovements(filters: MovementFilters = {}) {
  return useQuery({
    queryKey: ["movements", filters],
    queryFn: async () => {
      const qs = toQuery({
        employee_id: filters.employee_id,
        movement_type: filters.movement_type,
        status: filters.status,
      });
      const res = await api.get<
        EmployeeMovement[] | { data: EmployeeMovement[] }
      >(`/api/movements${qs}`);
      return normalize(res);
    },
  });
}

export function useEmployeeMovements(employeeId: string) {
  return useQuery({
    queryKey: ["movements", "employee", employeeId],
    queryFn: async () => {
      const res = await api.get<
        EmployeeMovement[] | { data: EmployeeMovement[] }
      >(`/api/employees/${employeeId}/movements`);
      return normalize(res);
    },
    enabled: !!employeeId,
  });
}

export interface MovementPayload {
  employee_id: string;
  movement_type: EmployeeMovement["movement_type"];
  effective_date: string;
  new_value: Record<string, unknown>;
  reason?: string;
}

export function useCreateMovement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: MovementPayload) =>
      api.post<EmployeeMovement>("/api/movements", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["movements"] });
    },
  });
}

export function useApproveMovement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.put<EmployeeMovement>(`/api/movements/${id}/approve`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["movements"] });
    },
  });
}

// ─── Payroll Runs ──────────────────────────────────────────────────────────

export interface PayrollRunFilters {
  status?: string;
  from?: string;
  to?: string;
}

export function usePayrollRuns(filters: PayrollRunFilters = {}) {
  return useQuery({
    queryKey: ["payroll-runs", filters],
    queryFn: async () => {
      const qs = toQuery({
        status: filters.status,
        from: filters.from,
        to: filters.to,
      });
      const res = await api.get<PayrollRun[] | { data: PayrollRun[] }>(
        `/api/payroll/runs${qs}`
      );
      return normalize(res);
    },
  });
}

export function usePayrollRun(id: string) {
  return useQuery({
    queryKey: ["payroll-runs", id],
    queryFn: () => api.get<PayrollRun>(`/api/payroll/runs/${id}`),
    enabled: !!id,
    // ponytail: polls every 3s while run is processing; upgrade path is a
    // websocket push or server-sent events when real-time infra is added.
    refetchInterval: (query) =>
      query.state.data?.status === "processing" ? 3000 : false,
  });
}

export function usePayrollItems(runId: string) {
  return useQuery({
    queryKey: ["payroll-items", runId],
    queryFn: async () => {
      const res = await api.get<PayrollItem[] | { data: PayrollItem[] }>(
        `/api/payroll/runs/${runId}/items`
      );
      return normalize(res);
    },
    enabled: !!runId,
  });
}

export interface PayrollRunPayload {
  period_start: string;
  period_end: string;
}

export function useCreatePayrollRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PayrollRunPayload) =>
      api.post<PayrollRun>("/api/payroll/runs", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    },
  });
}

export function useProcessPayrollRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.put<PayrollRun>(`/api/payroll/runs/${id}/process`),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      qc.invalidateQueries({ queryKey: ["payroll-runs", id] });
    },
  });
}

export function useApprovePayrollRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.put<PayrollRun>(`/api/payroll/runs/${id}/approve`),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      qc.invalidateQueries({ queryKey: ["payroll-runs", id] });
    },
  });
}

export function useLockPayrollRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.put<PayrollRun>(`/api/payroll/runs/${id}/lock`),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      qc.invalidateQueries({ queryKey: ["payroll-runs", id] });
    },
  });
}

export interface OverridePayload {
  itemId: string;
  base_salary?: number;
  overtime_pay?: number;
  shift_allowance?: number;
  bonus?: number;
  other_earnings?: number;
  tax_deduction?: number;
  social_security?: number;
  other_deductions?: number;
  notes: string;
}

export function useOverridePayrollItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, ...payload }: OverridePayload) =>
      api.put<PayrollItem>(`/api/payroll/items/${itemId}/override`, payload),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["payroll-items", data.payroll_run_id] });
      qc.invalidateQueries({ queryKey: ["payroll-runs", data.payroll_run_id] });
    },
  });
}
