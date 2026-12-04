import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { AssistantApplierRegistry } from './assistant-applier.registry';
import { AssistantResolverService } from './assistant-resolver.service';
import { AssistantModule } from './assistant.module';

describe('AssistantModule · inyección de dependencias', () => {
  it('se compila sin dependencias circulares y registra las citas por voz', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        AssistantModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();

    // El applier se registra solo, y el resolutor de citas se engancha al resolutor general.
    expect(
      moduleRef.get(AssistantApplierRegistry).has('CREATE_APPOINTMENT'),
    ).toBe(true);
    const resolver = moduleRef.get(AssistantResolverService);
    await expect(
      resolver.resolveCreateAppointment(
        't',
        { userId: 'u', role: 'ADMIN' },
        { jobs: [] },
      ),
    ).rejects.not.toThrow('no están disponibles');
  });
});
