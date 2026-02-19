import { Test, TestingModule } from '@nestjs/testing';
import { WorkTasksService } from './work-tasks.service';

describe('WorkTasksService', () => {
  let service: WorkTasksService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [WorkTasksService],
    }).compile();

    service = module.get<WorkTasksService>(WorkTasksService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
