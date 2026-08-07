import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { AuthGuard } from "@/components/auth-guard";
import { Sidebar } from "@/components/sidebar";

export const Route = createFileRoute("/_dashboard")({
  beforeLoad: () => {
    const token = localStorage.getItem("hris_access_token");
    if (!token) {
      throw redirect({ to: "/login" });
    }
  },
  component: DashboardLayout,
});

function DashboardLayout() {
  return (
    <AuthGuard>
      <div className="flex h-svh overflow-hidden">
        <Sidebar />
        <main className="flex-1 overflow-y-auto bg-background">
          <Outlet />
        </main>
      </div>
    </AuthGuard>
  );
}
