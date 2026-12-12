import { useMemo, useState } from "react";
import { Package } from "lucide-react";
import { LineMenuItems } from "@/features/workOrderServices/components/line-move-menu";
import { type MoveTarget } from "@/features/workOrderServices/lib/service-labels";
import { MaterialLookupInput } from "@/features/workOrderServices/components/material-lookup-input";
import { SuffixInput } from "@/features/workOrderServices/components/line-suffix-input";
import { SectionAddHeader } from "@/features/workOrderServices/components/section-add-header";
import { ReorderableEditableTable } from "@/features/workOrderServices/components/reorderable-editable-table";
import { partReadOnlyCells } from "@/features/workOrderServices/components/service-card-read-only-cells";
import {
  getPartUnitPrice,
  useWorkLines,
} from "@/features/workOrderServices/hooks/use-work-lines";
import {
  formatMissing,
  formatTaxPercent,
  getPartMissing,
} from "@/features/workOrderServices/lib/line-completeness";
import {
  emptyToNull,
  newDraftId,
  numericInputClassName,
  parseTags,
  textCellClassName,
} from "@/features/workOrderServices/lib/line-field-styles";
import type { WorkflowTagColorKey } from "@/features/workflow/model/types";
import type { WorkOrderPart } from "@/features/workOrderParts/model/types";
import {
  DesktopPricingTotals,
  MobilePricingTotals,
} from "@/features/workOrders/components/work-order-pricing-summary";
import {
  calculateGrossFromNet,
  calculatePartNetSubtotal,
  calculatePricingTotals,
  partPricingLine,
  toFiniteNumber,
} from "@/features/workOrders/lib/work-order-pricing";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import { formatCurrency } from "@/shared/lib/format";
import { useAppAlert } from "@/shared/ui/use-app-alert";

type PartDraft = {
  id: string;
  nameSnapshot: string;
  referenceSnapshot: string;
  inventoryItemId: string | null;
  tagsText: string;
  tagColors: Record<string, WorkflowTagColorKey>;
  quantity: string;
  unitPriceSnapshot: string;
  discountPercent: string;
};

type Props = {
  workOrderId: string;
  /** Servicio al que pertenecen las líneas; `null` = «General de la OT». */
  serviceId: string | null;
  parts: WorkOrderPart[];
  taxPercent: string | number | null;
  /** `null` = línea nueva (panel completo, en móvil). */
  onEditPart: (part: WorkOrderPart | null) => void;
  /** Destinos de «Mover a…». Sin ellos (vista plana) las filas no llevan ⋮. */
  moveTargets?: MoveTarget[];
};

function partSubtotal(part: {
  quantity: string | number | null | undefined;
  unitPrice: string | number | null | undefined;
  discountPercent: string | number | null | undefined;
}) {
  return calculatePartNetSubtotal(part);
}

/** Tabla de material de un grupo (servicio o General): filas en línea, borradores de escritorio y tarjetas móviles. */
export function MaterialSection({
  workOrderId,
  serviceId,
  parts: allParts,
  taxPercent,
  onEditPart,
  moveTargets,
}: Props) {
  const isMobile = useIsMobile();
  const readOnly = useWorkOrderReadOnly();
  const { confirm } = useAppAlert();
  const { createPart, patchPart, deletePart, reorderParts } =
    useWorkLines(workOrderId);
  const [draftParts, setDraftParts] = useState<PartDraft[]>([]);

  const parts = useMemo(
    () =>
      allParts
        .slice()
        .sort(
          (a, b) =>
            (a.position ?? 0) - (b.position ?? 0) ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    [allParts],
  );

  const totals = useMemo(() => {
    const persisted = parts.map(partPricingLine);
    const drafts = draftParts
      .filter((draft) => draft.nameSnapshot.trim())
      .map((draft) => {
        const base =
          toFiniteNumber(draft.quantity) *
          toFiniteNumber(draft.unitPriceSnapshot);
        const subtotal = partSubtotal({
          quantity: draft.quantity,
          unitPrice: draft.unitPriceSnapshot,
          discountPercent: draft.discountPercent,
        });
        return { subtotal, discount: Math.max(0, base - subtotal) };
      });
    return calculatePricingTotals([...persisted, ...drafts], taxPercent);
  }, [draftParts, parts, taxPercent]);

  function patchDraft(draftId: string, changes: Partial<PartDraft>) {
    setDraftParts((prev) =>
      prev.map((item) => (item.id === draftId ? { ...item, ...changes } : item)),
    );
  }

  function addPartDraft() {
    setDraftParts((prev) => [
      ...prev,
      {
        id: newDraftId("part"),
        nameSnapshot: "",
        referenceSnapshot: "",
        inventoryItemId: null,
        tagsText: "",
        tagColors: {},
        quantity: "1",
        unitPriceSnapshot: "",
        discountPercent: "",
      },
    ]);
  }

  async function commitPartDraft(draftId: string) {
    const draft = draftParts.find((item) => item.id === draftId);
    if (!draft) return;
    if (!draft.nameSnapshot.trim()) return;

    await createPart.mutateAsync({
      serviceId,
      inventoryItemId: draft.inventoryItemId,
      nameSnapshot: draft.nameSnapshot.trim(),
      referenceSnapshot: draft.referenceSnapshot || null,
      tags: parseTags(draft.tagsText),
      tagColors: draft.tagColors,
      quantity: draft.quantity || "1",
      unitPriceSnapshot: draft.unitPriceSnapshot || null,
      saleUnitPriceSnapshot: draft.unitPriceSnapshot || null,
      saleDiscountPercent: draft.discountPercent || null,
    });
    setDraftParts((prev) => prev.filter((item) => item.id !== draftId));
  }

  async function requestDelete(part: WorkOrderPart) {
    const shouldDelete = await confirm({
      tone: "danger",
      title: "Eliminar material",
      description: `¿Eliminar "${part.nameSnapshot}"?`,
      confirmAction: { label: "Eliminar", variant: "destructive" },
    });
    if (shouldDelete) deletePart.mutate(part.id);
  }

  const persistedRows = parts.map((part) => {
    const unitPrice = getPartUnitPrice(part);
    const discount = part.saleDiscountPercent;
    const missing = formatMissing(
      getPartMissing({ quantity: part.quantity, unitPrice }, taxPercent),
    );
    const warning = missing ? { tone: "warning" as const, warning: missing } : {};
    if (readOnly) {
      return {
        id: part.id,
        cells: partReadOnlyCells(part, unitPrice, discount, taxPercent),
        ...warning,
      };
    }
    return {
      id: part.id,
      onEdit: () => onEditPart(part),
      onDelete: () => void requestDelete(part),
      menu: moveTargets ? (
        <LineMenuItems
          targets={moveTargets.filter((target) => target.id !== serviceId)}
          onEdit={() => onEditPart(part)}
          onMove={(target) =>
            // Si estaba ligado a una M.O. de otro grupo, se suelta de ella.
            patchPart.mutate({
              partId: part.id,
              payload: { serviceId: target, laborId: null },
            })
          }
          onDelete={() => void requestDelete(part)}
        />
      ) : undefined,
      ...warning,
      cells: [
        <MaterialLookupInput
          key="ref"
          value={part.referenceSnapshot ?? ""}
          searchBy="sku"
          dropdownWidth={360}
          onFreeTextChange={(value) =>
            patchPart.mutate({
              partId: part.id,
              payload: { referenceSnapshot: value || null },
            })
          }
          onPick={(item) =>
            patchPart.mutate({
              partId: part.id,
              payload: { referenceSnapshot: item.sku, nameSnapshot: item.name },
            })
          }
        />,
        <MaterialLookupInput
          key="name"
          value={part.nameSnapshot}
          searchBy="name"
          multiline
          dropdownWidth={420}
          className={textCellClassName}
          onFreeTextChange={(value) => {
            const next = value.trim();
            if (!next || next === part.nameSnapshot) return;
            patchPart.mutate({
              partId: part.id,
              payload: { nameSnapshot: next },
            });
          }}
          onPick={(item) =>
            patchPart.mutate({
              partId: part.id,
              payload: { referenceSnapshot: item.sku, nameSnapshot: item.name },
            })
          }
        />,
        <input
          key="qty"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          defaultValue={String(part.quantity)}
          className={numericInputClassName}
          onBlur={(event) =>
            patchPart.mutate({
              partId: part.id,
              payload: {
                quantity: event.target.value,
                subtotalSnapshot: partSubtotal({
                  quantity: event.target.value,
                  unitPrice,
                  discountPercent: discount,
                }),
              },
            })
          }
        />,
        <SuffixInput
          key="price"
          suffix="€"

          min={0}
          step="any"
          defaultValue={unitPrice != null ? String(unitPrice) : ""}
          onBlur={(event) => {
            const price = emptyToNull(event.target.value);
            patchPart.mutate({
              partId: part.id,
              payload: {
                unitPriceSnapshot: price,
                saleUnitPriceSnapshot: price,
                subtotalSnapshot: partSubtotal({
                  quantity: part.quantity,
                  unitPrice: price,
                  discountPercent: discount,
                }),
              },
            });
          }}
        />,
        <SuffixInput
          key="discount"
          suffix="%"

          min={0}
          max={100}
          step="0.01"
          defaultValue={discount != null ? String(discount) : ""}
          onBlur={(event) =>
            patchPart.mutate({
              partId: part.id,
              payload: {
                saleDiscountPercent: emptyToNull(event.target.value),
                subtotalSnapshot: partSubtotal({
                  quantity: part.quantity,
                  unitPrice,
                  discountPercent: event.target.value || null,
                }),
              },
            })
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
            calculateGrossFromNet(part.subtotalSnapshot, taxPercent),
          )}
        </span>,
      ],
    };
  });

  const draftRows = (readOnly ? [] : draftParts).map((draft) => {
    const pick = (item: {
      inventoryItemId: string | null;
      sku: string;
      name: string;
    }) =>
      patchDraft(draft.id, {
        inventoryItemId: item.inventoryItemId,
        referenceSnapshot: item.sku,
        nameSnapshot: item.name,
      });
    return {
      id: draft.id,
      onDelete: () =>
        setDraftParts((prev) => prev.filter((item) => item.id !== draft.id)),
      cells: [
        <MaterialLookupInput
          key="ref"
          value={draft.referenceSnapshot}
          searchBy="sku"
          dropdownWidth={360}
          onInputChange={(value) =>
            patchDraft(draft.id, { referenceSnapshot: value })
          }
          onFreeTextChange={(value) =>
            patchDraft(draft.id, { referenceSnapshot: value })
          }
          onPick={pick}
        />,
        <MaterialLookupInput
          key="name"
          className={textCellClassName}
          value={draft.nameSnapshot}
          searchBy="name"
          multiline
          dropdownWidth={420}
          onInputChange={(value) =>
            patchDraft(draft.id, { nameSnapshot: value, inventoryItemId: null })
          }
          onFreeTextChange={(value) =>
            patchDraft(draft.id, { nameSnapshot: value, inventoryItemId: null })
          }
          onBlurCommit={() => void commitPartDraft(draft.id)}
          onPick={pick}
        />,
        <input
          key="qty"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          className={numericInputClassName}
          value={draft.quantity}
          onChange={(event) =>
            patchDraft(draft.id, { quantity: event.target.value })
          }
        />,
        <SuffixInput
          key="price"
          suffix="€"

          min={0}
          step="any"
          value={draft.unitPriceSnapshot}
          onChange={(event) =>
            patchDraft(draft.id, { unitPriceSnapshot: event.target.value })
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
            calculateGrossFromNet(
              partSubtotal({
                quantity: draft.quantity,
                unitPrice: draft.unitPriceSnapshot,
                discountPercent: draft.discountPercent,
              }),
              taxPercent,
            ),
          )}
        </span>,
      ],
    };
  });

  const rows = [...persistedRows, ...draftRows];
  const onAdd = () => {
    if (isMobile) {
      onEditPart(null);
      return;
    }
    addPartDraft();
  };

  // Sin líneas no hay tabla: solo la cabecera de sección con su botón de añadir.
  if (rows.length === 0) {
    return (
      <SectionAddHeader
        icon={<Package className="h-4 w-4" aria-hidden="true" />}
        title="Material"
        addLabel="Añadir material"
        addLabelCompact="Material"
        readOnly={readOnly}
        onAdd={onAdd}
      />
    );
  }

  return (
    <ReorderableEditableTable
      icon={<Package className="h-4 w-4" />}
      columns={[
        { key: "ref", header: "Referencia", width: "16%", minWidthPx: 104 },
        {
          key: "name",
          header: "Material",
          width: "30%",
          minWidthPx: 160,
          multiline: true,
          cellClassName: "min-w-0",
        },
        {
          key: "qty",
          header: "Cantidad",
          width: "10%",
          minWidthPx: 72,
          headerClassName: "text-right",
        },
        {
          key: "price",
          header: "Precio",
          width: "12%",
          minWidthPx: 84,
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
          width: "10%",
          minWidthPx: 72,
          headerClassName: "text-right",
        },
        {
          key: "total",
          header: "Total",
          width: "12%",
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
      addLabel="Añadir material"
      addLabelCompact="Material"
      onAdd={onAdd}
      onReorder={(orderedIds) => reorderParts.mutate({ serviceId, orderedIds })}
      showMobileDelete={false}
      mobileCardRenderer={(row) => {
        const part = parts.find((p) => p.id === row.id);
        const draft = draftParts.find((d) => d.id === row.id);
        const name = part?.nameSnapshot ?? draft?.nameSnapshot ?? "";
        const ref = part?.referenceSnapshot ?? draft?.referenceSnapshot ?? "";
        const qty = part?.quantity ?? draft?.quantity ?? "";
        const price = part
          ? getPartUnitPrice(part)
          : (draft?.unitPriceSnapshot ?? "");
        const subtotal = part
          ? part.subtotalSnapshot
          : draft
            ? partSubtotal({
                quantity: draft.quantity,
                unitPrice: draft.unitPriceSnapshot,
                discountPercent: draft.discountPercent,
              })
            : 0;
        const discount = part
          ? part.saleDiscountPercent
          : (draft?.discountPercent ?? 0);
        const tags = part?.tags ?? parseTags(draft?.tagsText ?? "");
        const hasQuantity = qty !== "" && qty !== null && qty !== undefined;
        const hasPrice = price !== "" && price !== null && price !== undefined;
        return (
          <>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 flex-1 text-sm font-medium">{name || "–"}</p>
            </div>
            {tags.length > 0 ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {tags.join(" · ")}
              </p>
            ) : ref ? (
              <p className="text-xs text-muted-foreground">{ref}</p>
            ) : null}
            <div className="mt-2 flex items-end justify-between gap-3 text-xs text-muted-foreground">
              <span>
                {hasQuantity ? qty : "—"}
                {" × "}
                {hasPrice ? formatCurrency(price) : "—"}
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
