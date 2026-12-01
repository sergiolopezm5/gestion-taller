import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { PrismaModule } from '../prisma/prisma.module';
import { EstimationsController } from './estimations.controller';
import { EstimationsService } from './estimations.service';

@Module({
  imports: [PrismaModule, AiModule],
  controllers: [EstimationsController],
  providers: [EstimationsService],
  exports: [EstimationsService],
})
export class EstimationsModule {}
