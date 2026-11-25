import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  createTenantWithOwner,
  CreateTenantWithOwnerInput,
} from './lib/create-tenant-with-owner';

@Injectable()
export class TenantsService {
  constructor(private prisma: PrismaService) {}

  createTenantWithOwner(input: CreateTenantWithOwnerInput) {
    return createTenantWithOwner(this.prisma, input);
  }
}
