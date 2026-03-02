import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { InspectionTemplateItemsController } from './inspection-template-items.controller';
import { InspectionTemplateSectionsController } from './inspection-template-sections.controller';
import { InspectionTemplatesController } from './inspection-templates.controller';
import { InspectionTemplatesService } from './inspection-templates.service';
import { WorkOrderInspectionsController } from './work-order-inspections.controller';
import { WorkOrderInspectionsService } from './work-order-inspections.service';

@Module({
  imports: [PrismaModule],
  controllers: [
    InspectionTemplatesController,
    InspectionTemplateSectionsController,
    InspectionTemplateItemsController,
    WorkOrderInspectionsController,
  ],
  providers: [InspectionTemplatesService, WorkOrderInspectionsService],
})
export class InspectionsModule {}
