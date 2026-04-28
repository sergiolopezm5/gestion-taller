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
};

export type LoginResponse = {
  access_token: string;
};

export type MeResponse = {
  user: CurrentUser;
};
