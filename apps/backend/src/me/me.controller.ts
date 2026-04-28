import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  CurrentUserDecorator,
  CurrentUser,
} from '../common/decorators/current-user.decorator';

@Controller('me')
export class MeController {
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC')
  @Get()
  me(@CurrentUserDecorator() user: CurrentUser) {
    return { user };
  }
}
