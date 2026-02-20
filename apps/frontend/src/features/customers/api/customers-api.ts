import { httpRequest } from '@/shared/api/http-client'
import type { CreateCustomerDto, Customer } from '@/features/customers/model/types'

export function getCustomersRequest() {
  return httpRequest<Customer[]>('/customers')
}

export function createCustomerRequest(payload: CreateCustomerDto) {
  return httpRequest<Customer>('/customers', {
    method: 'POST',
    body: payload,
  })
}
