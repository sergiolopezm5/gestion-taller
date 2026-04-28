import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { InventoryCatalogSection } from "@/features/inventory/components/inventory-catalog-section";

export function InventoryMaterialsPage() {
  const { user } = useAuth();

  return (
    <InventoryCatalogSection
      mode="materials"
      canWrite={canWriteAdminFeatures(user?.role)}
    />
  );
}
