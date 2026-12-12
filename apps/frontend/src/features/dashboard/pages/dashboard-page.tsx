import { useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { Eye, EyeOff, RotateCcw, Save, Settings2, X } from "lucide-react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  getDashboardConfigRequest,
  getDashboardDataRequest,
  resetDashboardConfigRequest,
  updateDashboardConfigRequest,
} from "@/features/dashboard/api/dashboard-api";
import { DashboardWidgetFrame } from "@/features/dashboard/components/dashboard-widget-frame";
import { DashboardWidgetContent } from "@/features/dashboard/components/dashboard-widgets";
import type {
  DashboardLayout,
  DashboardLayoutItem,
  DashboardRange,
  DashboardWidgetDefinition,
  DashboardWidgetSize,
} from "@/features/dashboard/model/types";
import { queryKeys } from "@/shared/api/query-keys";
import { PageContainer } from "@/shared/ui/page-container";
import { ErrorState } from "@/shared/ui/states";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/shared/api/http-client";

const RANGE_OPTIONS: Array<{ value: DashboardRange; label: string }> = [
  { value: "today", label: "Hoy" },
  { value: "7d", label: "7 días" },
  { value: "30d", label: "30 días" },
];

export function DashboardPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [range, setRange] = useState<DashboardRange>("today");
  const [draftLayout, setDraftLayout] = useState<DashboardLayout | null>(null);

  const configQuery = useQuery({
    queryKey: queryKeys.dashboardConfig,
    queryFn: getDashboardConfigRequest,
  });

  const catalog = useMemo(
    () => configQuery.data?.catalog ?? [],
    [configQuery.data?.catalog],
  );
  const activeLayout = editing
    ? draftLayout ?? configQuery.data?.layout ?? null
    : configQuery.data?.layout ?? null;
  const visibleWidgetIds = useMemo(
    () =>
      activeLayout
        ? activeLayout.items
            .filter((item) => item.visible)
            .map((item) => item.widgetId)
        : [],
    [activeLayout],
  );

  const dataQuery = useQuery({
    queryKey: queryKeys.dashboardData(visibleWidgetIds, range),
    queryFn: () => getDashboardDataRequest({ widgetIds: visibleWidgetIds, range }),
    enabled: visibleWidgetIds.length > 0,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

  const saveMutation = useMutation({
    mutationFn: (layout: DashboardLayout) => updateDashboardConfigRequest(layout),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.dashboardConfig, data);
      setDraftLayout(data.layout);
      setEditing(false);
    },
  });

  const resetMutation = useMutation({
    mutationFn: resetDashboardConfigRequest,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.dashboardConfig, data);
      setDraftLayout(data.layout);
      setEditing(false);
    },
  });

  function startEditing() {
    if (configQuery.data?.layout) {
      setDraftLayout(configQuery.data.layout);
    }
    setEditing(true);
  }

  function cancelEditing() {
    setDraftLayout(null);
    setEditing(false);
  }

  function saveLayout() {
    if (!draftLayout) return;
    saveMutation.mutate(normalizeLayout(draftLayout));
  }

  function updateItem(widgetId: string, patch: Partial<DashboardLayoutItem>) {
    setDraftLayout((current) => {
      if (!current) return current;
      return normalizeLayout({
        ...current,
        items: current.items.map((item) =>
          item.widgetId === widgetId ? { ...item, ...patch } : item,
        ),
      });
    });
  }

  function reorderItems(activeId: string, overId: string) {
    setDraftLayout((current) => {
      if (!current || activeId === overId) return current;
      const oldIndex = current.items.findIndex((item) => item.widgetId === activeId);
      const newIndex = current.items.findIndex((item) => item.widgetId === overId);
      if (oldIndex < 0 || newIndex < 0) return current;
      return normalizeLayout({
        ...current,
        items: arrayMove(current.items, oldIndex, newIndex),
      });
    });
  }

  const sortedItems = activeLayout?.items ?? [];
  const widgetById = useMemo(
    () => new Map(catalog.map((widget) => [widget.id, widget])),
    [catalog],
  );
  const displayedItems = editing
    ? sortedItems
    : sortedItems.filter((item) => item.visible);

  return (
    <PageContainer className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2 border-b pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-control bg-muted p-0.5">
            {RANGE_OPTIONS.map((option) => (
              <Button
                key={option.value}
                type="button"
                size="sm"
                variant={range === option.value ? "default" : "ghost"}
                className="px-3"
                onClick={() => setRange(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>

          {editing ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={() => resetMutation.mutate()}
                disabled={resetMutation.isPending || saveMutation.isPending}
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </Button>
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={cancelEditing}
                disabled={saveMutation.isPending}
              >
                <X className="h-4 w-4" />
                Cancelar
              </Button>
              <Button
                type="button"
                className="gap-2"
                onClick={saveLayout}
                disabled={!draftLayout || saveMutation.isPending}
              >
                <Save className="h-4 w-4" />
                Guardar
              </Button>
            </>
          ) : (
            <Button type="button" className="gap-2" onClick={startEditing}>
              <Settings2 className="h-4 w-4" />
              Personalizar
            </Button>
          )}
        </div>
      </div>

      {configQuery.isLoading ? <DashboardSkeleton /> : null}
      {configQuery.error ? <ErrorState message={getErrorMessage(configQuery.error)} /> : null}
      {saveMutation.error ? <ErrorState message={getErrorMessage(saveMutation.error)} /> : null}
      {resetMutation.error ? <ErrorState message={getErrorMessage(resetMutation.error)} /> : null}

      {editing && activeLayout ? (
        <WidgetVisibilityPanel
          catalog={catalog}
          layout={activeLayout}
          onToggle={(widgetId, visible) => updateItem(widgetId, { visible })}
        />
      ) : null}

      {activeLayout && displayedItems.length === 0 ? (
        <div className="rounded-surface border border-dashed bg-card p-5 text-sm text-muted-foreground">
          No hay widgets visibles. Activa al menos uno desde Personalizar.
        </div>
      ) : null}

      {activeLayout && displayedItems.length > 0 ? (
        <DashboardGrid
          items={displayedItems}
          widgetById={widgetById}
          editing={editing}
          data={dataQuery.data?.widgets ?? {}}
          loading={dataQuery.isPending && !dataQuery.data}
          error={dataQuery.error}
          onReorder={reorderItems}
          onVisibleChange={(widgetId, visible) => updateItem(widgetId, { visible })}
          onSizeChange={(widgetId, size) => updateItem(widgetId, { size })}
        />
      ) : null}
    </PageContainer>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4" aria-label="Cargando dashboard">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="space-y-3 rounded-surface border bg-card p-3 shadow-card">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-7 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      ))}
    </div>
  );
}

function WidgetVisibilityPanel({
  catalog,
  layout,
  onToggle,
}: {
  catalog: DashboardWidgetDefinition[];
  layout: DashboardLayout;
  onToggle: (widgetId: string, visible: boolean) => void;
}) {
  const itemById = new Map(layout.items.map((item) => [item.widgetId, item]));

  return (
    <section className="rounded-surface border bg-card p-3 shadow-card">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Widgets disponibles</p>
          <p className="text-xs text-muted-foreground">
            Mostrar, ocultar, cambiar tamaño y reordenar.
          </p>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {catalog.map((widget) => {
          const item = itemById.get(widget.id);
          const visible = item?.visible ?? false;
          return (
            <div
              key={widget.id}
              className="flex items-center justify-between gap-3 rounded-control border px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{widget.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {widget.category}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {visible ? (
                  <Eye className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <EyeOff className="h-4 w-4 text-muted-foreground" />
                )}
                <Switch
                  checked={visible}
                  onCheckedChange={(checked) => onToggle(widget.id, checked)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function DashboardGrid({
  items,
  widgetById,
  editing,
  data,
  loading,
  error,
  onReorder,
  onVisibleChange,
  onSizeChange,
}: {
  items: DashboardLayoutItem[];
  widgetById: Map<string, DashboardWidgetDefinition>;
  editing: boolean;
  data: Record<string, { status: "ready"; data: unknown }>;
  loading: boolean;
  error: Error | null;
  onReorder: (activeId: string, overId: string) => void;
  onVisibleChange: (widgetId: string, visible: boolean) => void;
  onSizeChange: (widgetId: string, size: DashboardWidgetSize) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return;
    onReorder(String(event.active.id), String(event.over.id));
  }

  const grid = (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => {
        const widget = widgetById.get(item.widgetId);
        if (!widget) return null;
        return (
          <SortableDashboardWidget
            key={item.widgetId}
            item={item}
            widget={widget}
            editing={editing}
            widgetData={data[item.widgetId]?.data}
            loading={loading}
            error={error}
            onVisibleChange={(visible) => onVisibleChange(item.widgetId, visible)}
            onSizeChange={(size) => onSizeChange(item.widgetId, size)}
          />
        );
      })}
    </div>
  );

  if (!editing) return grid;

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map((item) => item.widgetId)} strategy={rectSortingStrategy}>
        {grid}
      </SortableContext>
    </DndContext>
  );
}

function SortableDashboardWidget({
  item,
  widget,
  editing,
  widgetData,
  loading,
  error,
  onVisibleChange,
  onSizeChange,
}: {
  item: DashboardLayoutItem;
  widget: DashboardWidgetDefinition;
  editing: boolean;
  widgetData: unknown;
  loading: boolean;
  error: Error | null;
  onVisibleChange: (visible: boolean) => void;
  onSizeChange: (size: DashboardWidgetSize) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.widgetId, disabled: !editing });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(widgetSizeClassName(item.size), editing && "touch-none")}
    >
      <DashboardWidgetFrame
        widget={widget}
        size={item.size}
        visible={item.visible}
        editing={editing}
        isDragging={isDragging}
        dragAttributes={attributes}
        dragListeners={listeners}
        onVisibleChange={onVisibleChange}
        onSizeChange={onSizeChange}
      >
        {editing && !item.visible ? (
          <div className="grid min-h-[120px] place-items-center rounded-md border border-dashed text-sm text-muted-foreground">
            Oculto en modo normal
          </div>
        ) : (
          <DashboardWidgetContent
            widget={widget}
            data={widgetData}
            loading={loading}
            error={error}
          />
        )}
      </DashboardWidgetFrame>
    </div>
  );
}

function normalizeLayout(layout: DashboardLayout): DashboardLayout {
  return {
    ...layout,
    items: layout.items.map((item, order) => ({ ...item, order })),
  };
}

function widgetSizeClassName(size: DashboardWidgetSize) {
  if (size === "S") return "md:col-span-1 xl:col-span-1";
  if (size === "L") return "md:col-span-2 xl:col-span-4";
  return "md:col-span-2 xl:col-span-2";
}
