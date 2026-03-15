import { useQuery } from '@tanstack/react-query'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getInventoryMovementsRequest } from '@/features/inventory/api/inventory-api'
import { queryKeys } from '@/shared/api/query-keys'
import { formatCurrency } from '@/shared/lib/format'
import { LoadingState } from '@/shared/ui/states'

const REASON_LABELS: Record<string, string> = {
  PURCHASE_IN: 'Compra',
  SALE_OUT: 'Venta',
  ADJUSTMENT: 'Ajuste',
  OPENING_BALANCE: 'Stock inicial',
  RETURN_IN: 'Devolución',
  TRANSFER: 'Traslado',
}

export function PriceHistoryChart({ materialId }: { materialId: string }) {
  const query = useQuery({
    queryKey: queryKeys.inventoryMovements(materialId),
    queryFn: () => getInventoryMovementsRequest(materialId),
  })

  const data = (query.data ?? [])
    .filter((m) => m.unitCostSnapshot != null && Number(m.unitCostSnapshot) > 0)
    .map((m) => ({
      label: new Date(m.createdAt).toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
      }),
      cost: Number(m.unitCostSnapshot),
      tipo: REASON_LABELS[m.reason] ?? m.refType ?? m.reason,
    }))

  if (query.isLoading) return <LoadingState label="Cargando histórico..." />

  if (data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Sin movimientos con coste registrado todavía.
      </p>
    )
  }

  if (data.length === 1) {
    return (
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Un único movimiento registrado — se necesitan al menos 2 puntos para trazar la línea.
        </p>
        <p className="text-sm font-medium">
          Coste: {formatCurrency(data[0].cost)} · {data[0].label}
        </p>
      </div>
    )
  }

  const minCost = Math.min(...data.map((d) => d.cost))
  const maxCost = Math.max(...data.map((d) => d.cost))
  const padding = (maxCost - minCost) * 0.15 || 1
  const yMin = Math.max(0, minCost - padding)
  const yMax = maxCost + padding

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => formatCurrency(v)}
          width={72}
          domain={[yMin, yMax]}
        />
        <Tooltip
          formatter={(value, _name, props) => [
            formatCurrency(Number(value ?? 0)),
            (props.payload as { tipo?: string } | undefined)?.tipo ?? 'Coste unitario',
          ]}
          contentStyle={{
            fontSize: 12,
            border: '1px solid hsl(var(--border))',
            borderRadius: 8,
            background: 'hsl(var(--card))',
            color: 'hsl(var(--foreground))',
          }}
          labelStyle={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}
        />
        <Line
          type="monotone"
          dataKey="cost"
          name="Coste"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          dot={{ r: 3, fill: 'hsl(var(--primary))' }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
