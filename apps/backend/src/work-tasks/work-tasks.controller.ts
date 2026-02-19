import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { TenantId } from '../common/decorators/tenant-id.decorator';
import { WorkTasksService } from './work-tasks.service';
import { CreateWorkTaskDto } from './dto/create-work-task.dto';
import { UpdateWorkTaskStatusDto } from './dto/update-work-task-status.dto';
import {
  CurrentUserDecorator,
  CurrentUser,
} from '../common/decorators/current-user.decorator';

@Controller('work-tasks')
@UseGuards(JwtAuthGuard, TenantGuard)
export class WorkTasksController {
  constructor(private service: WorkTasksService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('workOrderId') workOrderId: string,
  ) {
    return this.service.listByWorkOrder(tenantId, workOrderId);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateWorkTaskDto) {
    return this.service.create(tenantId, dto);
  }

  @Patch(':id/status')
  updateStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateWorkTaskStatusDto,
  ) {
    return this.service.updateStatus(tenantId, id, dto.status);
  }

  @Patch(':id/start')
  start(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.service.startTimer(tenantId, id, user.userId);
  }

  @Patch(':id/stop')
  stop(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    return this.service.stopTimer(tenantId, id, user.userId);
  }
}
