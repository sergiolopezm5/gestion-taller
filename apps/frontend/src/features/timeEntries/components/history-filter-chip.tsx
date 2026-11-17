import { useMemo, useState, type ComponentType } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type HistoryFilterOption = {
  id: string;
  label: string;
  searchText?: string;
};

type HistoryFilterChipProps = {
  icon: ComponentType<{ className?: string }>;
  label: string;
  selectedId: string | null;
  options: HistoryFilterOption[];
  onSelect: (id: string | null) => void;
  showSearch?: boolean;
  searchPlaceholder?: string;
  emptyLabel?: string;
  clearLabel: string;
};

export function HistoryFilterChip({
  icon: Icon,
  label,
  selectedId,
  options,
  onSelect,
  showSearch = false,
  searchPlaceholder = "Buscar...",
  emptyLabel = "Sin resultados",
  clearLabel,
}: HistoryFilterChipProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = options.find((option) => option.id === selectedId);
  const active = Boolean(selectedId);
  const normalizedSearch = normalize(search);
  const visibleOptions = useMemo(
    () =>
      showSearch
        ? options.filter((option) =>
            normalize(`${option.label} ${option.searchText ?? ""}`).includes(
              normalizedSearch,
            ),
          )
        : options,
    [normalizedSearch, options, showSearch],
  );

  return (
    <div
      className={cn(
        "inline-flex h-11 max-w-full items-center overflow-hidden rounded-full border bg-background shadow-control transition-colors lg:h-[30px]",
        active
          ? "border-primary/50 bg-primary/5 text-primary"
          : "border-input text-foreground",
      )}
    >
      <DropdownMenu
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setSearch("");
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex h-full min-w-0 items-center gap-2 px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            aria-label={`${label}: ${selected?.label ?? "sin filtro"}`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="max-w-[230px] truncate sm:max-w-[320px]">
              {selected?.label ?? label}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="w-[min(360px,calc(100vw-2rem))] p-1.5"
        >
          {showSearch ? (
            <div className="relative mb-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => event.stopPropagation()}
                placeholder={searchPlaceholder}
                className="pl-9"
              />
            </div>
          ) : null}
          <div className="max-h-64 overflow-y-auto">
            {visibleOptions.length ? (
              visibleOptions.map((option) => (
                <DropdownMenuItem
                  key={option.id}
                  className="gap-2"
                  onSelect={() => onSelect(option.id)}
                >
                  <Check
                    className={cn(
                      "h-4 w-4 shrink-0 text-primary",
                      option.id !== selectedId && "invisible",
                    )}
                  />
                  <span className="min-w-0 whitespace-normal">
                    {option.label}
                  </span>
                </DropdownMenuItem>
              ))
            ) : (
              <p className="px-3 py-5 text-center text-sm text-muted-foreground">
                {emptyLabel}
              </p>
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {active ? (
        <button
          type="button"
          className="mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-primary outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring lg:h-7 lg:w-7"
          onClick={() => onSelect(null)}
          aria-label={clearLabel}
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
}
