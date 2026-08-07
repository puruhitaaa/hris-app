import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { Plus } from "@phosphor-icons/react";
import { Button } from "@hris-app/ui/components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@hris-app/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hris-app/ui/components/dialog";
import { Input } from "@hris-app/ui/components/input";
import { Label } from "@hris-app/ui/components/label";
import { Skeleton } from "@hris-app/ui/components/skeleton";
import { Textarea } from "@hris-app/ui/components/textarea";
import { cn } from "@hris-app/ui/lib/utils";
import {
  useCompetencies,
  useCompetencyCategories,
  useCreateCompetency,
  useCreateCompetencyCategory,
} from "@/hooks/use-competencies";
import type { CompetencyCategory } from "@/lib/types";

export const Route = createFileRoute("/_dashboard/competencies")({
  component: CompetenciesPage,
});

function CompetenciesPage() {
  const { data: categories, isLoading: catsLoading } =
    useCompetencyCategories();
  const [selectedCategory, setSelectedCategory] =
    React.useState<CompetencyCategory | null>(null);
  const { data: competencies, isLoading: compsLoading } = useCompetencies(
    selectedCategory?.id
  );

  const createCategory = useCreateCompetencyCategory();
  const createCompetency = useCreateCompetency();

  const [catDialogOpen, setCatDialogOpen] = React.useState(false);
  const [compDialogOpen, setCompDialogOpen] = React.useState(false);
  const [catForm, setCatForm] = React.useState({ name: "", description: "" });
  const [compForm, setCompForm] = React.useState({ name: "", description: "" });
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!selectedCategory && categories && categories.length > 0) {
      setSelectedCategory(categories[0]);
    }
  }, [categories, selectedCategory]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!catForm.name.trim()) {
      setError("Name is required.");
      return;
    }
    try {
      await createCategory.mutateAsync({
        name: catForm.name,
        description: catForm.description || undefined,
      });
      setCatForm({ name: "", description: "" });
      setCatDialogOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create category");
    }
  };

  const handleCreateCompetency = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!compForm.name.trim() || !selectedCategory) {
      setError("Name and category are required.");
      return;
    }
    try {
      await createCompetency.mutateAsync({
        category_id: selectedCategory.id,
        name: compForm.name,
        description: compForm.description || undefined,
      });
      setCompForm({ name: "", description: "" });
      setCompDialogOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create competency"
      );
    }
  };

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <h1 className="font-heading text-xl font-semibold">Competencies</h1>
        <p className="text-sm text-muted-foreground">
          Manage competency categories and competencies
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Categories</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setError(null);
                setCatDialogOpen(true);
              }}
            >
              <Plus size={14} />
            </Button>
          </CardHeader>
          <CardContent>
            {catsLoading ? (
              <div className="flex flex-col gap-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {(categories ?? []).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      "rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                      selectedCategory?.id === cat.id
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {cat.name}
                  </button>
                ))}
                {(categories ?? []).length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    No categories yet.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>
              {selectedCategory
                ? `Competencies — ${selectedCategory.name}`
                : "Competencies"}
            </CardTitle>
            <Button
              size="sm"
              variant="ghost"
              disabled={!selectedCategory}
              onClick={() => {
                setError(null);
                setCompDialogOpen(true);
              }}
            >
              <Plus size={14} />
            </Button>
          </CardHeader>
          <CardContent>
            {!selectedCategory ? (
              <p className="text-sm text-muted-foreground">
                Select a category to view competencies.
              </p>
            ) : compsLoading ? (
              <div className="flex flex-col gap-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : (competencies ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No competencies in this category.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {(competencies ?? []).map((comp) => (
                  <div
                    key={comp.id}
                    className="rounded-md border bg-muted/30 px-3 py-2"
                  >
                    <p className="text-sm font-medium">{comp.name}</p>
                    {comp.description && (
                      <p className="text-xs text-muted-foreground">
                        {comp.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Category</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateCategory} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cat-name">Name *</Label>
              <Input
                id="cat-name"
                value={catForm.name}
                onChange={(e) =>
                  setCatForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cat-desc">Description</Label>
              <Textarea
                id="cat-desc"
                value={catForm.description}
                onChange={(e) =>
                  setCatForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCatDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createCategory.isPending}>
                {createCategory.isPending ? "Creating..." : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={compDialogOpen} onOpenChange={setCompDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Competency</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={handleCreateCompetency}
            className="flex flex-col gap-3"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="comp-name">Name *</Label>
              <Input
                id="comp-name"
                value={compForm.name}
                onChange={(e) =>
                  setCompForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="comp-desc">Description</Label>
              <Textarea
                id="comp-desc"
                value={compForm.description}
                onChange={(e) =>
                  setCompForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCompDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createCompetency.isPending}>
                {createCompetency.isPending ? "Creating..." : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
