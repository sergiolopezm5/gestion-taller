import { validateWeeklySchedule } from '../capacity/weekly-schedule';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import {
  Prisma,
  Role,
  WorkOrderCardMode,
  WorkflowViewMode,
} from '@prisma/client';
import { UpdateWorkOrderCardPrefsDto } from './dto/update-work-order-card-prefs.dto';
import { UpdateWorkflowUiPrefsDto } from './dto/update-workflow-ui-prefs.dto';
import { CreateTenantUserDto } from './dto/create-tenant-user.dto';
import { UpdateTenantUserDto } from './dto/update-tenant-user.dto';

const DEFAULT_WORK_ORDER_CARD_PREFS = {
  mode: WorkOrderCardMode.STANDARD,
  visibleFields: [
    'status',
    'priority',
    'tags',
    'customer.name',
    'customer.phone',
    'vehicle.plate',
    'vehicle.brandModel',
    'km',
    'consentGiven',
  ],
  fieldOrder: [
    'status',
    'priority',
    'tags',
    'customer.name',
    'customer.phone',
    'vehicle.plate',
    'vehicle.brandModel',
    'vehicle.vin',
    'km',
    'consentGiven',
  ],
} as const;

const DEFAULT_WORKFLOW_UI_PREFS = {
  workflowViewMode: WorkflowViewMode.TODAY,
  workflowListVisibleColumns: [
    'orderId',
    'customerName',
    'vehiclePlate',
    'status',
    'createdAt',
  ],
} as const;

const WORKFLOW_LIST_COLUMN_KEYS = new Set([
  'orderId',
  'customerName',
  'vehiclePlate',
  'vehicleBrandModel',
  'status',
  'tags',
  'km',
  'consentGiven',
  'createdAt',
  'updatedAt',
]);

const HISTORICAL_USER_REFERENCE_MESSAGES = {
  appointmentsCreated:
    'No se puede eliminar el usuario porque tiene citas creadas.',
  timeEntries:
    'No se puede eliminar el usuario porque tiene fichajes registrados.',
  workOrderServiceLabors:
    'No se puede eliminar el usuario porque tiene mano de obra asignada.',
  completedInspections:
    'No se puede eliminar el usuario porque tiene inspecciones completadas.',
} as const;

const TENANT_USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  createdAt: true,
  isSchedulable: true,
  calendarColor: true,
  productivityPercent: true,
  weeklySchedule: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  createUser(data: {
    email: string;
    displayName?: string;
    passwordHash: string;
    tenantId: string;
    role: Role;
  }) {
    return this.prisma.user.create({
      data: {
        email: data.email,
        displayName: data.displayName,
        password: data.passwordHash,
        tenantId: data.tenantId,
        role: data.role,
      },
    });
  }

  private planningData(
    dto: Pick<
      UpdateTenantUserDto,
      | 'isSchedulable'
      | 'calendarColor'
      | 'productivityPercent'
      | 'weeklySchedule'
    >,
  ) {
    return {
      isSchedulable: dto.isSchedulable,
      calendarColor:
        dto.calendarColor === undefined
          ? undefined
          : (dto.calendarColor?.toUpperCase() ?? null),
      productivityPercent: dto.productivityPercent,
      weeklySchedule:
        dto.weeklySchedule === undefined
          ? undefined
          : dto.weeklySchedule === null
            ? Prisma.DbNull
            : (validateWeeklySchedule(
                dto.weeklySchedule,
              ) as Prisma.InputJsonValue),
    };
  }

  async listTenantUsers(tenantId: string) {
    return this.prisma.user.findMany({
      where: { tenantId },
      select: TENANT_USER_SELECT,
      orderBy: [{ role: 'asc' }, { email: 'asc' }],
    });
  }

  async createTenantUser(tenantId: string, dto: CreateTenantUserDto) {
    await this.ensureEmailAvailable(dto.email);

    const passwordHash = await bcrypt.hash(dto.password, 10);

    return this.prisma.user.create({
      data: {
        email: dto.email,
        displayName: dto.displayName?.trim() || null,
        password: passwordHash,
        tenantId,
        role: dto.role,
        ...this.planningData(dto),
        // Por defecto los mecánicos reciben trabajo en la agenda.
        isSchedulable: dto.isSchedulable ?? dto.role === Role.MECHANIC,
      },
      select: TENANT_USER_SELECT,
    });
  }

  async updateTenantUser(
    tenantId: string,
    userId: string,
    dto: UpdateTenantUserDto,
  ) {
    const user = await this.getTenantUserOrThrow(tenantId, userId);

    if (dto.email && dto.email !== user.email) {
      await this.ensureEmailAvailable(dto.email);
    }

    if (
      dto.role &&
      user.role === Role.SUPERADMIN &&
      dto.role !== Role.SUPERADMIN
    ) {
      await this.ensureMultipleSuperAdmins(tenantId);
    }

    return this.prisma.user.update({
      where: { id: user.id },
      data: {
        email: dto.email,
        displayName:
          dto.displayName === undefined
            ? undefined
            : dto.displayName.trim() || null,
        role: dto.role,
        // T-0046 (SEC-05): cambiar el rol cierra las sesiones abiertas de ese usuario.
        tokenVersion:
          dto.role && dto.role !== user.role ? { increment: 1 } : undefined,
        ...this.planningData(dto),
      },
      select: TENANT_USER_SELECT,
    });
  }

  async deleteTenantUser(
    tenantId: string,
    actorUserId: string,
    userId: string,
  ) {
    const user = await this.getTenantUserOrThrow(tenantId, userId);

    if (user.id === actorUserId) {
      throw new ForbiddenException('No puedes eliminar tu propio usuario.');
    }

    if (user.role === Role.SUPERADMIN) {
      await this.ensureMultipleSuperAdmins(tenantId);
    }

    const referenceCounts = await this.getHistoricalReferenceCounts(user.id);
    const blockingMessage = this.getBlockingReferenceMessage(referenceCounts);

    if (blockingMessage) {
      throw new BadRequestException(blockingMessage);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userWorkOrderCardPrefs.deleteMany({
        where: {
          tenantId,
          userId: user.id,
        },
      });

      await tx.user.delete({
        where: {
          id: user.id,
        },
      });
    });

    return { success: true };
  }

  async listAssignableUsers(tenantId: string) {
    return this.prisma.user.findMany({
      where: {
        tenantId,
        OR: [
          { isSchedulable: true },
          { role: { in: [Role.SUPERADMIN, Role.ADMIN, Role.MECHANIC] } },
        ],
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        isSchedulable: true,
        calendarColor: true,
      },
      orderBy: [
        { isSchedulable: 'desc' },
        { displayName: 'asc' },
        { email: 'asc' },
      ],
    });
  }

  async getWorkOrderCardPrefs(tenantId: string, userId: string) {
    const prefs = await this.prisma.userWorkOrderCardPrefs.findFirst({
      where: {
        tenantId,
        userId,
      },
    });

    if (!prefs) {
      return this.buildDefaultWorkOrderCardPrefs(tenantId, userId);
    }

    return {
      id: prefs.id,
      tenantId: prefs.tenantId,
      userId: prefs.userId,
      mode: prefs.mode,
      visibleFields: this.asStringArray(
        prefs.visibleFields,
        DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields,
      ),
      fieldOrder: this.asStringArray(
        prefs.fieldOrder,
        DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder,
      ),
      workflowViewMode:
        prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(
        prefs.workflowListVisibleColumns,
      ),
      updatedAt: prefs.updatedAt,
      isDefault: false,
    };
  }

  async updateWorkOrderCardPrefs(
    tenantId: string,
    userId: string,
    dto: UpdateWorkOrderCardPrefsDto,
  ) {
    const prefs = await this.prisma.userWorkOrderCardPrefs.upsert({
      where: {
        tenantId_userId: {
          tenantId,
          userId,
        },
      },
      update: {
        mode: dto.mode,
        visibleFields: dto.visibleFields,
        fieldOrder: dto.fieldOrder ?? null,
      },
      create: {
        tenantId,
        userId,
        mode: dto.mode,
        visibleFields: dto.visibleFields,
        fieldOrder: dto.fieldOrder ?? null,
      },
    });

    return {
      id: prefs.id,
      tenantId: prefs.tenantId,
      userId: prefs.userId,
      mode: prefs.mode,
      visibleFields: this.asStringArray(
        prefs.visibleFields,
        DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields,
      ),
      fieldOrder: this.asStringArray(
        prefs.fieldOrder,
        DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder,
      ),
      workflowViewMode:
        prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(
        prefs.workflowListVisibleColumns,
      ),
      updatedAt: prefs.updatedAt,
      isDefault: false,
    };
  }

  async updateWorkflowUiPrefs(
    tenantId: string,
    userId: string,
    dto: UpdateWorkflowUiPrefsDto,
  ) {
    if (
      dto.workflowViewMode === undefined &&
      dto.workflowListVisibleColumns === undefined
    ) {
      throw new BadRequestException(
        'At least one workflow UI preference field is required',
      );
    }

    const data: Record<string, unknown> = {};

    if (dto.workflowViewMode !== undefined) {
      data.workflowViewMode = dto.workflowViewMode;
    }

    if (dto.workflowListVisibleColumns !== undefined) {
      data.workflowListVisibleColumns = this.sanitizeWorkflowListColumns(
        dto.workflowListVisibleColumns,
      );
    }

    const prefs = await this.prisma.userWorkOrderCardPrefs.upsert({
      where: {
        tenantId_userId: {
          tenantId,
          userId,
        },
      },
      update: data,
      create: {
        tenantId,
        userId,
        mode: DEFAULT_WORK_ORDER_CARD_PREFS.mode,
        visibleFields: [...DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields],
        fieldOrder: [...DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder],
        workflowViewMode:
          (data.workflowViewMode as WorkflowViewMode | undefined) ??
          DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
        workflowListVisibleColumns: (data.workflowListVisibleColumns as
          | string[]
          | undefined) ?? [
          ...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns,
        ],
      },
    });

    return {
      workflowViewMode:
        prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(
        prefs.workflowListVisibleColumns,
      ),
      updatedAt: prefs.updatedAt,
    };
  }

  async resetWorkflowUiPrefs(tenantId: string, userId: string) {
    const prefs = await this.prisma.userWorkOrderCardPrefs.upsert({
      where: {
        tenantId_userId: {
          tenantId,
          userId,
        },
      },
      update: {
        workflowViewMode: DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
        workflowListVisibleColumns: [
          ...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns,
        ],
      },
      create: {
        tenantId,
        userId,
        mode: DEFAULT_WORK_ORDER_CARD_PREFS.mode,
        visibleFields: [...DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields],
        fieldOrder: [...DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder],
        workflowViewMode: DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
        workflowListVisibleColumns: [
          ...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns,
        ],
      },
    });

    return {
      workflowViewMode:
        prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(
        prefs.workflowListVisibleColumns,
      ),
      updatedAt: prefs.updatedAt,
    };
  }

  async resetWorkOrderCardPrefs(tenantId: string, userId: string) {
    await this.prisma.userWorkOrderCardPrefs.deleteMany({
      where: { tenantId, userId },
    });

    return this.buildDefaultWorkOrderCardPrefs(tenantId, userId);
  }

  private buildDefaultWorkOrderCardPrefs(tenantId: string, userId: string) {
    return {
      tenantId,
      userId,
      mode: DEFAULT_WORK_ORDER_CARD_PREFS.mode,
      visibleFields: [...DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields],
      fieldOrder: [...DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder],
      workflowViewMode: DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: [
        ...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns,
      ],
      updatedAt: null,
      isDefault: true,
    };
  }

  private asStringArray(value: unknown, fallback: readonly string[]) {
    if (!Array.isArray(value)) return [...fallback];
    return value.filter((item): item is string => typeof item === 'string');
  }

  private asWorkflowListColumns(value: unknown) {
    return this.sanitizeWorkflowListColumns(
      Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string')
        : [],
    );
  }

  private sanitizeWorkflowListColumns(value: string[]) {
    const filtered = value.filter((key) => WORKFLOW_LIST_COLUMN_KEYS.has(key));
    if (filtered.length === 0) {
      return [...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns];
    }
    return [...new Set(filtered)];
  }

  private async getTenantUserOrThrow(tenantId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        tenantId,
      },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    return user;
  }

  private async ensureEmailAvailable(email: string) {
    const existing = await this.findByEmail(email);

    if (existing) {
      throw new ConflictException('Ya existe un usuario con ese email.');
    }
  }

  private async ensureMultipleSuperAdmins(tenantId: string) {
    const superAdminCount = await this.prisma.user.count({
      where: {
        tenantId,
        role: Role.SUPERADMIN,
      },
    });

    if (superAdminCount <= 1) {
      throw new BadRequestException(
        'El tenant debe conservar al menos un usuario con rol SUPERADMIN.',
      );
    }
  }

  private async getHistoricalReferenceCounts(userId: string) {
    const [
      appointmentsCreated,
      timeEntries,
      workOrderServiceLabors,
      completedInspections,
    ] = await Promise.all([
      this.prisma.appointment.count({
        where: {
          createdByUserId: userId,
        },
      }),
      this.prisma.timeEntry.count({
        where: { userId },
      }),
      this.prisma.workOrderServiceLabor.count({
        where: {
          mechanicId: userId,
        },
      }),
      this.prisma.workOrderInspection.count({
        where: {
          completedById: userId,
        },
      }),
    ]);

    return {
      appointmentsCreated,
      timeEntries,
      workOrderServiceLabors,
      completedInspections,
    };
  }

  private getBlockingReferenceMessage(referenceCounts: {
    appointmentsCreated: number;
    timeEntries: number;
    workOrderServiceLabors: number;
    completedInspections: number;
  }) {
    if (referenceCounts.appointmentsCreated > 0) {
      return HISTORICAL_USER_REFERENCE_MESSAGES.appointmentsCreated;
    }

    if (referenceCounts.timeEntries > 0) {
      return HISTORICAL_USER_REFERENCE_MESSAGES.timeEntries;
    }

    if (referenceCounts.workOrderServiceLabors > 0) {
      return HISTORICAL_USER_REFERENCE_MESSAGES.workOrderServiceLabors;
    }

    if (referenceCounts.completedInspections > 0) {
      return HISTORICAL_USER_REFERENCE_MESSAGES.completedInspections;
    }

    return null;
  }
}
