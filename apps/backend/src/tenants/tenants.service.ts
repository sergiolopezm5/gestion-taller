import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TenantsService {
  constructor(private prisma: PrismaService) {}

  createTenant(name: string) {
    return this.prisma.tenant.create({
      data: {
        name,
        settings: {
          create: {},
        },
      },
    });
  }
}
