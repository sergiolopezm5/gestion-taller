export type Supplier = {
  id: string
  tenantId: string
  name: string
  taxId: string
  isActive: boolean
  email?: string | null
  phone?: string | null
  address?: string | null
  city?: string | null
  postalCode?: string | null
  country?: string | null
  contactName?: string | null
  website?: string | null
  notes?: string | null
  createdAt?: string
  updatedAt?: string
}

export type CreateSupplierDto = {
  name: string
  taxId: string
  phone?: string
  email?: string
  address?: string
  city?: string
  postalCode?: string
  country?: string
  contactName?: string
  website?: string
  notes?: string
}
