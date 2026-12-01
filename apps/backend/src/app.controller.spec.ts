import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('health', () => {
    const original = process.env.APP_VERSION;

    afterEach(() => {
      if (original === undefined) delete process.env.APP_VERSION;
      else process.env.APP_VERSION = original;
    });

    it('informa la versión de APP_VERSION', () => {
      process.env.APP_VERSION = '1.2.3';
      expect(appController.health()).toEqual({
        status: 'ok',
        version: '1.2.3',
      });
    });

    it('usa "dev" si APP_VERSION no está definida o está vacía', () => {
      delete process.env.APP_VERSION;
      expect(appController.health()).toEqual({ status: 'ok', version: 'dev' });
      process.env.APP_VERSION = '';
      expect(appController.health().version).toBe('dev');
    });
  });
});
