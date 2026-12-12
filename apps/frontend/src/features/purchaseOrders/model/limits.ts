/**
 * Longitudes máximas de los documentos de compra: solicitudes, pedidos, albaranes, facturas de proveedor,
 * rectificativas y devoluciones (y sus líneas). Mismos valores que el `@MaxLength` de sus DTO (D-382).
 * Un solo objeto porque las líneas se copian de un documento a otro (solicitud → pedido → albarán → factura).
 */
export const PURCHASING_LIMITS = {
  /** `nameSnapshot`, `description` de la solicitud y `materialName` de las líneas. */
  lineName: 200,
  /** `supplierReferenceSnapshot`, `oemReferenceSnapshot`, `estimatedReferenceSnapshot`, `estimatedReference`. */
  reference: 60,
  /** Unidad y marca del material que se crea desde una línea (`materialUnit`, `materialBrand`). */
  materialUnit: 60,
  materialBrand: 60,
  /** Números de documento: `internalNumber`, `supplierOrderNumber`, `supplierDeliveryNoteNumber`, `receiptNumber`, `invoiceNumber`, `supplierRectificationNumber`, `supplierReturnNumber`. */
  documentNumber: 60,
  /** Notas del documento y de la línea. */
  notes: 2000,
} as const
