import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getWorkOrderCustomerName,
  getWorkOrderVehicleBrandModel,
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
import { WorkOrderAssignmentProvider } from "@/features/workOrders/components/work-order-assignment-provider";
import { WorkOrderReadOnlyContext } from "@/features/workOrders/model/work-order-read-only-context";
import { InvoiceWorkOrderDialog } from "@/features/workOrders/components/invoice-work-order-dialog";
import { WorkOrderConsentSection } from "@/features/workOrders/components/work-order-consent-section";
import { WorkOrderProcurementTab } from "@/features/workOrders/components/work-order-procurement-tab";
import { WorkOrderSidePanel } from "@/features/workOrders/components/work-order-side-panel";
import { PurchaseRequestEditorDialog } from "@/features/purchaseRequests/components/purchase-request-editor-dialog";
import type { WorkOrderDetailTab } from "@/features/workOrders/model/work-order-detail-ui";
import { WorkOrderHistoryTab } from "@/features/workOrders/components/work-order-history-tab";
import { WorkOrderPlanningTab } from "@/features/workOrders/components/work-order-planning-tab";
import { getWorkOrderDetailRequest } from "@/features/workOrders/api/work-orders-api";
import { useWorkOrderDeletion } from "@/features/maintenance/hooks/use-work-order-deletion";
import { queryKeys } from "@/shared/api/query-keys";
import { WorkOrderTimeEntriesTab } from "@/features/timeEntries/components/work-order-time-entries-tab";
import { getTimeEntriesRequest } from "@/features/timeEntries/api/time-entries-api";
import { getInventorySettingsRequest } from "@/features/inventory/api/inventory-api";
import { PageContainer } from "@/shared/ui/page-container";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useNavigate, useParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/shared/hooks/use-media-query";

const RIGHT_PANEL_WIDTH_KEY = "gt:work-order-detail:right-panel-width";
const RIGHT_PANEL_WIDTH_DEFAULT = 380;
const RIGHT_PANEL_WIDTH_MIN = 320;
const RIGHT_PANEL_WIDTH_MAX = 520;

// Pestañas de la OT: subrayado en la activa, sin fondo ni sombra.
const TAB_TRIGGER_CLASS =
  "group gap-2 rounded-none border-x-0 border-t-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground data-[state=active]:border-b-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary";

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
  const headerRef = useRef<HTMLDivElement | null>(null);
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

  const workOrderDeletion = useWorkOrderDeletion({
    onDeleted: () => navigate("/workflow", { replace: true }),
  });

  const services = servicesQuery.data ?? [];
  const parts = partsQuery.data ?? [];
  const inspections = inspectionsQuery.data ?? [];
  const labors = laborsQuery.data ?? [];
  const timeEntries = timeEntriesQuery.data ?? [];
  const defaultTaxPercent = inventorySettingsQuery.data?.defaultTaxPercent ?? 0;

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      RIGHT_PANEL_WIDTH_KEY,
      String(clampPanelWidth(rightPanelWidth)),
    );
  }, [rightPanelWidth]);

  // Contenedor con scroll: el panel izquierdo en xl; en móvil y tablet, el
  // `main` del shell (D-316).
  const getScrollContainer = () => {
    const pane = leftPaneScrollRef.current;
    if (!pane) return null;
    return isDesktopSplit ? pane : pane.closest("main");
  };

  // Al abrir otra OT se vuelve arriba.
  useEffect(() => {
    const scroller = getScrollContainer();
    if (scroller) scroller.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workOrderQuery.data?.id]);

  // Al cambiar de pestaña, si la cabecera ya no se veía, las pestañas quedan
  // arriba y el contenido nuevo empieza bajo ellas.
  useEffect(() => {
    const scroller = getScrollContainer();
    const header = headerRef.current;
    if (!scroller || !header) return;
    const headerBottom =
      header.getBoundingClientRect().bottom -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop;
    if (scroller.scrollTop > headerBottom) scroller.scrollTop = headerBottom;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (resizeIdleTimerRef.current !== null) {
        window.clearTimeout(resizeIdleTimerRef.current);
      }
    };
  }, []);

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

  return (
    <WorkOrderReadOnlyContext.Provider value={isInvoiced}>
    <WorkOrderAssignmentProvider order={order} readOnly={isInvoiced}>
    <PageContainer
      size="none"
      className={cn("min-h-0 bg-background", "xl:h-full xl:overflow-hidden")}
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
              <div ref={headerRef} className="bg-background px-3 lg:px-4">
                <WorkOrderDetailHeader
                  order={order}
                  onOpenPurchaseRequest={
                    canCreatePurchaseRequestForUser
                      ? () => setIsPurchaseRequestDialogOpen(true)
                      : undefined
                  }
                  onOpenDetails={
                    isDesktopSplit ? undefined : () => setMobilePanelOpen(true)
                  }
                  onInvoice={() => setIsInvoiceDialogOpen(true)}
                  onDelete={() => { void workOrderDeletion.requestDelete(order) }}
                  isDeleting={workOrderDeletion.pendingId === order.id}
                />
                {!order.consent ? (
                  <div className="pb-2">
                    <WorkOrderConsentSection order={order} />
                  </div>
                ) : null}
              </div>

              <div className="sticky top-0 z-20 border-b bg-background">
                <div className="relative px-4 md:px-6 xl:px-4">
                  <div className="pointer-events-none absolute right-4 top-0 z-10 h-full w-8 bg-gradient-to-l from-background md:right-6 xl:hidden" />
                  <TabsList className="scrollbar-hide h-auto w-full justify-start gap-0 overflow-x-auto rounded-none border-0 bg-transparent p-0 shadow-none">
                    <TabsTrigger
                      value="services"
                      className={TAB_TRIGGER_CLASS}
                    >
                      Servicios
                      <Counter value={services.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="planning"
                      className={TAB_TRIGGER_CLASS}
                    >
                      Planificación
                    </TabsTrigger>
                    <TabsTrigger
                      value="inspections"
                      className={TAB_TRIGGER_CLASS}
                    >
                      Inspecciones
                      <Counter value={inspections.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="materials"
                      className={TAB_TRIGGER_CLASS}
                    >
                      Materiales
                      <Counter value={parts.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="labors"
                      className={TAB_TRIGGER_CLASS}
                    >
                      M.O.
                      <Counter value={labors.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="procurement"
                      className={TAB_TRIGGER_CLASS}
                    >
                      Compras
                    </TabsTrigger>
                    <TabsTrigger
                      value="tiempo"
                      className={TAB_TRIGGER_CLASS}
                    >
                      Tiempo
                      <Counter value={timeEntries.length} />
                    </TabsTrigger>
                    <TabsTrigger
                      value="history"
                      className={TAB_TRIGGER_CLASS}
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
                        getWorkOrderVehicleBrandModel(order),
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
      {workOrderDeletion.dialog}
    </PageContainer>
    </WorkOrderAssignmentProvider>
    </WorkOrderReadOnlyContext.Provider>
  );
}
