import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { InventoryCatalogSection } from "@/features/inventory/components/inventory-catalog-section";

export function InventoryTiresPage() {
  const { user } = useAuth();

  return (
    <InventoryCatalogSection
      mode="tires"
      canWrite={canWriteAdminFeatures(user?.role)}
    />
  );
}
