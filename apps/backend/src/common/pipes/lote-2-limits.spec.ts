import { BadRequestException } from '@nestjs/common';
import { createValidationPipe } from './validation.pipe';
import { CreatePurchaseRequestDto } from '../../purchase-requests/dto/create-purchase-request.dto';
import { UpdatePurchaseRequestDto } from '../../purchase-requests/dto/update-purchase-request.dto';
import { ConvertPurchaseRequestDto } from '../../purchase-requests/dto/convert-purchase-request.dto';
import { CreatePurchaseOrderDto } from '../../purchase-orders/dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from '../../purchase-orders/dto/update-purchase-order.dto';
import { CreateGoodsReceiptDto } from '../../goods-receipts/dto/create-goods-receipt.dto';
import { UpdateGoodsReceiptDto } from '../../goods-receipts/dto/update-goods-receipt.dto';
import { CreateSupplierInvoiceDto } from '../../supplier-invoices/dto/create-supplier-invoice.dto';
import { UpdateSupplierInvoiceDto } from '../../supplier-invoices/dto/update-supplier-invoice.dto';
import { CreateSupplierRectificationInvoiceDto } from '../../supplier-rectification-invoices/dto/create-supplier-rectification-invoice.dto';
import { UpdateSupplierRectificationInvoiceDto } from '../../supplier-rectification-invoices/dto/update-supplier-rectification-invoice.dto';
import { CreateSupplierReturnDto } from '../../supplier-returns/dto/create-supplier-return.dto';
import { UpdateSupplierReturnDto } from '../../supplier-returns/dto/update-supplier-return.dto';
import { CreateSupplierDto } from '../../suppliers/dto/create-supplier.dto';
import { UpdateSupplierDto } from '../../suppliers/dto/update-supplier.dto';
import { CreateMaterialDto } from '../../materials/dto/create-material.dto';
import { UpdateMaterialDto } from '../../materials/dto/update-material.dto';
import { PreviewMaterialSkuDto } from '../../materials/dto/preview-material-sku.dto';
import { AdjustInventoryDto } from '../../inventory/dto/adjust-inventory.dto';
import { CreateInventoryCategoryDto } from '../../inventory/dto/create-inventory-category.dto';
import { UpdateInventoryCategoryDto } from '../../inventory/dto/update-inventory-category.dto';
import { CreateInventorySubcategoryDto } from '../../inventory/dto/create-inventory-subcategory.dto';
import { UpdateInventorySubcategoryDto } from '../../inventory/dto/update-inventory-subcategory.dto';
import { CreateSupplierProductDto } from '../../inventory/dto/create-supplier-product.dto';
import { UpdateSupplierProductDto } from '../../inventory/dto/update-supplier-product.dto';
import { SearchInventoryDto } from '../../inventory/dto/search-inventory.dto';
import { CreateServiceTemplateDto } from '../../service-templates/dto/create-service-template.dto';
import { UpdateServiceTemplateDto } from '../../service-templates/dto/update-service-template.dto';
import { CreateServiceTemplateLaborDto } from '../../service-templates/dto/create-service-template-labor.dto';
import { UpdateServiceTemplateLaborDto } from '../../service-templates/dto/update-service-template-labor.dto';
import { CreateServiceTemplatePartDto } from '../../service-templates/dto/create-service-template-part.dto';
import { UpdateServiceTemplatePartDto } from '../../service-templates/dto/update-service-template-part.dto';
import { CreateInspectionTemplateDto } from '../../inspections/dto/create-inspection-template.dto';
import { UpdateInspectionTemplateDto } from '../../inspections/dto/update-inspection-template.dto';
import { CreateInspectionTemplateSectionDto } from '../../inspections/dto/create-inspection-template-section.dto';
import { UpdateInspectionTemplateSectionDto } from '../../inspections/dto/update-inspection-template-section.dto';
import { CreateInspectionTemplateItemDto } from '../../inspections/dto/create-inspection-template-item.dto';
import { UpdateInspectionTemplateItemDto } from '../../inspections/dto/update-inspection-template-item.dto';

type Case = {
  name: string;
  cls: new () => object;
  /** Cuerpo mínimo válido. */
  base: Record<string, unknown>;
  limits: Record<string, number>;
  /** Líneas anidadas: los límites se aplican a `<key>.0.<campo>`. */
  nested?: { key: string; base: Record<string, unknown> };
  /** Valores válidos con forma propia (email, url). */
  make?: Record<string, (n: number) => string>;
};

/** Dominio de `n - prefix` caracteres con etiquetas cortas (válido para email/url). */
function hostOfLength(n: number): string {
  let host = '';
  while (host.length + 52 < n - 4) host += `${'b'.repeat(50)}.`;
  return `${host}${'b'.repeat(n - host.length - 4)}.com`;
}
const email = (n: number) => `a@${hostOfLength(n - 2)}`;
const website = (n: number) => `https://${hostOfLength(n - 8)}`;

const NOTES = 2000;
const NUM = 60;

const PR_LINE = { description: 200, estimatedReference: NUM, notes: NOTES };
const PO_LINE = {
  supplierReferenceSnapshot: NUM,
  oemReferenceSnapshot: NUM,
  estimatedReferenceSnapshot: NUM,
  nameSnapshot: 200,
};
const DOC_LINE = {
  materialName: 200,
  materialBrand: NUM,
  materialUnit: NUM,
  supplierReferenceSnapshot: NUM,
  oemReferenceSnapshot: NUM,
  nameSnapshot: 200,
};
const SUPPLIER = {
  name: 200,
  taxId: 20,
  phone: 50,
  email: 254,
  address: 300,
  city: 100,
  postalCode: 20,
  country: 60,
  contactName: 200,
  website: 300,
  notes: NOTES,
};
const MATERIAL = {
  sku: NUM,
  ean: NUM,
  manufacturerRef: NUM,
  name: 200,
  brand: NUM,
  unit: NUM,
  location: NUM,
  description: NOTES,
  tireSpeedIndex: 10,
};
const PART = {
  placeholderLabel: 200,
  placeholderCategory: NUM,
  nameSnapshot: 200,
  referenceSnapshot: NUM,
  unit: NUM,
};
const TEXT = { description: NOTES };
const LABOR = { name: 200, description: NOTES };
const SUPPLIER_MAKE = { email, website };

const CASES: Case[] = [
  // purchase-requests
  {
    name: 'CreatePurchaseRequestDto',
    cls: CreatePurchaseRequestDto,
    base: { lines: [] },
    limits: { notes: NOTES },
  },
  {
    name: 'CreatePurchaseRequestDto (líneas)',
    cls: CreatePurchaseRequestDto,
    base: {},
    nested: { key: 'lines', base: { description: 'x', quantity: '1' } },
    limits: PR_LINE,
  },
  {
    name: 'UpdatePurchaseRequestDto',
    cls: UpdatePurchaseRequestDto,
    base: {},
    limits: { notes: NOTES },
  },
  {
    name: 'UpdatePurchaseRequestDto (líneas)',
    cls: UpdatePurchaseRequestDto,
    base: {},
    nested: { key: 'lines', base: {} },
    limits: PR_LINE,
  },
  {
    name: 'ConvertPurchaseRequestDto',
    cls: ConvertPurchaseRequestDto,
    base: { lines: [] },
    limits: { notes: NOTES },
  },
  {
    name: 'ConvertPurchaseRequestDto (líneas)',
    cls: ConvertPurchaseRequestDto,
    base: {},
    nested: {
      key: 'lines',
      base: { purchaseRequestLineId: 'l1', quantity: '1' },
    },
    limits: {
      supplierReferenceSnapshot: NUM,
      oemReferenceSnapshot: NUM,
      nameSnapshot: 200,
    },
  },
  // purchase-orders
  {
    name: 'CreatePurchaseOrderDto',
    cls: CreatePurchaseOrderDto,
    base: { lines: [] },
    limits: { internalNumber: NUM, supplierOrderNumber: NUM, notes: NOTES },
  },
  {
    name: 'CreatePurchaseOrderDto (líneas)',
    cls: CreatePurchaseOrderDto,
    base: {},
    nested: { key: 'lines', base: { quantity: '1', nameSnapshot: 'x' } },
    limits: PO_LINE,
  },
  {
    name: 'UpdatePurchaseOrderDto',
    cls: UpdatePurchaseOrderDto,
    base: {},
    limits: { supplierOrderNumber: NUM, notes: NOTES },
  },
  {
    name: 'UpdatePurchaseOrderDto (líneas)',
    cls: UpdatePurchaseOrderDto,
    base: {},
    nested: { key: 'lines', base: {} },
    limits: PO_LINE,
  },
  // goods-receipts
  {
    name: 'CreateGoodsReceiptDto',
    cls: CreateGoodsReceiptDto,
    base: { receivedAt: '2026-01-01', lines: [] },
    limits: {
      internalNumber: NUM,
      supplierDeliveryNoteNumber: NUM,
      receiptNumber: NUM,
      notes: NOTES,
    },
  },
  {
    name: 'CreateGoodsReceiptDto (líneas)',
    cls: CreateGoodsReceiptDto,
    base: { receivedAt: '2026-01-01' },
    nested: {
      key: 'lines',
      base: { quantity: '1', unitCost: '1', nameSnapshot: 'x' },
    },
    limits: DOC_LINE,
  },
  {
    name: 'UpdateGoodsReceiptDto',
    cls: UpdateGoodsReceiptDto,
    base: {},
    limits: {
      supplierDeliveryNoteNumber: NUM,
      receiptNumber: NUM,
      notes: NOTES,
    },
  },
  {
    name: 'UpdateGoodsReceiptDto (líneas)',
    cls: UpdateGoodsReceiptDto,
    base: {},
    nested: {
      key: 'lines',
      base: { quantity: '1', unitCost: '1', nameSnapshot: 'x' },
    },
    limits: DOC_LINE,
  },
  // supplier-invoices
  {
    name: 'CreateSupplierInvoiceDto',
    cls: CreateSupplierInvoiceDto,
    base: { supplierId: 's1', invoiceDate: '2026-01-01' },
    limits: { internalNumber: NUM, invoiceNumber: NUM, notes: NOTES },
  },
  {
    name: 'CreateSupplierInvoiceDto (líneas)',
    cls: CreateSupplierInvoiceDto,
    base: { supplierId: 's1', invoiceDate: '2026-01-01' },
    nested: {
      key: 'lines',
      base: { quantity: '1', unitCost: '1', nameSnapshot: 'x' },
    },
    limits: DOC_LINE,
  },
  {
    name: 'UpdateSupplierInvoiceDto',
    cls: UpdateSupplierInvoiceDto,
    base: {},
    limits: { invoiceNumber: NUM, notes: NOTES },
  },
  {
    name: 'UpdateSupplierInvoiceDto (líneas)',
    cls: UpdateSupplierInvoiceDto,
    base: {},
    nested: {
      key: 'lines',
      base: { quantity: '1', unitCost: '1', nameSnapshot: 'x' },
    },
    limits: DOC_LINE,
  },
  // supplier-rectification-invoices
  {
    name: 'CreateSupplierRectificationInvoiceDto',
    cls: CreateSupplierRectificationInvoiceDto,
    base: {
      supplierId: 's1',
      supplierInvoiceId: 'i1',
      invoiceDate: '2026-01-01',
    },
    limits: {
      internalNumber: NUM,
      supplierRectificationNumber: NUM,
      notes: NOTES,
    },
  },
  {
    name: 'CreateSupplierRectificationInvoiceDto (líneas)',
    cls: CreateSupplierRectificationInvoiceDto,
    base: {
      supplierId: 's1',
      supplierInvoiceId: 'i1',
      invoiceDate: '2026-01-01',
    },
    nested: { key: 'lines', base: { quantity: '1', nameSnapshot: 'x' } },
    limits: { nameSnapshot: 200 },
  },
  {
    name: 'UpdateSupplierRectificationInvoiceDto',
    cls: UpdateSupplierRectificationInvoiceDto,
    base: {},
    limits: { supplierRectificationNumber: NUM, notes: NOTES },
  },
  {
    name: 'UpdateSupplierRectificationInvoiceDto (líneas)',
    cls: UpdateSupplierRectificationInvoiceDto,
    base: {},
    nested: { key: 'lines', base: { quantity: '1', nameSnapshot: 'x' } },
    limits: { nameSnapshot: 200 },
  },
  // supplier-returns
  {
    name: 'CreateSupplierReturnDto',
    cls: CreateSupplierReturnDto,
    base: { supplierId: 's1', lines: [] },
    limits: { internalNumber: NUM, supplierReturnNumber: NUM, notes: NOTES },
  },
  {
    name: 'CreateSupplierReturnDto (líneas)',
    cls: CreateSupplierReturnDto,
    base: { supplierId: 's1' },
    nested: { key: 'lines', base: { quantity: '1', nameSnapshot: 'x' } },
    limits: { supplierReferenceSnapshot: NUM, nameSnapshot: 200 },
  },
  {
    name: 'UpdateSupplierReturnDto',
    cls: UpdateSupplierReturnDto,
    base: {},
    limits: { supplierReturnNumber: NUM, notes: NOTES },
  },
  {
    name: 'UpdateSupplierReturnDto (líneas)',
    cls: UpdateSupplierReturnDto,
    base: {},
    nested: { key: 'lines', base: { quantity: '1', nameSnapshot: 'x' } },
    limits: { supplierReferenceSnapshot: NUM, nameSnapshot: 200 },
  },
  // suppliers
  {
    name: 'CreateSupplierDto',
    cls: CreateSupplierDto,
    base: { name: 'Proveedor', taxId: 'B123' },
    limits: SUPPLIER,
    make: SUPPLIER_MAKE,
  },
  {
    name: 'UpdateSupplierDto',
    cls: UpdateSupplierDto,
    base: {},
    limits: SUPPLIER,
    make: SUPPLIER_MAKE,
  },
  // materials
  {
    name: 'CreateMaterialDto',
    cls: CreateMaterialDto,
    base: { name: 'Filtro', brand: 'Bosch', unit: 'ud' },
    limits: MATERIAL,
  },
  {
    name: 'UpdateMaterialDto',
    cls: UpdateMaterialDto,
    base: {},
    limits: MATERIAL,
  },
  {
    name: 'PreviewMaterialSkuDto',
    cls: PreviewMaterialSkuDto,
    base: {},
    limits: { brand: NUM },
  },
  // inventory
  {
    name: 'AdjustInventoryDto',
    cls: AdjustInventoryDto,
    base: { delta: '1' },
    limits: { note: NOTES },
  },
  {
    name: 'CreateInventoryCategoryDto',
    cls: CreateInventoryCategoryDto,
    base: { name: 'Categoría' },
    limits: { name: NUM },
  },
  {
    name: 'UpdateInventoryCategoryDto',
    cls: UpdateInventoryCategoryDto,
    base: {},
    limits: { name: NUM },
  },
  {
    name: 'CreateInventorySubcategoryDto',
    cls: CreateInventorySubcategoryDto,
    base: { categoryId: 'c1', name: 'Sub' },
    limits: { name: NUM },
  },
  {
    name: 'UpdateInventorySubcategoryDto',
    cls: UpdateInventorySubcategoryDto,
    base: {},
    limits: { name: NUM },
  },
  {
    name: 'CreateSupplierProductDto',
    cls: CreateSupplierProductDto,
    base: { supplierId: 's1' },
    limits: { supplierReference: NUM },
  },
  {
    name: 'UpdateSupplierProductDto',
    cls: UpdateSupplierProductDto,
    base: {},
    limits: { supplierReference: NUM },
  },
  {
    name: 'SearchInventoryDto',
    cls: SearchInventoryDto,
    base: {},
    limits: { q: 200 },
  },
  // service-templates
  {
    name: 'CreateServiceTemplateDto',
    cls: CreateServiceTemplateDto,
    base: { name: 'Plantilla' },
    limits: { name: 200, ...TEXT },
  },
  {
    name: 'UpdateServiceTemplateDto',
    cls: UpdateServiceTemplateDto,
    base: {},
    limits: { name: 200, ...TEXT },
  },
  {
    name: 'CreateServiceTemplateLaborDto',
    cls: CreateServiceTemplateLaborDto,
    base: { name: 'Mano de obra' },
    limits: LABOR,
  },
  {
    name: 'UpdateServiceTemplateLaborDto',
    cls: UpdateServiceTemplateLaborDto,
    base: {},
    limits: LABOR,
  },
  {
    name: 'CreateServiceTemplatePartDto',
    cls: CreateServiceTemplatePartDto,
    base: {
      isPlaceholder: true,
      placeholderLabel: 'x',
      nameSnapshot: 'x',
      quantity: '1',
    },
    limits: PART,
  },
  {
    name: 'UpdateServiceTemplatePartDto',
    cls: UpdateServiceTemplatePartDto,
    base: { isPlaceholder: true, placeholderLabel: 'x' },
    limits: PART,
  },
  // inspections (plantilla, sección y punto)
  {
    name: 'CreateInspectionTemplateDto',
    cls: CreateInspectionTemplateDto,
    base: { name: 'Plantilla' },
    limits: { name: 200, ...TEXT },
  },
  {
    name: 'UpdateInspectionTemplateDto',
    cls: UpdateInspectionTemplateDto,
    base: {},
    limits: { name: 200, ...TEXT },
  },
  {
    name: 'CreateInspectionTemplateSectionDto',
    cls: CreateInspectionTemplateSectionDto,
    base: { title: 'Sección' },
    limits: { title: 200, ...TEXT },
  },
  {
    name: 'UpdateInspectionTemplateSectionDto',
    cls: UpdateInspectionTemplateSectionDto,
    base: {},
    limits: { title: 200, ...TEXT },
  },
  {
    name: 'CreateInspectionTemplateItemDto',
    cls: CreateInspectionTemplateItemDto,
    base: { title: 'Punto' },
    limits: { title: 200, ...TEXT },
  },
  {
    name: 'UpdateInspectionTemplateItemDto',
    cls: UpdateInspectionTemplateItemDto,
    base: {},
    limits: { title: 200, ...TEXT },
  },
];

const pipe = createValidationPipe();

async function errorsOf(cls: new () => object, body: object) {
  try {
    await pipe.transform(body, { type: 'body', metatype: cls });
    return [];
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    const res = (e as BadRequestException).getResponse() as {
      errors: { field: string; constraint: string; message: string }[];
    };
    return res.errors;
  }
}

function bodyOf(c: Case, field: string, value: unknown) {
  if (!c.nested) return { ...c.base, [field]: value };
  return {
    ...c.base,
    [c.nested.key]: [{ ...c.nested.base, [field]: value }],
  };
}

function fieldPath(c: Case, field: string) {
  return c.nested ? `${c.nested.key}.0.${field}` : field;
}

describe.each(CASES)('$name límites de longitud', (c) => {
  const value = (field: string, n: number) =>
    c.make?.[field]?.(n) ?? 'a'.repeat(n);

  it.each(Object.entries(c.limits))(
    '%s: acepta el límite exacto (%i)',
    async (field, max) => {
      expect(
        await errorsOf(c.cls, bodyOf(c, field, value(field, max))),
      ).toEqual([]);
    },
  );

  it.each(Object.entries(c.limits))(
    '%s: rechaza límite+1 (%i)',
    async (field, max) => {
      const errors = await errorsOf(
        c.cls,
        bodyOf(c, field, value(field, max + 1)),
      );
      // Un email de más de 254 caracteres también incumple isEmail (la propia
      // validación del formato lo rechaza): basta con que aparezca maxLength.
      const own = errors.filter((e) => e.constraint === 'maxLength');
      if (field !== 'email') expect(errors).toHaveLength(1);
      expect(own).toHaveLength(1);
      expect(own[0].field).toBe(fieldPath(c, field));
      expect(own[0].message).toBe(`Máximo ${max} caracteres`);
    },
  );
});

describe('Campos anulables siguen aceptando null', () => {
  const NULLABLE: [new () => object, string][] = [
    [UpdatePurchaseRequestDto, 'notes'],
    [UpdatePurchaseOrderDto, 'notes'],
    [UpdatePurchaseOrderDto, 'supplierOrderNumber'],
    [UpdateSupplierRectificationInvoiceDto, 'notes'],
    [UpdateSupplierRectificationInvoiceDto, 'supplierRectificationNumber'],
    [UpdateSupplierReturnDto, 'notes'],
    [UpdateSupplierReturnDto, 'supplierReturnNumber'],
    [UpdateSupplierProductDto, 'supplierReference'],
    [CreateServiceTemplateDto, 'description'],
    [UpdateServiceTemplateDto, 'description'],
    [UpdateServiceTemplatePartDto, 'referenceSnapshot'],
    [UpdateServiceTemplatePartDto, 'unit'],
    [UpdateServiceTemplatePartDto, 'placeholderCategory'],
    [CreateInspectionTemplateDto, 'description'],
    [UpdateInspectionTemplateItemDto, 'description'],
    [UpdateInspectionTemplateSectionDto, 'description'],
  ];

  it.each(NULLABLE)('%p.%s: null pasa', async (cls, field) => {
    const base = cls === CreateServiceTemplateDto ? { name: 'x' } : {};
    const extra = cls === CreateInspectionTemplateDto ? { name: 'x' } : {};
    expect(await errorsOf(cls, { ...base, ...extra, [field]: null })).toEqual(
      [],
    );
  });
});

describe('UpdateSupplierRectificationInvoiceDto: importes decimales', () => {
  it.each(['totalNet', 'totalTax', 'totalGross'])(
    '%s: «abc» falla con formato',
    async (field) => {
      const errors = await errorsOf(UpdateSupplierRectificationInvoiceDto, {
        [field]: 'abc',
      });
      expect(errors).toHaveLength(1);
      expect(errors[0].field).toBe(field);
      expect(errors[0].constraint).toBe('matches');
    },
  );

  it.each(['totalNet', 'totalTax', 'totalGross'])(
    '%s: «12.50» y 12.5 numérico pasan',
    async (field) => {
      expect(
        await errorsOf(UpdateSupplierRectificationInvoiceDto, {
          [field]: '12.50',
        }),
      ).toEqual([]);
      expect(
        await errorsOf(UpdateSupplierRectificationInvoiceDto, {
          [field]: 12.5,
        }),
      ).toEqual([]);
    },
  );
});

describe('UpdateSupplierRectificationInvoiceDto: null borra el total', () => {
  it.each(['totalNet', 'totalTax', 'totalGross'])(
    '%s: null pasa y llega como null',
    async (field) => {
      const result = (await createValidationPipe().transform(
        { [field]: null },
        { type: 'body', metatype: UpdateSupplierRectificationInvoiceDto },
      )) as Record<string, unknown>;
      expect(result[field]).toBeNull();
    },
  );
});

describe('placeholderLabel: el límite se aplica aunque no llegue isPlaceholder', () => {
  it('Update sin isPlaceholder: 201 caracteres fallan', async () => {
    const errors = await errorsOf(UpdateServiceTemplatePartDto, {
      placeholderLabel: 'a'.repeat(201),
    });
    expect(errors.map((e) => [e.field, e.constraint])).toEqual([
      ['placeholderLabel', 'maxLength'],
    ]);
  });

  it('Update con isPlaceholder: false: 201 caracteres fallan', async () => {
    const errors = await errorsOf(UpdateServiceTemplatePartDto, {
      isPlaceholder: false,
      placeholderLabel: 'a'.repeat(201),
    });
    expect(errors.map((e) => e.field)).toEqual(['placeholderLabel']);
  });

  it('Create no placeholder: 201 caracteres fallan; sin etiqueta sigue pasando', async () => {
    const base = { isPlaceholder: false, nameSnapshot: 'x', quantity: '1' };
    const errors = await errorsOf(CreateServiceTemplatePartDto, {
      ...base,
      placeholderLabel: 'a'.repeat(201),
    });
    expect(errors.map((e) => e.field)).toEqual(['placeholderLabel']);
    expect(await errorsOf(CreateServiceTemplatePartDto, base)).toEqual([]);
    expect(
      await errorsOf(CreateServiceTemplatePartDto, {
        ...base,
        placeholderLabel: null,
      }),
    ).toEqual([]);
  });

  it('Update sin isPlaceholder y sin etiqueta sigue pasando', async () => {
    expect(await errorsOf(UpdateServiceTemplatePartDto, {})).toEqual([]);
  });
});
