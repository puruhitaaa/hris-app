import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  PayrollComparison,
  PayrollSummaryRow,
  Payslip,
  PayslipListItem,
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

export function usePayslip(employeeId: string, periodId: string) {
  return useQuery({
    queryKey: ["payslip", employeeId, periodId],
    queryFn: () =>
      api.get<Payslip>(`/api/reports/payslip/${employeeId}/${periodId}`),
    enabled: !!employeeId && !!periodId,
  });
}

export function usePayslips(periodId: string) {
  return useQuery({
    queryKey: ["payslips", periodId],
    queryFn: async () => {
      const res = await api.get<PayslipListItem[] | { data: PayslipListItem[] }>(
        `/api/reports/payslips/${periodId}`
      );
      return normalize(res);
    },
    enabled: !!periodId,
  });
}

export function usePayrollSummary(period: string, department?: string) {
  return useQuery({
    queryKey: ["payroll-summary", period, department],
    queryFn: async () => {
      const qs = toQuery({ period, dept: department });
      const res = await api.get<
        PayrollSummaryRow[] | { data: PayrollSummaryRow[] }
      >(`/api/reports/payroll-summary${qs}`);
      return normalize(res);
    },
    enabled: !!period,
  });
}

export function usePayrollComparison(period1: string, period2: string) {
  return useQuery({
    queryKey: ["payroll-comparison", period1, period2],
    queryFn: () => {
      const qs = toQuery({ period1, period2 });
      return api.get<PayrollComparison>(`/api/reports/payroll-comparison${qs}`);
    },
    enabled: !!period1 && !!period2,
  });
}

// ponytail: export returns a file download URL or blob trigger; upgrade path
// is streaming via fetch + ReadableStream when files grow large.
export function useExportReport(
  type: string,
  params: Record<string, string | undefined>
) {
  return useQuery({
    queryKey: ["export-report", type, params],
    queryFn: () => {
      const qs = toQuery(params);
      return api.get<{ url?: string; data?: unknown }>(
        `/api/reports/export/${type}${qs}`
      );
    },
    enabled: false, // manual trigger via refetch()
  });
}
