import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { InventorySettingsForm } from "@/features/inventory/components/inventory-settings-form";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { TenantInventoryToggles } from "@/features/settings/components/tenant-inventory-toggles";

export function SettingsInventoryConfigurationPage() {
  const { user } = useAuth();

  return (
    <InventoryTabShell
      title="Configuración de inventario"
      description="Defaults del taller y overrides por categoría o subcategoría."
    >
      <div className="space-y-4">
        <TenantInventoryToggles canWrite={canWriteAdminFeatures(user?.role)} />
        <InventorySettingsForm canWrite={canWriteAdminFeatures(user?.role)} />
      </div>
    </InventoryTabShell>
  );
}
