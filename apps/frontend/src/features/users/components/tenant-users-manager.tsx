import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/model/auth-store";
import { TenantUserFormDialog } from "@/features/users/components/tenant-user-form-dialog";
import {
  deleteTenantUserRequest,
  getTenantUsersRequest,
} from "@/features/users/api/users-api";
import {
  USER_ROLE_LABELS,
  type TenantUser,
} from "@/features/users/model/types";
import { queryKeys } from "@/shared/api/query-keys";
import { ApiError, getErrorMessage as sharedErrorMessage } from "@/shared/api/http-client";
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
import { useCapacityResources } from "@/features/planning/hooks/use-planning";
import { cn } from "@/lib/utils";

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

  return error ? sharedErrorMessage(error) : fallback;
}

function roleBadgeClassName(role: TenantUser["role"]) {
  switch (role) {
    case "SUPERADMIN":
      return "border-warning/30 bg-warning/10 text-warning";
    case "ADMIN":
      return "border-info/30 bg-info/10 text-info";
    case "MECHANIC":
      return "border-success/30 bg-success/10 text-success";
    case "RECEPTIONIST":
      return "border-primary/30 bg-primary/10 text-primary";
    case "ADMINISTRATION":
      return "border-border bg-muted text-foreground";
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

  const usersQuery = useQuery({
    queryKey: queryKeys.tenantUsers,
    queryFn: getTenantUsersRequest,
  });
  const resourcesQuery = useCapacityResources();
  const shopSchedule = resourcesQuery.data?.shopSchedule;

  const deleteUserMutation = useMutation({
    mutationFn: (userId: string) => deleteTenantUserRequest(userId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tenantUsers }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me }),
        queryClient.invalidateQueries({ queryKey: queryKeys.usersAssignable }),
      ]);
      setUserToDelete(null);
    },
  });

  const activeMutationError = deleteUserMutation.error;
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const sortedUsers = useMemo(
    () => [...users].sort((a, b) => a.email.localeCompare(b.email)),
    [users],
  );

  const handleDialogOpenChange = (open: boolean) => {
    setIsDialogOpen(open);
    if (!open) {
      setEditingUser(null);
      if (requested) clear();
    }
  };

  const openCreateDialog = () => {
    setEditingUser(null);
    setIsDialogOpen(true);
  };

  const openEditDialog = (selectedUser: TenantUser) => {
    setEditingUser(selectedUser);
    setIsDialogOpen(true);
  };

  return (
    <div className="space-y-4">
      <header className="hidden space-y-1 rounded-surface border bg-card p-5 shadow-card md:block">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Usuarios del taller</h2>
            <p className="text-sm text-muted-foreground">
              Gestiona quién accede al taller y con qué rol. Solo los
              superadministradores pueden ver esta sección.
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
            subtitle="Crea el primer usuario adicional del taller desde esta pantalla."
            action={
              !isMobile ? (
                <Button type="button" onClick={openCreateDialog}>
                Crear usuario
              </Button>
              ) : undefined
            }
          />
        ) : (
          <section className="overflow-hidden rounded-surface border bg-card shadow-card">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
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
                            {tenantUser.isSchedulable ? (
                              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <span
                                  className="h-2 w-2 rounded-full bg-primary"
                                  style={tenantUser.calendarColor ? { backgroundColor: tenantUser.calendarColor } : undefined}
                                  aria-hidden="true"
                                />
                                Recibe trabajo · {tenantUser.productivityPercent}%
                                {tenantUser.weeklySchedule ? " · horario propio" : ""}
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

      <TenantUserFormDialog
        open={isDialogOpen || requested}
        editingUser={editingUser}
        shopSchedule={shopSchedule}
        onOpenChange={handleDialogOpenChange}
      />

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
