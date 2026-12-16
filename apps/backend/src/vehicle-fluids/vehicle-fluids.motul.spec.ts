import { BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FluidProfileStore } from './fluid-profile.store';
import { FluidsLimiterService } from './fluids-limiter.service';
import { IadaCatalogCache, IadaTenantCache } from './iada-cache';
import { IadaService } from './iada.service';
import {
  FluidComponent,
  FluidSourceName,
  FluidsProvider,
  FluidVariant,
} from './lib/fluid-profile.types';
import { IadaFluidsProvider } from './providers/iada.provider';
import { FakeFluidsPrisma } from './testing/fake-fluids-prisma';
import { VariantCache } from './variant-cache';
import { VehicleFluidsService } from './vehicle-fluids.service';

/**
 * T-0088: Motul reutiliza el id de vehículo de un perfil Castrol guardado por el MISMO taller
 * (sin buscar por matrícula ni gastar cupo), queda fuera de la cascada y no cruza con IADA al
 * elegir un vehículo reutilizado.
 */

const T1 = 'tenant-1';
const T2 = 'tenant-2';
const U1 = { userId: 'user-1' };
const PLATE = '5502NCV';
const LABEL = 'Audi (EU) A5 50 TDI quattro (210 kW) (2020-2025)';

const variant = (id: string, label = `Audi ${id}`): FluidVariant => ({
  sourceVehicleId: id,
  make: 'Audi',
  model: 'A5',
  type: id,
  label,
});

const component = (label = 'Motor'): FluidComponent => ({
  kind: 'ENGINE_OIL',
  label,
  capacityText: '6,1 L',
  capacityL: 6.1,
  notes: [],
  products: [{ name: 'MOTUL 8100', role: 'RECOMMENDED', productId: '17724' }],
});

class FakeProvider implements FluidsProvider {
  configured = true;
  plateSearchBlocked?: () => boolean;
  variants: FluidVariant[] = [];
  searchByPlate = jest.fn<Promise<FluidVariant[]>, [string]>(
    async () => this.variants,
  );
  getProfile = jest.fn<Promise<FluidComponent[]>, [string]>(async () => [
    component(),
  ]);
  constructor(readonly source: FluidSourceName) {}
  isConfigured() {
    return this.configured;
  }
}

describe('VehicleFluidsService con Motul', () => {
  let castrol: FakeProvider;
  let total: FakeProvider;
  let motul: FakeProvider;
  let prisma: FakeFluidsPrisma;
  let limiter: FluidsLimiterService;
  let iada: IadaService;
  let service: VehicleFluidsService;
  let clock: { now: number };
  let fetchSpy: jest.SpyInstance;
  let acquire: jest.SpyInstance;
  let cross: jest.SpyInstance;

  const profileRow = (
    tenantId: string,
    source: string,
    id: string,
    label = LABEL,
    plate = PLATE,
  ) =>
    prisma.profiles.push({
      id: `p-${prisma.profiles.length}`,
      tenantId,
      plate,
      source,
      sourceVehicleId: id,
      vehicleLabel: label,
      fetchedAt: new Date(1_800_000_000_000),
      createdById: 'u',
      data: { v: 2, components: [component()] },
    });

  beforeEach(() => {
    castrol = new FakeProvider('CASTROL');
    total = new FakeProvider('TOTALENERGIES');
    motul = new FakeProvider('MOTUL');
    prisma = new FakeFluidsPrisma();
    prisma.setSettings(T1, true, true);
    prisma.setSettings(T2, true, true);
    clock = { now: 1_800_000_000_000 };
    const now = () => clock.now;
    limiter = new FluidsLimiterService(now);
    const store = new FluidProfileStore(
      prisma as unknown as PrismaService,
      now,
    );
    iada = new IadaService(
      store,
      limiter,
      new IadaFluidsProvider(),
      new IadaCatalogCache(now),
      new IadaTenantCache(now),
    );
    service = new VehicleFluidsService(
      store,
      limiter,
      new VariantCache(now),
      [castrol, total, motul],
      iada,
    );
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchSpy = jest.spyOn(global, 'fetch');
    acquire = jest.spyOn(limiter, 'acquire');
    cross = jest.spyOn(iada, 'crossFrom');
  });
  afterEach(() => jest.restoreAllMocks());

  describe('reutilización del vehículo guardado', () => {
    it('con un perfil CASTROL del mismo taller: OK con 1 variante, sin buscar ni gastar cupo', async () => {
      profileRow(T1, 'CASTROL', '144886');
      const r = await service.lookup(T1, '5502 ncv', 'MOTUL');
      expect(r).toEqual({
        status: 'OK',
        source: 'MOTUL',
        variants: [
          {
            sourceVehicleId: '144886',
            make: '',
            model: '',
            type: LABEL,
            label: LABEL,
          },
        ],
      });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
      expect(acquire).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('prefiere el perfil MOTUL propio sobre el de CASTROL', async () => {
      profileRow(T1, 'CASTROL', '111', 'Castrol coche');
      profileRow(T1, 'MOTUL', '222', 'Motul coche');
      const r = await service.lookup(T1, PLATE, 'MOTUL');
      expect(r).toMatchObject({
        status: 'OK',
        variants: [{ sourceVehicleId: '222', label: 'Motul coche' }],
      });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
    });

    it('las consultas a la BD llevan el tenantId del llamante', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'MOTUL');
      const where = prisma.wheres.find(
        (w) => w.op === 'profile.findMany',
      )!.where;
      expect(where).toMatchObject({ tenantId: T1, plate: PLATE });
    });

    it('select con la variante reutilizada: guarda el perfil MOTUL y el cruce con IADA es SKIPPED', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'MOTUL');
      const r = await service.select(T1, U1, PLATE, 'MOTUL', '144886');
      expect(r).toMatchObject({
        status: 'OK',
        iada: { status: 'SKIPPED' },
        profile: {
          source: 'MOTUL',
          sourceVehicleId: '144886',
          vehicleLabel: LABEL,
        },
      });
      expect(r.status === 'OK' && r.iada).toEqual({ status: 'SKIPPED' });
      expect(motul.getProfile).toHaveBeenCalledWith('144886');
      expect(cross).not.toHaveBeenCalled();
      expect(
        prisma.profiles.find((p) => p.tenantId === T1 && p.source === 'MOTUL'),
      ).toMatchObject({ sourceVehicleId: '144886', plate: PLATE });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
    });

    it('una vez guardado el perfil MOTUL, el siguiente lookup reutiliza ese', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'MOTUL');
      await service.select(T1, U1, PLATE, 'MOTUL', '144886');
      const again = await service.lookup(T1, PLATE, 'MOTUL');
      expect(again).toMatchObject({ status: 'OK', source: 'MOTUL' });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
    });

    it('el id sale de la BD: un id inventado en select es 400 aunque haya reutilización', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'MOTUL');
      await expect(
        service.select(T1, U1, PLATE, 'MOTUL', '999999'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(motul.getProfile).not.toHaveBeenCalled();
    });

    it('aislamiento: el perfil CASTROL del taller B no sirve al A, que busca por matrícula', async () => {
      profileRow(T2, 'CASTROL', '144886');
      motul.variants = [variant('777')];
      const r = await service.lookup(T1, PLATE, 'MOTUL');
      expect(r).toMatchObject({
        status: 'OK',
        variants: [{ sourceVehicleId: '777' }],
      });
      expect(motul.searchByPlate).toHaveBeenCalledWith(PLATE);
      expect(acquire).toHaveBeenCalledTimes(1);
      for (const w of prisma.wheres.filter((x) => x.op === 'profile.findMany'))
        expect(w.where.tenantId).toBe(T1);
    });

    it('aislamiento: el taller B no puede elegir la variante reutilizada del A', async () => {
      profileRow(T1, 'CASTROL', '144886');
      await service.lookup(T1, PLATE, 'MOTUL');
      await expect(
        service.select(T2, { userId: 'user-2' }, PLATE, 'MOTUL', '144886'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.profiles.some((p) => p.tenantId === T2)).toBe(false);
    });

    it('un perfil Castrol de otra matrícula no se reutiliza', async () => {
      profileRow(T1, 'CASTROL', '144886', LABEL, '1234BCD');
      motul.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'MOTUL');
      expect(motul.searchByPlate).toHaveBeenCalledTimes(1);
    });

    it('un perfil de TotalEnergies o IADA no se reutiliza (sus ids no son los de Motul)', async () => {
      profileRow(T1, 'TOTALENERGIES', 'FawEcBVf0');
      profileRow(T1, 'IADA', 'abc123');
      motul.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'MOTUL');
      expect(motul.searchByPlate).toHaveBeenCalledTimes(1);
    });

    it('Motul sin configurar no reutiliza: UNAVAILABLE y sin red', async () => {
      motul.configured = false;
      profileRow(T1, 'CASTROL', '144886');
      const r = await service.lookup(T1, PLATE, 'MOTUL');
      expect(r).toEqual({ status: 'UNAVAILABLE', tried: [] });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('con los interruptores apagados no reutiliza: DISABLED', async () => {
      prisma.setSettings(T1, true, false);
      profileRow(T1, 'CASTROL', '144886');
      expect(await service.lookup(T1, PLATE, 'MOTUL')).toEqual({
        status: 'DISABLED',
      });
    });

    it('la matrícula inválida es 400 antes de mirar la BD', async () => {
      await expect(service.lookup(T1, 'HOLA', 'MOTUL')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.vehicleFluidProfile.findMany).not.toHaveBeenCalled();
    });
  });

  describe('búsqueda por matrícula de Motul (sin perfil que reutilizar)', () => {
    it('lookup MOTUL busca, gasta cupo y devuelve sus variantes', async () => {
      motul.variants = [variant('1'), variant('2')];
      const r = await service.lookup(T1, PLATE, 'MOTUL');
      expect(r).toMatchObject({ status: 'OK', source: 'MOTUL' });
      expect(acquire).toHaveBeenCalledTimes(1);
      expect(castrol.searchByPlate).not.toHaveBeenCalled();
      expect(total.searchByPlate).not.toHaveBeenCalled();
    });

    it('select de una variante buscada por matrícula SÍ cruza con IADA', async () => {
      motul.variants = [variant('777')];
      await service.lookup(T1, PLATE, 'MOTUL');
      const r = await service.select(T1, U1, PLATE, 'MOTUL', '777');
      expect(cross).toHaveBeenCalledTimes(1);
      expect(cross.mock.calls[0][4]).toMatchObject({ sourceVehicleId: '777' });
      expect(r).toMatchObject({ status: 'OK' });
      expect(r.status === 'OK' && r.iada.status).not.toBe('SKIPPED');
    });

    it('MOTUL sin variantes -> NOT_FOUND con tried MOTUL', async () => {
      expect(await service.lookup(T1, PLATE, 'MOTUL')).toEqual({
        status: 'NOT_FOUND',
        tried: ['MOTUL'],
      });
    });
  });

  describe('fuera de la cascada', () => {
    it('lookup sin source no consulta Motul, ni siquiera con perfil Castrol guardado', async () => {
      profileRow(T1, 'CASTROL', '144886');
      motul.variants = [variant('777')];
      const r = await service.lookup(T1, PLATE);
      expect(r).toEqual({
        status: 'NOT_FOUND',
        tried: ['CASTROL', 'TOTALENERGIES'],
      });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
      expect(castrol.searchByPlate).toHaveBeenCalledTimes(1);
    });

    it('si Castrol y Total fallan, Motul tampoco entra de respaldo', async () => {
      castrol.searchByPlate.mockRejectedValue(new Error('boom'));
      total.searchByPlate.mockRejectedValue(new Error('boom'));
      motul.variants = [variant('777')];
      expect(await service.lookup(T1, PLATE)).toMatchObject({
        status: 'UNAVAILABLE',
      });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
    });
  });

  describe('estado de proveedores', () => {
    it('providerStatus: Castrol, TotalEnergies, Motul, Shell, Eni e IADA, en ese orden', () => {
      motul.configured = true;
      castrol.configured = false;
      expect(service.providerStatus().map((p) => p.source)).toEqual([
        'CASTROL',
        'TOTALENERGIES',
        'MOTUL',
        'SHELL',
        'ENI',
        'IADA',
      ]);
      expect(
        service.providerStatus().find((p) => p.source === 'MOTUL'),
      ).toEqual({ source: 'MOTUL', configured: true });
    });
  });

  describe('enfriamiento de la fuente', () => {
    it('en enfriamiento: UNAVAILABLE con tried MOTUL, sin cupo horario ni fetch ni búsqueda', async () => {
      motul.plateSearchBlocked = () => true;
      expect(await service.lookup(T1, PLATE, 'MOTUL')).toEqual({
        status: 'UNAVAILABLE',
        tried: ['MOTUL'],
      });
      expect(acquire).not.toHaveBeenCalled();
      expect(motul.searchByPlate).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('en enfriamiento la reutilización del vehículo de Castrol sigue funcionando', async () => {
      motul.plateSearchBlocked = () => true;
      profileRow(T1, 'CASTROL', '144886');
      expect(await service.lookup(T1, PLATE, 'MOTUL')).toMatchObject({
        status: 'OK',
        source: 'MOTUL',
        variants: [{ sourceVehicleId: '144886' }],
      });
      expect(acquire).not.toHaveBeenCalled();
    });

    it('sin enfriamiento busca con normalidad', async () => {
      motul.plateSearchBlocked = () => false;
      motul.variants = [variant('1')];
      expect(await service.lookup(T1, PLATE, 'MOTUL')).toMatchObject({
        status: 'OK',
      });
    });
  });

  describe('cupo diario por taller y fuente (20 búsquedas por matrícula)', () => {
    const search = (tenant = T1) => service.lookup(tenant, PLATE, 'MOTUL');

    it('la 21 en 24 h es UNAVAILABLE sin fetch, sin búsqueda y sin gastar cupo horario', async () => {
      motul.variants = [variant('1')];
      for (let i = 0; i < 20; i++)
        expect(await search()).toMatchObject({ status: 'OK' });
      expect(motul.searchByPlate).toHaveBeenCalledTimes(20);
      expect(acquire).toHaveBeenCalledTimes(20);

      expect(await search()).toEqual({
        status: 'UNAVAILABLE',
        tried: ['MOTUL'],
      });
      expect(motul.searchByPlate).toHaveBeenCalledTimes(20);
      expect(acquire).toHaveBeenCalledTimes(20);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('otro taller no se ve afectado', async () => {
      motul.variants = [variant('1')];
      for (let i = 0; i < 20; i++) await search(T1);
      expect(await search(T1)).toMatchObject({ status: 'UNAVAILABLE' });
      expect(await search(T2)).toMatchObject({ status: 'OK' });
    });

    it('pasadas 24 h se libera', async () => {
      motul.variants = [variant('1')];
      for (let i = 0; i < 20; i++) await search();
      expect(await search()).toMatchObject({ status: 'UNAVAILABLE' });
      clock.now += 24 * 60 * 60 * 1000 - 1;
      expect(await search()).toMatchObject({ status: 'UNAVAILABLE' });
      clock.now += 1;
      expect(await search()).toMatchObject({ status: 'OK' });
    });

    it('es ventana deslizante: las búsquedas viejas van saliendo', async () => {
      motul.variants = [variant('1')];
      await search(); // t0
      clock.now += 12 * 60 * 60 * 1000;
      for (let i = 0; i < 19; i++) await search();
      expect(await search()).toMatchObject({ status: 'UNAVAILABLE' });
      clock.now += 12 * 60 * 60 * 1000; // la de t0 cumple 24 h
      expect(await search()).toMatchObject({ status: 'OK' });
      expect(await search()).toMatchObject({ status: 'UNAVAILABLE' });
    });

    it('la reutilización del vehículo no cuenta', async () => {
      profileRow(T1, 'CASTROL', '144886');
      for (let i = 0; i < 25; i++)
        expect(await search()).toMatchObject({ status: 'OK' });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
      prisma.profiles.length = 0;
      motul.variants = [variant('1')];
      for (let i = 0; i < 20; i++)
        expect(await search()).toMatchObject({ status: 'OK' });
      expect(await search()).toMatchObject({ status: 'UNAVAILABLE' });
    });

    it('un 429 del cupo horario no consume cupo diario', async () => {
      castrol.variants = [variant('C')];
      for (let i = 0; i < 30; i++) await service.lookup(T1, PLATE);
      await expect(search()).rejects.toMatchObject({ status: 429 });
      expect(motul.searchByPlate).not.toHaveBeenCalled();
      clock.now += 60 * 60 * 1000 + 1;
      motul.variants = [variant('1')];
      for (let i = 0; i < 20; i++)
        expect(await search()).toMatchObject({ status: 'OK' });
      expect(await search()).toMatchObject({ status: 'UNAVAILABLE' });
    });

    it('una búsqueda que falla sí gasta cupo diario (se hizo la petición)', async () => {
      motul.searchByPlate.mockRejectedValue(new Error('boom'));
      for (let i = 0; i < 20; i++)
        expect(await search()).toMatchObject({ status: 'UNAVAILABLE' });
      expect(motul.searchByPlate).toHaveBeenCalledTimes(20);
      await search();
      expect(motul.searchByPlate).toHaveBeenCalledTimes(20);
    });

    it('Castrol no tiene cupo diario propio por esta vía', async () => {
      castrol.variants = [variant('C')];
      for (let i = 0; i < 25; i++) {
        clock.now += 3 * 60 * 1000;
        expect(await service.lookup(T1, PLATE)).toMatchObject({
          status: 'OK',
          source: 'CASTROL',
        });
      }
    });
  });
});
