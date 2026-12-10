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
import { useDirtyGuard } from "@/shared/ui/use-dirty-guard";
import { Switch } from "@/components/ui/switch";
import { WeeklyScheduleEditor } from "@/features/planning/components/weekly-schedule-editor";
import { normalizeWeeklySchedule, validateWeeklySchedule } from "@/features/planning/lib/weekly-schedule";
import { useCapacityResources } from "@/features/planning/hooks/use-planning";
import { MECHANIC_COLORS } from "@/features/planning/model/labels";
import type { WeeklySchedule } from "@/features/planning/model/types";
import { cn } from "@/lib/utils";

type UserFormState = {
  displayName: string;
  email: string;
  password: string;
  role: CreateTenantUserDto["role"];
  isSchedulable: boolean;
  calendarColor: string | null;
  productivityPercent: number;
  ownSchedule: boolean;
  weeklySchedule: WeeklySchedule;
};

const DEFAULT_FORM: UserFormState = {
  displayName: "",
  email: "",
  password: "",
  role: "MECHANIC",
  isSchedulable: true,
  calendarColor: null,
  productivityPercent: 100,
  ownSchedule: false,
  weeklySchedule: normalizeWeeklySchedule(null),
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

type FormErrors = Partial<Record<"email" | "password" | "schedule", string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function validateUserForm(
  values: { email: string; password: string },
  isEditing: boolean,
): FormErrors {
  const errors: FormErrors = {};
  if (!values.email.trim()) errors.email = "Indica el email del usuario.";
  else if (!EMAIL_PATTERN.test(values.email.trim()))
    errors.email = "El email no tiene un formato válido.";
  if (!isEditing && values.password.length < MIN_PASSWORD_LENGTH)
    errors.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres (ahora tiene ${values.password.length}).`;
  return errors;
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
  const [formErrors, setFormErrors] = useState<FormErrors>({});

  const usersQuery = useQuery({
    queryKey: queryKeys.tenantUsers,
    queryFn: getTenantUsersRequest,
  });
  const resourcesQuery = useCapacityResources();
  const shopSchedule = resourcesQuery.data?.shopSchedule;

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
      setFormErrors({});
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

  // Errores de crear/editar se muestran dentro del modal; el de borrar, en la página.
  const formMutationError = createUserMutation.error ?? updateUserMutation.error;
  const activeMutationError = deleteUserMutation.error;
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const formTitle = editingUser ? "Editar usuario" : "Nuevo usuario";
  const formDescription = editingUser
    ? "Actualiza el email o el rol del usuario seleccionado."
    : "Crea un usuario para el taller con email, contraseña y rol.";
  const sortedUsers = useMemo(
    () => [...users].sort((a, b) => a.email.localeCompare(b.email)),
    [users],
  );

  const resetFormState = () => {
    setForm(DEFAULT_FORM);
    setFormErrors({});
    createUserMutation.reset();
    updateUserMutation.reset();
  };

  const handleDialogOpenChange = (open: boolean) => {
    setIsDialogOpen(open);
    if (!open) {
      setEditingUser(null);
      resetFormState();
      if (requested) clear();
    }
  };
  const formGuard = useDirtyGuard({
    open: isDialogOpen || requested,
    onOpenChange: handleDialogOpenChange,
  });

  const openCreateDialog = () => {
    setEditingUser(null);
    resetFormState();
    setIsDialogOpen(true);
  };

  const openEditDialog = (selectedUser: TenantUser) => {
    setEditingUser(selectedUser);
    resetFormState();
    setForm({
      displayName: selectedUser.displayName ?? "",
      email: selectedUser.email,
      password: "",
      role: selectedUser.role,
      isSchedulable: selectedUser.isSchedulable,
      calendarColor: selectedUser.calendarColor,
      productivityPercent: selectedUser.productivityPercent ?? 100,
      ownSchedule: Boolean(selectedUser.weeklySchedule),
      weeklySchedule: normalizeWeeklySchedule(selectedUser.weeklySchedule, shopSchedule),
    });
    setIsDialogOpen(true);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // El autorrelleno del navegador (p. ej. Llavero de iCloud en Safari) puede
    // rellenar los campos sin disparar onChange: leemos el valor real del DOM.
    const data = new FormData(event.currentTarget);
    const values: UserFormState = {
      ...form,
      displayName: String(data.get("displayName") ?? form.displayName),
      email: String(data.get("email") ?? form.email),
      password: String(data.get("password") ?? form.password),
      role: (String(data.get("role") ?? form.role) ||
        form.role) as UserFormState["role"],
    };
    setForm(values);
    const planning = {
      isSchedulable: values.isSchedulable,
      calendarColor: values.calendarColor,
      productivityPercent: values.productivityPercent,
      weeklySchedule: values.ownSchedule ? values.weeklySchedule : null,
    };
    if (values.isSchedulable && values.ownSchedule) {
      const scheduleError = validateWeeklySchedule(values.weeklySchedule);
      if (scheduleError) {
        setFormErrors({ schedule: scheduleError });
        return;
      }
    }

    const errors = validateUserForm(values, Boolean(editingUser));
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstInvalid = errors.email ? "tenant-user-email" : "tenant-user-password";
      document.getElementById(firstInvalid)?.focus();
      return;
    }

    if (editingUser) {
      updateUserMutation.mutate({
        userId: editingUser.id,
        payload: {
          displayName: values.displayName.trim(),
          email: values.email.trim(),
          role: values.role,
          ...planning,
        },
      });
      return;
    }

    createUserMutation.mutate({
      displayName: values.displayName.trim() || undefined,
      email: values.email.trim(),
      password: values.password,
      role: values.role,
      ...planning,
    });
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

      <Dialog open={isDialogOpen || requested} onOpenChange={handleDialogOpenChange}>
        <DialogContent
          {...formGuard.dirtyProps}
          onRequestClose={formGuard.requestClose}
          className="max-w-3xl"
        >
          <DialogHeader>
            <DialogTitle>{formTitle}</DialogTitle>
            <DialogDescription>{formDescription}</DialogDescription>
          </DialogHeader>

          <form className="space-y-4 px-6 py-5" onSubmit={handleSubmit} noValidate>
            {formMutationError ? (
              <ErrorState
                message={getErrorMessage(
                  formMutationError,
                  "No se pudo guardar el usuario.",
                )}
              />
            ) : null}
            <div className="space-y-1">
              <label
                className="text-sm font-medium"
                htmlFor="tenant-user-display-name"
              >
                Nombre visible (opcional)
              </label>
              <Input
                id="tenant-user-display-name"
                name="displayName"
                autoComplete="off"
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
                name="email"
                type="email"
                autoComplete="off"
                aria-invalid={Boolean(formErrors.email)}
                aria-describedby={formErrors.email ? "tenant-user-email-error" : undefined}
                className={formErrors.email ? "border-destructive" : undefined}
                value={form.email}
                onChange={(event) => {
                  setForm((current) => ({
                    ...current,
                    email: event.target.value,
                  }));
                  if (formErrors.email) setFormErrors((current) => ({ ...current, email: undefined }));
                }}
                placeholder="usuario@taller.com"
              />
              {formErrors.email ? (
                <p id="tenant-user-email-error" className="text-xs text-destructive" role="alert">
                  {formErrors.email}
                </p>
              ) : null}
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
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={Boolean(formErrors.password)}
                  aria-describedby="tenant-user-password-help"
                  className={formErrors.password ? "border-destructive" : undefined}
                  value={form.password}
                  onChange={(event) => {
                    setForm((current) => ({
                      ...current,
                      password: event.target.value,
                    }));
                    if (formErrors.password) setFormErrors((current) => ({ ...current, password: undefined }));
                  }}
                  placeholder="Mínimo 8 caracteres"
                />
                <p
                  id="tenant-user-password-help"
                  className={cn(
                    "text-xs",
                    formErrors.password
                      ? "text-destructive"
                      : form.password.length >= MIN_PASSWORD_LENGTH
                        ? "text-success"
                        : "text-muted-foreground",
                  )}
                  role={formErrors.password ? "alert" : undefined}
                >
                  {formErrors.password ??
                    `Mínimo ${MIN_PASSWORD_LENGTH} caracteres · ${form.password.length}/${MIN_PASSWORD_LENGTH}`}
                </p>
              </div>
            ) : null}

            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="tenant-user-role">
                Rol
              </label>
              <Select
                id="tenant-user-role"
                name="role"
                value={form.role}
                onChange={(event) => {
                  const role = event.target.value as UserFormState["role"];
                  setForm((current) => ({
                    ...current,
                    role,
                    // Al crear, los mecánicos reciben trabajo por defecto.
                    isSchedulable: editingUser ? current.isSchedulable : role === "MECHANIC",
                  }));
                }}
              >
                {TENANT_USER_ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <fieldset className="space-y-3 rounded-control border p-3">
              <legend className="px-1 text-sm font-medium">Planificación</legend>
              <label className="flex items-start justify-between gap-3">
                <span>
                  <span className="block text-sm">Recibe trabajo en la agenda</span>
                  <span className="block text-xs text-muted-foreground">
                    Aparece como fila en la vista Hoy y suma capacidad al taller.
                  </span>
                </span>
                <Switch
                  checked={form.isSchedulable}
                  onCheckedChange={(isSchedulable) => setForm((current) => ({ ...current, isSchedulable }))}
                />
              </label>
              {form.isSchedulable ? (
                <>
                  <div className="space-y-1.5">
                    <span className="text-sm">Color en el calendario</span>
                    <div className="flex flex-wrap gap-2">
                      {MECHANIC_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setForm((current) => ({ ...current, calendarColor: color }))}
                          className={cn(
                            "h-7 w-7 rounded-full border-2",
                            form.calendarColor === color ? "border-foreground" : "border-transparent",
                          )}
                          style={{ backgroundColor: color }}
                          aria-label={`Color ${color}`}
                          aria-pressed={form.calendarColor === color}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm" htmlFor="tenant-user-productivity">
                      Rendimiento: {form.productivityPercent}% de su jornada es trabajo facturable
                    </label>
                    <input
                      id="tenant-user-productivity"
                      type="range"
                      min={50}
                      max={100}
                      step={5}
                      value={form.productivityPercent}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, productivityPercent: Number(event.target.value) }))
                      }
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                  </div>
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-sm">Horario propio (si no, usa el del taller)</span>
                    <Switch
                      checked={form.ownSchedule}
                      onCheckedChange={(ownSchedule) =>
                        setForm((current) => ({
                          ...current,
                          ownSchedule,
                          weeklySchedule: ownSchedule
                            ? normalizeWeeklySchedule(null, shopSchedule)
                            : current.weeklySchedule,
                        }))
                      }
                    />
                  </label>
                  {form.ownSchedule ? (
                    <WeeklyScheduleEditor
                      value={form.weeklySchedule}
                      onChange={(weeklySchedule) => setForm((current) => ({ ...current, weeklySchedule }))}
                    />
                  ) : null}
                  {formErrors.schedule ? (
                    <p className="text-xs text-destructive" role="alert">
                      {formErrors.schedule}
                    </p>
                  ) : null}
                </>
              ) : null}
            </fieldset>

            <DialogFooter className="px-0 pb-0">
              <Button
                type="button"
                variant="outline"
                onClick={formGuard.requestClose}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  createUserMutation.isPending || updateUserMutation.isPending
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
