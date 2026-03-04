import { useNavigate } from 'react-router-dom'
import { InventoryTabShell } from '@/features/inventory/components/inventory-tab-shell'
import { CreateSupplierForm } from '@/features/suppliers/components/create-supplier-form'

export function SuppliersCreatePage() {
  const navigate = useNavigate()

  return (
    <InventoryTabShell
      title="Nuevo proveedor"
      description="Alta de proveedor con datos fiscales, contacto y observaciones."
    >
      <CreateSupplierForm onSuccess={() => navigate('/suppliers/list')} />
    </InventoryTabShell>
  )
}
