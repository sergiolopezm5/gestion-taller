import { useEffect, useMemo, useRef, useState } from "react";
import { Wrench } from "lucide-react";
import { useDefaultLaborRate } from "@/features/settings/hooks/use-labor-defaults";
import { InlineMultilineTextField } from "@/features/workOrderServices/components/inline-multiline-text-field";
import { LineMenuItems } from "@/features/workOrderServices/components/line-move-menu";
import { type MoveTarget } from "@/features/workOrderServices/lib/service-labels";
import { SuffixInput } from "@/features/workOrderServices/components/line-suffix-input";
import { SectionAddHeader } from "@/features/workOrderServices/components/section-add-header";
import { ReorderableEditableTable } from "@/features/workOrderServices/components/reorderable-editable-table";
import { laborReadOnlyCells } from "@/features/workOrderServices/components/service-card-read-only-cells";
import { useWorkLines } from "@/features/workOrderServices/hooks/use-work-lines";
import { DEFAULT_LABOR_NAME } from "@/features/workOrderServices/lib/labor-defaults";
import {
  emptyToNull,
  newDraftId,
  parseTags,
  textCellClassName,
} from "@/features/workOrderServices/lib/line-field-styles";
import {
  formatMissing,
  formatTaxPercent,
  getLaborMissing,
} from "@/features/workOrderServices/lib/line-completeness";
import type {
  UpdateWorkOrderLaborDto,
  WorkOrderServiceLabor,
} from "@/features/workOrderServices/model/types";
import type { WorkflowTagColorKey } from "@/features/workflow/model/types";
import {
  DesktopPricingTotals,
  MobilePricingTotals,
} from "@/features/workOrders/components/work-order-pricing-summary";
import {
  calculateGrossFromNet,
  calculateLaborNetSubtotal,
  calculatePricingTotals,
  laborPricingLine,
  toFiniteNumber,
} from "@/features/workOrders/lib/work-order-pricing";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import { formatCurrency } from "@/shared/lib/format";
import { DurationInput } from "@/shared/ui/duration-input";
import { useAppAlert } from "@/shared/ui/use-app-alert";

type LaborDraft = {
  id: string;
  name: string;
  tagsText: string;
  tagColors: Record<string, WorkflowTagColorKey>;
  status: WorkOrderServiceLabor["status"];
  billedMinutes: string;
  rateSnapshot: string;
  discountPercent: string;
};

type Props = {
  workOrderId: string;
  /** Servicio al que pertenecen las líneas; `null` = «General de la OT». */
  serviceId: string | null;
  labors: WorkOrderServiceLabor[];
  taxPercent: string | number | null;
  /** `null` = línea nueva (panel completo, en móvil). */
  onEditLabor: (labor: WorkOrderServiceLabor | null) => void;
  /** Destinos de «Mover a…». Sin ellos (vista plana) las filas no llevan ⋮. */
  moveTargets?: MoveTarget[];
};

function laborSubtotal(labor: {
  billedMinutes: string | number | null | undefined;
  rateSnapshot: string | number | null | undefined;
  discountPercent: string | number | null | undefined;
}) {
  return calculateLaborNetSubtotal({
    billedMinutes: labor.billedMinutes,
    hourlyRate: labor.rateSnapshot,
    discountPercent: labor.discountPercent,
  });
}

/** Tabla de M.O. de un grupo (servicio o General): filas en línea, borradores de escritorio y tarjetas móviles. */
export function LaborSection({
  workOrderId,
  serviceId,
  labors: allLabors,
  taxPercent,
  onEditLabor,
  moveTargets,
}: Props) {
  const isMobile = useIsMobile();
  const readOnly = useWorkOrderReadOnly();
  const { confirm } = useAppAlert();
  const defaultLaborRate = useDefaultLaborRate();
  const { createLabor, patchLabor, deleteLabor, reorderLabors } =
    useWorkLines(workOrderId);
  const [draftLabors, setDraftLabors] = useState<LaborDraft[]>([]);
  // Último estado de las líneas nuevas y las que se están guardando: una línea se guarda una sola vez
  // aunque se confirme el nombre y el tiempo seguidos (T-0054).
  const draftLaborsRef = useRef<LaborDraft[]>(draftLabors);
  draftLaborsRef.current = draftLabors;
  const committingLaborDraftIds = useRef(new Set<string>());
  // Sube al rechazar un tiempo vacío en una línea guardada: remonta el campo con su valor.
  const [laborTimeResets, setLaborTimeResets] = useState(0);
  const [pendingFocusLaborDraftId, setPendingFocusLaborDraftId] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (!pendingFocusLaborDraftId) return;
    const frame = window.requestAnimationFrame(() =>
      setPendingFocusLaborDraftId(null),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [pendingFocusLaborDraftId]);

  const labors = useMemo(
    () =>
      allLabors
        .slice()
        .sort(
          (a, b) =>
            (a.position ?? 0) - (b.position ?? 0) ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    [allLabors],
  );

  const totals = useMemo(() => {
    const persisted = labors.map(laborPricingLine);
    // Una línea nueva cuenta en los totales cuando tiene tiempo (entonces se guarda).
    const drafts = draftLabors
      .filter((draft) => Number(draft.billedMinutes) > 0)
      .map((draft) => {
        const base =
          (toFiniteNumber(draft.billedMinutes) / 60) *
          toFiniteNumber(draft.rateSnapshot);
        const subtotal = laborSubtotal(draft);
        return { subtotal, discount: Math.max(0, base - subtotal) };
      });
    return calculatePricingTotals([...persisted, ...drafts], taxPercent);
  }, [draftLabors, labors, taxPercent]);

  function patchDraft(draftId: string, changes: Partial<LaborDraft>) {
    setDraftLabors((prev) =>
      prev.map((item) => (item.id === draftId ? { ...item, ...changes } : item)),
    );
  }

  function addLaborDraft() {
    const draftId = newDraftId("labor");
    setDraftLabors((prev) => [
      ...prev,
      {
        id: draftId,
        name: DEFAULT_LABOR_NAME,
        tagsText: "",
        tagColors: {},
        status: "PENDING",
        billedMinutes: "",
        rateSnapshot: defaultLaborRate ?? "",
        discountPercent: "",
      },
    ]);
    setPendingFocusLaborDraftId(draftId);
  }

  /**
   * Guarda una línea nueva al confirmar su nombre o su tiempo, siempre que tenga tiempo. Sin nombre se
   * guarda como «Mano de obra». Lo que se escriba en la línea mientras se guarda se aplica después.
   */
  async function commitLaborDraft(draftId: string) {
    if (committingLaborDraftIds.current.has(draftId)) return;
    const draft = draftLaborsRef.current.find((item) => item.id === draftId);
    if (!draft) return;
    // Sin tiempo la M.O. no sirve: la línea sigue como borrador hasta que lo tenga (T-0054).
    if (!(Number(draft.billedMinutes) > 0)) return;

    committingLaborDraftIds.current.add(draftId);
    try {
      const sent = {
        name: draft.name.trim() || DEFAULT_LABOR_NAME,
        billedMinutes: draft.billedMinutes,
        rateSnapshot: draft.rateSnapshot,
        discountPercent: draft.discountPercent,
      };
      const created = await createLabor.mutateAsync({
        serviceId,
        name: sent.name,
        tags: parseTags(draft.tagsText),
        tagColors: draft.tagColors,
        status: draft.status,
        billedMinutes: sent.billedMinutes ? Number(sent.billedMinutes) : null,
        rateSnapshot: sent.rateSnapshot || null,
        discountPercent: sent.discountPercent || null,
      });

      const latest = draftLaborsRef.current.find((item) => item.id === draftId);
      if (latest && created?.id) {
        const payload: UpdateWorkOrderLaborDto = {};
        const latestName = latest.name.trim() || DEFAULT_LABOR_NAME;
        if (latestName !== sent.name) payload.name = latestName;
        if (latest.billedMinutes !== sent.billedMinutes)
          payload.billedMinutes = latest.billedMinutes
            ? Number(latest.billedMinutes)
            : null;
        if (latest.rateSnapshot !== sent.rateSnapshot)
          payload.rateSnapshot = latest.rateSnapshot || null;
        if (latest.discountPercent !== sent.discountPercent)
          payload.discountPercent = latest.discountPercent || null;
        if (Object.keys(payload).length > 0) {
          await patchLabor.mutateAsync({ laborId: created.id, payload });
        }
      }
      setDraftLabors((prev) => prev.filter((item) => item.id !== draftId));
    } finally {
      committingLaborDraftIds.current.delete(draftId);
    }
  }

  async function requestDelete(labor: WorkOrderServiceLabor) {
    const shouldDelete = await confirm({
      tone: "danger",
      title: "Eliminar M.O.",
      description: `¿Eliminar M.O. "${labor.name}"?`,
      confirmAction: { label: "Eliminar", variant: "destructive" },
    });
    if (shouldDelete) deleteLabor.mutate(labor.id);
  }

  function patchRate(labor: WorkOrderServiceLabor, rate: string | null) {
    if ((labor.rateSnapshot == null ? null : String(labor.rateSnapshot)) === rate) return;
    patchLabor.mutate({
      laborId: labor.id,
      payload: {
        rateSnapshot: rate,
        subtotalSnapshot: laborSubtotal({ ...labor, rateSnapshot: rate }),
      },
    });
  }

  function patchDiscount(labor: WorkOrderServiceLabor, discount: string | null) {
    if ((labor.discountPercent == null ? null : String(labor.discountPercent)) === discount) return;
    patchLabor.mutate({
      laborId: labor.id,
      payload: {
        discountPercent: discount,
        subtotalSnapshot: laborSubtotal({ ...labor, discountPercent: discount }),
      },
    });
  }

  const persistedRows = labors.map((labor) => {
    const missing = formatMissing(getLaborMissing(labor, taxPercent));
    const warning = missing ? { tone: "warning" as const, warning: missing } : {};
    if (readOnly) {
      return {
        id: labor.id,
        cells: laborReadOnlyCells(labor, taxPercent),
        ...warning,
      };
    }
    return {
      id: labor.id,
      onEdit: () => onEditLabor(labor),
      onDelete: () => void requestDelete(labor),
      menu: moveTargets ? (
        <LineMenuItems
          targets={moveTargets.filter((target) => target.id !== serviceId)}
          onEdit={() => onEditLabor(labor)}
          onMove={(target) =>
            patchLabor.mutate({ laborId: labor.id, payload: { serviceId: target } })
          }
          onDelete={() => void requestDelete(labor)}
        />
      ) : undefined,
      ...warning,
      cells: [
        <InlineMultilineTextField
          key="name"
          value={labor.name}
          className={textCellClassName}
          onCommit={(value) => {
            const next = value.trim();
            if (!next || next === labor.name) return;
            patchLabor.mutate({ laborId: labor.id, payload: { name: next } });
          }}
        />,
        <DurationInput
          key={`hours-${laborTimeResets}`}
          variant="table-clock"
          value={labor.billedMinutes}
          onCommit={(billedMinutes) => {
            // Una M.O. guardada no se queda sin tiempo: se vuelve al valor anterior (T-0054).
            if (!(Number(billedMinutes) > 0)) {
              setLaborTimeResets((count) => count + 1);
              return;
            }
            if (billedMinutes === labor.billedMinutes) return;
            patchLabor.mutate({
              laborId: labor.id,
              payload: {
                billedMinutes,
                subtotalSnapshot: laborSubtotal({ ...labor, billedMinutes }),
              },
            });
          }}
        />,
        <SuffixInput
          key="rate"
          suffix="€/h"

          min={0}
          step="any"
          defaultValue={
            labor.rateSnapshot != null ? String(labor.rateSnapshot) : ""
          }
          onBlur={(event) => patchRate(labor, emptyToNull(event.target.value))}
        />,
        <SuffixInput
          key="discount"
          suffix="%"

          min={0}
          max={100}
          step="0.01"
          defaultValue={
            labor.discountPercent != null ? String(labor.discountPercent) : ""
          }
          onBlur={(event) =>
            patchDiscount(labor, emptyToNull(event.target.value))
          }
        />,
        <span
          key="tax"
          className="block px-2 text-right text-sm tabular-nums text-foreground"
        >
          {formatTaxPercent(taxPercent)}
        </span>,
        <span
          key="total"
          className="block px-2 text-right text-sm font-medium tabular-nums text-foreground"
        >
          {formatCurrency(
            calculateGrossFromNet(labor.subtotalSnapshot, taxPercent),
          )}
        </span>,
      ],
    };
  });

  const draftRows = (readOnly ? [] : draftLabors).map((draft) => ({
    id: draft.id,
    onDelete: () =>
      setDraftLabors((prev) => prev.filter((item) => item.id !== draft.id)),
    cells: [
      <InlineMultilineTextField
        key="name"
        value={draft.name}
        className={textCellClassName}
        placeholder={DEFAULT_LABOR_NAME}
        autoFocus={pendingFocusLaborDraftId === draft.id}
        selectOnFocus={pendingFocusLaborDraftId === draft.id}
        clearOnFirstInputFromSelectedValue={
          pendingFocusLaborDraftId === draft.id
        }
        onChange={(value) => patchDraft(draft.id, { name: value })}
        onCommit={() => void commitLaborDraft(draft.id)}
      />,
      <DurationInput
        key="hours"
        variant="table-clock"
        value={draft.billedMinutes}
        label={
          Number(draft.billedMinutes) > 0 ? "Tiempo facturado" : "Falta el tiempo"
        }
        className={cn(
          !(Number(draft.billedMinutes) > 0) && "rounded-md ring-1 ring-warning",
        )}
        onChange={(minutes) => {
          const billedMinutes = minutes === null ? "" : String(minutes);
          // Al instante en el ref: el guardado que llegue justo después ya lo ve.
          draftLaborsRef.current = draftLaborsRef.current.map((item) =>
            item.id === draft.id ? { ...item, billedMinutes } : item,
          );
          patchDraft(draft.id, { billedMinutes });
        }}
        onCommit={() => void commitLaborDraft(draft.id)}
      />,
      <SuffixInput
        key="rate"
        suffix="€/h"

        min={0}
        step="any"
        value={draft.rateSnapshot}
        onChange={(event) =>
          patchDraft(draft.id, { rateSnapshot: event.target.value })
        }
      />,
      <SuffixInput
        key="discount"
        suffix="%"

        min={0}
        max={100}
        step="0.01"
        value={draft.discountPercent}
        onChange={(event) =>
          patchDraft(draft.id, { discountPercent: event.target.value })
        }
      />,
      <span
        key="tax"
        className="block px-2 text-right text-sm tabular-nums text-muted-foreground"
      >
        {formatTaxPercent(taxPercent)}
      </span>,
      <span
        key="total"
        className="block px-2 text-right text-sm font-medium tabular-nums text-muted-foreground"
      >
        {formatCurrency(
          calculateGrossFromNet(laborSubtotal(draft), taxPercent),
        )}
      </span>,
    ],
  }));

  const rows = [...persistedRows, ...draftRows];
  const onAdd = () => {
    if (isMobile) {
      onEditLabor(null);
      return;
    }
    addLaborDraft();
  };

  // Sin líneas no hay tabla: solo la cabecera de sección con su botón de añadir.
  if (rows.length === 0) {
    return (
      <SectionAddHeader
        icon={<Wrench className="h-4 w-4" aria-hidden="true" />}
        title="M.O."
        addLabel="Añadir M.O."
        addLabelCompact="M.O."
        readOnly={readOnly}
        onAdd={onAdd}
      />
    );
  }

  return (
    <ReorderableEditableTable
      icon={<Wrench className="h-4 w-4" />}
      columns={[
        {
          key: "labor",
          header: "M.O.",
          width: "34%",
          minWidthPx: 180,
          multiline: true,
          cellClassName: "min-w-0",
        },
        { key: "hours", header: "Tiempo", width: "20%", minWidthPx: 124 },
        {
          key: "rate",
          header: "Precio",
          width: "12%",
          minWidthPx: 76,
          headerClassName: "text-right",
        },
        {
          key: "discount",
          header: "Dto.",
          width: "10%",
          minWidthPx: 64,
          headerClassName: "text-right",
        },
        {
          key: "tax",
          header: "Impuesto",
          width: "11%",
          minWidthPx: 72,
          headerClassName: "text-right",
        },
        {
          key: "total",
          header: "Total",
          width: "13%",
          minWidthPx: 88,
          headerClassName: "text-right",
        },
      ]}
      rows={rows}
      readOnly={readOnly}
      hideHeaderWhenEmpty
      summary={{
        desktop: <DesktopPricingTotals totals={totals} label="Total" />,
        mobile: <MobilePricingTotals totals={totals} label="Total" />,
      }}
      addInSummary
      addLabel="Añadir M.O."
      addLabelCompact="M.O."
      onAdd={onAdd}
      onReorder={(orderedIds) =>
        reorderLabors.mutate({ serviceId, orderedIds })
      }
      showMobileDelete={false}
      mobileCardRenderer={(row) => {
        const labor = labors.find((l) => l.id === row.id);
        const draft = draftLabors.find((d) => d.id === row.id);
        const name = labor?.name ?? draft?.name ?? "";
        const minutes = labor?.billedMinutes ?? draft?.billedMinutes ?? "";
        const rate = labor?.rateSnapshot ?? draft?.rateSnapshot ?? "";
        const subtotal = labor
          ? labor.subtotalSnapshot
          : draft
            ? laborSubtotal(draft)
            : 0;
        const discount = labor?.discountPercent ?? draft?.discountPercent ?? 0;
        const tags = labor?.tags ?? parseTags(draft?.tagsText ?? "");
        const hours = toFiniteNumber(minutes) / 60;
        const hasMinutes =
          minutes !== "" && minutes !== null && minutes !== undefined;
        const hasRate = rate !== "" && rate !== null && rate !== undefined;
        return (
          <>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 flex-1 text-sm font-medium">{name}</p>
            </div>
            {tags.length > 0 ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {tags.join(" · ")}
              </p>
            ) : null}
            <div className="mt-2 flex items-end justify-between gap-3 text-xs text-muted-foreground">
              <span>
                {hasMinutes
                  ? `${hours.toLocaleString("es-ES", { maximumFractionDigits: 2 })} h`
                  : "—"}
                {" × "}
                {hasRate ? `${formatCurrency(rate)}/h` : "—"}
              </span>
              <div className="text-right">
                {toFiniteNumber(discount) > 0 ? <p>Dto. {discount}%</p> : null}
                <p className="font-medium text-foreground">
                  {formatCurrency(subtotal)} neto
                </p>
                <p>
                  {formatCurrency(calculateGrossFromNet(subtotal, taxPercent))}{" "}
                  IVA inc.
                </p>
              </div>
            </div>
          </>
        );
      }}
    />
  );
}
