import type { CSSProperties } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getWorkOrderPartsRequest } from "@/features/workOrderParts/api/work-order-parts-api";
import { MaterialsTab } from "@/features/workOrderParts/components/materials-tab";
import type { WorkOrderPart } from "@/features/workOrderParts/model/types";
import { getWorkOrderInspectionsRequest } from "@/features/workOrderInspections/api/work-order-inspections-api";
import { InspectionsTab } from "@/features/workOrderInspections/components/inspections-tab";
import { getWorkOrderLaborsRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { LaborsTab } from "@/features/workOrderServices/components/labors-tab";
import { getWorkOrderServicesRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { ServicesTab } from "@/features/workOrderServices/components/services-tab";
import type {
  WorkOrderService,
  WorkOrderServiceLabor,
} from "@/features/workOrderServices/model/types";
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
import type {
  WorkOrderDetailTab,
  WorkOrderPanelSelection,
} from "@/features/workOrders/model/work-order-detail-ui";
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

function clampPanelWidth(value: number) {
  return Math.min(
    RIGHT_PANEL_WIDTH_MAX,
    Math.max(RIGHT_PANEL_WIDTH_MIN, Math.round(value)),
  );
}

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
  const [panelOverlaySelection, setPanelOverlaySelection] =
    useState<WorkOrderPanelSelection | null>(null);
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
  const autoCollapseSentinelRef = useRef<HTMLDivElement | null>(null);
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
  }, [workOrderQuery.data?.id]);

  useEffect(() => {
    if (activeTab !== "services") return;
    const node = leftPaneScrollRef.current;
    if (!node) return;
    node.scrollTop = 0;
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

    const root = leftPaneScrollRef.current;
    const target = autoCollapseSentinelRef.current;
    if (!root || !target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) {
          // If content is too short to ever scroll 112px, collapse the header
          // so the user can see all content without the header blocking it.
          const canScroll = root.scrollHeight - root.clientHeight >= 112;
          setAutoHeaderCollapsed(!canScroll);
        } else {
          setAutoHeaderCollapsed(true);
        }
      },
      {
        root,
        threshold: 0,
        rootMargin: "112px 0px 0px 0px",
      },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    isDesktopSplit,
    activeTab,
    services.length,
    parts.length,
    inspections.length,
    labors.length,
    workOrderQuery.data?.id,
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

  const openPanelOverlay = (selection: WorkOrderPanelSelection) => {
    setPanelOverlaySelection(selection);
    if (!isDesktopSplit) {
      setMobilePanelOpen(true);
    }
  };

  const closePanelOverlay = () => {
    setPanelOverlaySelection(null);
    if (!isDesktopSplit) {
      setMobilePanelOpen(false);
    }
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
      className={cn("bg-app", "xl:h-[calc(100dvh-4rem)] xl:overflow-hidden")}
    >
      <div
        style={splitLayoutStyle}
        className={cn(
          "xl:grid xl:h-full xl:grid-cols-[minmax(0,1fr)_var(--wo-panel-width)] xl:gap-0 xl:overflow-hidden xl:border-y xl:border-border",
          isResizingRightPanel && "select-none",
        )}
      >
        <div className="min-h-0 xl:overflow-hidden xl:bg-[#f4f6fb]">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as WorkOrderDetailTab)}
            className="min-h-0 xl:flex xl:h-full xl:flex-col"
          >
            <div
              ref={leftPaneScrollRef}
              className="min-h-0 xl:flex-1 xl:overflow-y-auto"
              style={{ scrollbarGutter: "stable" }}
            >
              <div
                ref={autoCollapseSentinelRef}
                className="h-px"
                aria-hidden="true"
              />
              <div className="xl:sticky xl:top-0 xl:z-20 xl:border-b xl:bg-white">
                <div className="bg-white px-4 pt-4 md:px-6 md:pt-5 xl:px-4 xl:pt-3">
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

                <div className="relative bg-white px-4 md:px-6 xl:px-4">
                  <div className="pointer-events-none absolute right-4 top-0 z-10 h-full w-8 bg-gradient-to-l from-white md:right-6 xl:hidden" />
                  <TabsList className="scrollbar-hide h-auto w-full justify-start gap-0 overflow-x-auto rounded-none border-0 bg-transparent p-0 shadow-none">
                    <TabsTrigger
                      value="services"
                      className="group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                    >
                      Servicios
                      <Counter value={services.length} />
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
                  </TabsList>
                </div>
              </div>

              <div className="px-3 py-3 md:px-6 md:py-6 xl:px-4 xl:py-4">
                <TabsContent value="services" className="mt-0 space-y-0">
                  <ServicesTab
                    workOrderId={workOrderId}
                    onOpenServicePanel={(service) =>
                      openPanelOverlay({
                        mode: "service",
                        serviceId: service?.id ?? null,
                      })
                    }
                    onOpenLaborPanel={(serviceId, labor) =>
                      openPanelOverlay({
                        mode: "labor",
                        serviceId,
                        laborId: labor?.id ?? null,
                      })
                    }
                    onOpenPartPanel={({ part, serviceId, laborId }) =>
                      openPanelOverlay({
                        mode: "part",
                        partId: part?.id ?? null,
                        presetServiceId: serviceId ?? part?.serviceId ?? null,
                        presetLaborId: laborId ?? part?.laborId ?? null,
                      })
                    }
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
                      openPanelOverlay({
                        mode: "part",
                        partId: null,
                      })
                    }
                    onEditPart={(part: WorkOrderPart) =>
                      openPanelOverlay({
                        mode: "part",
                        partId: part.id,
                      })
                    }
                  />
                </TabsContent>

                <TabsContent value="labors" className="mt-0">
                  <LaborsTab
                    workOrderId={workOrderId}
                    taxPercent={defaultTaxPercent}
                    onCreateLabor={() =>
                      openPanelOverlay({
                        mode: "labor",
                        serviceId: null,
                        laborId: null,
                      })
                    }
                    onEditLabor={(labor: WorkOrderServiceLabor) =>
                      openPanelOverlay({
                        mode: "labor",
                        serviceId: labor.serviceId ?? null,
                        laborId: labor.id,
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
              </div>
            </div>
          </Tabs>
        </div>

        <WorkOrderSidePanel
          open={mobilePanelOpen}
          onOpenChange={setMobilePanelOpen}
          baseSelection={{ mode: "work-order" }}
          overlaySelection={panelOverlaySelection}
          onCloseOverlay={closePanelOverlay}
          workOrderId={workOrderId}
          order={order}
          services={services as WorkOrderService[]}
          parts={parts}
          desktopWidth={rightPanelWidth}
          desktopMinWidth={RIGHT_PANEL_WIDTH_MIN}
          desktopMaxWidth={RIGHT_PANEL_WIDTH_MAX}
          showDesktopResizeHandle
          onOpenOverlay={openPanelOverlay}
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
