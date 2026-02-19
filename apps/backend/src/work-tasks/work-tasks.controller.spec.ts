import { Test, TestingModule } from '@nestjs/testing';
import { WorkTasksController } from './work-tasks.controller';

describe('WorkTasksController', () => {
  let controller: WorkTasksController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WorkTasksController],
    }).compile();

    controller = module.get<WorkTasksController>(WorkTasksController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
