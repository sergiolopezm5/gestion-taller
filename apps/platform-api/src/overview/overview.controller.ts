import { Controller, Get } from '@nestjs/common';
import { Roles } from '../common/decorators';
import { OverviewService } from './overview.service';

@Controller('overview')
@Roles('OWNER', 'SUPPORT')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  get() {
    return this.overview.get();
  }
}
