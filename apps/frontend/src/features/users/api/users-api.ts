import { httpRequest } from "@/shared/api/http-client";
import type {
  AssignableUser,
  CreateTenantUserDto,
  TenantUser,
  UpdateTenantUserDto,
} from "@/features/users/model/types";

export function getAssignableUsersRequest() {
  return httpRequest<AssignableUser[]>("/users/assignable");
}

export function getTenantUsersRequest() {
  return httpRequest<TenantUser[]>("/users");
}

export function createTenantUserRequest(payload: CreateTenantUserDto) {
  return httpRequest<TenantUser>("/users", {
    method: "POST",
    body: payload,
  });
}

export function updateTenantUserRequest(
  userId: string,
  payload: UpdateTenantUserDto,
) {
  return httpRequest<TenantUser>(`/users/${userId}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deleteTenantUserRequest(userId: string) {
  return httpRequest<{ success: boolean }>(`/users/${userId}`, {
    method: "DELETE",
  });
}
