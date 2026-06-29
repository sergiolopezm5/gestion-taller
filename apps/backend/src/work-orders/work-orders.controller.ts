import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUserDecorator, CurrentUser } from '../common/decorators/current-user.decorator';
import { TenantGuard } from '../common/guards/tenant.guard';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { WorkOrdersService } from './work-orders.service';
import { CreateWorkOrderDto } from './dto/create-work-order.dto';
import { UpdateWorkOrderDto } from './dto/update-work-order.dto';
import { UpdateWorkOrderStatusDto } from './dto/update-status.dto';
import { UpdateWorkOrderTagsDto } from './dto/update-work-order-tags.dto';
import { WorkOrderConsentSignatureDto } from './dto/work-order-consent-signature.dto';
import { WorkOrderStatus } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';

@Controller('work-orders')
@UseGuards(JwtAuthGuard, TenantGuard)
export class WorkOrdersController {
  constructor(private service: WorkOrdersService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('status') status?: WorkOrderStatus,
    @Query('search') search?: string,
    @Query('invoiced') invoiced?: string,
  ) {
    return this.service.list(tenantId, status, search, invoiced);
  }

  @Get(':id/procurement-summary')
  getProcurementSummary(
    @TenantId() tenantId: string,
    @Param('id') id: string,
  ) {
    return this.service.getProcurementSummary(tenantId, id);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.getById(tenantId, id);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateWorkOrderDto,
  ) {
    return this.service.create(tenantId, dto, user.userId);
  }

  @Put(':id/consent')
  captureConsent(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: WorkOrderConsentSignatureDto,
  ) {
    return this.service.captureConsent(tenantId, id, dto, user.userId);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderDto,
  ) {
    return this.service.update(tenantId, id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.remove(tenantId, id);
  }

  @Patch(':id/status')
  updateStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateWorkOrderStatusDto,
  ) {
    return this.service.updateStatus(tenantId, id, dto.status);
  }

  @Patch(':id/tags')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'MECHANIC')
  updateTags(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderTagsDto,
  ) {
    return this.service.updateTags(tenantId, id, dto);
  }

  @Post(':id/invoice')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  invoice(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id') id: string,
  ) {
    return this.service.invoice(tenantId, id, user.userId);
  }
}
