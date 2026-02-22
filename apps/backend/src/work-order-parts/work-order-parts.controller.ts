import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { TenantGuard } from '../common/guards/tenant.guard';
import { ChangeWorkOrderPartQtyDto } from './dto/change-work-order-part-qty.dto';
import { CreateWorkOrderPartDto } from './dto/create-work-order-part.dto';
import { WorkOrderPartsService } from './work-order-parts.service';

@Controller('work-orders/:workOrderId/parts')
@UseGuards(JwtAuthGuard, TenantGuard)
export class WorkOrderPartsController {
  constructor(private readonly workOrderPartsService: WorkOrderPartsService) {}

  @Get()
  list(@TenantId() tenantId: string, @Param('workOrderId') workOrderId: string) {
    return this.workOrderPartsService.listByWorkOrder(tenantId, workOrderId);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateWorkOrderPartDto,
  ) {
    return this.workOrderPartsService.create(tenantId, workOrderId, dto);
  }

  @Patch(':partId/reserve')
  reserve(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('partId') partId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ChangeWorkOrderPartQtyDto,
  ) {
    return this.workOrderPartsService.reserve(tenantId, workOrderId, partId, dto.qty);
  }

  @Patch(':partId/consume')
  consume(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('partId') partId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ChangeWorkOrderPartQtyDto,
  ) {
    return this.workOrderPartsService.consume(tenantId, workOrderId, partId, dto.qty);
  }

  @Patch(':partId/release')
  release(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('partId') partId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ChangeWorkOrderPartQtyDto,
  ) {
    return this.workOrderPartsService.release(tenantId, workOrderId, partId, dto.qty);
  }

  @Delete(':partId')
  remove(
    @TenantId() tenantId: string,
    @Param('workOrderId') workOrderId: string,
    @Param('partId') partId: string,
  ) {
    return this.workOrderPartsService.remove(tenantId, workOrderId, partId);
  }
}
