import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Put,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { CreateInventoryCategoryDto } from './dto/create-inventory-category.dto';
import { CreateInventorySubcategoryDto } from './dto/create-inventory-subcategory.dto';
import { CreateOpeningBalanceDto } from './dto/create-opening-balance.dto';
import { CreateSupplierProductDto } from './dto/create-supplier-product.dto';
import { SearchInventoryDto } from './dto/search-inventory.dto';
import { UpdateInventoryCategoryDto } from './dto/update-inventory-category.dto';
import { UpdateInventoryScopeSettingsDto } from './dto/update-inventory-scope-settings.dto';
import { UpdateInventorySubcategoryDto } from './dto/update-inventory-subcategory.dto';
import { UpdateSupplierProductDto } from './dto/update-supplier-product.dto';
import { UpdateTenantInventorySettingsDto } from './dto/update-tenant-inventory-settings.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Roles('ADMIN', 'MECHANIC')
  list(@TenantId() tenantId: string) {
    return this.inventoryService.list(tenantId);
  }

  @Get('search')
  @Roles('ADMIN', 'MECHANIC')
  search(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    dto: SearchInventoryDto,
  ) {
    return this.inventoryService.search(tenantId, dto.q ?? '', dto.limit);
  }

  @Get('pending-normalization')
  @Roles('ADMIN', 'MECHANIC')
  pendingNormalization(@TenantId() tenantId: string) {
    return this.inventoryService.listPendingNormalization(tenantId);
  }

  @Post(':materialId/adjust')
  @Roles('ADMIN')
  adjust(
    @TenantId() tenantId: string,
    @Param('materialId') materialId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: AdjustInventoryDto,
  ) {
    return this.inventoryService.adjust(tenantId, materialId, dto);
  }

  @Get('categories')
  @Roles('ADMIN', 'MECHANIC')
  listCategories(@TenantId() tenantId: string) {
    return this.inventoryService.listCategories(tenantId);
  }

  @Post('categories')
  @Roles('ADMIN')
  createCategory(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateInventoryCategoryDto,
  ) {
    return this.inventoryService.createCategory(tenantId, dto);
  }

  @Patch('categories/:id')
  @Roles('ADMIN')
  updateCategory(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateInventoryCategoryDto,
  ) {
    return this.inventoryService.updateCategory(tenantId, id, dto);
  }

  @Delete('categories/:id')
  @Roles('ADMIN')
  removeCategory(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inventoryService.removeCategory(tenantId, id);
  }

  @Get('subcategories')
  @Roles('ADMIN', 'MECHANIC')
  listSubcategories(@TenantId() tenantId: string, @Query('categoryId') categoryId?: string) {
    return this.inventoryService.listSubcategories(tenantId, categoryId);
  }

  @Post('subcategories')
  @Roles('ADMIN')
  createSubcategory(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateInventorySubcategoryDto,
  ) {
    return this.inventoryService.createSubcategory(tenantId, dto);
  }

  @Patch('subcategories/:id')
  @Roles('ADMIN')
  updateSubcategory(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateInventorySubcategoryDto,
  ) {
    return this.inventoryService.updateSubcategory(tenantId, id, dto);
  }

  @Delete('subcategories/:id')
  @Roles('ADMIN')
  removeSubcategory(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inventoryService.removeSubcategory(tenantId, id);
  }

  @Get('settings')
  @Roles('ADMIN', 'MECHANIC')
  getInventorySettings(@TenantId() tenantId: string) {
    return this.inventoryService.getInventorySettings(tenantId);
  }

  @Put('settings')
  @Roles('ADMIN')
  updateInventorySettings(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateTenantInventorySettingsDto,
  ) {
    return this.inventoryService.updateInventorySettings(tenantId, dto);
  }

  @Get('categories/:id/settings')
  @Roles('ADMIN', 'MECHANIC')
  getCategorySettings(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inventoryService.getCategorySettings(tenantId, id);
  }

  @Put('categories/:id/settings')
  @Roles('ADMIN')
  updateCategorySettings(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateInventoryScopeSettingsDto,
  ) {
    return this.inventoryService.updateCategorySettings(tenantId, id, dto);
  }

  @Get('subcategories/:id/settings')
  @Roles('ADMIN', 'MECHANIC')
  getSubcategorySettings(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inventoryService.getSubcategorySettings(tenantId, id);
  }

  @Put('subcategories/:id/settings')
  @Roles('ADMIN')
  updateSubcategorySettings(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateInventoryScopeSettingsDto,
  ) {
    return this.inventoryService.updateSubcategorySettings(tenantId, id, dto);
  }

  @Post('opening-balance')
  @Roles('ADMIN')
  openingBalance(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateOpeningBalanceDto,
  ) {
    return this.inventoryService.openingBalance(tenantId, dto);
  }

  @Get('low-stock')
  @Roles('ADMIN', 'MECHANIC')
  lowStock(@TenantId() tenantId: string) {
    return this.inventoryService.lowStock(tenantId);
  }

  @Get('items/:id/suggested-sale-price')
  @Roles('ADMIN', 'MECHANIC')
  suggestedSalePrice(
    @TenantId() tenantId: string,
    @Param('id') materialId: string,
    @Query('supplierId') supplierId?: string,
  ) {
    return this.inventoryService.getSuggestedSaleUnitPrice(tenantId, materialId, supplierId);
  }

  @Get('items/:id/suppliers')
  @Roles('ADMIN', 'MECHANIC')
  listSupplierProducts(@TenantId() tenantId: string, @Param('id') materialId: string) {
    return this.inventoryService.listSupplierProducts(tenantId, materialId);
  }

  @Get('items/:id/movements')
  @Roles('ADMIN', 'MECHANIC')
  listMovements(@TenantId() tenantId: string, @Param('id') materialId: string) {
    return this.inventoryService.listInventoryMovements(tenantId, materialId);
  }

  @Post('items/:id/suppliers')
  @Roles('ADMIN')
  createSupplierProduct(
    @TenantId() tenantId: string,
    @Param('id') materialId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateSupplierProductDto,
  ) {
    return this.inventoryService.createSupplierProduct(tenantId, materialId, dto);
  }

  @Patch('items/:id/suppliers/:supplierProductId')
  @Roles('ADMIN')
  updateSupplierProduct(
    @TenantId() tenantId: string,
    @Param('id') materialId: string,
    @Param('supplierProductId') supplierProductId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateSupplierProductDto,
  ) {
    return this.inventoryService.updateSupplierProduct(
      tenantId,
      materialId,
      supplierProductId,
      dto,
    );
  }

  @Delete('items/:id/suppliers/:supplierProductId')
  @Roles('ADMIN')
  removeSupplierProduct(
    @TenantId() tenantId: string,
    @Param('id') materialId: string,
    @Param('supplierProductId') supplierProductId: string,
  ) {
    return this.inventoryService.removeSupplierProduct(tenantId, materialId, supplierProductId);
  }
}
