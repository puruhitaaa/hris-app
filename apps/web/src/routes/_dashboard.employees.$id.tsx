import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { PencilSimple } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@hris-app/ui/components/tabs";
import { StatusBadge } from "@/components/status-badge";
import { useEmployee } from "@/hooks/use-employees";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_dashboard/employees/$id")({
  component: EmployeeDetailPage,
});

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{value || "—"}</span>
    </div>
  );
}

function EmployeeDetailPage() {
  const { id } = useParams({ from: "/_dashboard/employees/$id" });
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: employee, isLoading } = useEmployee(id);

  const canManage = user?.role === "admin" || user?.role === "hr";

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="p-6">
        <p className="text-sm text-muted-foreground">Employee not found.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold">
            {employee.first_name} {employee.last_name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {employee.employee_number} · {employee.email}
          </p>
        </div>
        {canManage && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              navigate({ to: "/employees/$id/edit", params: { id } })
            }
          >
            <PencilSimple size={14} className="mr-1" />
            Edit
          </Button>
        )}
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="organization">Organization</TabsTrigger>
          <TabsTrigger value="shift">Shift</TabsTrigger>
          <TabsTrigger value="competencies">Competencies</TabsTrigger>
          <TabsTrigger value="leave">Leave</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Profile</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Employee #" value={employee.employee_number} />
                <Field label="Name" value={`${employee.first_name} ${employee.last_name}`} />
                <Field label="Email" value={employee.email} />
                <Field label="Phone" value={employee.phone} />
                <Field label="Date of Birth" value={employee.date_of_birth} />
                <Field label="Gender" value={employee.gender} />
                <Field label="Hire Date" value={employee.hire_date} />
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Status</span>
                  <StatusBadge status={employee.status} />
                </div>
                <Field label="Department" value={employee.department} />
                <Field label="Emergency Contact" value={employee.emergency_contact_name} />
                <Field label="Emergency Phone" value={employee.emergency_contact_phone} />
                <div className="md:col-span-3">
                  <Field label="Address" value={employee.address} />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="organization" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Organization</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Organization assignment will load once API integration is
                complete.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="shift" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Shift</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Shift assignment will load once API integration is complete.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="competencies" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Competencies</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Competency profile will load once API integration is complete.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="leave" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Leave</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Leave balance and history will load once API integration is
                complete.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="attendance" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Attendance</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Attendance records will load once API integration is complete.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
