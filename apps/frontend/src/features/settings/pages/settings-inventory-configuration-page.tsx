import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { InventorySettingsForm } from "@/features/inventory/components/inventory-settings-form";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";

export function SettingsInventoryConfigurationPage() {
  const { user } = useAuth();

  return (
    <InventoryTabShell
      title="Configuración de inventario"
      description="Defaults del taller y overrides por categoría o subcategoría."
    >
      <InventorySettingsForm canWrite={canWriteAdminFeatures(user?.role)} />
    </InventoryTabShell>
  );
}
