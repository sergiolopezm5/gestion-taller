import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersWorkOrderCardPrefsController } from './users-work-order-card-prefs.controller';

@Module({
  controllers: [UsersWorkOrderCardPrefsController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
