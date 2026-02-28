import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Role, WorkOrderCardMode, WorkflowViewMode } from '@prisma/client';
import { UpdateWorkOrderCardPrefsDto } from './dto/update-work-order-card-prefs.dto';
import { UpdateWorkflowUiPrefsDto } from './dto/update-workflow-ui-prefs.dto';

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
  workflowViewMode: WorkflowViewMode.COLUMNS,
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
    passwordHash: string;
    tenantId: string;
    role: Role;
  }) {
    return this.prisma.user.create({
      data: {
        email: data.email,
        password: data.passwordHash,
        tenantId: data.tenantId,
        role: data.role,
      },
    });
  }

  async listAssignableUsers(tenantId: string) {
    return this.prisma.user.findMany({
      where: {
        tenantId,
        role: { in: [Role.ADMIN, Role.MECHANIC] },
      },
      select: {
        id: true,
        email: true,
        role: true,
      },
      orderBy: [{ role: 'asc' }, { email: 'asc' }],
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
      visibleFields: this.asStringArray(prefs.visibleFields, DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields),
      fieldOrder: this.asStringArray(prefs.fieldOrder, DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder),
      workflowViewMode: prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(prefs.workflowListVisibleColumns),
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
      visibleFields: this.asStringArray(prefs.visibleFields, DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields),
      fieldOrder: this.asStringArray(prefs.fieldOrder, DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder),
      workflowViewMode: prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(prefs.workflowListVisibleColumns),
      updatedAt: prefs.updatedAt,
      isDefault: false,
    };
  }

  async updateWorkflowUiPrefs(
    tenantId: string,
    userId: string,
    dto: UpdateWorkflowUiPrefsDto,
  ) {
    if (dto.workflowViewMode === undefined && dto.workflowListVisibleColumns === undefined) {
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
        workflowListVisibleColumns:
          (data.workflowListVisibleColumns as string[] | undefined) ??
          [...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns],
      },
    });

    return {
      workflowViewMode: prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(prefs.workflowListVisibleColumns),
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
        workflowListVisibleColumns: [...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns],
      },
      create: {
        tenantId,
        userId,
        mode: DEFAULT_WORK_ORDER_CARD_PREFS.mode,
        visibleFields: [...DEFAULT_WORK_ORDER_CARD_PREFS.visibleFields],
        fieldOrder: [...DEFAULT_WORK_ORDER_CARD_PREFS.fieldOrder],
        workflowViewMode: DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
        workflowListVisibleColumns: [...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns],
      },
    });

    return {
      workflowViewMode: prefs.workflowViewMode ?? DEFAULT_WORKFLOW_UI_PREFS.workflowViewMode,
      workflowListVisibleColumns: this.asWorkflowListColumns(prefs.workflowListVisibleColumns),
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
      workflowListVisibleColumns: [...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns],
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
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [],
    );
  }

  private sanitizeWorkflowListColumns(value: string[]) {
    const filtered = value.filter((key) => WORKFLOW_LIST_COLUMN_KEYS.has(key));
    if (filtered.length === 0) {
      return [...DEFAULT_WORKFLOW_UI_PREFS.workflowListVisibleColumns];
    }
    return [...new Set(filtered)];
  }
}
