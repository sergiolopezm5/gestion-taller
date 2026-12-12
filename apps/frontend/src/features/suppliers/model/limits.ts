/** Longitudes máximas del proveedor. Mismos valores que el `@MaxLength` de `CreateSupplierDto` / `UpdateSupplierDto` (D-382, alineados con el cliente). */
export const SUPPLIER_LIMITS = {
  name: 200,
  contactName: 200,
  taxId: 20,
  phone: 50,
  email: 254,
  website: 300,
  address: 300,
  city: 100,
  postalCode: 20,
  country: 60,
  notes: 2000,
} as const
