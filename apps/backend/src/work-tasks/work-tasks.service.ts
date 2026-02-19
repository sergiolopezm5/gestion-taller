import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateWorkTaskDto } from './dto/create-work-task.dto';
import { WorkTaskStatus } from '@prisma/client';

@Injectable()
export class WorkTasksService {
  constructor(private prisma: PrismaService) {}

  async listByWorkOrder(tenantId: string, workOrderId: string) {
    // asegurar que la WO pertenece al tenant
    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: workOrderId }),
      select: { id: true },
    });
    if (!wo) throw new NotFoundException('Work order not found');

    return this.prisma.workTask.findMany({
      where: TenantPrisma.where(tenantId, { workOrderId }),
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(tenantId: string, dto: CreateWorkTaskDto) {
    const wo = await this.prisma.workOrder.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.workOrderId }),
      select: { id: true },
    });
    if (!wo) throw new NotFoundException('Work order not found');

    if (dto.assignedUserId) {
      // validar que el usuario existe en el tenant
      const user = await this.prisma.user.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.assignedUserId }),
        select: { id: true },
      });
      if (!user) throw new BadRequestException('Assigned user not found');
    }

    return this.prisma.workTask.create({
      data: TenantPrisma.createData(tenantId, {
        workOrderId: dto.workOrderId,
        title: dto.title.trim(),
        description: dto.description?.trim(),
        type: dto.type?.trim(),
        assignedUserId: dto.assignedUserId ?? null,
      }),
    });
  }

  async updateStatus(tenantId: string, id: string, status: WorkTaskStatus) {
    const res = await this.prisma.workTask.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: { status },
    });
    if (res.count === 0) throw new NotFoundException('Work task not found');

    return this.prisma.workTask.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
  }

  async startTimer(tenantId: string, taskId: string, userId: string) {
    // 1) Obtener tarea y comprobar tenant
    const task = await this.prisma.workTask.findFirst({
      where: TenantPrisma.where(tenantId, { id: taskId }),
    });
    if (!task) throw new NotFoundException('Work task not found');

    // 2) Debe estar asignada al usuario (MVP)
    if (!task.assignedUserId || task.assignedUserId !== userId) {
      throw new ForbiddenException('Task is not assigned to you');
    }

    // 3) No permitir start si ya está iniciada
    if (task.startedAt && !task.finishedAt) {
      throw new BadRequestException('Task already running');
    }

    // 4) (Regla MVP) Un usuario solo puede tener 1 tarea activa
    const running = await this.prisma.workTask.findFirst({
      where: TenantPrisma.where(tenantId, {
        assignedUserId: userId,
        startedAt: { not: null },
        finishedAt: null,
      }),
      select: { id: true },
    });
    if (running) {
      throw new BadRequestException('You already have a running task');
    }

    // 5) Arrancar: startedAt=now, finishedAt=null
    return this.prisma.workTask.update({
      where: { id: task.id },
      data: {
        startedAt: new Date(),
        finishedAt: null,
        status: 'IN_PROGRESS',
      },
    });
  }

  async stopTimer(tenantId: string, taskId: string, userId: string) {
    const task = await this.prisma.workTask.findFirst({
      where: TenantPrisma.where(tenantId, { id: taskId }),
    });
    if (!task) throw new NotFoundException('Work task not found');

    if (!task.assignedUserId || task.assignedUserId !== userId) {
      throw new ForbiddenException('Task is not assigned to you');
    }

    if (!task.startedAt || task.finishedAt) {
      throw new BadRequestException('Task is not running');
    }

    const now = new Date();
    const diffMs = now.getTime() - task.startedAt.getTime();
    const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));

    return this.prisma.workTask.update({
      where: { id: task.id },
      data: {
        finishedAt: now,
        startedAt: null, // dejamos null para indicar “no está corriendo”
        minutesSpent: task.minutesSpent + diffMinutes,
        //status: 'DONE', // MVP: parar = terminado (si prefieres, lo cambiamos)
      },
    });
  }
}
