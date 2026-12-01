import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  health(): { status: 'ok'; version: string } {
    return { status: 'ok', version: process.env.APP_VERSION || 'dev' };
  }
}
