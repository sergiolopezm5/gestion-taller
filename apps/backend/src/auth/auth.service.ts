import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { TenantsService } from '../tenants/tenants.service';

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
    const passwordHash = await bcrypt.hash(password, 10);

    const { user } = await this.tenantsService.createTenantWithOwner({
      workshopName,
      email,
      passwordHash,
      displayName,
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
      ver: user.tokenVersion,
    });

    return { access_token: token };
  }
}
