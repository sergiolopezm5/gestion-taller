import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/features/auth/model/auth-store";
import {
  createTenantUserRequest,
  deleteTenantUserRequest,
  getTenantUsersRequest,
  updateTenantUserRequest,
} from "@/features/users/api/users-api";
import {
  TENANT_USER_ROLE_OPTIONS,
  USER_ROLE_LABELS,
  type CreateTenantUserDto,
  type TenantUser,
  type UpdateTenantUserDto,
} from "@/features/users/model/types";
import { queryKeys } from "@/shared/api/query-keys";
import { ApiError } from "@/shared/api/http-client";
import { useCreateIntent } from "@/shared/hooks/use-create-intent";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/states";
import { cn } from "@/lib/utils";

type UserFormState = {
  displayName: string;
  email: string;
  password: string;
  role: CreateTenantUserDto["role"];
};

const DEFAULT_FORM: UserFormState = {
  displayName: "",
  email: "",
  password: "",
  role: "ADMIN",
};

function formatCreatedAt(value: string) {
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function getErrorMessage(error: Error | null | undefined, fallback: string) {
  if (error instanceof ApiError && error.status === 403) {
    return "No tienes permiso para gestionar usuarios de este taller.";
  }

  return error?.message ?? fallback;
}

function roleBadgeClassName(role: TenantUser["role"]) {
  switch (role) {
    case "SUPERADMIN":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "ADMIN":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "MECHANIC":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "RECEPTIONIST":
      return "border-violet-200 bg-violet-50 text-violet-800";
    case "ADMINISTRATION":
      return "border-slate-200 bg-slate-100 text-slate-800";
    default:
      return "";
  }
}

export function TenantUsersManager() {
  const { user } = useAuth();
  const { requested, clear } = useCreateIntent("tenant-user");
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<TenantUser | null>(null);
  const [userToDelete, setUserToDelete] = useState<TenantUser | null>(null);
  const [form, setForm] = useState<UserFormState>(DEFAULT_FORM);

  const usersQuery = useQuery({
    queryKey: queryKeys.tenantUsers,
    queryFn: getTenantUsersRequest,
  });

  const invalidateUsers = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.tenantUsers }),
      queryClient.invalidateQueries({ queryKey: queryKeys.me }),
      queryClient.invalidateQueries({ queryKey: queryKeys.usersAssignable }),
    ]);
  };

  const createUserMutation = useMutation({
    mutationFn: (payload: CreateTenantUserDto) =>
      createTenantUserRequest(payload),
    onSuccess: async () => {
      await invalidateUsers();
      setIsDialogOpen(false);
      setForm(DEFAULT_FORM);
      if (requested) clear();
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: UpdateTenantUserDto;
    }) => updateTenantUserRequest(userId, payload),
    onSuccess: async () => {
      await invalidateUsers();
      setIsDialogOpen(false);
      setEditingUser(null);
      setForm(DEFAULT_FORM);
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: (userId: string) => deleteTenantUserRequest(userId),
    onSuccess: async () => {
      await invalidateUsers();
      setUserToDelete(null);
    },
  });

  const activeMutationError =
    createUserMutation.error ??
    updateUserMutation.error ??
    deleteUserMutation.error;
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const formTitle = editingUser ? "Editar usuario" : "Nuevo usuario";
  const formDescription = editingUser
    ? "Actualiza el email o el rol del usuario seleccionado."
    : "Crea un usuario para este tenant con email, contraseña y rol.";
  const sortedUsers = useMemo(
    () => [...users].sort((a, b) => a.email.localeCompare(b.email)),
    [users],
  );

  const openCreateDialog = () => {
    setEditingUser(null);
    setForm(DEFAULT_FORM);
    setIsDialogOpen(true);
  };

  const openEditDialog = (selectedUser: TenantUser) => {
    setEditingUser(selectedUser);
    setForm({
      displayName: selectedUser.displayName ?? "",
      email: selectedUser.email,
      password: "",
      role: selectedUser.role,
    });
    setIsDialogOpen(true);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    if (editingUser) {
      updateUserMutation.mutate({
        userId: editingUser.id,
        payload: {
          displayName: form.displayName.trim(),
          email: form.email.trim(),
          role: form.role,
        },
      });
      return;
    }

    createUserMutation.mutate({
      displayName: form.displayName.trim() || undefined,
      email: form.email.trim(),
      password: form.password,
      role: form.role,
    });
  };

  return (
    <div className="space-y-4">
      <header className="hidden space-y-1 rounded-2xl border bg-white p-5 shadow-sm md:block">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Usuarios del taller</h2>
            <p className="text-sm text-muted-foreground">
              Gestiona usuarios y roles del tenant actual. Solo los superadmins
              pueden acceder a esta sección.
            </p>
          </div>
          <Button type="button" onClick={openCreateDialog}>
            Añadir usuario
          </Button>
        </div>
      </header>

      {usersQuery.isLoading ? (
        <LoadingState label="Cargando usuarios..." />
      ) : null}
      {usersQuery.error ? (
        <ErrorState
          message={getErrorMessage(
            usersQuery.error,
            "No se pudieron cargar los usuarios.",
          )}
        />
      ) : null}
      {activeMutationError ? (
        <ErrorState
          message={getErrorMessage(
            activeMutationError,
            "No se pudo completar la operación.",
          )}
        />
      ) : null}

      {usersQuery.data ? (
        users.length === 0 ? (
          <EmptyState
            title="No hay usuarios todavía"
            subtitle="Crea el primer usuario adicional del tenant desde esta pantalla."
            action={
              !isMobile ? (
                <Button type="button" onClick={openCreateDialog}>
                Crear usuario
              </Button>
              ) : undefined
            }
          />
        ) : (
          <section className="overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Usuario</th>
                    <th className="px-4 py-3 font-medium">Rol</th>
                    <th className="px-4 py-3 font-medium">Creado</th>
                    <th className="px-4 py-3 text-right font-medium">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedUsers.map((tenantUser) => {
                    const isCurrentUser = tenantUser.id === user?.userId;

                    return (
                      <tr key={tenantUser.id} className="border-t align-top">
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <p className="font-medium text-foreground">
                              {tenantUser.displayName || tenantUser.email}
                            </p>
                            {tenantUser.displayName ? (
                              <p className="text-xs text-muted-foreground">
                                {tenantUser.email}
                              </p>
                            ) : null}
                            {isCurrentUser ? (
                              <p className="text-xs text-muted-foreground">
                                Tu sesión actual
                              </p>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant="outline"
                            className={cn(
                              "font-medium",
                              roleBadgeClassName(tenantUser.role),
                            )}
                          >
                            {USER_ROLE_LABELS[tenantUser.role]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatCreatedAt(tenantUser.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openEditDialog(tenantUser)}
                            >
                              Editar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isCurrentUser}
                              onClick={() => setUserToDelete(tenantUser)}
                            >
                              Eliminar
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )
      ) : null}

      <Dialog
        open={isDialogOpen || requested}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setEditingUser(null);
            setForm(DEFAULT_FORM);
            if (requested) clear();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{formTitle}</DialogTitle>
            <DialogDescription>{formDescription}</DialogDescription>
          </DialogHeader>

          <form className="space-y-4 px-6 py-5" onSubmit={handleSubmit}>
            <div className="space-y-1">
              <label
                className="text-sm font-medium"
                htmlFor="tenant-user-display-name"
              >
                Nombre visible (opcional)
              </label>
              <Input
                id="tenant-user-display-name"
                value={form.displayName}
                maxLength={120}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    displayName: event.target.value,
                  }))
                }
                placeholder="Nombre y apellidos"
              />
            </div>

            <div className="space-y-1">
              <label
                className="text-sm font-medium"
                htmlFor="tenant-user-email"
              >
                Email
              </label>
              <Input
                id="tenant-user-email"
                type="email"
                value={form.email}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
                placeholder="usuario@taller.com"
              />
            </div>

            {!editingUser ? (
              <div className="space-y-1">
                <label
                  className="text-sm font-medium"
                  htmlFor="tenant-user-password"
                >
                  Contraseña
                </label>
                <Input
                  id="tenant-user-password"
                  type="password"
                  value={form.password}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      password: event.target.value,
                    }))
                  }
                  placeholder="Mínimo 8 caracteres"
                />
              </div>
            ) : null}

            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="tenant-user-role">
                Rol
              </label>
              <Select
                id="tenant-user-role"
                value={form.role}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    role: event.target.value as UserFormState["role"],
                  }))
                }
              >
                {TENANT_USER_ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <DialogFooter className="px-0 pb-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsDialogOpen(false);
                  setEditingUser(null);
                  setForm(DEFAULT_FORM);
                  if (requested) clear();
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  !form.email.trim() ||
                  !form.role ||
                  (!editingUser && form.password.length < 8) ||
                  createUserMutation.isPending ||
                  updateUserMutation.isPending
                }
              >
                {editingUser
                  ? updateUserMutation.isPending
                    ? "Guardando..."
                    : "Guardar cambios"
                  : createUserMutation.isPending
                    ? "Creando..."
                    : "Crear usuario"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(userToDelete)}
        onOpenChange={(open) => !open && setUserToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar usuario</AlertDialogTitle>
            <AlertDialogDescription>
              {userToDelete
                ? `Se eliminará ${userToDelete.email}. La operación fallará si el usuario es el último superadmin o tiene histórico asociado.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteUserMutation.isPending}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteUserMutation.isPending || !userToDelete}
              onClick={(event) => {
                event.preventDefault();
                if (!userToDelete) return;
                deleteUserMutation.mutate(userToDelete.id);
              }}
            >
              {deleteUserMutation.isPending ? "Eliminando..." : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
