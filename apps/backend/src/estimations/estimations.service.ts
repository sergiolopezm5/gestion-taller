import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EstimateSource, Prisma, WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { AiSettingsService } from '../ai/ai-settings.service';
import { EstimateRequestDto } from './dto/estimations.dto';
import {
  HistoryCase,
  HistoryStats,
  historyStatsFor,
} from './lib/history-stats';
import {
  estimateFingerprint,
  normalizeJobName,
  requiresLiftByRule,
  sanitizeForAi,
  VehicleProfile,
} from './lib/job-text';
import { AiProviderError } from '../ai/ai.types';
import { AiJobEstimate } from './lib/ai-estimation';

/** Las respuestas de la IA se reutilizan durante este tiempo. */
const AI_CACHE_DAYS = 180;
/** Ventana del histórico de tiempos reales. */
const HISTORY_YEARS = 3;
const HISTORY_MAX_CASES = 5000;

export type AiStatus = 'OK' | 'CACHED' | 'DISABLED' | 'NOT_NEEDED' | 'ERROR';

export type JobEstimateView = {
  key: string;
  name: string;
  suggestion: {
    minutes: number;
    source: EstimateSource;
    confidence: 'high' | 'medium' | 'low';
    requiresBay: boolean;
    requiresBaySource: 'AI' | 'RULE';
    estimateId: string;
  } | null;
  history: HistoryStats | null;
  ai: (Omit<AiJobEstimate, 'id'> & { cached: boolean }) | null;
  templateMinutes: number | null;
  /** Si necesita elevador, aunque no haya tiempo sugerido. */
  requiresBay: boolean;
};

@Injectable()
export class EstimationsService {
  private readonly logger = new Logger(EstimationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiSettings: AiSettingsService,
  ) {}

  /**
   * `aiBudgetMs` acota el tiempo total (reintentos incluidos) de la llamada a la IA; quien
   * tiene un respaldo si falla (el asistente) lo reduce para no dejar al usuario esperando.
   */
  async estimate(
    tenantId: string,
    dto: EstimateRequestDto,
    options: { aiBudgetMs?: number } = {},
  ) {
    const vehicle = await this.resolveVehicle(tenantId, dto);
    const [templates, cases] = await Promise.all([
      this.loadTemplates(tenantId),
      this.loadHistory(tenantId),
    ]);

    const jobs = dto.jobs.map((job) => {
      const normalized = normalizeJobName(job.name);
      const template = job.serviceTemplateId
        ? templates.find((item) => item.id === job.serviceTemplateId)
        : templates.find(
            (item) => item.normalized === normalized && normalized.length > 0,
          );
      const history = historyStatsFor(
        { name: job.name, serviceTemplateId: template?.id ?? null },
        vehicle,
        cases,
      );
      return {
        ...job,
        fingerprint: estimateFingerprint(job.name, vehicle),
        template,
        history,
      };
    });

    // IA solo para lo que el histórico no cubre bien.
    const needAi = jobs.filter(
      (job) => !job.history || job.history.confidence === 'low',
    );
    const aiResults = new Map<
      string,
      Omit<AiJobEstimate, 'id'> & { cached: boolean }
    >();
    /** Filas de IA recién guardadas (caché), reutilizadas como propuesta final. */
    const aiRowIds = new Map<string, string>();
    let aiStatus: AiStatus = needAi.length === 0 ? 'NOT_NEEDED' : 'DISABLED';
    let aiMessage: string | null = null;
    const config =
      dto.useAi === false || needAi.length === 0
        ? null
        : await this.aiSettings.resolve(tenantId);

    if (config) {
      const cached = await this.prisma.jobEstimate.findMany({
        where: TenantPrisma.where(tenantId, {
          source: EstimateSource.AI,
          fingerprint: { in: needAi.map((job) => job.fingerprint) },
          createdAt: { gte: new Date(Date.now() - AI_CACHE_DAYS * 86_400_000) },
        }),
        orderBy: { createdAt: 'desc' },
      });
      for (const job of needAi) {
        const hit = cached.find((row) => row.fingerprint === job.fingerprint);
        if (hit) {
          aiResults.set(job.key, {
            minutes: hit.minutes,
            confidence: hit.confidence as AiJobEstimate['confidence'],
            requiresBay: hit.requiresBay ?? false,
            assumptions: hit.assumptions ?? '',
            cached: true,
          });
        }
      }
      const pending = needAi.filter((job) => !aiResults.has(job.key));
      aiStatus = pending.length === 0 ? 'CACHED' : 'OK';

      if (pending.length) {
        try {
          const ids = new Map(
            pending.map((job, index) => [`j${index + 1}`, job]),
          );
          const results = await this.aiSettings
            .providerFor(config.provider)
            .estimate(
              {
                vehicle,
                jobs: [...ids.entries()].map(([id, job]) => ({
                  id,
                  name: sanitizeForAi(job.name, 200),
                  description: sanitizeForAi(job.description, 300),
                })),
                references: jobs
                  .filter((job) => job.history)
                  .map((job) => ({
                    job: sanitizeForAi(job.name, 120),
                    medianMinutes: job.history!.medianMinutes,
                    cases: job.history!.cases,
                  })),
              },
              options.aiBudgetMs
                ? { ...config, budgetMs: options.aiBudgetMs }
                : config,
            );
          for (const result of results) {
            const job = ids.get(result.id);
            if (!job) continue;
            aiResults.set(job.key, { ...result, cached: false });
            const row = await this.prisma.jobEstimate.create({
              data: TenantPrisma.createData(tenantId, {
                ...this.logBase(job.name, job.fingerprint, vehicle),
                source: EstimateSource.AI,
                minutes: result.minutes,
                confidence: result.confidence,
                requiresBay: result.requiresBay,
                provider: config.provider,
                modelName: config.model,
                assumptions: result.assumptions || null,
              }),
              select: { id: true },
            });
            aiRowIds.set(job.key, row.id);
          }
          if (results.length === 0) {
            aiStatus = 'ERROR';
            aiMessage = 'La IA no devolvió estimaciones válidas';
          }
        } catch (error) {
          aiStatus = 'ERROR';
          aiMessage =
            error instanceof AiProviderError
              ? error.message
              : 'No se pudo usar la IA';
          this.logger.warn(`Estimación IA fallida (${tenantId}): ${aiMessage}`);
        }
      }
    } else if (needAi.length && dto.useAi !== false) {
      aiMessage = 'Sin IA configurada: solo se usa el histórico del taller.';
    }

    const out: JobEstimateView[] = [];
    for (const job of jobs) {
      const ai = aiResults.get(job.key) ?? null;
      const templateMinutes = job.template?.minutes || null;
      let pick: {
        minutes: number;
        source: EstimateSource;
        confidence: 'high' | 'medium' | 'low';
      } | null = null;
      if (job.history && job.history.confidence !== 'low') {
        pick = {
          minutes: job.history.medianMinutes,
          source: EstimateSource.HISTORY,
          confidence: job.history.confidence,
        };
      } else if (ai) {
        pick = {
          minutes: ai.minutes,
          source: EstimateSource.AI,
          confidence: ai.confidence,
        };
      } else if (job.history) {
        pick = {
          minutes: job.history.medianMinutes,
          source: EstimateSource.HISTORY,
          confidence: 'low',
        };
      } else if (templateMinutes) {
        pick = {
          minutes: templateMinutes,
          source: EstimateSource.TEMPLATE,
          confidence: 'medium',
        };
      }

      let suggestion: JobEstimateView['suggestion'] = null;
      if (pick) {
        const requiresBay = ai
          ? ai.requiresBay
          : requiresLiftByRule(`${job.name} ${job.description ?? ''}`);
        // Redondeo hacia arriba a 5 min: para planificar es mejor quedarse corto de hueco que pasarse.
        const minutes = Math.max(5, Math.ceil(pick.minutes / 5) * 5);
        const reusable =
          pick.source === EstimateSource.AI ? aiRowIds.get(job.key) : undefined;
        const estimateId =
          reusable ??
          (
            await this.prisma.jobEstimate.create({
              data: TenantPrisma.createData(tenantId, {
                ...this.logBase(job.name, job.fingerprint, vehicle),
                source: pick.source,
                minutes,
                confidence: pick.confidence,
                requiresBay,
                sampleSize:
                  pick.source === EstimateSource.HISTORY
                    ? (job.history?.cases ?? null)
                    : null,
                assumptions:
                  pick.source === EstimateSource.AI
                    ? ai?.assumptions || null
                    : null,
                provider:
                  pick.source === EstimateSource.AI
                    ? (config?.provider ?? null)
                    : null,
              }),
              select: { id: true },
            })
          ).id;
        suggestion = {
          minutes,
          source: pick.source,
          confidence: pick.confidence,
          requiresBay,
          requiresBaySource: ai ? 'AI' : 'RULE',
          estimateId,
        };
      }
      out.push({
        key: job.key,
        name: job.name,
        suggestion,
        history: job.history,
        ai,
        templateMinutes,
        requiresBay:
          suggestion?.requiresBay ??
          (ai
            ? ai.requiresBay
            : requiresLiftByRule(`${job.name} ${job.description ?? ''}`)),
      });
    }

    return {
      vehicle: vehicle.brand || vehicle.model ? vehicle : null,
      aiStatus,
      aiMessage,
      jobs: out,
    };
  }

  /** Marca qué se aceptó de cada estimación (para medir la precisión). */
  async linkAccepted(
    tx: Prisma.TransactionClient,
    tenantId: string,
    links: Array<{
      estimateId: string;
      appointmentJobId: string;
      acceptedMinutes: number;
    }>,
  ) {
    for (const link of links) {
      await tx.jobEstimate.updateMany({
        where: TenantPrisma.where(tenantId, { id: link.estimateId }),
        data: {
          appointmentJobId: link.appointmentJobId,
          acceptedMinutes: link.acceptedMinutes,
        },
      });
    }
  }

  private logBase(
    jobName: string,
    fingerprint: string,
    vehicle: VehicleProfile,
  ) {
    return {
      fingerprint,
      jobName: jobName.slice(0, 200),
      vehicleBrand: vehicle.brand,
      vehicleModel: vehicle.model,
      vehicleYear: vehicle.year,
      vehicleEngine: vehicle.engine,
    };
  }

  private async resolveVehicle(
    tenantId: string,
    dto: EstimateRequestDto,
  ): Promise<VehicleProfile> {
    if (dto.vehicleId) {
      const vehicle = await this.prisma.vehicle.findFirst({
        where: TenantPrisma.where(tenantId, { id: dto.vehicleId }),
        select: {
          brand: true,
          model: true,
          year: true,
          engineType: true,
          fuelType: true,
          currentKm: true,
        },
      });
      if (!vehicle) throw new NotFoundException('Vehículo no encontrado');
      return {
        brand: vehicle.brand,
        model: vehicle.model,
        year: vehicle.year,
        engine: vehicle.engineType,
        fuel: vehicle.fuelType,
        km: vehicle.currentKm,
      };
    }
    const v = dto.vehicle;
    return {
      brand: v?.brand?.trim() || null,
      model: v?.model?.trim() || null,
      year: v?.year ?? null,
      engine: v?.engineType?.trim() || null,
      fuel: v?.fuelType?.trim() || null,
      km: v?.km ?? null,
    };
  }

  private async loadTemplates(tenantId: string) {
    const templates = await this.prisma.serviceTemplate.findMany({
      where: TenantPrisma.where(tenantId, { isArchived: false }),
      select: {
        id: true,
        name: true,
        labors: { select: { estimatedMinutes: true } },
      },
    });
    return templates.map((template) => ({
      id: template.id,
      normalized: normalizeJobName(template.name),
      minutes: template.labors.reduce(
        (sum, labor) => sum + (labor.estimatedMinutes ?? 0),
        0,
      ),
    }));
  }

  private async loadHistory(tenantId: string): Promise<HistoryCase[]> {
    const since = new Date();
    since.setFullYear(since.getFullYear() - HISTORY_YEARS);
    const rows = await this.prisma.workOrderService.findMany({
      where: TenantPrisma.where(tenantId, {
        workedMinutes: { gt: 0 },
        updatedAt: { gte: since },
        // El principal sin nombre ni plantilla lleva el tiempo de toda la OT: no es un caso comparable.
        NOT: { name: '', serviceTemplateId: null },
        OR: [
          { status: 'DONE' },
          {
            workOrder: {
              status: { in: [WorkOrderStatus.DONE, WorkOrderStatus.DELIVERED] },
            },
          },
        ],
      }),
      orderBy: { updatedAt: 'desc' },
      take: HISTORY_MAX_CASES,
      select: {
        name: true,
        serviceTemplateId: true,
        workedMinutes: true,
        workOrder: {
          select: {
            vehicle: { select: { brand: true, model: true, engineType: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      name: row.name,
      serviceTemplateId: row.serviceTemplateId,
      workedMinutes: row.workedMinutes,
      brand: row.workOrder.vehicle?.brand ?? null,
      model: row.workOrder.vehicle?.model ?? null,
      engine: row.workOrder.vehicle?.engineType ?? null,
    }));
  }
}
