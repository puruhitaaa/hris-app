import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_dashboard/shifts")({
  component: () => <Outlet />,
});
