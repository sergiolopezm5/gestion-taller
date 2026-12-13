import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';

type PlateData = {
  brand?: string;
  model?: string;
  year?: number;
  fuelType?: string;
  color?: string;
  vin?: string;
  engineCc?: number;
  engineType?: string;
};

@Injectable()
export class VehiclesService {
  constructor(private prisma: PrismaService) {}

  async list(tenantId: string, customerId?: string, search?: string) {
    const searchFilter = search
      ? {
          OR: [
            { plate: { contains: search, mode: 'insensitive' as const } },
            { brand: { contains: search, mode: 'insensitive' as const } },
            { model: { contains: search, mode: 'insensitive' as const } },
            { vin: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    return this.prisma.vehicle.findMany({
      where: TenantPrisma.where(
        tenantId,
        customerId ? { customerId, ...searchFilter } : searchFilter,
      ),
      include: {
        customer: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        customer: { select: { id: true, name: true, phone: true, nif: true } },
      },
    });

    if (!vehicle) throw new NotFoundException('Vehicle not found');

    return vehicle;
  }

  async create(tenantId: string, dto: CreateVehicleDto) {
    const customer = await this.prisma.customer.findFirst({
      where: TenantPrisma.where(tenantId, { id: dto.customerId }),
      select: { id: true },
    });

    if (!customer) throw new NotFoundException('Customer not found');

    return this.prisma.vehicle.create({
      data: TenantPrisma.createData(tenantId, {
        customerId: dto.customerId,
        plate: dto.plate.toUpperCase().trim(),
        brand: dto.brand?.trim(),
        model: dto.model?.trim(),
        vin: dto.vin?.trim(),
        year: dto.year,
        color: dto.color?.trim(),
        fuelType: dto.fuelType,
        engineCc: dto.engineCc,
        engineType: dto.engineType?.trim(),
        notes: dto.notes?.trim(),
        itvExpiryDate: dto.itvExpiryDate
          ? new Date(dto.itvExpiryDate)
          : undefined,
        insuranceExpiryDate: dto.insuranceExpiryDate
          ? new Date(dto.insuranceExpiryDate)
          : undefined,
        currentKm: dto.currentKm,
      }),
    });
  }

  async update(tenantId: string, id: string, dto: UpdateVehicleDto) {
    const result = await this.prisma.vehicle.updateMany({
      where: TenantPrisma.where(tenantId, { id }),
      data: {
        ...(dto.plate !== undefined
          ? { plate: dto.plate.toUpperCase().trim() }
          : {}),
        ...(dto.brand !== undefined ? { brand: dto.brand.trim() || null } : {}),
        ...(dto.model !== undefined ? { model: dto.model.trim() || null } : {}),
        ...(dto.vin !== undefined ? { vin: dto.vin.trim() || null } : {}),
        ...(dto.year !== undefined ? { year: dto.year } : {}),
        ...(dto.color !== undefined ? { color: dto.color.trim() || null } : {}),
        ...(dto.fuelType !== undefined ? { fuelType: dto.fuelType } : {}),
        ...(dto.engineCc !== undefined ? { engineCc: dto.engineCc } : {}),
        ...(dto.engineType !== undefined
          ? { engineType: dto.engineType.trim() || null }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
        ...(dto.itvExpiryDate !== undefined
          ? {
              itvExpiryDate: dto.itvExpiryDate
                ? new Date(dto.itvExpiryDate)
                : null,
            }
          : {}),
        ...(dto.insuranceExpiryDate !== undefined
          ? {
              insuranceExpiryDate: dto.insuranceExpiryDate
                ? new Date(dto.insuranceExpiryDate)
                : null,
            }
          : {}),
        ...(dto.currentKm !== undefined ? { currentKm: dto.currentKm } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Vehicle not found');
    }

    return this.prisma.vehicle.findFirst({
      where: TenantPrisma.where(tenantId, { id }),
      include: {
        customer: { select: { id: true, name: true, phone: true, nif: true } },
      },
    });
  }

  async lookupPlate(
    tenantId: string,
    plate: string,
  ): Promise<PlateData | null> {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { plateLookupAllowed: true, plateLookupEnabled: true },
    });

    if (!settings?.plateLookupAllowed || !settings?.plateLookupEnabled)
      return null;

    const provider = process.env.PLATE_LOOKUP_PROVIDER;
    const apiKey = process.env.PLATE_LOOKUP_API_KEY;
    if (!provider || !apiKey) return null;

    try {
      if (provider === 'openapi')
        return await this.lookupViaOpenApi(plate, apiKey);
      if (provider === 'rapidapi')
        return await this.lookupViaRapidApi(plate, apiKey);
    } catch {
      return null;
    }
    return null;
  }

  private async lookupViaOpenApi(
    plate: string,
    apiKey: string,
  ): Promise<PlateData | null> {
    const res = await fetch(`https://automotive.openapi.com/ES-car/${plate}`, {
      headers: { 'X-API-Key': apiKey },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return this.normalizeOpenApi(data);
  }

  private async lookupViaRapidApi(
    plate: string,
    apiKey: string,
  ): Promise<PlateData | null> {
    const host = 'matriculas-espana1.p.rapidapi.com';
    const res = await fetch(
      `https://${host}/es?plate=${encodeURIComponent(plate)}`,
      {
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    // API returns an array; take first element
    const item = Array.isArray(data) ? data[0] : data;
    if (!item) return null;
    return this.normalizeRapidApi(item);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private normalizeOpenApi(data: any): PlateData {
    return {
      brand: data.make ?? data.brand,
      model: data.model,
      year: data.year ? Number(data.year) : undefined,
      fuelType: this.mapFuelType(data.fuel ?? data.fuelType),
      color: data.color,
      vin: data.vin,
      engineCc: data.engine_size ? Number(data.engine_size) : undefined,
      engineType: data.engine_code ?? data.engineType,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private normalizeRapidApi(data: any): PlateData {
    // FECHA_MATRICULACION format: "DD/MM/YYYY"
    let year: number | undefined;
    if (data.FECHA_MATRICULACION) {
      const parts = String(data.FECHA_MATRICULACION).split('/');
      if (parts.length === 3) year = Number(parts[2]);
    }
    return {
      brand: data.MARCA ?? data.marca,
      model: data.MODELO ?? data.modelo,
      year,
      fuelType: this.mapFuelType(
        data.COMBUSTIBLE ?? data.combustible ?? data.INYECCION,
      ),
      color: data.COLOR ?? data.color,
      vin: data.VIN ?? data.bastidor,
      engineCc: data.CILINDRADA ? Number(data.CILINDRADA) : undefined,
      engineType: data.MOTOR ?? data.motor,
    };
  }

  private mapFuelType(raw?: string): string | undefined {
    if (!raw) return undefined;
    const s = raw.toUpperCase();
    if (s.includes('DIESEL') || s.includes('DIÉSEL')) return 'DIESEL';
    if (s.includes('ELEC')) return 'ELECTRIC';
    if (s.includes('HIBRIDO') || s.includes('HÍBRIDO') || s.includes('HYBRID'))
      return 'HYBRID';
    if (s.includes('GLP') || s.includes('GAS')) return 'LPG';
    if (s.includes('GASOL') || s.includes('BENCIN') || s.includes('PETROL'))
      return 'GASOLINE';
    return 'OTHER';
  }

  async remove(tenantId: string, id: string) {
    const woCount = await this.prisma.workOrder.count({
      where: { vehicleId: id, tenantId },
    });

    if (woCount > 0) {
      throw new ConflictException(
        'No se puede eliminar el vehículo porque tiene órdenes de trabajo asociadas',
      );
    }

    const result = await this.prisma.vehicle.deleteMany({
      where: TenantPrisma.where(tenantId, { id }),
    });

    if (result.count === 0) {
      throw new NotFoundException('Vehicle not found');
    }

    return { success: true };
  }
}
