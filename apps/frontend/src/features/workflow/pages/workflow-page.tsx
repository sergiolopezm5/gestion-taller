import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MoreVertical, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { getCustomersRequest } from "@/features/customers/api/customers-api";
import { getVehiclesRequest } from "@/features/vehicles/api/vehicles-api";
import {
  getWorkOrdersRequestWithSearch,
  updateWorkOrderStatusRequest,
} from "@/features/workOrders/api/work-orders-api";
import { CreateWorkOrderForm } from "@/features/workOrders/components/create-work-order-form";
import type {
  WorkOrderListItem,
  WorkOrderStatus,
} from "@/features/workOrders/model/types";
import { CardCustomizeDialog } from "@/features/workflow/components/card-customize-dialog";
import { WorkflowColumnsDialog } from "@/features/workflow/components/workflow-columns-dialog";
import { WorkflowListTable } from "@/features/workflow/components/workflow-list-table";
import {
  WorkflowViewSwitch,
  type WorkflowViewSwitchValue,
} from "@/features/workflow/components/workflow-view-switch";
import { WorkOrderWorkflowCard } from "@/features/workflow/components/work-order-workflow-card";
import {
  useCreateWorkflowColumn,
  useDeleteWorkflowColumn,
  useMoveWorkflowCard,
  useResetWorkflowCardPrefs,
  useUpdateWorkflowCardPrefs,
  useUpdateWorkflowCardTags,
  useUpdateWorkflowColumn,
  useUpdateWorkflowUiPrefs,
  useWorkflowBoard,
  useWorkflowCardPrefs,
  useWorkflowColumns,
} from "@/features/workflow/hooks/use-workflow-queries";
import {
  sanitizeWorkflowListVisibleColumns,
  type WorkflowListColumnKey,
} from "@/features/workflow/model/workflow-list-columns";
import type {
  WorkflowBoardResponse,
  WorkflowCard,
  WorkflowTagColorKey,
  WorkflowViewMode,
} from "@/features/workflow/model/types";
import { queryClient } from "@/shared/api/query-client";
import { queryKeys } from "@/shared/api/query-keys";
import { FormModal } from "@/shared/ui/form-modal";
import { KanbanBoard } from "@/shared/ui/kanban/kanban-board";
import { KanbanCard } from "@/shared/ui/kanban/kanban-card";
import { KanbanColumn } from "@/shared/ui/kanban/kanban-column";
import type { KanbanItemsByColumn } from "@/shared/ui/kanban/types";
import { PageContainer } from "@/shared/ui/page-container";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/states";
import { useAppAlert } from "@/shared/ui/use-app-alert";

function normalizeCardsByColumn(data: WorkflowBoardResponse | undefined) {
  if (!data) return {} as KanbanItemsByColumn<WorkflowCard>;

  const next: KanbanItemsByColumn<WorkflowCard> = {};
  for (const column of data.columns) {
    next[column.id] = [...(data.cardsByColumn[column.id] ?? [])];
  }
  return next;
}

function cloneItemsByColumn(items: KanbanItemsByColumn<WorkflowCard>) {
  return Object.fromEntries(
    Object.entries(items).map(([columnId, cards]) => [columnId, [...cards]]),
  );
}

function mapCard(
  items: KanbanItemsByColumn<WorkflowCard>,
  workOrderId: string,
  updater: (card: WorkflowCard) => WorkflowCard,
) {
  return Object.fromEntries(
    Object.entries(items).map(([columnId, cards]) => [
      columnId,
      cards.map((card) => (card.id === workOrderId ? updater(card) : card)),
    ]),
  ) as KanbanItemsByColumn<WorkflowCard>;
}

function arraysEqual(a: string[], b: string[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function mapBackendViewModeToUi(
  value: WorkflowViewMode | undefined,
): WorkflowViewSwitchValue {
  return value === "LIST" ? "list" : "columns";
}

function mapUiViewModeToBackend(
  value: WorkflowViewSwitchValue,
): WorkflowViewMode {
  return value === "list" ? "LIST" : "COLUMNS";
}

export function WorkflowPage() {
  const { user } = useAuth();
  const { confirm, prompt } = useAppAlert();
  const isAdmin = canWriteAdminFeatures(user?.role);
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [columnsDialogOpen, setColumnsDialogOpen] = useState(false);
  const [createWorkOrderOpen, setCreateWorkOrderOpen] = useState(false);
  const [createWorkOrderSubmitting, setCreateWorkOrderSubmitting] =
    useState(false);
  const [createWorkOrderError, setCreateWorkOrderError] = useState<string>();
  const [actionError, setActionError] = useState<string | null>(null);
  const [localCardsByColumn, setLocalCardsByColumn] = useState<
    KanbanItemsByColumn<WorkflowCard>
  >({});
  const [columnsActionError, setColumnsActionError] = useState<string | null>(
    null,
  );
  const [viewMode, setViewMode] = useState<WorkflowViewSwitchValue>(() =>
    typeof window !== "undefined" && window.innerWidth < 768
      ? "list"
      : "columns",
  );
  const [visibleListColumns, setVisibleListColumns] = useState<
    WorkflowListColumnKey[]
  >(sanitizeWorkflowListVisibleColumns(undefined));

  const columnsQuery = useWorkflowColumns();
  const boardQuery = useWorkflowBoard(deferredSearch);
  const prefsQuery = useWorkflowCardPrefs();
  const customersQuery = useQuery({
    queryKey: queryKeys.customers(),
    queryFn: () => getCustomersRequest(),
  });
  const vehiclesQuery = useQuery({
    queryKey: queryKeys.vehicles(),
    queryFn: () => getVehiclesRequest(),
  });
  const workflowListQuery = useQuery({
    queryKey: queryKeys.workOrders(undefined, deferredSearch || undefined),
    queryFn: () =>
      getWorkOrdersRequestWithSearch({ search: deferredSearch || undefined }),
    enabled: viewMode === "list",
    placeholderData: (previousData) => previousData,
  });

  const isCreateDisabled =
    customersQuery.isLoading ||
    vehiclesQuery.isLoading ||
    !customersQuery.data?.length ||
    !vehiclesQuery.data?.length;

  const moveMutation = useMoveWorkflowCard();
  const savePrefsMutation = useUpdateWorkflowCardPrefs();
  const resetPrefsMutation = useResetWorkflowCardPrefs();
  const updateWorkflowUiPrefsMutation = useUpdateWorkflowUiPrefs();
  const createColumnMutation = useCreateWorkflowColumn();
  const updateColumnMutation = useUpdateWorkflowColumn();
  const deleteColumnMutation = useDeleteWorkflowColumn();
  const updateTagsMutation = useUpdateWorkflowCardTags();
  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkOrderStatus }) =>
      updateWorkOrderStatusRequest(id, status),
    onSuccess: async (_data, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["work-orders"],
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: ["workflow-board"],
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workflowColumns,
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(vars.id),
        }),
      ]);
    },
  });

  useEffect(() => {
    if (!boardQuery.data) return;
    setLocalCardsByColumn(normalizeCardsByColumn(boardQuery.data));
  }, [boardQuery.data]);

  useEffect(() => {
    if (!prefsQuery.data) return;

    const nextViewMode = mapBackendViewModeToUi(
      prefsQuery.data.workflowViewMode,
    );
    setViewMode((current) =>
      current === nextViewMode ? current : nextViewMode,
    );

    const nextVisibleColumns = sanitizeWorkflowListVisibleColumns(
      prefsQuery.data.workflowListVisibleColumns,
    );
    setVisibleListColumns((current) =>
      arraysEqual(current, nextVisibleColumns) ? current : nextVisibleColumns,
    );
  }, [prefsQuery.data]);

  useEffect(() => {
    if (!prefsQuery.data) return;

    const serverVisibleColumns = sanitizeWorkflowListVisibleColumns(
      prefsQuery.data.workflowListVisibleColumns,
    );

    if (arraysEqual(serverVisibleColumns, visibleListColumns)) return;

    const timeoutId = window.setTimeout(() => {
      void updateWorkflowUiPrefsMutation
        .mutateAsync({
          workflowListVisibleColumns: visibleListColumns,
        })
        .catch((err) => {
          setActionError(
            err instanceof Error
              ? err.message
              : "No se pudo guardar la configuración de columnas de la lista",
          );
        });
    }, 400);

    return () => window.clearTimeout(timeoutId);
  }, [prefsQuery.data, updateWorkflowUiPrefsMutation, visibleListColumns]);

  const columns = boardQuery.data?.columns ?? columnsQuery.data ?? [];
  const columnsForDialog = columnsQuery.data ?? boardQuery.data?.columns ?? [];
  const cardsByColumn = useMemo(() => {
    if (Object.keys(localCardsByColumn).length === 0 && boardQuery.data) {
      return normalizeCardsByColumn(boardQuery.data);
    }

    const normalized = { ...localCardsByColumn };
    for (const column of columns) {
      normalized[column.id] = normalized[column.id] ?? [];
    }
    return normalized;
  }, [boardQuery.data, columns, localCardsByColumn]);

  const previewCard = useMemo(
    () => Object.values(cardsByColumn).flat()[0] ?? null,
    [cardsByColumn],
  );

  const workflowListItems = workflowListQuery.data ?? [];

  const loading =
    (!boardQuery.data && boardQuery.isLoading) ||
    prefsQuery.isLoading ||
    columnsQuery.isLoading;
  const error = boardQuery.error || prefsQuery.error || columnsQuery.error;

  async function handleViewModeChange(nextViewMode: WorkflowViewSwitchValue) {
    if (viewMode === nextViewMode) return;

    const previous = viewMode;
    setViewMode(nextViewMode);
    setActionError(null);

    try {
      await updateWorkflowUiPrefsMutation.mutateAsync({
        workflowViewMode: mapUiViewModeToBackend(nextViewMode),
      });
    } catch (err) {
      setViewMode(previous);
      setActionError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar la vista seleccionada",
      );
    }
  }

  async function handleSavePrefs(payload: {
    mode: "STANDARD" | "CONDENSED";
    visibleFields: string[];
    fieldOrder: string[];
  }) {
    setActionError(null);
    try {
      await savePrefsMutation.mutateAsync(payload);
      setCustomizeOpen(false);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "No se pudieron guardar las preferencias",
      );
    }
  }

  async function handleResetPrefs() {
    setActionError(null);
    try {
      await resetPrefsMutation.mutateAsync();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "No se pudieron resetear las preferencias",
      );
    }
  }

  async function handleCreateColumn(payload: { name: string }) {
    setColumnsActionError(null);
    try {
      await createColumnMutation.mutateAsync(payload);
    } catch (err) {
      setColumnsActionError(
        err instanceof Error ? err.message : "No se pudo crear la columna",
      );
    }
  }

  async function handleRenameColumn(
    columnId: string,
    payload: { name: string },
  ) {
    setColumnsActionError(null);
    try {
      await updateColumnMutation.mutateAsync({ id: columnId, payload });
    } catch (err) {
      setColumnsActionError(
        err instanceof Error ? err.message : "No se pudo renombrar la columna",
      );
    }
  }

  async function handleDeleteColumn(columnId: string) {
    setColumnsActionError(null);
    try {
      await deleteColumnMutation.mutateAsync(columnId);
    } catch (err) {
      setColumnsActionError(
        err instanceof Error ? err.message : "No se pudo eliminar la columna",
      );
    }
  }

  async function handleAddTag(
    card: WorkflowCard,
    payload: { tag: string; colorKey: WorkflowTagColorKey },
  ) {
    const tag = payload.tag.trim();
    if (!tag) return;
    const colorKey = payload.colorKey;

    setActionError(null);
    const previousLocal = cloneItemsByColumn(cardsByColumn);
    const nextLocal = mapCard(previousLocal, card.id, (currentCard) => {
      const nextTags = currentCard.tags.includes(tag)
        ? currentCard.tags
        : [...currentCard.tags, tag];
      const nextTagColors = {
        ...(currentCard.tagColors ?? {}),
        [tag]: colorKey,
      };
      return { ...currentCard, tags: nextTags, tagColors: nextTagColors };
    });

    setLocalCardsByColumn(nextLocal);
    queryClient.setQueryData(
      queryKeys.workflowBoard(deferredSearch),
      (prev: WorkflowBoardResponse | undefined) => {
        if (!prev) return prev;
        return { ...prev, cardsByColumn: cloneItemsByColumn(nextLocal) };
      },
    );

    try {
      const response = await updateTagsMutation.mutateAsync({
        workOrderId: card.id,
        payload: { action: "ADD", tag, colorKey },
      });

      const confirmed = mapCard(nextLocal, card.id, (currentCard) => ({
        ...currentCard,
        tags: response.tags,
        tagColors: (response.tagColors ??
          currentCard.tagColors ??
          {}) as Record<string, WorkflowTagColorKey>,
      }));
      setLocalCardsByColumn(confirmed);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return { ...prev, cardsByColumn: cloneItemsByColumn(confirmed) };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(card.id),
        }),
        queryClient.invalidateQueries({
          queryKey: ["workflow-board"],
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: ["work-orders"],
          refetchType: "all",
        }),
      ]);
    } catch (err) {
      setLocalCardsByColumn(previousLocal);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return { ...prev, cardsByColumn: cloneItemsByColumn(previousLocal) };
        },
      );
      throw err instanceof Error ? err : new Error("No se pudo añadir el tag");
    }
  }

  async function handleRemoveTag(card: WorkflowCard, tagValue: string) {
    const tag = tagValue.trim();
    if (!tag) return;

    setActionError(null);
    const previousLocal = cloneItemsByColumn(cardsByColumn);
    const nextLocal = mapCard(previousLocal, card.id, (currentCard) => {
      const nextTags = currentCard.tags.filter(
        (currentTag) => currentTag !== tag,
      );
      const nextTagColors = { ...(currentCard.tagColors ?? {}) };
      delete nextTagColors[tag];
      return { ...currentCard, tags: nextTags, tagColors: nextTagColors };
    });

    setLocalCardsByColumn(nextLocal);
    queryClient.setQueryData(
      queryKeys.workflowBoard(deferredSearch),
      (prev: WorkflowBoardResponse | undefined) => {
        if (!prev) return prev;
        return { ...prev, cardsByColumn: cloneItemsByColumn(nextLocal) };
      },
    );

    try {
      const response = await updateTagsMutation.mutateAsync({
        workOrderId: card.id,
        payload: { action: "REMOVE", tag },
      });

      const confirmed = mapCard(nextLocal, card.id, (currentCard) => ({
        ...currentCard,
        tags: response.tags,
        tagColors: (response.tagColors ??
          currentCard.tagColors ??
          {}) as Record<string, WorkflowTagColorKey>,
      }));
      setLocalCardsByColumn(confirmed);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return { ...prev, cardsByColumn: cloneItemsByColumn(confirmed) };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(card.id),
        }),
        queryClient.invalidateQueries({
          queryKey: ["workflow-board"],
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: ["work-orders"],
          refetchType: "all",
        }),
      ]);
    } catch (err) {
      setLocalCardsByColumn(previousLocal);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return { ...prev, cardsByColumn: cloneItemsByColumn(previousLocal) };
        },
      );
      throw err instanceof Error
        ? err
        : new Error("No se pudo eliminar el tag");
    }
  }

  function patchWorkflowListCache(
    searchKey: string | undefined,
    workOrderId: string,
    updater: (item: WorkOrderListItem) => WorkOrderListItem,
  ) {
    queryClient.setQueryData(
      queryKeys.workOrders(undefined, searchKey),
      (prev: WorkOrderListItem[] | undefined) =>
        prev?.map((item) => (item.id === workOrderId ? updater(item) : item)) ??
        prev,
    );
  }

  async function handleAddTagFromList(
    item: WorkOrderListItem,
    payload: { tag: string; colorKey: WorkflowTagColorKey },
  ) {
    const tag = payload.tag.trim();
    if (!tag) return;

    setActionError(null);

    const listQueryKeySearch = deferredSearch || undefined;
    const previousList = queryClient.getQueryData<WorkOrderListItem[]>(
      queryKeys.workOrders(undefined, listQueryKeySearch),
    );
    const previousBoardLocal = cloneItemsByColumn(cardsByColumn);

    patchWorkflowListCache(listQueryKeySearch, item.id, (current) => {
      const nextTags = current.tags.includes(tag)
        ? current.tags
        : [...current.tags, tag];
      return {
        ...current,
        tags: nextTags,
        tagColors: { ...(current.tagColors ?? {}), [tag]: payload.colorKey },
      };
    });

    const nextBoardLocal = mapCard(
      previousBoardLocal,
      item.id,
      (currentCard) => {
        const nextTags = currentCard.tags.includes(tag)
          ? currentCard.tags
          : [...currentCard.tags, tag];
        return {
          ...currentCard,
          tags: nextTags,
          tagColors: {
            ...(currentCard.tagColors ?? {}),
            [tag]: payload.colorKey,
          },
        };
      },
    );
    setLocalCardsByColumn(nextBoardLocal);
    queryClient.setQueryData(
      queryKeys.workflowBoard(deferredSearch),
      (prev: WorkflowBoardResponse | undefined) => {
        if (!prev) return prev;
        return { ...prev, cardsByColumn: cloneItemsByColumn(nextBoardLocal) };
      },
    );

    try {
      const response = await updateTagsMutation.mutateAsync({
        workOrderId: item.id,
        payload: { action: "ADD", tag, colorKey: payload.colorKey },
      });

      patchWorkflowListCache(listQueryKeySearch, item.id, (current) => ({
        ...current,
        tags: response.tags,
        tagColors: response.tagColors as WorkOrderListItem["tagColors"],
      }));

      const confirmedBoard = mapCard(
        nextBoardLocal,
        item.id,
        (currentCard) => ({
          ...currentCard,
          tags: response.tags,
          tagColors: (response.tagColors ??
            currentCard.tagColors ??
            {}) as Record<string, WorkflowTagColorKey>,
        }),
      );
      setLocalCardsByColumn(confirmedBoard);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return { ...prev, cardsByColumn: cloneItemsByColumn(confirmedBoard) };
        },
      );

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(item.id),
        }),
        queryClient.invalidateQueries({
          queryKey: ["work-orders"],
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: ["workflow-board"],
          refetchType: "all",
        }),
      ]);
    } catch (err) {
      if (previousList) {
        queryClient.setQueryData(
          queryKeys.workOrders(undefined, listQueryKeySearch),
          previousList,
        );
      }
      setLocalCardsByColumn(previousBoardLocal);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return {
            ...prev,
            cardsByColumn: cloneItemsByColumn(previousBoardLocal),
          };
        },
      );
      throw err instanceof Error ? err : new Error("No se pudo añadir el tag");
    }
  }

  async function handleRemoveTagFromList(
    item: WorkOrderListItem,
    tagValue: string,
  ) {
    const tag = tagValue.trim();
    if (!tag) return;

    setActionError(null);

    const listQueryKeySearch = deferredSearch || undefined;
    const previousList = queryClient.getQueryData<WorkOrderListItem[]>(
      queryKeys.workOrders(undefined, listQueryKeySearch),
    );
    const previousBoardLocal = cloneItemsByColumn(cardsByColumn);

    patchWorkflowListCache(listQueryKeySearch, item.id, (current) => {
      const nextTagColors = { ...(current.tagColors ?? {}) };
      delete nextTagColors[tag];
      return {
        ...current,
        tags: current.tags.filter((currentTag) => currentTag !== tag),
        tagColors: nextTagColors,
      };
    });

    const nextBoardLocal = mapCard(
      previousBoardLocal,
      item.id,
      (currentCard) => {
        const nextTagColors = { ...(currentCard.tagColors ?? {}) };
        delete nextTagColors[tag];
        return {
          ...currentCard,
          tags: currentCard.tags.filter((currentTag) => currentTag !== tag),
          tagColors: nextTagColors,
        };
      },
    );
    setLocalCardsByColumn(nextBoardLocal);
    queryClient.setQueryData(
      queryKeys.workflowBoard(deferredSearch),
      (prev: WorkflowBoardResponse | undefined) => {
        if (!prev) return prev;
        return { ...prev, cardsByColumn: cloneItemsByColumn(nextBoardLocal) };
      },
    );

    try {
      const response = await updateTagsMutation.mutateAsync({
        workOrderId: item.id,
        payload: { action: "REMOVE", tag },
      });

      patchWorkflowListCache(listQueryKeySearch, item.id, (current) => ({
        ...current,
        tags: response.tags,
        tagColors: response.tagColors as WorkOrderListItem["tagColors"],
      }));

      const confirmedBoard = mapCard(
        nextBoardLocal,
        item.id,
        (currentCard) => ({
          ...currentCard,
          tags: response.tags,
          tagColors: (response.tagColors ??
            currentCard.tagColors ??
            {}) as Record<string, WorkflowTagColorKey>,
        }),
      );
      setLocalCardsByColumn(confirmedBoard);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return { ...prev, cardsByColumn: cloneItemsByColumn(confirmedBoard) };
        },
      );

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(item.id),
        }),
        queryClient.invalidateQueries({
          queryKey: ["work-orders"],
          refetchType: "all",
        }),
        queryClient.invalidateQueries({
          queryKey: ["workflow-board"],
          refetchType: "all",
        }),
      ]);
    } catch (err) {
      if (previousList) {
        queryClient.setQueryData(
          queryKeys.workOrders(undefined, listQueryKeySearch),
          previousList,
        );
      }
      setLocalCardsByColumn(previousBoardLocal);
      queryClient.setQueryData(
        queryKeys.workflowBoard(deferredSearch),
        (prev: WorkflowBoardResponse | undefined) => {
          if (!prev) return prev;
          return {
            ...prev,
            cardsByColumn: cloneItemsByColumn(previousBoardLocal),
          };
        },
      );
      throw err instanceof Error
        ? err
        : new Error("No se pudo eliminar el tag");
    }
  }

  if (loading) {
    return (
      <PageContainer>
        <LoadingState label="Cargando workflow..." />
      </PageContainer>
    );
  }

  if (error) {
    return (
      <PageContainer>
        <ErrorState message={error.message} />
      </PageContainer>
    );
  }

  return (
    <PageContainer className="space-y-4">
      <header className="rounded-xl border bg-card p-3 md:p-4">
        <div className="space-y-3 md:space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-3xl">
              Workflow
            </h1>
            <div className="flex items-center gap-2 md:hidden">
              {viewMode === "columns" ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" type="button" className="h-9 w-9">
                      <SlidersHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setCustomizeOpen(true)}>
                      Modificar tarjetas
                    </DropdownMenuItem>
                    {isAdmin ? (
                      <DropdownMenuItem
                        onClick={() => setColumnsDialogOpen(true)}
                      >
                        Modificar columnas
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <Button
                type="button"
                size="icon"
                className="h-9 w-9"
                onClick={() => setCreateWorkOrderOpen(true)}
                disabled={isCreateDisabled}
                title={isCreateDisabled ? "Necesitas al menos un cliente y un vehículo" : undefined}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <WorkflowViewSwitch
              value={viewMode}
              onValueChange={handleViewModeChange}
            />

            <div className="relative min-w-0 flex-1 lg:min-w-[240px] lg:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-9"
                placeholder="Buscar órdenes..."
              />
            </div>

            <div className="hidden items-center gap-2 md:flex">
              {viewMode === "columns" ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" type="button" className="gap-2">
                      <SlidersHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setCustomizeOpen(true)}>
                      Modificar tarjetas
                    </DropdownMenuItem>
                    {isAdmin ? (
                      <DropdownMenuItem
                        onClick={() => setColumnsDialogOpen(true)}
                      >
                        Modificar columnas
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}

              <Button
                type="button"
                onClick={() => setCreateWorkOrderOpen(true)}
                disabled={isCreateDisabled}
                title={isCreateDisabled ? "Necesitas al menos un cliente y un vehículo" : undefined}
              >
                <Plus className="mr-2 h-4 w-4" />
                Nueva OT
              </Button>
            </div>
          </div>
        </div>

        {actionError ? (
          <div className="mt-3">
            <ErrorState message={actionError} />
          </div>
        ) : null}
      </header>

      {viewMode === "columns" ? (
        columns.length === 0 ? (
          <EmptyState
            title="No hay columnas workflow"
            subtitle="Crea columnas desde backend o verifica la migración/seed."
          />
        ) : (
          <div className="h-[calc(100vh-260px)] min-h-[460px] rounded-xl border bg-gradient-to-b from-slate-50 to-white p-3">
            <KanbanBoard
              columns={columns}
              itemsByColumn={cardsByColumn}
              getItemId={(item) => item.id}
              disabled={!isAdmin}
              onItemsByColumnChange={(next) => {
                setLocalCardsByColumn(cloneItemsByColumn(next));
              }}
              onCommit={async (meta) => {
                setActionError(null);

                if (meta.sameColumn) {
                  return;
                }

                queryClient.setQueryData(
                  queryKeys.workflowBoard(deferredSearch),
                  (prev: WorkflowBoardResponse | undefined) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      cardsByColumn: cloneItemsByColumn(meta.nextItems),
                    };
                  },
                );

                try {
                  await moveMutation.mutateAsync({
                    workOrderId: meta.itemId,
                    toColumnId: meta.toColumnId,
                    fromColumnId: meta.fromColumnId,
                  });
                } catch (err) {
                  setLocalCardsByColumn(cloneItemsByColumn(meta.previousItems));
                  queryClient.setQueryData(
                    queryKeys.workflowBoard(deferredSearch),
                    (prev: WorkflowBoardResponse | undefined) => {
                      if (!prev) return prev;
                      return {
                        ...prev,
                        cardsByColumn: cloneItemsByColumn(meta.previousItems),
                      };
                    },
                  );
                  setActionError(
                    err instanceof Error
                      ? err.message
                      : "No se pudo mover la orden",
                  );
                }
              }}
              renderOverlayCard={(item) => (
                <WorkOrderWorkflowCard
                  card={item}
                  prefs={prefsQuery.data}
                  isOverlay
                />
              )}
              renderColumn={({ column, items }) => (
                <KanbanColumn
                  key={column.id}
                  id={column.id}
                  itemIds={items.map((item) => item.id)}
                  header={
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {column.name}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {items.length}
                        </span>
                        {isAdmin ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7"
                              >
                                <MoreVertical className="h-4 w-4" />
                                <span className="sr-only">
                                  Acciones de columna
                                </span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={async () => {
                                  const nextName = await prompt({
                                    tone: "info",
                                    title: "Renombrar columna",
                                    input: {
                                      placeholder: "Nuevo nombre",
                                      defaultValue: column.name,
                                      required: true,
                                      validate: (value) => {
                                        if (!value.trim())
                                          return "El nombre no puede estar vacío.";
                                        if (value.trim() === column.name)
                                          return "Introduce un nombre distinto.";
                                        return null;
                                      },
                                    },
                                    confirmAction: { label: "Guardar" },
                                  });
                                  if (!nextName || nextName === column.name)
                                    return;
                                  void handleRenameColumn(column.id, {
                                    name: nextName,
                                  });
                                }}
                              >
                                Renombrar
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={items.length > 0}
                                className="text-destructive focus:text-destructive"
                                onClick={async () => {
                                  if (items.length > 0) return;
                                  const shouldDelete = await confirm({
                                    tone: "danger",
                                    title: "Eliminar columna",
                                    description: `¿Eliminar la columna "${column.name}"?`,
                                    confirmAction: {
                                      label: "Eliminar",
                                      variant: "destructive",
                                    },
                                  });
                                  if (!shouldDelete) return;
                                  void handleDeleteColumn(column.id);
                                }}
                              >
                                Eliminar
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>
                    </div>
                  }
                >
                  {items.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                      {isAdmin ? "Suelta una OT aquí" : "Sin órdenes"}
                    </div>
                  ) : (
                    items.map((card) => (
                      <KanbanCard
                        key={card.id}
                        id={card.id}
                        columnId={column.id}
                        disabled={!isAdmin}
                        onClick={() => navigate(`/work-orders/${card.id}`)}
                        className="cursor-pointer"
                      >
                        <WorkOrderWorkflowCard
                          card={card}
                          prefs={prefsQuery.data}
                          canEditTags
                          onAddTag={handleAddTag}
                          onRemoveTag={handleRemoveTag}
                        />
                      </KanbanCard>
                    ))
                  )}
                </KanbanColumn>
              )}
            />
          </div>
        )
      ) : workflowListQuery.isLoading ? (
        <LoadingState label="Cargando lista de órdenes..." />
      ) : workflowListQuery.error ? (
        <ErrorState message={workflowListQuery.error.message} />
      ) : (
        <div className="rounded-xl border bg-gradient-to-b from-slate-50 to-white p-3">
          <WorkflowListTable
            items={workflowListItems}
            visibleColumns={visibleListColumns}
            onVisibleColumnsChange={(next) => {
              setActionError(null);
              setVisibleListColumns(next);
            }}
            onRowClick={(workOrderId) =>
              navigate(`/work-orders/${workOrderId}`)
            }
            onStatusChange={(id, status) =>
              statusMutation.mutate({ id, status })
            }
            onAddTag={handleAddTagFromList}
            onRemoveTag={handleRemoveTagFromList}
            changingStatusId={statusMutation.variables?.id}
          />
        </div>
      )}

      <CardCustomizeDialog
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        prefs={prefsQuery.data}
        previewCard={previewCard}
        onSave={handleSavePrefs}
        onReset={handleResetPrefs}
        isSaving={savePrefsMutation.isPending}
        isResetting={resetPrefsMutation.isPending}
      />

      <WorkflowColumnsDialog
        open={columnsDialogOpen}
        onOpenChange={(open) => {
          setColumnsDialogOpen(open);
          if (!open) setColumnsActionError(null);
        }}
        columns={columnsForDialog}
        onCreateColumn={handleCreateColumn}
        onRenameColumn={handleRenameColumn}
        onDeleteColumn={handleDeleteColumn}
        isCreating={createColumnMutation.isPending}
        renamingColumnId={
          updateColumnMutation.isPending
            ? (updateColumnMutation.variables?.id ?? null)
            : null
        }
        deletingColumnId={
          deleteColumnMutation.isPending
            ? (deleteColumnMutation.variables ?? null)
            : null
        }
        errorMessage={columnsActionError}
      />

      {customersQuery.data && vehiclesQuery.data ? (
        <FormModal
          open={createWorkOrderOpen}
          onOpenChange={(open) => {
            setCreateWorkOrderOpen(open);
            if (!open) {
              setCreateWorkOrderError(undefined);
              setCreateWorkOrderSubmitting(false);
            }
          }}
          title="Nueva orden de trabajo"
          description="Crear una OT desde el workflow sin salir de esta vista."
          formId="workflow-create-work-order-form"
          submitLabel="Crear OT"
          isSubmitting={createWorkOrderSubmitting}
          submitDisabled={
            !customersQuery.data.length || !vehiclesQuery.data.length
          }
          errorMessage={createWorkOrderError}
          maxWidthClassName="max-w-3xl"
        >
          <CreateWorkOrderForm
            customers={customersQuery.data}
            vehicles={vehiclesQuery.data}
            formId="workflow-create-work-order-form"
            hideSubmitButton
            onSuccess={async () => {
              await Promise.all([
                queryClient.invalidateQueries({
                  queryKey: ["workflow-board"],
                  refetchType: "all",
                }),
                queryClient.invalidateQueries({
                  queryKey: queryKeys.workflowColumns,
                  refetchType: "all",
                }),
                queryClient.invalidateQueries({
                  queryKey: ["work-orders"],
                  refetchType: "all",
                }),
              ]);
              setCreateWorkOrderOpen(false);
              setCreateWorkOrderError(undefined);
            }}
            onSubmittingChange={setCreateWorkOrderSubmitting}
            onErrorMessageChange={setCreateWorkOrderError}
          />
        </FormModal>
      ) : null}
    </PageContainer>
  );
}
