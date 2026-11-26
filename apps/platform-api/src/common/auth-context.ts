import { SessionStage, TeamRole } from '@prisma/client';
import { Request } from 'express';

export interface AuthContext {
  session: {
    id: string;
    stage: SessionStage;
    expiresAt: Date;
    reauthAt: Date | null;
  };
  user: {
    id: string;
    email: string;
    name: string;
    role: TeamRole;
    mustChangePassword: boolean;
    hasTotp: boolean;
  };
}

export type PlatformRequest = Request & { auth?: AuthContext };

export const REAUTH_WINDOW_MS = 5 * 60_000;
export const PARTIAL_SESSION_MS = 5 * 60_000;
export const FULL_SESSION_MS = 8 * 60 * 60_000;
