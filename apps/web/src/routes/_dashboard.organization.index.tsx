import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { CaretRight } from "@phosphor-icons/react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { cn } from "@hris-app/ui/lib/utils";
import { useOrgUnits } from "@/hooks/use-org";
import type { OrgUnit } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/organization/")({
  component: OrganizationIndexPage,
});

interface TreeNode extends OrgUnit {
  children: TreeNode[];
}

function buildTree(units: OrgUnit[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  const roots: TreeNode[] = [];
  for (const u of units) {
    map.set(u.id, { ...u, children: [] });
  }
  for (const u of units) {
    const node = map.get(u.id)!;
    if (u.parent_id && map.has(u.parent_id)) {
      map.get(u.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function TreeItem({ node, depth }: { node: TreeNode; depth: number }) {
  const [open, setOpen] = React.useState(depth < 2);
  const navigate = useNavigate();
  const hasChildren = node.children.length > 0;

  return (
    <div>
      <div
        className={cn(
          "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
        )}
        style={{ paddingLeft: `${depth * 1.25 + 0.5}rem` }}
        onClick={() =>
          navigate({ to: "/organization/units/$id", params: { id: node.id } })
        }
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          className={cn(
            "rounded p-0.5 text-muted-foreground hover:text-foreground",
            !hasChildren && "invisible"
          )}
        >
          <CaretRight
            size={12}
            className={cn("transition-transform", open && "rotate-90")}
          />
        </button>
        <span className="flex-1 font-medium">{node.name}</span>
        {typeof node.headcount === "number" && (
          <span className="text-xs text-muted-foreground">
            {node.headcount} {node.headcount === 1 ? "person" : "people"}
          </span>
        )}
      </div>
      {open &&
        node.children.map((child) => (
          <TreeItem key={child.id} node={child} depth={depth + 1} />
        ))}
    </div>
  );
}

function OrganizationIndexPage() {
  const { data: units, isLoading } = useOrgUnits();

  const tree = React.useMemo(() => buildTree(units ?? []), [units]);

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-xl font-semibold">Organization</h1>
        <p className="text-sm text-muted-foreground">
          Organizational structure and hierarchy
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Structure</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : tree.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No organizational units found.
            </p>
          ) : (
            <div className="flex flex-col">
              {tree.map((node) => (
                <TreeItem key={node.id} node={node} depth={0} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
