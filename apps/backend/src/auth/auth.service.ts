import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';
import { Role } from '@prisma/client';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private tenantsService: TenantsService,
    private jwtService: JwtService,
  ) {}

  async register(
    email: string,
    password: string,
    workshopName: string,
    displayName?: string,
  ) {
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new Error('User already exists');
    }

    const tenant = await this.tenantsService.createTenant(workshopName);
    const passwordHash = await bcrypt.hash(password, 10);

    const user = await this.usersService.createUser({
      email,
      passwordHash,
      tenantId: tenant.id,
      role: Role.SUPERADMIN,
      displayName: displayName?.trim() || undefined,
    });

    return { id: user.id, email: user.email, displayName: user.displayName };
  }

  async login(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user) throw new UnauthorizedException();

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) throw new UnauthorizedException();

    const token = this.jwtService.sign({
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
    });

    return { access_token: token };
  }
}
