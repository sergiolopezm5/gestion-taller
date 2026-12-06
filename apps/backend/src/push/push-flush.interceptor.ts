import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { pushContext, PushRequestContext } from './push-context';
import { PushService } from './push.service';

/**
 * Abre el contexto de avisos de la petición (D-260). Si el controlador resuelve sin error, sus
 * transacciones ya están confirmadas y se envía lo anotado; si lanza, se descarta. El `userId`
 * del actor sale de `request.user`, nunca del cuerpo.
 */
@Injectable()
export class PushFlushInterceptor implements NestInterceptor {
  constructor(private readonly push: PushService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http' || !this.push.enabled)
      return next.handle();

    const user = context.switchToHttp().getRequest()?.user as
      | { tenantId?: string; userId?: string }
      | undefined;
    const ctx: PushRequestContext = {
      tenantId: user?.tenantId,
      actorUserId: user?.userId,
      events: [],
      closed: false,
    };

    return new Observable((subscriber) => {
      // El handler se ejecuta al suscribirse: tiene que ser dentro de `run` para ver el contexto.
      const subscription = pushContext.run(ctx, () =>
        next.handle().subscribe({
          next: (value) => subscriber.next(value),
          error: (err) => {
            this.push.discard(ctx);
            subscriber.error(err);
          },
          complete: () => {
            this.push.flush(ctx);
            subscriber.complete();
          },
        }),
      );
      return () => subscription.unsubscribe();
    });
  }
}
