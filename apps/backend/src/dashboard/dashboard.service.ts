import { Injectable, Optional } from '@nestjs/common';
import {
  AppointmentStatus,
  Prisma,
  PurchaseOrderStatus,
  PurchaseRequestStatus,
  Role,
  SupplierInvoiceReconciliationStatus,
  WorkOrderPriority,
  WorkOrderServiceLaborStatus,
  WorkOrderServiceStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CapacityService } from '../capacity/capacity.service';
import {
  dateOnlyToDb,
  todayInZone,
  utcRangeForLocalDate,
} from '../common/time/zoned-time';
import {
  appointmentTiming,
  scheduledDateString,
} from '../work-slots/slot-timing';
import { temporaryVehicleLabel } from '../common/utils/temporary-vehicle.util';
import {
  canHaveStatusAlert,
  computeStatusAlert,
} from '../work-orders/lib/status-alert';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { InventoryService } from '../inventory/inventory.service';
import {
  DASHBOARD_LAYOUT_VERSION,
  DASHBOARD_WIDGETS,
  DashboardLayout,
  DashboardLayoutItem,
  DashboardRange,
  DashboardWidgetSize,
  canUseDashboardWidget,
  roleCanUseAction,
} from './dashboard.widgets';
import { GetDashboardDataQueryDto } from './dto/get-dashboard-data-query.dto';

type DashboardDataResponse = {
  range: DashboardRange;
  generatedAt: string;
  widgets: Record<string, { status: 'ready'; data: unknown }>;
};

/** OT que enseña el widget de alertas del flujo. */
const WORKFLOW_ALERTS_ITEMS = 8;
/** Tope de OT que se leen para elegirlas (el total sale de `count`). */
export const WORKFLOW_ALERTS_SCAN_LIMIT = 200;

const OPEN_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.RECEIVED,
  WorkOrderStatus.PENDING_APPROVAL,
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.WAITING_PARTS,
  WorkOrderStatus.PENDING_REPAIR,
];

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly inventoryService?: InventoryService,
    @Optional()
    private readonly capacity?: CapacityService,
  ) {}

  async getConfig(tenantId: string, userId: string, role: Role) {
    const prefs = await this.prisma.userDashboardPrefs.findFirst({
      where: TenantPrisma.where(tenantId, { userId }),
    });

    const layout = this.resolveLayout(role, prefs?.layout);

    return {
      catalog: this.getCatalogForRole(role),
      layout,
      updatedAt: prefs?.updatedAt ?? null,
      isDefault: !prefs,
    };
  }

  async updateConfig(
    tenantId: string,
    userId: string,
    role: Role,
    layout: DashboardLayout,
  ) {
    const sanitizedLayout = this.resolveLayout(role, layout);

    const prefs = await this.prisma.userDashboardPrefs.upsert({
      where: {
        tenantId_userId: {
          tenantId,
          userId,
        },
      },
      update: {
        layout: sanitizedLayout,
      },
      create: {
        tenantId,
        userId,
        layout: sanitizedLayout,
      },
    });

    return {
      catalog: this.getCatalogForRole(role),
      layout: this.resolveLayout(role, prefs.layout),
      updatedAt: prefs.updatedAt,
      isDefault: false,
    };
  }

  async resetConfig(tenantId: string, userId: string, role: Role) {
    await this.prisma.userDashboardPrefs.deleteMany({
      where: TenantPrisma.where(tenantId, { userId }),
    });

    return {
      catalog: this.getCatalogForRole(role),
      layout: this.resolveLayout(role, null),
      updatedAt: null,
      isDefault: true,
    };
  }

  async getData(
    tenantId: string,
    userId: string,
    role: Role,
    query: GetDashboardDataQueryDto,
  ): Promise<DashboardDataResponse> {
    const range = (query.range ?? 'today') as DashboardRange;
    const requestedIds = this.parseWidgetIds(query.widgetIds);
    const allowedWidgets = this.getWidgetsForRole(role);
    const requestedWidgets =
      requestedIds.length > 0
        ? allowedWidgets.filter((widget) => requestedIds.includes(widget.id))
        : allowedWidgets;

    const widgets: DashboardDataResponse['widgets'] = {};
    for (const widget of requestedWidgets) {
      widgets[widget.id] = {
        status: 'ready',
        data: await this.loadWidgetData(
          tenantId,
          userId,
          role,
          widget.id,
          range,
        ),
      };
    }

    return {
      range,
      generatedAt: new Date().toISOString(),
      widgets,
    };
  }

  resolveLayout(role: Role, rawLayout: unknown): DashboardLayout {
    const allowedWidgets = this.getWidgetsForRole(role);
    const savedItems = this.asLayoutItems(rawLayout);
    const savedById = new Map(savedItems.map((item) => [item.widgetId, item]));
    const catalogPosition = new Map(
      allowedWidgets.map((widget, index) => [widget.id, index]),
    );

    const hasSavedLayout = savedItems.length > 0;
    const items = allowedWidgets.map((widget, index) => {
      const saved = savedById.get(widget.id);
      const requestedSize = saved?.size ?? widget.defaultSize;
      const size = widget.supportedSizes.includes(requestedSize)
        ? requestedSize
        : widget.defaultSize;

      return {
        widgetId: widget.id,
        visible:
          saved?.visible ??
          (hasSavedLayout && widget.hideWhenMissingFromSavedLayout
            ? false
            : Boolean(widget.defaultVisibleByRole[role])),
        order: saved?.order ?? index,
        size,
      };
    });

    return {
      version: DASHBOARD_LAYOUT_VERSION,
      items: items
        .sort((a, b) => {
          if (a.order !== b.order) return a.order - b.order;
          return (
            (catalogPosition.get(a.widgetId) ?? 0) -
            (catalogPosition.get(b.widgetId) ?? 0)
          );
        })
        .map((item, order) => ({ ...item, order })),
    };
  }

  private getCatalogForRole(role: Role) {
    return this.getWidgetsForRole(role).map((widget) => ({
      ...widget,
      actions: widget.actions.filter((action) =>
        roleCanUseAction(action, role),
      ),
    }));
  }

  private getWidgetsForRole(role: Role) {
    return DASHBOARD_WIDGETS.filter((widget) =>
      canUseDashboardWidget(widget, role),
    );
  }

  private asLayoutItems(rawLayout: unknown): DashboardLayoutItem[] {
    if (!rawLayout || typeof rawLayout !== 'object') return [];
    const candidate = rawLayout as Partial<DashboardLayout>;
    if (!Array.isArray(candidate.items)) return [];

    return candidate.items.filter((item): item is DashboardLayoutItem => {
      if (!item || typeof item !== 'object') return false;
      const candidateItem = item as Partial<DashboardLayoutItem>;
      return (
        typeof candidateItem.widgetId === 'string' &&
        typeof candidateItem.visible === 'boolean' &&
        typeof candidateItem.order === 'number' &&
        Number.isInteger(candidateItem.order) &&
        this.isWidgetSize(candidateItem.size)
      );
    });
  }

  private isWidgetSize(value: unknown): value is DashboardWidgetSize {
    return value === 'S' || value === 'M' || value === 'L';
  }

  private parseWidgetIds(value?: string) {
    if (!value) return [];
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private async loadWidgetData(
    tenantId: string,
    userId: string,
    role: Role,
    widgetId: string,
    range: DashboardRange,
  ) {
    switch (widgetId) {
      case 'work-orders-summary':
        return this.getWorkOrdersSummary(tenantId);
      case 'workflow-status':
        return this.getWorkflowStatus(tenantId);
      case 'workflow-alerts':
        return this.getWorkflowAlerts(tenantId);
      case 'priority-open-orders':
        return this.getPriorityOpenOrders(tenantId);
      case 'stale-work-orders':
        return this.getStaleWorkOrders(tenantId);
      case 'missing-consent':
        return this.getMissingConsent(tenantId);
      case 'done-not-invoiced':
        return this.getDoneNotInvoiced(tenantId);
      case 'today-appointments':
        return this.getTodayAppointments(tenantId);
      case 'upcoming-appointments':
        return this.getUpcomingAppointments(tenantId);
      case 'today-capacity':
        return this.getTodayCapacity(tenantId);
      case 'my-active-timer':
        return this.getMyActiveTimer(tenantId, userId);
      case 'team-active-timers':
        return this.getTeamActiveTimers(tenantId);
      case 'my-time-today':
        return this.getTimeToday(tenantId, userId);
      case 'team-time-today':
        return this.getTeamTimeToday(tenantId);
      case 'my-assigned-labors':
        return this.getMyAssignedLabors(tenantId, userId);
      case 'labors-in-progress':
        return this.getLaborsInProgress(tenantId);
      case 'service-progress':
        return this.getServiceProgress(tenantId);
      case 'low-stock':
        return this.getLowStock(tenantId);
      case 'pending-normalization':
        return this.getPendingNormalization(tenantId);
      case 'pending-purchase-requests':
        return this.getPendingPurchaseRequests(tenantId);
      case 'pending-purchase-orders':
        return this.getPendingPurchaseOrders(tenantId);
      case 'parts-pending-by-work-order':
        return this.getPartsPendingByWorkOrder(tenantId);
      case 'supplier-invoice-reconciliation':
        return this.getSupplierInvoiceReconciliation(tenantId);
      case 'recent-supplier-documents':
        return this.getRecentSupplierDocuments(tenantId);
      case 'estimated-work-order-value':
        return this.getEstimatedWorkOrderValue(tenantId, range);
      default:
        return null;
    }
  }

  private async getWorkOrdersSummary(tenantId: string) {
    const { start, end } = this.todayRange();
    const [byStatus, doneToday] = await Promise.all([
      this.prisma.workOrder.groupBy({
        by: ['status'],
        where: TenantPrisma.where(tenantId, { invoicedAt: null }),
        _count: { _all: true },
      }),
      // OTs distintas que han pasado hoy a "Lista para entregar".
      this.prisma.workOrderStatusHistory
        .findMany({
          where: TenantPrisma.where(tenantId, {
            toStatus: WorkOrderStatus.DONE,
            createdAt: { gte: start, lt: end },
          }),
          distinct: ['workOrderId'],
          select: { workOrderId: true },
        })
        .then((rows) => rows.length),
    ]);
    const counts = this.countsByKey(byStatus, 'status');

    return {
      open: OPEN_WORK_ORDER_STATUSES.reduce(
        (total, status) => total + (counts[status] ?? 0),
        0,
      ),
      received: counts[WorkOrderStatus.RECEIVED] ?? 0,
      pendingApproval: counts[WorkOrderStatus.PENDING_APPROVAL] ?? 0,
      inProgress: counts[WorkOrderStatus.IN_PROGRESS] ?? 0,
      waitingParts: counts[WorkOrderStatus.WAITING_PARTS] ?? 0,
      pendingRepair: counts[WorkOrderStatus.PENDING_REPAIR] ?? 0,
      readyToDeliver: counts[WorkOrderStatus.DONE] ?? 0,
      doneToday,
      cancelled: counts[WorkOrderStatus.CANCELLED] ?? 0,
    };
  }

  private async getWorkflowStatus(tenantId: string) {
    const [columns, statuses] = await Promise.all([
      this.prisma.workOrderColumn.findMany({
        where: TenantPrisma.where(tenantId, { isArchived: false }),
        orderBy: { position: 'asc' },
        select: { id: true, name: true, mappedStatus: true, position: true },
      }),
      this.prisma.workOrder.groupBy({
        by: ['status'],
        where: TenantPrisma.where(tenantId, {
          invoicedAt: null,
          status: { in: OPEN_WORK_ORDER_STATUSES },
        }),
        _count: { _all: true },
      }),
    ]);
    const counts = this.countsByKey(statuses, 'status');

    return {
      columns: columns.map((column) => ({
        id: column.id,
        name: column.name,
        mappedStatus: column.mappedStatus,
        count: column.mappedStatus ? (counts[column.mappedStatus] ?? 0) : 0,
      })),
      statuses: OPEN_WORK_ORDER_STATUSES.map((status) => ({
        status,
        count: counts[status] ?? 0,
      })),
    };
  }

  async getWorkflowAlerts(tenantId: string) {
    const columns = (
      await this.prisma.workOrderColumn.findMany({
        where: TenantPrisma.where(tenantId, {
          alertAfterMinutes: { not: null },
        }),
        select: { name: true, mappedStatus: true, alertAfterMinutes: true },
      })
    ).filter((column) => canHaveStatusAlert(column.mappedStatus));
    if (columns.length === 0) return { total: 0, items: [] };

    const now = new Date();
    const limits = new Map(
      columns.map((c) => [c.mappedStatus, c.alertAfterMinutes as number]),
    );
    const names = new Map(columns.map((c) => [c.mappedStatus, c.name]));
    const where = TenantPrisma.where(tenantId, {
      invoicedAt: null,
      OR: columns.map((c) => ({
        status: c.mappedStatus,
        statusChangedAt: {
          lt: new Date(
            now.getTime() - (c.alertAfterMinutes as number) * 60_000,
          ),
        },
      })),
    });
    // Se leen como mucho WORKFLOW_ALERTS_SCAN_LIMIT OT (las que llevan más tiempo en su estado) y el
    // total sale de `count`: un taller con miles de OT atascadas no carga todas para enseñar 8.
    const [orders, total] = await Promise.all([
      this.prisma.workOrder.findMany({
        where,
        orderBy: [{ statusChangedAt: 'asc' }, { id: 'asc' }],
        take: WORKFLOW_ALERTS_SCAN_LIMIT,
        select: {
          id: true,
          internalNumber: true,
          status: true,
          statusChangedAt: true,
          invoicedAt: true,
          vehiclePlateText: true,
          title: true,
          vehicle: { select: { plate: true } },
        },
      }),
      this.prisma.workOrder.count({ where }),
    ]);

    const alerts = orders
      .map((order) => ({
        order,
        alert: computeStatusAlert(order, limits.get(order.status), now),
      }))
      .filter(({ alert }) => alert.overdue)
      .sort((a, b) => b.alert.overdueMinutes - a.alert.overdueMinutes);

    return {
      total,
      items: alerts.slice(0, WORKFLOW_ALERTS_ITEMS).map(({ order, alert }) => ({
        id: order.id,
        internalNumber: order.internalNumber,
        plate: order.vehicle?.plate ?? order.vehiclePlateText ?? null,
        title: order.title,
        status: order.status,
        columnName: names.get(order.status) ?? null,
        minutesInStatus: alert.minutesInStatus,
        limitMinutes: alert.limitMinutes,
        overdueMinutes: alert.overdueMinutes,
      })),
    };
  }

  private getPriorityOpenOrders(tenantId: string) {
    return this.listWorkOrders(tenantId, {
      priority: { in: [WorkOrderPriority.HIGH, WorkOrderPriority.URGENT] },
      status: { in: OPEN_WORK_ORDER_STATUSES },
      invoicedAt: null,
    });
  }

  private getStaleWorkOrders(tenantId: string) {
    return this.listWorkOrders(
      tenantId,
      {
        status: { in: OPEN_WORK_ORDER_STATUSES },
        invoicedAt: null,
      },
      [{ createdAt: 'asc' }],
    );
  }

  private getMissingConsent(tenantId: string) {
    return this.listWorkOrders(tenantId, {
      status: { in: OPEN_WORK_ORDER_STATUSES },
      invoicedAt: null,
      consent: null,
    });
  }

  private getDoneNotInvoiced(tenantId: string) {
    return this.listWorkOrders(tenantId, {
      status: { in: [WorkOrderStatus.DONE, WorkOrderStatus.DELIVERED] },
      invoicedAt: null,
    });
  }

  private async listWorkOrders(
    tenantId: string,
    where: Prisma.WorkOrderWhereInput,
    orderBy: Prisma.WorkOrderOrderByWithRelationInput[] = [
      { updatedAt: 'desc' },
      { createdAt: 'desc' },
    ],
  ) {
    const [count, items] = await Promise.all([
      this.prisma.workOrder.count({
        where: TenantPrisma.where(tenantId, where),
      }),
      this.prisma.workOrder.findMany({
        where: TenantPrisma.where(tenantId, where),
        orderBy,
        take: 8,
        select: {
          id: true,
          internalNumber: true,
          status: true,
          priority: true,
          createdAt: true,
          updatedAt: true,
          customerContactName: true,
          vehiclePlateText: true,
          vehicleBrandText: true,
          vehicleModelText: true,
          customer: { select: { name: true } },
          vehicle: { select: { plate: true, brand: true, model: true } },
        },
      }),
    ]);

    return {
      count,
      items: items.map((order) => ({
        id: order.id,
        internalNumber: order.internalNumber,
        status: order.status,
        priority: order.priority,
        customerName: order.customer?.name ?? order.customerContactName,
        vehicleLabel: this.vehicleLabel(order),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      })),
    };
  }

  /** Hoy en la zona del taller: el día local y su rango [inicio, fin) en UTC. */
  private async tenantToday(tenantId: string) {
    const timeZone = this.capacity
      ? await this.capacity.getTimeZone(tenantId)
      : 'Europe/Madrid';
    const today = todayInZone(timeZone);
    return { today, ...utcRangeForLocalDate(today, timeZone) };
  }

  private async getTodayAppointments(tenantId: string) {
    const { start, end } = await this.tenantToday(tenantId);
    return this.listAppointments(tenantId, {
      startAt: { gte: start, lt: end },
      status: {
        notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
      },
      // Las citas sin fecha ("En otra visita") no tienen día; las de solo día sí.
      slots: {
        some: {
          OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
        },
      },
    });
  }

  private async getUpcomingAppointments(tenantId: string) {
    const { today } = await this.tenantToday(tenantId);
    return this.listAppointments(tenantId, {
      // Con hora: de ahora en adelante. Solo día: hoy o más adelante.
      OR: [
        { startAt: { gte: new Date() } },
        { scheduledDate: { gte: dateOnlyToDb(today) } },
      ],
      status: {
        notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
      },
      slots: {
        some: {
          OR: [{ startAt: { not: null } }, { scheduledDate: { not: null } }],
        },
      },
    });
  }

  private async listAppointments(
    tenantId: string,
    where: Prisma.AppointmentWhereInput,
  ) {
    const [count, items] = await Promise.all([
      this.prisma.appointment.count({
        where: TenantPrisma.where(tenantId, where),
      }),
      this.prisma.appointment.findMany({
        where: TenantPrisma.where(tenantId, where),
        orderBy: [{ startAt: 'asc' }, { createdAt: 'asc' }],
        take: 8,
        select: {
          id: true,
          title: true,
          startAt: true,
          endAt: true,
          scheduledDate: true,
          status: true,
          customerContactName: true,
          vehiclePlateText: true,
          vehicleBrandText: true,
          vehicleModelText: true,
          customer: { select: { name: true } },
          vehicle: { select: { plate: true, brand: true, model: true } },
        },
      }),
    ]);

    return {
      count,
      items: items.map((appointment) => ({
        id: appointment.id,
        title: appointment.title,
        startAt: appointment.startAt,
        endAt: appointment.endAt,
        scheduledDate: scheduledDateString(appointment),
        timing: appointmentTiming(appointment),
        status: appointment.status,
        customerName:
          appointment.customer?.name ?? appointment.customerContactName,
        vehicleLabel: this.vehicleLabel(appointment),
      })),
    };
  }

  private async getTodayCapacity(tenantId: string) {
    if (!this.capacity) {
      return {
        capacityMinutes: 0,
        bookedMinutes: 0,
        freeMinutes: 0,
        utilizationPercent: 0,
        resources: [],
      };
    }
    const timeZone = await this.capacity.getTimeZone(tenantId);
    const today = todayInZone(timeZone);
    const { days } = await this.capacity.getDays(tenantId, today, today);
    const day = days[0];
    const capacityMinutes = day?.availableMinutes ?? 0;
    // Con hora + sin hora: es el total sobre el que se calcula la carga.
    const bookedMinutes = day?.totalMinutes ?? day?.bookedMinutes ?? 0;
    return {
      capacityMinutes,
      bookedMinutes,
      freeMinutes: Math.max(0, capacityMinutes - bookedMinutes),
      utilizationPercent: day?.loadPercent ?? 0,
      resources: (day?.lanes ?? []).map((lane) => ({
        id: lane.id,
        name: lane.name,
        capacityMinutes: lane.availableMinutes,
        bookedMinutes: lane.bookedMinutes,
      })),
    };
  }

  private async getMyActiveTimer(tenantId: string, userId: string) {
    const entry = await this.prisma.timeEntry.findFirst({
      where: TenantPrisma.where(tenantId, { userId, finishedAt: null }),
      include: this.timeEntryInclude(),
      orderBy: { startedAt: 'desc' },
    });

    return entry ? this.timeEntryView(entry) : null;
  }

  private async getTeamActiveTimers(tenantId: string) {
    const entries = await this.prisma.timeEntry.findMany({
      where: TenantPrisma.where(tenantId, { finishedAt: null }),
      include: this.timeEntryInclude(),
      orderBy: { startedAt: 'asc' },
      take: 25,
    });

    return {
      count: entries.length,
      items: entries.map((entry) => this.timeEntryView(entry)),
    };
  }

  private async getTimeToday(tenantId: string, userId: string) {
    const { start, end } = this.todayRange();
    const entries = await this.prisma.timeEntry.findMany({
      where: TenantPrisma.where(tenantId, {
        userId,
        startedAt: { gte: start, lt: end },
      }),
      include: this.timeEntryInclude(),
      orderBy: { startedAt: 'asc' },
    });

    return {
      totalSeconds: this.totalTimeSeconds(entries),
      entries: entries.map((entry) => this.timeEntryView(entry)),
    };
  }

  private async getTeamTimeToday(tenantId: string) {
    const { start, end } = this.todayRange();
    const entries = await this.prisma.timeEntry.findMany({
      where: TenantPrisma.where(tenantId, {
        startedAt: { gte: start, lt: end },
      }),
      include: this.timeEntryInclude(),
      orderBy: { startedAt: 'asc' },
      take: 300,
    });

    const totals = new Map<
      string,
      {
        userId: string;
        displayName: string | null;
        email: string;
        totalSeconds: number;
      }
    >();
    for (const entry of entries) {
      const current = totals.get(entry.userId);
      totals.set(entry.userId, {
        userId: entry.userId,
        displayName: entry.user.displayName,
        email: entry.user.email,
        totalSeconds:
          (current?.totalSeconds ?? 0) + this.entryDurationSeconds(entry),
      });
    }

    return {
      totalSeconds: this.totalTimeSeconds(entries),
      items: Array.from(totals.values()).sort(
        (a, b) => b.totalSeconds - a.totalSeconds,
      ),
    };
  }

  private getMyAssignedLabors(tenantId: string, userId: string) {
    return this.listLabors(tenantId, {
      mechanicId: userId,
      status: {
        in: [
          WorkOrderServiceLaborStatus.PENDING,
          WorkOrderServiceLaborStatus.IN_PROGRESS,
        ],
      },
      workOrder: { invoicedAt: null },
    });
  }

  private getLaborsInProgress(tenantId: string) {
    return this.listLabors(tenantId, {
      status: WorkOrderServiceLaborStatus.IN_PROGRESS,
      workOrder: { invoicedAt: null },
    });
  }

  private async listLabors(
    tenantId: string,
    where: Prisma.WorkOrderServiceLaborWhereInput,
  ) {
    const [count, items] = await Promise.all([
      this.prisma.workOrderServiceLabor.count({
        where: TenantPrisma.where(tenantId, where),
      }),
      this.prisma.workOrderServiceLabor.findMany({
        where: TenantPrisma.where(tenantId, where),
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        select: {
          id: true,
          name: true,
          status: true,
          estimatedMinutes: true,
          billedMinutes: true,
          mechanic: { select: { displayName: true, email: true } },
          service: { select: { id: true, name: true } },
          workOrder: {
            select: {
              id: true,
              internalNumber: true,
              customerContactName: true,
              vehiclePlateText: true,
              vehicleBrandText: true,
              vehicleModelText: true,
              customer: { select: { name: true } },
              vehicle: { select: { plate: true, brand: true, model: true } },
            },
          },
        },
      }),
    ]);

    return {
      count,
      items: items.map((labor) => ({
        id: labor.id,
        name: labor.name,
        status: labor.status,
        estimatedMinutes: labor.estimatedMinutes,
        billedMinutes: labor.billedMinutes,
        mechanicName: labor.mechanic?.displayName ?? labor.mechanic?.email,
        serviceName: labor.service?.name,
        workOrderId: labor.workOrder.id,
        internalNumber: labor.workOrder.internalNumber,
        customerName:
          labor.workOrder.customer?.name ?? labor.workOrder.customerContactName,
        vehicleLabel: this.vehicleLabel(labor.workOrder),
      })),
    };
  }

  private async getServiceProgress(tenantId: string) {
    const services = await this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, {
        status: {
          in: [
            WorkOrderServiceStatus.DRAFT,
            WorkOrderServiceStatus.IN_PROGRESS,
          ],
        },
        workOrder: {
          invoicedAt: null,
          status: { in: OPEN_WORK_ORDER_STATUSES },
        },
      }),
      orderBy: [{ updatedAt: 'desc' }],
      take: 8,
      select: {
        id: true,
        name: true,
        status: true,
        estimatedMinutes: true,
        workedMinutes: true,
        workOrder: {
          select: {
            id: true,
            internalNumber: true,
            vehiclePlateText: true,
            vehicleBrandText: true,
            vehicleModelText: true,
            vehicle: { select: { plate: true, brand: true, model: true } },
          },
        },
      },
    });

    return {
      items: services.map((service) => ({
        id: service.id,
        name: service.name,
        status: service.status,
        estimatedMinutes: service.estimatedMinutes,
        workedMinutes: service.workedMinutes,
        progressPercent:
          service.estimatedMinutes > 0
            ? Math.round(
                (service.workedMinutes / service.estimatedMinutes) * 100,
              )
            : 0,
        workOrderId: service.workOrder.id,
        internalNumber: service.workOrder.internalNumber,
        vehicleLabel: this.vehicleLabel(service.workOrder),
      })),
    };
  }

  private async getLowStock(tenantId: string) {
    if (this.inventoryService) {
      const items = await this.inventoryService.lowStock(tenantId);
      return {
        count: items.length,
        items: items.slice(0, 8).map((item) => ({
          id: item.id,
          materialId: item.materialId,
          sku: item.material?.sku,
          name: item.material?.name,
          brand: item.material?.brand,
          unit: item.material?.unit,
          onHand: item.onHand ?? item.quantity,
          reserved: item.reserved,
          minStock: item.effectiveMinStock,
        })),
      };
    }

    const items = await this.prisma.inventoryItem.findMany({
      where: TenantPrisma.where(tenantId, {
        material: {
          isActive: true,
          minStockOverride: { not: null },
        },
      }),
      include: {
        material: {
          select: {
            id: true,
            sku: true,
            name: true,
            brand: true,
            unit: true,
            minStockOverride: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });

    const lowStock = items
      .filter(
        (item) =>
          item.material.minStockOverride !== null &&
          item.onHand.lessThanOrEqualTo(item.material.minStockOverride),
      )
      .slice(0, 8);

    return {
      count: lowStock.length,
      items: lowStock.map((item) => ({
        id: item.id,
        materialId: item.material.id,
        sku: item.material.sku,
        name: item.material.name,
        brand: item.material.brand,
        unit: item.material.unit,
        onHand: this.decimalToNumber(item.onHand),
        reserved: this.decimalToNumber(item.reserved),
        minStock: this.decimalToNumber(item.material.minStockOverride),
      })),
    };
  }

  private async getPendingNormalization(tenantId: string) {
    const [count, items] = await Promise.all([
      this.prisma.material.count({
        where: TenantPrisma.where(tenantId, { pendingNormalization: true }),
      }),
      this.prisma.material.findMany({
        where: TenantPrisma.where(tenantId, { pendingNormalization: true }),
        include: { inventoryItem: true },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
    ]);

    return {
      count,
      items: items.map((item) => ({
        id: item.id,
        sku: item.sku,
        name: item.name,
        brand: item.brand,
        unit: item.unit,
        onHand: this.decimalToNumber(item.inventoryItem?.onHand),
      })),
    };
  }

  private async getPendingPurchaseRequests(tenantId: string) {
    const pendingStatuses = [
      PurchaseRequestStatus.DRAFT,
      PurchaseRequestStatus.REQUESTED,
      PurchaseRequestStatus.PARTIALLY_ORDERED,
      PurchaseRequestStatus.ORDERED,
      PurchaseRequestStatus.PARTIALLY_RECEIVED,
    ];
    const [count, items] = await Promise.all([
      this.prisma.purchaseRequest.count({
        where: TenantPrisma.where(tenantId, {
          status: { in: pendingStatuses },
        }),
      }),
      this.prisma.purchaseRequest.findMany({
        where: TenantPrisma.where(tenantId, {
          status: { in: pendingStatuses },
        }),
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        select: {
          id: true,
          internalNumber: true,
          status: true,
          requestedAt: true,
          createdAt: true,
          workOrder: { select: { internalNumber: true } },
          vehicle: { select: { plate: true, brand: true, model: true } },
        },
      }),
    ]);

    return {
      count,
      items: items.map((item) => ({
        id: item.id,
        internalNumber: item.internalNumber,
        status: item.status,
        requestedAt: item.requestedAt,
        createdAt: item.createdAt,
        workOrderNumber: item.workOrder?.internalNumber,
        vehicleLabel: this.vehicleLabel(item),
      })),
    };
  }

  private async getPendingPurchaseOrders(tenantId: string) {
    const pendingStatuses = [
      PurchaseOrderStatus.DRAFT,
      PurchaseOrderStatus.CONFIRMED,
      PurchaseOrderStatus.PARTIALLY_RECEIVED,
    ];
    const [count, items] = await Promise.all([
      this.prisma.purchaseOrder.count({
        where: TenantPrisma.where(tenantId, {
          status: { in: pendingStatuses },
        }),
      }),
      this.prisma.purchaseOrder.findMany({
        where: TenantPrisma.where(tenantId, {
          status: { in: pendingStatuses },
        }),
        orderBy: [{ orderedAt: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        select: {
          id: true,
          internalNumber: true,
          status: true,
          orderedAt: true,
          supplier: { select: { name: true } },
          workOrder: { select: { internalNumber: true } },
          vehicle: { select: { plate: true, brand: true, model: true } },
        },
      }),
    ]);

    return {
      count,
      items: items.map((item) => ({
        id: item.id,
        internalNumber: item.internalNumber,
        status: item.status,
        orderedAt: item.orderedAt,
        supplierName: item.supplier?.name,
        workOrderNumber: item.workOrder?.internalNumber,
        vehicleLabel: this.vehicleLabel(item),
      })),
    };
  }

  private async getPartsPendingByWorkOrder(tenantId: string) {
    const parts = await this.prisma.workOrderPart.findMany({
      where: TenantPrisma.where(tenantId, {
        isPlaceholder: true,
        placeholderRequired: true,
        workOrder: {
          invoicedAt: null,
          status: { in: OPEN_WORK_ORDER_STATUSES },
        },
      }),
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      take: 50,
      select: {
        id: true,
        placeholderLabel: true,
        nameSnapshot: true,
        quantity: true,
        workOrder: {
          select: {
            id: true,
            internalNumber: true,
            vehiclePlateText: true,
            vehicleBrandText: true,
            vehicleModelText: true,
            vehicle: { select: { plate: true, brand: true, model: true } },
          },
        },
      },
    });

    const grouped = new Map<
      string,
      {
        workOrderId: string;
        internalNumber: string;
        vehicleLabel: string;
        count: number;
        parts: Array<{ id: string; name: string; quantity: number | null }>;
      }
    >();

    for (const part of parts) {
      const current = grouped.get(part.workOrder.id);
      const next = current ?? {
        workOrderId: part.workOrder.id,
        internalNumber: part.workOrder.internalNumber,
        vehicleLabel: this.vehicleLabel(part.workOrder),
        count: 0,
        parts: [],
      };
      next.count += 1;
      if (next.parts.length < 4) {
        next.parts.push({
          id: part.id,
          name: part.placeholderLabel ?? part.nameSnapshot,
          quantity: this.decimalToNumber(part.quantity),
        });
      }
      grouped.set(part.workOrder.id, next);
    }

    return {
      count: parts.length,
      items: Array.from(grouped.values()).slice(0, 8),
    };
  }

  private async getSupplierInvoiceReconciliation(tenantId: string) {
    const statuses = [
      SupplierInvoiceReconciliationStatus.PENDING,
      SupplierInvoiceReconciliationStatus.MISMATCH,
    ];
    const [count, items, grouped] = await Promise.all([
      this.prisma.supplierInvoice.count({
        where: TenantPrisma.where(tenantId, {
          reconciliationStatus: { in: statuses },
        }),
      }),
      this.prisma.supplierInvoice.findMany({
        where: TenantPrisma.where(tenantId, {
          reconciliationStatus: { in: statuses },
        }),
        orderBy: [{ invoiceDate: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        select: {
          id: true,
          internalNumber: true,
          invoiceNumber: true,
          invoiceDate: true,
          totalGross: true,
          reconciliationStatus: true,
          supplier: { select: { name: true } },
        },
      }),
      this.prisma.supplierInvoice.groupBy({
        by: ['reconciliationStatus'],
        where: TenantPrisma.where(tenantId, {
          reconciliationStatus: { in: statuses },
        }),
        _count: { _all: true },
      }),
    ]);
    const groupedCounts = this.countsByKey(grouped, 'reconciliationStatus');

    return {
      count,
      pending: groupedCounts[SupplierInvoiceReconciliationStatus.PENDING] ?? 0,
      mismatch:
        groupedCounts[SupplierInvoiceReconciliationStatus.MISMATCH] ?? 0,
      items: items.map((item) => ({
        id: item.id,
        internalNumber: item.internalNumber,
        invoiceNumber: item.invoiceNumber,
        invoiceDate: item.invoiceDate,
        totalGross: this.decimalToNumber(item.totalGross),
        reconciliationStatus: item.reconciliationStatus,
        supplierName: item.supplier.name,
      })),
    };
  }

  private async getRecentSupplierDocuments(tenantId: string) {
    const [orders, receipts, invoices] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: TenantPrisma.where(tenantId),
        orderBy: [{ createdAt: 'desc' }],
        take: 5,
        select: {
          id: true,
          internalNumber: true,
          status: true,
          createdAt: true,
          supplier: { select: { name: true } },
        },
      }),
      this.prisma.goodsReceipt.findMany({
        where: TenantPrisma.where(tenantId),
        orderBy: [{ createdAt: 'desc' }],
        take: 5,
        select: {
          id: true,
          internalNumber: true,
          receivedAt: true,
          createdAt: true,
          supplier: { select: { name: true } },
        },
      }),
      this.prisma.supplierInvoice.findMany({
        where: TenantPrisma.where(tenantId),
        orderBy: [{ createdAt: 'desc' }],
        take: 5,
        select: {
          id: true,
          internalNumber: true,
          invoiceDate: true,
          createdAt: true,
          totalGross: true,
          supplier: { select: { name: true } },
        },
      }),
    ]);

    return {
      items: [
        ...orders.map((item) => ({
          id: item.id,
          type: 'PURCHASE_ORDER',
          internalNumber: item.internalNumber,
          status: item.status,
          date: item.createdAt,
          supplierName: item.supplier?.name,
        })),
        ...receipts.map((item) => ({
          id: item.id,
          type: 'GOODS_RECEIPT',
          internalNumber: item.internalNumber,
          date: item.receivedAt,
          supplierName: item.supplier?.name,
        })),
        ...invoices.map((item) => ({
          id: item.id,
          type: 'SUPPLIER_INVOICE',
          internalNumber: item.internalNumber,
          date: item.invoiceDate,
          supplierName: item.supplier.name,
          totalGross: this.decimalToNumber(item.totalGross),
        })),
      ]
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .slice(0, 8),
    };
  }

  private async getEstimatedWorkOrderValue(
    tenantId: string,
    range: DashboardRange,
  ) {
    const { start } = this.rangeStart(range);
    const [openLabors, openParts, invoicedLabors, invoicedParts] =
      await Promise.all([
        this.prisma.workOrderServiceLabor.aggregate({
          where: TenantPrisma.where(tenantId, {
            workOrder: {
              invoicedAt: null,
              status: { in: OPEN_WORK_ORDER_STATUSES },
            },
          }),
          _sum: { subtotalSnapshot: true },
        }),
        this.prisma.workOrderPart.aggregate({
          where: TenantPrisma.where(tenantId, {
            workOrder: {
              invoicedAt: null,
              status: { in: OPEN_WORK_ORDER_STATUSES },
            },
          }),
          _sum: { subtotalSnapshot: true },
        }),
        this.prisma.workOrderServiceLabor.aggregate({
          where: TenantPrisma.where(tenantId, {
            workOrder: { invoicedAt: { gte: start } },
          }),
          _sum: { subtotalSnapshot: true },
        }),
        this.prisma.workOrderPart.aggregate({
          where: TenantPrisma.where(tenantId, {
            workOrder: { invoicedAt: { gte: start } },
          }),
          _sum: { subtotalSnapshot: true },
        }),
      ]);

    const openEstimated =
      this.decimalToNumber(openLabors._sum.subtotalSnapshot) +
      this.decimalToNumber(openParts._sum.subtotalSnapshot);
    const invoicedSnapshot =
      this.decimalToNumber(invoicedLabors._sum.subtotalSnapshot) +
      this.decimalToNumber(invoicedParts._sum.subtotalSnapshot);

    return {
      openEstimated,
      invoicedSnapshot,
      range,
    };
  }

  private todayRange() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start, end };
  }

  private rangeStart(range: DashboardRange) {
    const { start, end } = this.todayRange();
    if (range === '7d') start.setDate(start.getDate() - 6);
    if (range === '30d') start.setDate(start.getDate() - 29);
    return { start, end };
  }

  private countsByKey<T extends Record<string, unknown>>(
    rows: Array<T & { _count: { _all: number } }>,
    key: keyof T,
  ) {
    return rows.reduce<Record<string, number>>((acc, row) => {
      acc[String(row[key])] = row._count._all;
      return acc;
    }, {});
  }

  private vehicleLabel(entity: {
    vehiclePlateText?: string | null;
    vehicleBrandText?: string | null;
    vehicleModelText?: string | null;
    vehicle?: {
      plate: string;
      brand?: string | null;
      model?: string | null;
    } | null;
  }) {
    const plate = entity.vehicle?.plate ?? entity.vehiclePlateText ?? null;
    const model = entity.vehicle
      ? [entity.vehicle.brand, entity.vehicle.model].filter(Boolean).join(' ')
      : (temporaryVehicleLabel(
          entity.vehicleBrandText,
          entity.vehicleModelText,
        ) ?? '');
    if (!plate) return model || null;
    return model ? `${plate} · ${model}` : plate;
  }

  private timeEntryInclude() {
    return {
      user: {
        select: { id: true, email: true, displayName: true, role: true },
      },
      workOrder: {
        select: {
          id: true,
          internalNumber: true,
          vehiclePlateText: true,
          vehicleBrandText: true,
          vehicleModelText: true,
          customer: { select: { name: true } },
          vehicle: { select: { plate: true, brand: true, model: true } },
        },
      },
      workOrderService: { select: { id: true, name: true } },
    } satisfies Prisma.TimeEntryInclude;
  }

  private timeEntryView(
    entry: Prisma.TimeEntryGetPayload<{
      include: ReturnType<DashboardService['timeEntryInclude']>;
    }>,
  ) {
    return {
      id: entry.id,
      startedAt: entry.startedAt,
      finishedAt: entry.finishedAt,
      durationSeconds: this.entryDurationSeconds(entry),
      user: {
        id: entry.user.id,
        email: entry.user.email,
        displayName: entry.user.displayName,
        role: entry.user.role,
      },
      workOrder: {
        id: entry.workOrder.id,
        internalNumber: entry.workOrder.internalNumber,
        customerName: entry.workOrder.customer?.name,
        vehicleLabel: this.vehicleLabel(entry.workOrder),
      },
      workOrderService: entry.workOrderService,
    };
  }

  private totalTimeSeconds(
    entries: Array<{ startedAt: Date; finishedAt: Date | null }>,
  ) {
    return entries.reduce(
      (total, entry) => total + this.entryDurationSeconds(entry),
      0,
    );
  }

  private entryDurationSeconds(entry: {
    startedAt: Date;
    finishedAt: Date | null;
  }) {
    const finishedAt = entry.finishedAt ?? new Date();
    return Math.max(
      0,
      Math.floor((finishedAt.getTime() - entry.startedAt.getTime()) / 1000),
    );
  }

  private decimalToNumber(value?: Prisma.Decimal | null) {
    return value ? Number(value.toString()) : 0;
  }
}
