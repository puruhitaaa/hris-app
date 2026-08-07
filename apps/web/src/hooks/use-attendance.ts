import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  AttendanceCorrection,
  AttendanceRecord,
  Holiday,
} from "@/lib/types";

export interface DateRangeFilter {
  from?: string;
  to?: string;
}

export interface AttendanceFilters extends DateRangeFilter {
  department?: string;
  status?: string;
  employee_id?: string;
}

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

// ─── Clock In / Out ────────────────────────────────────────────────────────

export function useClockIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload?: { notes?: string }) =>
      api.post<AttendanceRecord>("/api/attendance/clock-in", payload ?? {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
  });
}

export function useClockOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload?: { notes?: string }) =>
      api.post<AttendanceRecord>("/api/attendance/clock-out", payload ?? {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
  });
}

// ─── Queries ───────────────────────────────────────────────────────────────

export function useMyAttendance(range: DateRangeFilter = {}) {
  return useQuery({
    queryKey: ["attendance", "my", range],
    queryFn: async () => {
      const qs = toQuery({ from: range.from, to: range.to });
      const res = await api.get<
        AttendanceRecord[] | { data: AttendanceRecord[] }
      >(`/api/attendance/my${qs}`);
      return normalize(res);
    },
  });
}

export function useTeamAttendance(range: DateRangeFilter = {}) {
  return useQuery({
    queryKey: ["attendance", "team", range],
    queryFn: async () => {
      const qs = toQuery({ from: range.from, to: range.to });
      const res = await api.get<
        AttendanceRecord[] | { data: AttendanceRecord[] }
      >(`/api/attendance/team${qs}`);
      return normalize(res);
    },
  });
}

export function useAllAttendance(filters: AttendanceFilters = {}) {
  return useQuery({
    queryKey: ["attendance", "all", filters],
    queryFn: async () => {
      const qs = toQuery({
        from: filters.from,
        to: filters.to,
        department: filters.department,
        status: filters.status,
        employee_id: filters.employee_id,
      });
      const res = await api.get<
        AttendanceRecord[] | { data: AttendanceRecord[] }
      >(`/api/attendance/all${qs}`);
      return normalize(res);
    },
  });
}

export function useCorrectionRequests(
  filters: { status?: string; employee_id?: string } = {}
) {
  return useQuery({
    queryKey: ["corrections", filters],
    queryFn: async () => {
      const qs = toQuery({
        status: filters.status,
        employee_id: filters.employee_id,
      });
      const res = await api.get<
        AttendanceCorrection[] | { data: AttendanceCorrection[] }
      >(`/api/attendance/corrections${qs}`);
      return normalize(res);
    },
  });
}

// ─── Correction Mutations ──────────────────────────────────────────────────

export interface CorrectionPayload {
  attendance_record_id: string;
  requested_clock_in?: string;
  requested_clock_out?: string;
  reason: string;
}

export function useSubmitCorrection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CorrectionPayload) =>
      api.post<AttendanceCorrection>("/api/attendance/corrections", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["corrections"] });
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
  });
}

export function useApproveCorrection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      api.put<AttendanceCorrection>(
        `/api/attendance/corrections/${id}/approve`,
        { comment }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["corrections"] });
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
  });
}

export function useRejectCorrection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      api.put<AttendanceCorrection>(
        `/api/attendance/corrections/${id}/reject`,
        { comment }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["corrections"] });
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
  });
}

// ─── Holidays ──────────────────────────────────────────────────────────────

export function useHolidays() {
  return useQuery({
    queryKey: ["holidays"],
    queryFn: async () => {
      const res = await api.get<Holiday[] | { data: Holiday[] }>(
        "/api/holidays"
      );
      return normalize(res);
    },
  });
}

export function useCreateHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Omit<Holiday, "id">) =>
      api.post<Holiday>("/api/holidays", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
    },
  });
}

export function useDeleteHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/holidays/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["holidays"] });
    },
  });
}
