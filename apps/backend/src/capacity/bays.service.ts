import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateBayDto, UpdateBayDto } from './dto/capacity.dto';

@Injectable()
export class BaysService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string, includeInactive = true) {
    return this.prisma.bay.findMany({
      where: TenantPrisma.where(
        tenantId,
        includeInactive ? {} : { isActive: true },
      ),
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
  }

  async create(tenantId: string, dto: CreateBayDto) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    const position = await this.prisma.bay.count({
      where: TenantPrisma.where(tenantId),
    });
    try {
      return await this.prisma.bay.create({
        data: TenantPrisma.createData(tenantId, {
          name,
          type: dto.type,
          position,
        }),
      });
    } catch (error) {
      this.rethrowUnique(error, name);
    }
  }

  async update(tenantId: string, id: string, dto: UpdateBayDto) {
    const bay = await this.prisma.bay.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
    });
    if (!bay) throw new NotFoundException('Elevador no encontrado');
    const name = dto.name?.trim();
    if (dto.name !== undefined && !name)
      throw new BadRequestException('El nombre es obligatorio');
    try {
      return await this.prisma.bay.update({
        where: { id },
        data: {
          ...(name ? { name } : {}),
          ...(dto.type ? { type: dto.type } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.position !== undefined ? { position: dto.position } : {}),
        },
      });
    } catch (error) {
      this.rethrowUnique(error, name ?? bay.name);
    }
  }

  private rethrowUnique(error: unknown, name: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(
        `Ya existe un elevador o puesto llamado "${name}"`,
      );
    }
    throw error;
  }
}
