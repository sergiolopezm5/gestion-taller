import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useClientList } from '@/features/clients/hooks/use-clients'

/** Selector de cliente activo. Carga los 100 primeros por nombre. */
export function ClientSelect({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (value: string) => void
}) {
  const clients = useClientList({ status: 'ACTIVE', page: 1, pageSize: 100 })
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Cliente</Label>
      <Select id={id} required value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{clients.isPending ? 'Cargando clientes…' : 'Elige un cliente'}</option>
        {(clients.data?.items ?? []).map((client) => (
          <option key={client.id} value={client.id}>
            {client.name}
          </option>
        ))}
      </Select>
      {clients.isError ? (
        <p className="text-xs text-destructive">No se han podido cargar los clientes. Recarga la página.</p>
      ) : null}
    </div>
  )
}
