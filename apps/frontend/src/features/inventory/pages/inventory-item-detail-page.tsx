import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Info,
  MapPin,
  Package,
  Ruler,
  Tag,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  adjustInventoryRequest,
  getInventoryRequest,
} from "@/features/inventory/api/inventory-api";
import { PriceHistoryChart } from "@/features/inventory/components/price-history-chart";
import { SupplierProductPanel } from "@/features/inventory/components/supplier-product-panel";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { useInventoryLookup } from "@/features/inventory/lib/use-inventory-lookup";
import { EditMaterialForm } from "@/features/materials/components/edit-material-form";
import { deleteMaterialRequest } from "@/features/materials/api/materials-api";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { queryKeys } from "@/shared/api/query-keys";
import {
  formatCurrency,
  formatDecimal,
  formatTireDimensions,
} from "@/shared/lib/format";
import { PageContainer } from "@/shared/ui/page-container";
import { FormModal } from "@/shared/ui/form-modal";
import { ErrorState, LoadingState } from "@/shared/ui/states";
import { useMobileDetailTopbar } from "@/shared/ui/app-shell/mobile-detail-topbar";

const SEASON_LABELS: Record<string, string> = {
  SUMMER: "Verano",
  WINTER: "Invierno",
  ALL_SEASON: "All season",
};

const SEASON_CLASSES: Record<string, string> = {
  SUMMER: "bg-orange-100 text-orange-700",
  WINTER: "bg-blue-100 text-blue-700",
  ALL_SEASON: "bg-teal-100 text-teal-700",
};

export function InventoryItemDetailPage() {
  const { materialId } = useParams<{ materialId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canWrite = canWriteAdminFeatures(user?.role);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editIsSubmitting, setEditIsSubmitting] = useState(false);
  const [editError, setEditError] = useState<string>();

  const [isAdjustOpen, setIsAdjustOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [adjustError, setAdjustError] = useState<string>();

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMaterialRequest(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
  });

  const { getCategoryName, getSubcategoryName } = useInventoryLookup();

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
  });

  const item =
    inventoryQuery.data?.find((i) => i.materialId === materialId) ?? null;
  useMobileDetailTopbar(
    item?.material.type === "TIRE" ? "Neumático" : item ? "Material" : undefined,
  );

  if (inventoryQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Cargando producto..." />
      </PageContainer>
    );
  }

  if (inventoryQuery.error) {
    return (
      <PageContainer>
        <ErrorState message={inventoryQuery.error.message} />
      </PageContainer>
    );
  }

  if (!item) {
    return (
      <PageContainer>
        <ErrorState message="Producto no encontrado." />
      </PageContainer>
    );
  }

  const m = item.material;
  const isTire = m.type === "TIRE";
  const onHand = item.onHand ?? item.quantity;
  const minStock = item.effectiveMinStock;
  const stockHighlight =
    minStock && onHand <= 0
      ? "danger"
      : minStock && onHand <= minStock
        ? "warning"
        : undefined;

  const backPath = isTire ? "/inventory/tires" : "/inventory/materials";

  return (
    <PageContainer>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate(backPath)}
              className="mt-0.5 hidden shrink-0 md:inline-flex"
            >
              <ArrowLeft className="mr-1 h-4 w-4" />
              Volver
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold">{m.name}</h1>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                    isTire
                      ? "bg-blue-100 text-blue-700"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {isTire ? "Neumático" : "Material"}
                </span>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                    m.isActive
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {m.isActive ? "Activo" : "Inactivo"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {m.sku || "Sin SKU"} · {m.brand}
              </p>
            </div>
          </div>

          {canWrite ? (
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAdjustTarget(String(onHand));
                  setIsAdjustOpen(true);
                }}
              >
                Ajustar stock
              </Button>
              <Button size="sm" onClick={() => setIsEditOpen(true)}>
                Editar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => deleteMutation.mutate(m.id)}
                disabled={deleteMutation.isPending}
                className={
                  m.isActive ? "text-destructive hover:text-destructive" : ""
                }
              >
                {m.isActive ? "Desactivar" : "Activar"}
              </Button>
            </div>
          ) : null}
        </div>

        {/* KPI cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Stock actual"
            value={formatDecimal(onHand, 3)}
            unit={m.unit}
            highlight={stockHighlight}
          />
          <KpiCard
            label="Reservado"
            value={formatDecimal(item.reserved ?? 0, 3)}
            unit={m.unit}
          />
          <KpiCard label="Último coste" value={formatCurrency(item.lastCost)} />
          <KpiCard
            label="Coste promedio"
            value={formatCurrency(item.averageCost)}
          />
        </div>

        {/* Identification */}
        <InventoryTabShell
          title="Identificación"
          description="Datos de referencia del producto."
          actions={<Package className="h-4 w-4 text-muted-foreground" />}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoField label="SKU" value={m.sku || "-"} />
            <InfoField label="EAN" value={m.ean || "-"} />
            <InfoField
              label="Ref. fabricante"
              value={m.manufacturerRef || "-"}
            />
            <InfoField label="Marca" value={m.brand} />
            <InfoField
              label="Ubicación"
              value={m.location || "-"}
              icon={<MapPin className="h-3.5 w-3.5" />}
            />
            <InfoField label="Unidad" value={m.unit} />
            <InfoField
              label="Categoría"
              value={getCategoryName(m.categoryId)}
            />
            <InfoField
              label="Subcategoría"
              value={getSubcategoryName(m.subcategoryId)}
            />
            <InfoField
              label="Stock mínimo"
              value={formatDecimal(minStock, 3)}
            />
            {m.description ? (
              <div className="sm:col-span-2 lg:col-span-3">
                <InfoField label="Descripción" value={m.description} />
              </div>
            ) : null}
          </div>
        </InventoryTabShell>

        {/* Tire dimensions */}
        {isTire ? (
          <InventoryTabShell
            title="Medidas del neumático"
            actions={<Ruler className="h-4 w-4 text-muted-foreground" />}
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <InfoField
                label="Dimensiones"
                value={formatTireDimensions(
                  m.tireWidth,
                  m.tireProfile,
                  m.tireRim,
                )}
              />
              <InfoField
                label="Anchura"
                value={m.tireWidth != null ? `${m.tireWidth} mm` : "-"}
              />
              <InfoField
                label="Perfil"
                value={m.tireProfile != null ? `${m.tireProfile}%` : "-"}
              />
              <InfoField
                label="Llanta"
                value={m.tireRim != null ? `${m.tireRim}"` : "-"}
              />
              <InfoField
                label="Índice de carga"
                value={m.tireLoadIndex != null ? String(m.tireLoadIndex) : "-"}
              />
              <InfoField
                label="Índice de velocidad"
                value={m.tireSpeedIndex || "-"}
              />
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Temporada
                </span>
                {m.tireSeason ? (
                  <span
                    className={`inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-medium ${
                      SEASON_CLASSES[m.tireSeason] ??
                      "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {SEASON_LABELS[m.tireSeason] ?? m.tireSeason}
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground">-</span>
                )}
              </div>
            </div>
          </InventoryTabShell>
        ) : null}

        {/* Price history */}
        <InventoryTabShell
          title="Histórico de precios"
          description="Evolución del coste unitario en cada entrada de inventario."
          actions={<TrendingUp className="h-4 w-4 text-muted-foreground" />}
        >
          <PriceHistoryChart materialId={m.id} />
        </InventoryTabShell>

        {/* Pricing */}
        <InventoryTabShell
          title="Pricing"
          description="Overrides aplicados a este producto sobre la configuración global/categoría."
          actions={<Tag className="h-4 w-4 text-muted-foreground" />}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoField
              label="Precio base venta"
              value={formatCurrency(m.salePriceBase)}
            />
            <InfoField
              label="Margen %"
              value={
                m.marginOverridePercent != null
                  ? `${m.marginOverridePercent}%`
                  : "-"
              }
            />
            <InfoField
              label="IVA %"
              value={
                m.taxOverridePercent != null ? `${m.taxOverridePercent}%` : "-"
              }
            />
            <InfoField
              label="Descuento %"
              value={
                m.discountOverridePercent != null
                  ? `${m.discountOverridePercent}%`
                  : "-"
              }
            />
            <InfoField
              label="Descuento €"
              value={formatCurrency(m.discountOverrideAmount)}
            />
          </div>
        </InventoryTabShell>

        {/* Supplier panel */}
        <InventoryTabShell
          title="Proveedores"
          description="Proveedores vinculados a este producto con sus costes y referencias."
          actions={<Info className="h-4 w-4 text-muted-foreground" />}
        >
          <SupplierProductPanel item={item} canWrite={canWrite} />
        </InventoryTabShell>
      </div>

      {/* Edit modal */}
      <FormModal
        open={isEditOpen}
        onOpenChange={(open) => {
          setIsEditOpen(open);
          if (!open) {
            setEditIsSubmitting(false);
            setEditError(undefined);
          }
        }}
        title={isTire ? "Editar neumático" : "Editar material"}
        description="Actualiza identidad, clasificación y pricing del producto."
        formId="detail-edit-material-modal-form"
        submitLabel="Guardar cambios"
        isSubmitting={editIsSubmitting}
        errorMessage={editError}
        maxWidthClassName="sm:max-w-5xl"
      >
        <EditMaterialForm
          material={m}
          formId="detail-edit-material-modal-form"
          hideSubmitButton
          onSuccess={() => {
            setIsEditOpen(false);
            setEditError(undefined);
          }}
          onSubmittingChange={setEditIsSubmitting}
          onErrorMessageChange={setEditError}
        />
      </FormModal>

      {/* Adjust stock modal */}
      <FormModal
        open={isAdjustOpen}
        onOpenChange={(open) => {
          setIsAdjustOpen(open);
          if (!open) {
            setAdjustTarget("");
            setAdjustNote("");
            setAdjustError(undefined);
          }
        }}
        title="Ajustar stock"
        description="Indica la nueva cantidad total y el sistema calculará el delta."
        formId="detail-adjust-stock-modal-form"
        submitLabel="Aplicar ajuste"
        errorMessage={adjustError}
      >
        <form
          id="detail-adjust-stock-modal-form"
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            setAdjustError(undefined);
            try {
              const current = onHand;
              const target = Number(adjustTarget);
              const delta = target - current;
              await adjustInventoryRequest(item.materialId, {
                delta,
                note: adjustNote || undefined,
              });
              await Promise.all([
                queryClient.invalidateQueries({
                  queryKey: queryKeys.inventory,
                }),
                queryClient.invalidateQueries({
                  queryKey: queryKeys.inventoryLowStock,
                }),
              ]);
              setIsAdjustOpen(false);
              setAdjustTarget("");
              setAdjustNote("");
            } catch (error) {
              setAdjustError(
                error instanceof Error
                  ? error.message
                  : "No se pudo ajustar el stock",
              );
            }
          }}
        >
          <div className="rounded-xl border bg-muted/20 p-4 text-sm">
            <p className="font-medium">{m.name}</p>
            <p className="text-muted-foreground">
              Stock actual: {formatDecimal(onHand, 3)} {m.unit}
            </p>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Nueva cantidad total</label>
            <input
              inputMode="decimal"
              value={adjustTarget}
              onChange={(event) => setAdjustTarget(event.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Nota (opcional)</label>
            <textarea
              rows={3}
              value={adjustNote}
              onChange={(event) => setAdjustNote(event.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm"
            />
          </div>
        </form>
      </FormModal>
    </PageContainer>
  );
}

function KpiCard({
  label,
  value,
  unit,
  highlight,
}: {
  label: string;
  value: string;
  unit?: string;
  highlight?: "warning" | "danger";
}) {
  const borderCls =
    highlight === "danger"
      ? "border-red-200 bg-red-50"
      : highlight === "warning"
        ? "border-amber-200 bg-amber-50"
        : "bg-card";

  return (
    <div className={`rounded-xl border p-4 ${borderCls}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {unit ? <p className="text-xs text-muted-foreground">{unit}</p> : null}
    </div>
  );
}

function InfoField({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="flex items-center gap-1 text-sm font-medium">
        {icon}
        {value}
      </p>
    </div>
  );
}
