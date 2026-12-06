import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PushKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PushPreferenceItemDto } from './dto/update-push-preferences.dto';
import { kindsForUser } from './lib/push-kinds';

@Injectable()
export class PushPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Los `kind` que aplican al rol ACTUAL del usuario, con su valor (sin fila = activado). */
  async list(
    tenantId: string,
    userId: string,
  ): Promise<Array<{ kind: PushKind; enabled: boolean }>> {
    const user = await this.currentUser(tenantId, userId);
    const kinds = kindsForUser(user);
    const rows = await this.prisma.userPushPreference.findMany({
      where: { tenantId, userId, kind: { in: kinds } },
      select: { kind: true, enabled: true },
    });
    const byKind = new Map(rows.map((r) => [r.kind, r.enabled]));
    return kinds.map((kind) => ({ kind, enabled: byKind.get(kind) ?? true }));
  }

  async update(
    tenantId: string,
    userId: string,
    items: PushPreferenceItemDto[],
  ): Promise<Array<{ kind: PushKind; enabled: boolean }>> {
    const user = await this.currentUser(tenantId, userId);
    const allowed = new Set(kindsForUser(user));
    // Si un `kind` se repite, vale el último.
    const wanted = new Map(items.map((i) => [i.kind, i.enabled]));
    for (const kind of wanted.keys())
      if (!allowed.has(kind))
        throw new BadRequestException(
          'Ese aviso no está disponible para tu rol',
        );

    // El único `(userId, kind)` no lleva `tenantId`: es seguro solo porque arriba se comprobó
    // que el `userId` (del JWT) es de este tenant. No reutilizar con un `userId` del cliente.
    await this.prisma.$transaction(
      [...wanted].map(([kind, enabled]) =>
        this.prisma.userPushPreference.upsert({
          where: { userId_kind: { userId, kind } },
          create: { tenantId, userId, kind, enabled },
          update: { enabled },
        }),
      ),
    );
    return this.list(tenantId, userId);
  }

  /** SEC-05: un JWT vivo de un usuario borrado no puede guardar nada (401). */
  private async currentUser(tenantId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: { id: true, role: true, isSchedulable: true },
    });
    if (!user) throw new UnauthorizedException('Sesión no válida');
    return user;
  }
}
