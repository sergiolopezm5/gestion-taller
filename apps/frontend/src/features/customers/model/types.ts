export type CustomerType = 'INDIVIDUAL' | 'COMPANY'

export type Customer = {
  id: string
  tenantId: string
  name: string
  customerType: CustomerType
  companyName?: string | null
  nif?: string | null
  phone?: string | null
  phone2?: string | null
  email?: string | null
  address?: string | null
  city?: string | null
  province?: string | null
  postalCode?: string | null
  country?: string | null
  notes?: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type CreateCustomerDto = {
  name: string
  customerType?: CustomerType
  companyName?: string
  nif?: string
  phone?: string
  phone2?: string
  email?: string
  address?: string
  city?: string
  province?: string
  postalCode?: string
  country?: string
  notes?: string
  isActive?: boolean
}

export type UpdateCustomerDto = Partial<CreateCustomerDto>
