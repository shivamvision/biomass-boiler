import { useQuery } from "@tanstack/react-query";
import { Search as SearchIcon } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/form";
import { Spinner } from "@/components/ui/primitives";
import { useDebounced } from "@/hooks/useDebounced";
import { api } from "@/lib/api";
import { boilerModelLabel } from "@/lib/labels";
import type { BoilerModelBrief } from "@/types";

/**
 * Checkbox list of boiler models with a search box. Selected models are kept
 * as briefs so chips stay visible even when a search hides them from the list.
 */
export function BoilerModelPicker({
  value,
  onChange,
}: {
  value: BoilerModelBrief[];
  onChange: (next: BoilerModelBrief[]) => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput, 250);

  const { data, isLoading } = useQuery({
    queryKey: ["boiler-models", "picker", search],
    queryFn: () =>
      api.listBoilerModels({ search: search || undefined, page_size: 50, sort: "name" }),
  });

  const selectedIds = new Set(value.map((m) => m.id));
  const toggle = (model: BoilerModelBrief) =>
    onChange(
      selectedIds.has(model.id)
        ? value.filter((m) => m.id !== model.id)
        : [...value, { id: model.id, name: model.name, model_number: model.model_number }],
    );

  return (
    <div className="space-y-2">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search boiler models…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
      </div>

      <div className="scrollbar-thin max-h-40 overflow-y-auto rounded-md border border-border">
        {isLoading ? (
          <div className="flex justify-center py-4">
            <Spinner />
          </div>
        ) : !data?.items.length ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            {search ? "No models match that search." : "No boiler models yet."}
          </p>
        ) : (
          data.items.map((model) => (
            <label
              key={model.id}
              className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-accent/50"
            >
              <input
                type="checkbox"
                className="size-4 accent-[var(--primary)]"
                checked={selectedIds.has(model.id)}
                onChange={() => toggle(model)}
              />
              <span className="min-w-0 flex-1 truncate">{boilerModelLabel(model)}</span>
              {!model.is_active && (
                <span className="text-xs text-muted-foreground">inactive</span>
              )}
            </label>
          ))
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {value.length
          ? `Linked to: ${value.map(boilerModelLabel).join(", ")}`
          : "No models selected — the document applies to every model."}
      </p>
    </div>
  );
}
