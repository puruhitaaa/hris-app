import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_dashboard/leave/requests")({
  component: () => <Outlet />,
});
