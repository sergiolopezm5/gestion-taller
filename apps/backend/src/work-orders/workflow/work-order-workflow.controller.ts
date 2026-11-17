import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserDecorator,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { ListWorkflowBoardQueryDto } from './dto/list-workflow-board-query.dto';
import { MoveWorkOrderWorkflowDto } from './dto/move-work-order-workflow.dto';
import {
  ReorderWorkOrderColumnsDto,
  UpdateWorkOrderColumnDto,
} from './dto/update-work-order-column.dto';
import { WorkOrderWorkflowService } from './work-order-workflow.service';

const OPERATIVE_ROLES: Role[] = ['ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC'];

@Controller('work-orders/workflow')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
export class WorkOrderWorkflowController {
  constructor(private readonly workflowService: WorkOrderWorkflowService) {}

  @Get('columns')
  @Roles(...OPERATIVE_ROLES)
  listColumns(@TenantId() tenantId: string) {
    return this.workflowService.listColumns(tenantId);
  }

  @Put('columns/order')
  @Roles('ADMIN')
  reorderColumns(
    @TenantId() tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: ReorderWorkOrderColumnsDto,
  ) {
    return this.workflowService.reorderColumns(tenantId, dto);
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

  @Get('board')
  @Roles(...OPERATIVE_ROLES)
  getBoard(
    @TenantId() tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListWorkflowBoardQueryDto,
  ) {
    return this.workflowService.getBoard(tenantId, query);
  }

  @Post('move')
  @Roles(...OPERATIVE_ROLES)
  moveWorkOrder(
    @TenantId() tenantId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: MoveWorkOrderWorkflowDto,
  ) {
    return this.workflowService.moveWorkOrder(tenantId, dto, user);
  }
}
