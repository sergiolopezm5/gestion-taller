import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { UsersAssignableController } from './users-assignable.controller';
import { UsersWorkOrderCardPrefsController } from './users-work-order-card-prefs.controller';

@Module({
  controllers: [
    UsersController,
    UsersAssignableController,
    UsersWorkOrderCardPrefsController,
  ],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
