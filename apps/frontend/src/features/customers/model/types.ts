export type Customer = {
  id: string
  tenantId: string
  name: string
  phone?: string | null
  email?: string | null
  createdAt: string
}

export type CreateCustomerDto = {
  name: string
  phone?: string
  email?: string
}
