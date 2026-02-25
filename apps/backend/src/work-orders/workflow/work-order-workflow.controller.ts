import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CreateWorkOrderColumnDto } from './dto/create-work-order-column.dto';
import { ListWorkflowBoardQueryDto } from './dto/list-workflow-board-query.dto';
import { MoveWorkOrderWorkflowDto } from './dto/move-work-order-workflow.dto';
import { UpdateWorkOrderColumnDto } from './dto/update-work-order-column.dto';
import { WorkOrderWorkflowService } from './work-order-workflow.service';

@Controller('work-orders/workflow')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class WorkOrderWorkflowController {
  constructor(private readonly workflowService: WorkOrderWorkflowService) {}

  @Get('columns')
  @Roles('ADMIN', 'MECHANIC')
  listColumns(@TenantId() tenantId: string) {
    return this.workflowService.listColumns(tenantId);
  }

  @Post('columns')
  @Roles('ADMIN')
  createColumn(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: CreateWorkOrderColumnDto,
  ) {
    return this.workflowService.createColumn(tenantId, dto);
  }

  @Patch('columns/:id')
  @Roles('ADMIN')
  updateColumn(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: UpdateWorkOrderColumnDto,
  ) {
    return this.workflowService.updateColumn(tenantId, id, dto);
  }

  @Delete('columns/:id')
  @Roles('ADMIN')
  deleteColumn(
    @TenantId() tenantId: string,
    @Param('id') id: string,
  ) {
    return this.workflowService.deleteColumn(tenantId, id);
  }

  @Get('board')
  @Roles('ADMIN', 'MECHANIC')
  getBoard(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListWorkflowBoardQueryDto,
  ) {
    return this.workflowService.getBoard(tenantId, query);
  }

  @Post('move')
  @Roles('ADMIN')
  moveWorkOrder(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: MoveWorkOrderWorkflowDto,
  ) {
    return this.workflowService.moveWorkOrder(tenantId, dto);
  }
}
