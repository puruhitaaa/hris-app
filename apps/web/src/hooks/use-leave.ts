import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  LeaveBalance,
  LeaveRequest,
  LeaveRequestPayload,
  LeaveType,
} from "@/lib/types";

export function useLeaveTypes() {
  return useQuery({
    queryKey: ["leave-types"],
    queryFn: async () => {
      const res = await api.get<LeaveType[] | { data: LeaveType[] }>(
        "/api/leave-types"
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useCreateLeaveType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Omit<LeaveType, "id">) =>
      api.post<LeaveType>("/api/leave-types", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leave-types"] });
    },
  });
}

export function useUpdateLeaveType(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<Omit<LeaveType, "id">>) =>
      api.put<LeaveType>(`/api/leave-types/${id}`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leave-types"] });
    },
  });
}

export function useLeaveBalance(employeeId: string) {
  return useQuery({
    queryKey: ["leave-balance", employeeId],
    queryFn: async () => {
      const res = await api.get<LeaveBalance[] | { data: LeaveBalance[] }>(
        `/api/employees/${employeeId}/leave-balance`
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
    enabled: !!employeeId,
  });
}

export function useLeaveRequests(
  filters: { status?: string; employee_id?: string } = {}
) {
  return useQuery({
    queryKey: ["leave-requests", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.status) params.set("status", filters.status);
      if (filters.employee_id) params.set("employee_id", filters.employee_id);
      const qs = params.toString();
      const res = await api.get<LeaveRequest[] | { data: LeaveRequest[] }>(
        `/api/leave-requests${qs ? `?${qs}` : ""}`
      );
      return Array.isArray(res) ? res : (res.data ?? []);
    },
  });
}

export function useCreateLeaveRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: LeaveRequestPayload) =>
      api.post<LeaveRequest>("/api/leave-requests", payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leave-requests"] });
      qc.invalidateQueries({ queryKey: ["leave-balance"] });
    },
  });
}

export function useApproveLeaveRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.put<LeaveRequest>(`/api/leave-requests/${id}/approve`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leave-requests"] });
    },
  });
}

export function useRejectLeaveRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.put<LeaveRequest>(`/api/leave-requests/${id}/reject`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leave-requests"] });
    },
  });
}
