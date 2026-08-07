import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  RosterEntry,
  RosterEntryPayload,
  ShiftPattern,
  ShiftPatternPayload,
} from "@/lib/types";

export function useShiftPatterns() {
  return useQuery({
    queryKey: ["shift-patterns"],
    queryFn: async () => {
      const res = await api.get<ShiftPattern[] | { data: ShiftPattern[] }>(
        "/api/shift-patterns"
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useShiftPattern(id: string) {
  return useQuery({
    queryKey: ["shift-patterns", id],
    queryFn: () => api.get<ShiftPattern>(`/api/shift-patterns/${id}`),
    enabled: !!id,
  });
}

export function useCreateShiftPattern() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ShiftPatternPayload) =>
      api.post<ShiftPattern>("/api/shift-patterns", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["shift-patterns"] });
    },
  });
}

export function useUpdateShiftPattern(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<ShiftPatternPayload>) =>
      api.put<ShiftPattern>(`/api/shift-patterns/${id}`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["shift-patterns"] });
    },
  });
}

export function useShiftRoster(range: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ["shift-roster", range],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (range.from) params.set("start_date", range.from);
      if (range.to) params.set("end_date", range.to);
      const qs = params.toString();
      const res = await api.get<RosterEntry[] | { data: RosterEntry[] }>(
        `/api/shift-roster${qs ? `?${qs}` : ""}`
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useCreateRosterEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: RosterEntryPayload) =>
      api.post<RosterEntry>("/api/shift-roster", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["shift-roster"] });
    },
  });
}
