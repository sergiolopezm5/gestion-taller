import { temporaryVehicleLabel } from '../common/utils/temporary-vehicle.util';
import { Injectable } from '@nestjs/common';
// PDFKit exposes a CommonJS constructor; this import form preserves it at runtime.
// eslint-disable-next-line @typescript-eslint/no-require-imports
import PDFDocument = require('pdfkit');
import { PrismaService } from '../prisma/prisma.service';
import type { TimeEntryHistoryQueryDto } from './dto/time-entry-history-query.dto';
import type { TimeEntryHistoryResult } from './time-entries.service';

@Injectable()
export class TimeEntryHistoryPdfService {
  constructor(private readonly prisma: PrismaService) {}

  async generate(
    tenantId: string,
    history: TimeEntryHistoryResult,
    query: TimeEntryHistoryQueryDto,
  ): Promise<Buffer> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        name: true,
        settings: {
          select: {
            companyName: true,
            companyCif: true,
            companyAddress: true,
            companyCity: true,
            companyPostalCode: true,
            companyProvince: true,
          },
        },
      },
    });

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 42, right: 42, bottom: 42, left: 42 },
      bufferPages: true,
      info: {
        Title: `Histórico de fichajes ${query.date ?? ''}`.trim(),
        Author:
          tenant?.settings?.companyName ?? tenant?.name ?? 'Gestión Taller',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    const completed = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    const companyName =
      tenant?.settings?.companyName ?? tenant?.name ?? 'Gestión Taller';
    const address = [
      tenant?.settings?.companyAddress,
      [tenant?.settings?.companyPostalCode, tenant?.settings?.companyCity]
        .filter(Boolean)
        .join(' '),
      tenant?.settings?.companyProvince,
    ]
      .filter(Boolean)
      .join(' · ');
    const timeZone = this.resolveTimeZone(query.timeZone);
    const reportDate = query.date
      ? new Intl.DateTimeFormat('es-ES', {
          dateStyle: 'long',
          timeZone: 'UTC',
        }).format(new Date(`${query.date}T12:00:00.000Z`))
      : new Intl.DateTimeFormat('es-ES', {
          dateStyle: 'long',
          timeZone,
        }).format(new Date(history.from));

    doc
      .font('Helvetica-Bold')
      .fontSize(18)
      .fillColor('#0f172a')
      .text(companyName);
    if (tenant?.settings?.companyCif) {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#475569')
        .text(`CIF: ${tenant.settings.companyCif}`);
    }
    if (address) {
      doc.font('Helvetica').fontSize(9).fillColor('#475569').text(address);
    }
    doc.moveDown(0.8);
    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor('#0f172a')
      .text('Histórico diario de fichajes');
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#334155')
      .text(`Fecha: ${reportDate}`);
    doc.text(
      `Generado: ${new Intl.DateTimeFormat('es-ES', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone,
      }).format(new Date())}`,
    );
    this.renderFilters(doc, history);
    doc.moveDown(0.7);
    this.renderSummaryBox(
      doc,
      'Total diario',
      this.formatDuration(history.totalSeconds),
    );

    if (history.entries.length === 0) {
      doc.moveDown(1.2);
      doc
        .font('Helvetica')
        .fontSize(11)
        .fillColor('#64748b')
        .text('No hay fichajes para la fecha y los filtros seleccionados.');
    } else {
      this.renderWorkOrderGroups(doc, history, timeZone);
      this.renderMechanicSummary(doc, history);
    }

    const pageRange = doc.bufferedPageRange();
    for (let index = 0; index < pageRange.count; index += 1) {
      doc.switchToPage(index);
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#94a3b8')
        .text(
          `Página ${index + 1} de ${pageRange.count}`,
          doc.page.margins.left,
          doc.page.height - 30,
          { align: 'right', width: doc.page.width - 84 },
        );
    }

    doc.end();
    return completed;
  }

  private renderFilters(
    doc: PDFKit.PDFDocument,
    history: TimeEntryHistoryResult,
  ) {
    const labels: string[] = [];
    if (history.filters.workOrderId) {
      const total = history.totalsByWorkOrder.find(
        (item) => item.workOrderId === history.filters.workOrderId,
      );
      labels.push(
        total
          ? `OT: #${total.internalNumber} · ${total.vehicleLabel}`
          : 'OT: sin resultados',
      );
    }
    if (history.filters.vehicleId) {
      const vehicleLabel = history.entries[0]
        ? history.totalsByWorkOrder[0]?.vehicleLabel
        : null;
      labels.push(`Vehículo: ${vehicleLabel ?? 'sin resultados'}`);
    }
    if (history.filters.userId) {
      const mechanic = history.mechanics.find(
        (item) => item.id === history.filters.userId,
      );
      labels.push(`Mecánico: ${this.userLabel(mechanic)}`);
    }
    if (labels.length > 0) {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#475569')
        .text(`Filtros: ${labels.join(' · ')}`);
    }
  }

  private renderSummaryBox(
    doc: PDFKit.PDFDocument,
    label: string,
    value: string,
  ) {
    this.ensureSpace(doc, 42);
    const y = doc.y;
    const width =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;
    doc.roundedRect(doc.page.margins.left, y, width, 34, 6).fill('#eff6ff');
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#1e3a8a')
      .text(label, doc.page.margins.left + 12, y + 11);
    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#1d4ed8')
      .text(value, doc.page.margins.left + 12, y + 9, {
        align: 'right',
        width: width - 24,
      });
    doc.y = y + 42;
  }

  private renderWorkOrderGroups(
    doc: PDFKit.PDFDocument,
    history: TimeEntryHistoryResult,
    timeZone: string,
  ) {
    const byWorkOrder = this.groupBy(
      history.entries,
      (entry) => entry.workOrderId,
    );

    for (const entries of byWorkOrder.values()) {
      const first = entries[0];
      this.ensureSpace(doc, 80);
      doc.moveDown(0.8);
      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#0f172a')
        .text(
          `OT #${first.workOrder.internalNumber} · ${this.workOrderVehicleLabel(first.workOrder)}`,
        );
      const workOrderTotal = entries.reduce(
        (sum, entry) => sum + entry.durationSeconds,
        0,
      );
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#2563eb')
        .text(`Total OT: ${this.formatDuration(workOrderTotal)}`);

      const byMechanic = this.groupBy(entries, (entry) => entry.userId);
      for (const mechanicEntries of byMechanic.values()) {
        this.ensureSpace(doc, 62);
        const mechanic = mechanicEntries[0].user;
        const mechanicTotal = mechanicEntries.reduce(
          (sum, entry) => sum + entry.durationSeconds,
          0,
        );
        doc.moveDown(0.5);
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#334155')
          .text(
            `${this.userLabel(mechanic)} · ${this.formatDuration(mechanicTotal)}`,
          );
        this.renderEntryHeader(doc);
        for (const entry of mechanicEntries) {
          this.ensureSpace(doc, 24);
          this.renderEntryRow(doc, entry, timeZone);
        }
      }
    }
  }

  private renderEntryHeader(doc: PDFKit.PDFDocument) {
    const y = doc.y + 3;
    doc.rect(doc.page.margins.left, y, 511, 18).fill('#f1f5f9');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#475569');
    doc.text('Servicio', 48, y + 5, { width: 235 });
    doc.text('Inicio', 290, y + 5, { width: 70 });
    doc.text('Fin', 365, y + 5, { width: 70 });
    doc.text('Duración', 440, y + 5, { width: 105, align: 'right' });
    doc.y = y + 21;
  }

  private renderEntryRow(
    doc: PDFKit.PDFDocument,
    entry: TimeEntryHistoryResult['entries'][number],
    timeZone: string,
  ) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(8).fillColor('#0f172a');
    doc.text(entry.workOrderService?.name ?? 'Sin servicio', 48, y, {
      width: 235,
      ellipsis: true,
    });
    doc.text(this.formatTime(entry.startedAt, timeZone), 290, y, { width: 70 });
    doc.text(this.formatTime(entry.finishedAt, timeZone), 365, y, {
      width: 70,
    });
    doc.text(this.formatDuration(entry.durationSeconds), 440, y, {
      width: 105,
      align: 'right',
    });
    doc.y = Math.max(doc.y, y + 16);
  }

  private renderMechanicSummary(
    doc: PDFKit.PDFDocument,
    history: TimeEntryHistoryResult,
  ) {
    this.ensureSpace(doc, 90);
    doc.moveDown(1.2);
    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#0f172a')
      .text('Resumen por mecánico');
    for (const total of history.totalsByMechanic) {
      this.ensureSpace(doc, 22);
      const y = doc.y + 4;
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#334155')
        .text(this.userLabel(total), 48, y, { width: 360 });
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#0f172a')
        .text(this.formatDuration(total.totalSeconds), 420, y, {
          width: 125,
          align: 'right',
        });
      doc.y = y + 17;
    }
    this.renderSummaryBox(
      doc,
      'Total diario del taller',
      this.formatDuration(history.totalSeconds),
    );
  }

  private ensureSpace(doc: PDFKit.PDFDocument, requiredHeight: number) {
    const bottom = doc.page.height - doc.page.margins.bottom - 14;
    if (doc.y + requiredHeight > bottom) doc.addPage();
  }

  private groupBy<T>(items: T[], key: (item: T) => string) {
    return items.reduce((groups, item) => {
      const groupKey = key(item);
      const current = groups.get(groupKey) ?? [];
      current.push(item);
      groups.set(groupKey, current);
      return groups;
    }, new Map<string, T[]>());
  }

  private userLabel(
    user?: { displayName: string | null; email: string } | null,
  ) {
    return user?.displayName?.trim() || user?.email || 'Usuario desconocido';
  }

  private workOrderVehicleLabel(
    workOrder: TimeEntryHistoryResult['entries'][number]['workOrder'],
  ) {
    const plate =
      workOrder.vehicle?.plate ?? workOrder.vehiclePlateText ?? 'Sin matrícula';
    const model = workOrder.vehicle
      ? [workOrder.vehicle.brand, workOrder.vehicle.model]
          .filter(Boolean)
          .join(' ')
      : temporaryVehicleLabel(
          workOrder.vehicleBrandText,
          workOrder.vehicleModelText,
        );
    return model ? `${plate} · ${model}` : plate;
  }

  private formatDuration(totalSeconds: number) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    if (hours > 0) return `${hours}h ${minutes}min`;
    if (minutes > 0) return `${minutes}min ${remainingSeconds}s`;
    return `${remainingSeconds}s`;
  }

  private formatTime(value: Date | string | null, timeZone: string) {
    if (!value) return '—';
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(new Date(value));
  }

  private resolveTimeZone(candidate?: string) {
    if (!candidate) return 'UTC';
    try {
      new Intl.DateTimeFormat('es-ES', { timeZone: candidate }).format();
      return candidate;
    } catch {
      return 'UTC';
    }
  }
}
