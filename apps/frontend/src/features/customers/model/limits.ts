/** Longitudes máximas de los datos de un cliente. Mismos valores que el `@MaxLength` de `CreateCustomerDto` (D-373). */
export const CUSTOMER_LIMITS = {
  name: 200,
  companyName: 200,
  nif: 20,
  phone: 50,
  phone2: 50,
  email: 254,
  address: 300,
  city: 100,
  province: 100,
  postalCode: 20,
  country: 60,
  notes: 2000,
} as const
