import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';
import {
  AuthSessionsService,
  IssueOptions,
  IssuedRefresh,
  RequestContext,
} from './auth-sessions.service';

export type AuthResult = {
  access_token: string;
  /** Refresh para la cookie; el controlador no lo incluye en el cuerpo. */
  session: IssuedRefresh;
};

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private tenantsService: TenantsService,
    private jwtService: JwtService,
    private sessions: AuthSessionsService,
  ) {}

  async register(
    email: string,
    password: string,
    workshopName: string,
    displayName?: string,
  ) {
    const passwordHash = await bcrypt.hash(password, 10);

    const { user } = await this.tenantsService.createTenantWithOwner({
      workshopName,
      email,
      passwordHash,
      displayName,
    });

    return { id: user.id, email: user.email, displayName: user.displayName };
  }

  async login(
    email: string,
    password: string,
    options: IssueOptions = {},
  ): Promise<AuthResult> {
    const user = await this.usersService.findByEmail(email);
    if (!user) throw new UnauthorizedException();

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) throw new UnauthorizedException();

    const session = await this.sessions.issue(user, options);
    return { access_token: this.signAccessToken(user), session };
  }

  /** Cambia el refresh por otro y firma un token de acceso con los datos actuales del usuario. */
  async refresh(raw: string, ctx: RequestContext): Promise<AuthResult> {
    const { user, ...session } = await this.sessions.rotate(raw, ctx);
    return { access_token: this.signAccessToken(user), session };
  }

  private signAccessToken(user: {
    id: string;
    tenantId: string;
    role: Role;
    tokenVersion: number;
  }): string {
    return this.jwtService.sign({
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      ver: user.tokenVersion,
    });
  }
}
