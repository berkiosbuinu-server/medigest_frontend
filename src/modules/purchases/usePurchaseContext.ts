// src/modules/purchases/usePurchaseContext.ts
// Contexte « pharmacie + branche » des achats : suit la branche avec laquelle
// l'utilisateur s'est connecté / qu'il a choisie sur l'écran de sélection de branche.
import { useMemo } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { usePharmacy } from '@/contexts/PharmacyContext';
import { useActivePharmacy } from '@/hooks/useActivePharmacy';
import { useDashboardBranch } from '@/modules/stats/useDashboardBranch';

const readLocal = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export function usePurchaseContext() {
  const user = useAuthStore((s) => s.user);
  const storePharmacyId = useAuthStore((s) => s.currentPharmacyId);
  const { currentPharmacy, isLoading: isLoadingContext } = usePharmacy();
  const { id: activePharmacyId } = useActivePharmacy();
  const { branchId, branchName } = useDashboardBranch();

  // Pharmacie de la branche active d'abord, puis repli sur les autres sources (même logique que le stock).
  const pharmacyId = useMemo((): string | undefined => {
    let fromBranch: string | null = null;
    try {
      const raw = readLocal('currentBranch');
      fromBranch = raw ? (JSON.parse(raw)?.parent_pharmacy_id as string) || null : null;
    } catch {
      fromBranch = null;
    }
    return (
      fromBranch ||
      currentPharmacy?.id ||
      user?.pharmacy_id ||
      storePharmacyId ||
      activePharmacyId ||
      readLocal('active_pharmacy_id') ||
      undefined
    );
  }, [currentPharmacy, user, storePharmacyId, activePharmacyId]);

  return {
    pharmacyId,
    branchId: branchId ?? undefined,
    branchName,
    isLoading: isLoadingContext,
  };
}
