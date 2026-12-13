export type UserRole =
  | "SUPERADMIN"
  | "ADMIN"
  | "RECEPTIONIST"
  | "ADMINISTRATION"
  | "MECHANIC";

export type CurrentUser = {
  userId: string;
  tenantId: string;
  role: UserRole;
};

export type LoginDto = {
  email: string;
  password: string;
  /** Sesión larga (30 días, renovada con el uso). Sin ella se cierra al cerrar el navegador. */
  rememberMe?: boolean;
  /** El cliente declara que corre en la app instalada (PWA): sesión de 90 días. */
  isApp?: boolean;
};

export type LoginResponse = {
  access_token: string;
};

export type MeResponse = {
  user: CurrentUser;
};
