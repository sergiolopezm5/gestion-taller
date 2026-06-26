import { CategoryManager } from "@/features/inventory/components/category-manager";
import { InventoryTabShell } from "@/features/inventory/components/inventory-tab-shell";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";

export function SettingsInventoryCategoriesPage() {
  const { user } = useAuth();

  return (
    <InventoryTabShell
      title="Categorías y subcategorías"
      description="Estructura taxonómica del catálogo para pricing y mínimos por jerarquía."
      mobileCompact
    >
      <CategoryManager canWrite={canWriteAdminFeatures(user?.role)} />
    </InventoryTabShell>
  );
}
