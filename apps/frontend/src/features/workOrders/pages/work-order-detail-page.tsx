import type { CSSProperties } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getWorkOrderCustomerName,
  getWorkOrderVehiclePlate,
} from "@/features/workOrders/lib/work-order-display";
import { getWorkOrderPartsRequest } from "@/features/workOrderParts/api/work-order-parts-api";
import { MaterialsTab } from "@/features/workOrderParts/components/materials-tab";
import type { WorkOrderPart } from "@/features/workOrderParts/model/types";
import { getWorkOrderInspectionsRequest } from "@/features/workOrderInspections/api/work-order-inspections-api";
import { InspectionsTab } from "@/features/workOrderInspections/components/inspections-tab";
import { getWorkOrderLaborsRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { LaborsTab } from "@/features/workOrderServices/components/labors-tab";
import { getWorkOrderServicesRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { LaborEditorDialog } from "@/features/workOrderServices/components/labor-editor-dialog";
import { ServiceEditorDialog } from "@/features/workOrderServices/components/service-editor-dialog";
import { ServicesTab } from "@/features/workOrderServices/components/services-tab";
import type {
  WorkOrderService,
  WorkOrderServiceLabor,
} from "@/features/workOrderServices/model/types";
import { PartEditorDialog } from "@/features/workOrderParts/components/part-editor-dialog";
import { useAuth } from "@/features/auth/model/auth-store";
import { canCreatePurchaseRequest } from "@/features/auth/lib/permissions";
import { WorkOrderDetailHeader } from "@/features/workOrders/components/work-order-detail-header";
import { WorkOrderReadOnlyContext } from "@/features/workOrders/model/work-order-read-only-context";
import { InvoiceWorkOrderDialog } from "@/features/workOrders/components/invoice-work-order-dialog";
import { WorkOrderConsentSection } from "@/features/workOrders/components/work-order-consent-section";
import { WorkOrderProcurementTab } from "@/features/workOrders/components/work-order-procurement-tab";
import { WorkOrderSidePanel } from "@/features/workOrders/components/work-order-side-panel";
import { WorkOrderSummaryCards } from "@/features/workOrders/components/work-order-summary-cards";
import { WorkOrderTagsBar } from "@/features/workOrders/components/work-order-tags-bar";
import { PurchaseRequestEditorDialog } from "@/features/purchaseRequests/components/purchase-request-editor-dialog";
import type { WorkOrderDetailTab } from "@/features/workOrders/model/work-order-detail-ui";
import { WorkOrderHistoryTab } from "@/features/workOrders/components/work-order-history-tab";
import { WorkOrderPlanningTab } from "@/features/workOrders/components/work-order-planning-tab";
import { deleteWorkOrderRequest, getWorkOrderDetailRequest } from "@/features/workOrders/api/work-orders-api";
import { queryKeys } from "@/shared/api/query-keys";
import { WorkOrderTimeEntriesTab } from "@/features/timeEntries/components/work-order-time-entries-tab";
import { getTimeEntriesRequest } from "@/features/timeEntries/api/time-entries-api";
import { getInventorySettingsRequest } from "@/features/inventory/api/inventory-api";
import { PageContainer } from "@/shared/ui/page-container";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useNavigate, useParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/shared/hooks/use-media-query";
import { useAppAlert } from "@/shared/ui/use-app-alert";

const RIGHT_PANEL_WIDTH_KEY = "gt:work-order-detail:right-panel-width";
const RIGHT_PANEL_WIDTH_DEFAULT = 380;
const RIGHT_PANEL_WIDTH_MIN = 320;
const RIGHT_PANEL_WIDTH_MAX = 520;

// Auto-collapse hysteresis: collapse past HEADER_COLLAPSE_AT, expand under
// HEADER_EXPAND_AT. The band in between never transitions, so small scroll
// jitter around the threshold cannot oscillate the header.
const HEADER_COLLAPSE_AT = 96;
const HEADER_EXPAND_AT = 8;
// Collapsing shrinks scrollHeight by the header body height; only collapse
// when the remaining scroll range keeps scrollTop well above the expand
// threshold, otherwise the browser would clamp scrollTop and re-expand (loop).
const HEADER_COLLAPSE_CAPACITY_BUFFER = 48;

function clampPanelWidth(value: number) {
  return Math.min(
    RIGHT_PANEL_WIDTH_MAX,
    Math.max(RIGHT_PANEL_WIDTH_MIN, Math.round(value)),
  );
}

type EditorDialogState =
  | { kind: "service"; service: WorkOrderService | null }
  | {
      kind: "labor";
      labor: WorkOrderServiceLabor | null;
      presetServiceId?: string | null;
    }
  | {
      kind: "part";
      part: WorkOrderPart | null;
      presetServiceId?: string | null;
      presetLaborId?: string | null;
    };

function Counter({ value }: { value: number }) {
  if (value <= 0) return null;

  return (
    <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-muted px-1 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground group-data-[state=active]:bg-primary/10 group-data-[state=active]:text-primary">
      {value}
    </span>
  );
}

export function WorkOrderDetailPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { alert, confirm } = useAppAlert();
  const canCreatePurchaseRequestForUser = canCreatePurchaseRequest(user?.role);
  const params = useParams<{ id: string }>();
  const workOrderId = params.id ?? "";
  const [activeTab, setActiveTab] = useState<WorkOrderDetailTab>("services");
  const [editorDialog, setEditorDialog] = useState<EditorDialogState | null>(
    null,
  );
  const [isPurchaseRequestDialogOpen, setIsPurchaseRequestDialogOpen] =
    useState(false);
  const [isInvoiceDialogOpen, setIsInvoiceDialogOpen] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const isDesktopSplit = useMediaQuery("(min-width: 1280px)");
  const [autoHeaderCollapsed, setAutoHeaderCollapsed] = useState(false);
  const [manualHeaderCollapseOverride, setManualHeaderCollapseOverride] =
    useState<"collapsed" | "expanded" | null>(null);
  const [collapsibleHeaderBodyHeight, setCollapsibleHeaderBodyHeight] =
    useState(0);
  const [rightPanelWidth, setRightPanelWidth] = useState(() => {
    if (typeof window === "undefined") return RIGHT_PANEL_WIDTH_DEFAULT;
    const raw = window.localStorage.getItem(RIGHT_PANEL_WIDTH_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed)
      ? clampPanelWidth(parsed)
      : RIGHT_PANEL_WIDTH_DEFAULT;
  });
  const [isResizingRightPanel, setIsResizingRightPanel] = useState(false);
  const leftPaneScrollRef = useRef<HTMLDivElement | null>(null);
  const collapsibleHeaderBodyRef = useRef<HTMLDivElement | null>(null);
  const resizeIdleTimerRef = useRef<number | null>(null);

  const workOrderQuery = useQuery({
    queryKey: queryKeys.workOrderDetail(workOrderId),
    queryFn: () => getWorkOrderDetailRequest(workOrderId),
    enabled: Boolean(workOrderId),
  });

  const servicesQuery = useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId),
    queryFn: () => getWorkOrderServicesRequest(workOrderId),
    enabled: Boolean(workOrderId),
  });

  const partsQuery = useQuery({
    queryKey: queryKeys.workOrderParts(workOrderId),
    queryFn: () => getWorkOrderPartsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  });

  const inspectionsQuery = useQuery({
    queryKey: queryKeys.workOrderInspections(workOrderId),
    queryFn: () => getWorkOrderInspectionsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  });

  const laborsQuery = useQuery({
    queryKey: queryKeys.workOrderLabors(workOrderId),
    queryFn: () => getWorkOrderLaborsRequest(workOrderId),
    enabled: Boolean(workOrderId),
  });

  const timeEntriesQuery = useQuery({
    queryKey: queryKeys.workOrderTimeEntries(workOrderId),
    queryFn: () => getTimeEntriesRequest({ workOrderId }),
    enabled: Boolean(workOrderId),
  });

  const inventorySettingsQuery = useQuery({
    queryKey: queryKeys.inventorySettings,
    queryFn: getInventorySettingsRequest,
  });

  const deleteWorkOrderMutation = useMutation({
    mutationFn: () => deleteWorkOrderRequest(workOrderId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["workflow-board"] }),
        queryClient.invalidateQueries({ queryKey: ["documents-work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["appointments"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory"] }),
      ]);
      navigate("/workflow", { replace: true });
    },
  });

  const services = servicesQuery.data ?? [];
  const parts = partsQuery.data ?? [];
  const inspections = inspectionsQuery.data ?? [];
  const labors = laborsQuery.data ?? [];
  const timeEntries = timeEntriesQuery.data ?? [];
  const defaultTaxPercent = inventorySettingsQuery.data?.defaultTaxPercent ?? 0;
  const isAutoCollapseMode = manualHeaderCollapseOverride === null;
  const isHeaderCollapsed = isDesktopSplit
    ? manualHeaderCollapseOverride
      ? manualHeaderCollapseOverride === "collapsed"
      : autoHeaderCollapsed
    : false;

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      RIGHT_PANEL_WIDTH_KEY,
      String(clampPanelWidth(rightPanelWidth)),
    );
  }, [rightPanelWidth]);

  useEffect(() => {
    if (!workOrderQuery.data?.id) return;
    const node = leftPaneScrollRef.current;
    if (!node) return;
    node.scrollTop = 0;
    // Every work order opens with the header expanded and in auto mode.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAutoHeaderCollapsed(false);
    setManualHeaderCollapseOverride(null);
  }, [workOrderQuery.data?.id]);

  useEffect(() => {
    const node = leftPaneScrollRef.current;
    if (!node) return;
    node.scrollTop = 0;
    // Switching tabs always lands at the top with the header expanded, so
    // per-tab content height differences cannot toggle the header.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAutoHeaderCollapsed(false);
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (resizeIdleTimerRef.current !== null) {
        window.clearTimeout(resizeIdleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isDesktopSplit) return;
    // Manual override suspends auto mode entirely.
    if (manualHeaderCollapseOverride !== null) return;

    const root = leftPaneScrollRef.current;
    if (!root) return;

    let frame: number | null = null;

    const evaluate = () => {
      const scrollTop = root.scrollTop;

      if (autoHeaderCollapsed) {
        if (scrollTop < HEADER_EXPAND_AT) setAutoHeaderCollapsed(false);
        return;
      }

      if (scrollTop <= HEADER_COLLAPSE_AT) return;
      const collapsedMaxScroll =
        root.scrollHeight - root.clientHeight - collapsibleHeaderBodyHeight;
      if (collapsedMaxScroll < HEADER_COLLAPSE_AT + HEADER_COLLAPSE_CAPACITY_BUFFER) {
        return;
      }
      setAutoHeaderCollapsed(true);
    };

    const scheduleEvaluate = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        evaluate();
      });
    };

    evaluate();
    root.addEventListener("scroll", scheduleEvaluate, { passive: true });

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      // Content growing/shrinking while idle (rows added, tab data loading)
      // can change whether collapsing is allowed; re-evaluate on any resize.
      resizeObserver = new ResizeObserver(scheduleEvaluate);
      resizeObserver.observe(root);
      for (const child of Array.from(root.children)) {
        resizeObserver.observe(child);
      }
    }

    return () => {
      root.removeEventListener("scroll", scheduleEvaluate);
      resizeObserver?.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [
    isDesktopSplit,
    manualHeaderCollapseOverride,
    autoHeaderCollapsed,
    collapsibleHeaderBodyHeight,
  ]);

  useLayoutEffect(() => {
    const node = collapsibleHeaderBodyRef.current;
    if (!node) return;

    const update = () => setCollapsibleHeaderBodyHeight(node.scrollHeight);
    update();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [
    activeTab,
    services.length,
    parts.length,
    labors.length,
    workOrderQuery.data?.id,
    workOrderQuery.data?.tags?.length,
  ]);

  if (!workOrderId) {
    return (
      <PageContainer>
        <ErrorState message="Falta el id de la orden de trabajo en la URL." />
      </PageContainer>
    );
  }

  const error = workOrderQuery.error;
  if (workOrderQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Cargando orden de trabajo..." />
      </PageContainer>
    );
  }
  if (error || !workOrderQuery.data) {
    return (
      <PageContainer>
        <ErrorState
          message={error?.message ?? "No se pudo cargar la orden de trabajo."}
        />
      </PageContainer>
    );
  }

  const order = workOrderQuery.data;
  const isInvoiced = Boolean(order.invoicedAt);

  const openEditor = (state: EditorDialogState) => {
    if (isInvoiced) return;
    setEditorDialog(state);
  };

  const splitLayoutStyle = {
    ["--wo-panel-width" as string]: `${clampPanelWidth(rightPanelWidth)}px`,
  } as CSSProperties;

  const handleToggleHeaderCollapse = () => {
    setManualHeaderCollapseOverride((prev) => {
      if (prev === "collapsed") return "expanded";
      if (prev === "expanded") return "collapsed";
      return isHeaderCollapsed ? "expanded" : "collapsed";
    });
  };

  const handleDeleteWorkOrder = async () => {
    const accepted = await confirm({
      tone: "danger",
      title: `Eliminar orden #${order.internalNumber}`,
      description:
        "Esta acción es definitiva. Se eliminarán sus servicios, tiempos, materiales e inspecciones. No se puede deshacer.",
      confirmAction: { label: "Eliminar orden", variant: "destructive" },
    });
    if (!accepted) return;
    try {
      await deleteWorkOrderMutation.mutateAsync();
    } catch (error) {
      await alert({
        tone: "danger",
        title: "No se pudo eliminar la orden",
        description: error instanceof Error ? error.message : "Se produjo un error inesperado.",
      });
    }
  };

  return (
    <WorkOrderReadOnlyContext.Provider value={isInvoiced}>
    <PageContainer
      size="none"
      className={cn("h-full min-h-0 bg-background", "xl:overflow-hidden")}
    >
      <div
        style={splitLayoutStyle}
        className={cn(
          "xl:grid xl:h-full xl:grid-cols-[minmax(0,1fr)_var(--wo-panel-width)] xl:grid-rows-[minmax(0,1fr)] xl:gap-0 xl:overflow-hidden xl:border-b xl:border-border",
          isResizingRightPanel && "select-none",
        )}
      >
        <div className="min-h-0 xl:overflow-hidden xl:bg-muted/30">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as WorkOrderDetailTab)}
            className="min-h-0 xl:flex xl:h-full xl:flex-col"
          >
            <div
              ref={leftPaneScrollRef}
              className="min-h-0 [overflow-anchor:none] xl:flex-1 xl:overflow-y-auto"
              style={{ scrollbarGutter: "stable" }}
            >
              <div className="xl:sticky xl:top-0 xl:z-20 xl:border-b xl:bg-background">
                <div className="bg-background px-3 pt-3 lg:px-4 lg:pt-3">
                  <WorkOrderDetailHeader
                    order={order}
                    variant="inline"
                    collapsed={isHeaderCollapsed}
                    canToggleCollapse={isDesktopSplit}
                    onToggleCollapse={handleToggleHeaderCollapse}
                    isAutoCollapse={isAutoCollapseMode}
                    onResetAutoCollapse={() =>
                      setManualHeaderCollapseOverride(null)
                    }
                    onOpenPurchaseRequest={() =>
                      setIsPurchaseRequestDialogOpen(true)
                    }
                    onOpenDetails={
                      isDesktopSplit ? undefined : () => setMobilePanelOpen(true)
                    }
                    onInvoice={() => setIsInvoiceDialogOpen(true)}
                    onDelete={() => { void handleDeleteWorkOrder() }}
                    isDeleting={deleteWorkOrderMutation.isPending}
                  />

                  <div
                    className={cn(
                      "overflow-hidden transition-[max-height,opacity] duration-200 ease-out motion-reduce:transition-none",
                      isDesktopSplit && isHeaderCollapsed
                        ? "pointer-events-none opacity-0"
                        : "opacity-100",
                    )}
                    style={{
                      maxHeight:
                        isDesktopSplit && isHeaderCollapsed
                          ? 0
                          : `${Math.max(collapsibleHeaderBodyHeight, 0)}px`,
                    }}
                    aria-hidden={isDesktopSplit && isHeaderCollapsed}
                  >
                    <div
                      ref={collapsibleHeaderBodyRef}
                      className="space-y-2 pb-2 pt-1"
                    >
                      <WorkOrderSummaryCards variant="inline" order={order} />
                      <WorkOrderTagsBar variant="inline" order={order} />
                      {!order.consent ? <WorkOrderConsentSection order={order} /> : null}
                    </div>
                  </div>

                </div>

                <div className="relative bg-background px-4 md:px-6 xl:px-4">
                  <div className="pointer-events-none absolute right-4 top-0 z-10 h-full w-8 bg-gradient-to-l from-background md:right-6 xl:hidden" />
                  <TabsList className="scrollbar-hide h-auto w-full justify-start gap-0 overflow-x-auto rounded-none border-0 bg-transparent p-0 shadow-none">
                    <TabsTrigger
                      value="services"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Servicios
                      <Counter value={services.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="planning"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Planificación
                    </TabsTrigger>
                    <TabsTrigger
                      value="inspections"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Inspecciones
                      <Counter value={inspections.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="materials"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Materiales
                      <Counter value={parts.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="labors"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      M.O.
                      <Counter value={labors.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="procurement"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Compras
                    </TabsTrigger>
                    <TabsTrigger
                      value="tiempo"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Tiempo
                      <Counter value={timeEntries.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="history"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Historial
                    </TabsTrigger>
                  </TabsList>
                </div>
              </div>

              <div className="px-3 py-3 md:px-6 md:py-6 xl:px-4 xl:py-4">
                <TabsContent value="services" className="mt-0 space-y-0">
                  <ServicesTab
                    workOrderId={workOrderId}
                    onOpenServicePanel={(service) =>
                      openEditor({
                        kind: "service",
                        service: service ?? null,
                      })
                    }
                    onOpenLaborPanel={(serviceId, labor) =>
                      openEditor({
                        kind: "labor",
                        labor: labor ?? null,
                        presetServiceId: serviceId,
                      })
                    }
                    onOpenPartPanel={({ part, serviceId, laborId }) =>
                      openEditor({
                        kind: "part",
                        part: part ?? null,
                        presetServiceId: serviceId ?? part?.serviceId ?? null,
                        presetLaborId: laborId ?? part?.laborId ?? null,
                      })
                    }
                  />
                </TabsContent>

                <TabsContent value="planning" className="mt-0">
                  <WorkOrderPlanningTab
                    workOrderId={workOrderId}
                    readOnly={Boolean(order.invoicedAt)}
                    remainingMinutes={Math.max(0, (order.estimatedMinutes ?? 0) - (order.workedMinutes ?? 0))}
                    context={{
                      heading: `Orden ${order.internalNumber}${order.title?.trim() ? ` · ${order.title.trim()}` : ""}`,
                      details: [
                        getWorkOrderVehiclePlate(order),
                        [order.vehicle?.brand, order.vehicle?.model].filter(Boolean).join(" "),
                        getWorkOrderCustomerName(order),
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    }}
                  />
                </TabsContent>

                <TabsContent value="inspections" className="mt-0">
                  <InspectionsTab workOrderId={workOrderId} />
                </TabsContent>

                <TabsContent value="materials" className="mt-0">
                  <MaterialsTab
                    workOrderId={workOrderId}
                    taxPercent={defaultTaxPercent}
                    onCreatePart={() =>
                      openEditor({
                        kind: "part",
                        part: null,
                      })
                    }
                    onEditPart={(part: WorkOrderPart) =>
                      openEditor({
                        kind: "part",
                        part,
                      })
                    }
                  />
                </TabsContent>

                <TabsContent value="labors" className="mt-0">
                  <LaborsTab
                    workOrderId={workOrderId}
                    taxPercent={defaultTaxPercent}
                    onCreateLabor={() =>
                      openEditor({
                        kind: "labor",
                        labor: null,
                      })
                    }
                    onEditLabor={(labor: WorkOrderServiceLabor) =>
                      openEditor({
                        kind: "labor",
                        labor,
                        presetServiceId: labor.serviceId ?? null,
                      })
                    }
                  />
                </TabsContent>

                <TabsContent value="procurement" className="mt-0">
                  <WorkOrderProcurementTab
                    workOrderId={workOrderId}
                    canCreatePurchaseRequest={canCreatePurchaseRequestForUser}
                    onCreatePurchaseRequest={() =>
                      setIsPurchaseRequestDialogOpen(true)
                    }
                  />
                </TabsContent>

                <TabsContent value="tiempo" className="mt-0">
                  <WorkOrderTimeEntriesTab workOrderId={workOrderId} />
                </TabsContent>

                <TabsContent value="history" className="mt-0">
                  <WorkOrderHistoryTab workOrderId={workOrderId} />
                </TabsContent>
              </div>
            </div>
          </Tabs>
        </div>

        <WorkOrderSidePanel
          open={mobilePanelOpen}
          onOpenChange={setMobilePanelOpen}
          order={order}
          desktopWidth={rightPanelWidth}
          desktopMinWidth={RIGHT_PANEL_WIDTH_MIN}
          desktopMaxWidth={RIGHT_PANEL_WIDTH_MAX}
          showDesktopResizeHandle
          onDesktopWidthChange={(width) => {
            setIsResizingRightPanel(true);
            setRightPanelWidth(clampPanelWidth(width));
            if (resizeIdleTimerRef.current !== null) {
              window.clearTimeout(resizeIdleTimerRef.current);
            }
            resizeIdleTimerRef.current = window.setTimeout(() => {
              setIsResizingRightPanel(false);
              resizeIdleTimerRef.current = null;
            }, 120);
          }}
        />
      </div>

      <ServiceEditorDialog
        open={editorDialog?.kind === "service"}
        onOpenChange={(next) => {
          if (!next) setEditorDialog(null);
        }}
        workOrderId={workOrderId}
        service={editorDialog?.kind === "service" ? editorDialog.service : null}
        servicesCount={services.length}
      />

      <LaborEditorDialog
        open={editorDialog?.kind === "labor"}
        onOpenChange={(next) => {
          if (!next) setEditorDialog(null);
        }}
        workOrderId={workOrderId}
        services={services as WorkOrderService[]}
        labor={editorDialog?.kind === "labor" ? editorDialog.labor : null}
        presetServiceId={
          editorDialog?.kind === "labor"
            ? editorDialog.presetServiceId ?? null
            : null
        }
      />

      <PartEditorDialog
        open={editorDialog?.kind === "part"}
        onOpenChange={(next) => {
          if (!next) setEditorDialog(null);
        }}
        workOrderId={workOrderId}
        part={editorDialog?.kind === "part" ? editorDialog.part : null}
        presetServiceId={
          editorDialog?.kind === "part"
            ? editorDialog.presetServiceId ?? null
            : null
        }
        presetLaborId={
          editorDialog?.kind === "part"
            ? editorDialog.presetLaborId ?? null
            : null
        }
      />

      <PurchaseRequestEditorDialog
        open={isPurchaseRequestDialogOpen}
        canWrite={canCreatePurchaseRequestForUser}
        request={null}
        initialWorkOrderId={order.id}
        initialVehicleId={order.vehicle?.id ?? null}
        onOpenChange={setIsPurchaseRequestDialogOpen}
      />

      <InvoiceWorkOrderDialog
        open={isInvoiceDialogOpen}
        onOpenChange={setIsInvoiceDialogOpen}
        order={order}
        serviceCount={services.length}
        partCount={parts.length}
        laborCount={labors.length}
      />
    </PageContainer>
    </WorkOrderReadOnlyContext.Provider>
  );
}
