import { INestApplication, Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { AssistantDraftsService } from './assistant-drafts.service';
import { AssistantSettingsService } from './assistant-settings.service';
import { AssistantTranscriberService } from './assistant-transcriber.service';
import { AssistantController } from './assistant.controller';
import { AssistantRateLimiterService } from './assistant-rate-limiter.service';
import { AssistantLookupService } from './assistant-lookup.service';
import { AssistantRateLimitException } from './lib/rate-limit.exception';

/**
 * El controlador REAL con multer REAL (`FileInterceptor`) y el filtro de errores: comprueba lo
 * que solo se ve por HTTP (413 de multer, campos del multipart, memoria sin disco, 429 con
 * `Retry-After`). Guards sustituidos por uno que pone un usuario del taller.
 */
const WEBM = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(100),
]);

@Injectable()
class FakeAuth {
  canActivate(context: any) {
    context.switchToHttp().getRequest().user = {
      userId: 'user-m',
      tenantId: 'tenant-1',
      role: 'MECHANIC',
    };
    return true;
  }
}

describe('POST /assistant/drafts (multipart real)', () => {
  let app: INestApplication;
  const drafts = { create: jest.fn(), redictate: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AssistantController],
      providers: [
        { provide: AssistantDraftsService, useValue: drafts },
        { provide: AssistantSettingsService, useValue: {} },
        { provide: AssistantTranscriberService, useValue: {} },
        { provide: AssistantLookupService, useValue: {} },
        { provide: AssistantRateLimiterService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeAuth)
      .overrideGuard(TenantGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1'); // loopback: ver src/testing/listen-on-loopback.ts
  });
  afterAll(() => app.close());
  beforeEach(() => {
    drafts.create.mockReset().mockResolvedValue({ id: 'd1' });
    drafts.redictate.mockReset().mockResolvedValue({ id: 'd1' });
  });

  it('el audio llega al servicio como Buffer en memoria (sin ruta en disco) y el texto no se mezcla', async () => {
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .attach('audio', WEBM, { filename: 'a.webm', contentType: 'audio/webm' })
      .field('contextWorkOrderId', '0b8f3c1e-8d1a-4a53-9a43-2f1d4c6e7a90');
    expect(res.status).toBe(201);
    const [tenantId, actor, dto, file] = drafts.create.mock.calls[0];
    expect(tenantId).toBe('tenant-1');
    expect(actor).toEqual({ userId: 'user-m', role: 'MECHANIC' });
    expect(dto).toEqual({
      contextWorkOrderId: '0b8f3c1e-8d1a-4a53-9a43-2f1d4c6e7a90',
    });
    expect(Buffer.isBuffer(file.buffer)).toBe(true);
    expect(file.buffer.equals(WEBM)).toBe(true);
    expect(file.mimetype).toBe('audio/webm');
    expect(file.path).toBeUndefined();
    expect(file.destination).toBeUndefined();
  });

  it('un campo de texto enorme en el multipart se corta (fieldSize) sin llegar al servicio', async () => {
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .field('text', 'a'.repeat(5000));
    expect([400, 413]).toContain(res.status);
    expect(drafts.create).not.toHaveBeenCalled();
  });

  it('un contextWorkOrderId que no es UUID en el multipart: 400 sin llegar al servicio', async () => {
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .attach('audio', WEBM, { filename: 'a.webm', contentType: 'audio/webm' })
      .field('contextWorkOrderId', 'no-uuid');
    expect(res.status).toBe(400);
    expect(drafts.create).not.toHaveBeenCalled();
  });

  it('más de 2 MB: 413 con el mensaje de la grabación demasiado larga', async () => {
    const big = Buffer.concat([WEBM, Buffer.alloc(2 * 1024 * 1024)]);
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .attach('audio', big, { filename: 'a.webm', contentType: 'audio/webm' });
    expect(res.status).toBe(413);
    expect(res.body.message).toBe(
      'La grabación es demasiado larga (máx. 60 s)',
    );
    expect(drafts.create).not.toHaveBeenCalled();
  });

  it('un fichero en otro campo o dos ficheros: 400', async () => {
    const other = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .attach('file', WEBM, { filename: 'a.webm', contentType: 'audio/webm' });
    expect(other.status).toBe(400);
    const two = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .attach('audio', WEBM, { filename: 'a.webm', contentType: 'audio/webm' })
      .attach('audio', WEBM, { filename: 'b.webm', contentType: 'audio/webm' });
    expect(two.status).toBe(400);
    expect(drafts.create).not.toHaveBeenCalled();
  });

  it('JSON como siempre: sin fichero', async () => {
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .send({ text: 'para fichaje' });
    expect(res.status).toBe(201);
    expect(drafts.create.mock.calls[0][2]).toEqual({ text: 'para fichaje' });
    expect(drafts.create.mock.calls[0][3]).toBeUndefined();
  });

  it('el 429 del limitador sale con Retry-After', async () => {
    drafts.create.mockRejectedValue(
      new AssistantRateLimitException('USER_MINUTE', 42),
    );
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts')
      .send({ text: 'hola' });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('42');
    expect(res.body).toMatchObject({
      statusCode: 429,
      retryAfterSeconds: 42,
      message: 'Demasiadas peticiones al asistente. Espera un momento.',
    });
  });

  it('redictate: el multipart trae revision como cadena y audio', async () => {
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts/0b8f3c1e-8d1a-4a53-9a43-2f1d4c6e7a90/redictate')
      .attach('audio', WEBM, { filename: 'a.webm', contentType: 'audio/webm' })
      .field('revision', '4');
    expect(res.status).toBe(201);
    const [, , id, dto, file] = drafts.redictate.mock.calls[0];
    expect(id).toBe('0b8f3c1e-8d1a-4a53-9a43-2f1d4c6e7a90');
    expect(dto).toEqual({ revision: 4 });
    expect(file.buffer.equals(WEBM)).toBe(true);

    const big = Buffer.concat([WEBM, Buffer.alloc(2 * 1024 * 1024)]);
    const tooBig = await request(app.getHttpServer())
      .post('/assistant/drafts/0b8f3c1e-8d1a-4a53-9a43-2f1d4c6e7a90/redictate')
      .attach('audio', big, { filename: 'a.webm', contentType: 'audio/webm' })
      .field('revision', '4');
    expect(tooBig.status).toBe(413);
  });

  it('redictate en JSON', async () => {
    const res = await request(app.getHttpServer())
      .post('/assistant/drafts/0b8f3c1e-8d1a-4a53-9a43-2f1d4c6e7a90/redictate')
      .send({ revision: 2, text: 'dos horas' });
    expect(res.status).toBe(201);
    expect(drafts.redictate.mock.calls[0][3]).toEqual({
      revision: 2,
      text: 'dos horas',
    });
  });
});
