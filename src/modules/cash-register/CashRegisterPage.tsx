// src/modules/cash-register/CashRegisterPage.tsx
/**
 * Interface de caisse — route /cash-register
 *
 * Quand le mode caisse est actif sur une branche, les ventes créées par les vendeurs
 * arrivent ici (file d'attente). Le caissier encaisse puis valide ; il peut aussi annuler
 * (stock restitué). Un rapport par vendeur / mode de paiement est disponible.
 *
 *  - File d'attente : caissier + admin (le vendeur voit seulement SES commandes, en lecture)
 *  - Rapport        : caissier (ses encaissements) + admin (toute la branche / un caissier)
 *  - Réglages       : admin (activer le mode, désigner les caissiers)
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, ListChecks, Loader2, Lock, Settings2, Wallet, AlertTriangle } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { useCurrencyConfig } from '@/hooks/useCurrencyConfig';
import { toast } from '@/hooks/useToast';
import { Toaster } from '@/components/ui/Toaster';
import {
  cashRegisterService,
  getCashErrorCode,
  getCashErrorMessage,
  type CashSettings,
} from '@/services/cashRegisterService';
import QueueTab, { type NotifyFn } from './components/QueueTab';
import ReportTab from './components/ReportTab';
import SettingsTab from './components/SettingsTab';

type TabKey = 'queue' | 'report' | 'settings';

const ADMIN_ROLES = ['admin', 'tenant_admin', 'super_admin', 'superadmin'];

export default function CashRegisterPage() {
  const { user } = useAuthStore();
  const [params, setParams] = useSearchParams();
  const { formatPrice, primaryCurrency } = useCurrencyConfig(user?.pharmacy_id ?? undefined);

  const [settings, setSettings] = useState<CashSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);
  const [liveWaiting, setLiveWaiting] = useState<number | null>(null);

  const isAdmin = !!user && ADMIN_ROLES.includes(String(user.role).toLowerCase());
  const canOperate = isAdmin || !!settings?.current_user_is_cashier;

  const notify = useCallback<NotifyFn>((t) => {
    toast({ title: t.title, description: t.description, variant: t.variant });
  }, []);

  const formatMoney = useCallback((n: number) => formatPrice(n), [formatPrice]);

  const loadSettings = useCallback(async () => {
    try {
      const data = await cashRegisterService.getSettings();
      setSettings(data);
      setLiveWaiting(data.waiting_orders);
      setError(null);
    } catch (e) {
      setError({ code: getCashErrorCode(e), message: getCashErrorMessage(e, 'Impossible de charger la caisse.') });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Onglets disponibles selon les droits
  const tabs = useMemo(() => {
    const list: { key: TabKey; label: string; icon: typeof ListChecks }[] = [
      { key: 'queue', label: canOperate ? "File d'attente" : 'Mes ventes', icon: ListChecks },
    ];
    if (canOperate) list.push({ key: 'report', label: 'Rapport de caisse', icon: BarChart3 });
    if (isAdmin) list.push({ key: 'settings', label: 'Réglages', icon: Settings2 });
    return list;
  }, [canOperate, isAdmin]);

  const requested = params.get('tab') as TabKey | null;
  const activeTab: TabKey = tabs.some((t) => t.key === requested) ? (requested as TabKey) : tabs[0].key;
  const selectTab = (key: TabKey) => setParams(key === tabs[0].key ? {} : { tab: key }, { replace: true });

  // Un admin peut ouvrir directement les réglages tant que le mode n'est pas actif
  useEffect(() => {
    if (settings && isAdmin && !settings.is_enabled && !params.get('tab')) {
      setParams({ tab: 'settings' }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.is_enabled, isAdmin]);

  // ---------------------------------------------------------------------------
  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="animate-spin text-blue-500" size={32} />
      </div>
    );
  }

  if (error || !settings) {
    const needBranch = error?.code === 'branch_required';
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-20 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
          <AlertTriangle size={28} />
        </div>
        <h1 className="text-xl font-black text-slate-900">
          {needBranch ? 'Sélectionnez une branche' : 'Caisse indisponible'}
        </h1>
        <p className="text-sm text-slate-500">{error?.message}</p>
        {needBranch ? (
          <Link
            to="/select-branch"
            className="mt-2 rounded-2xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-100 transition hover:bg-blue-700"
          >
            Choisir une branche
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadSettings();
            }}
            className="mt-2 rounded-2xl bg-blue-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-blue-700"
          >
            Réessayer
          </button>
        )}
      </div>
    );
  }

  const waiting = liveWaiting ?? settings.waiting_orders;
  const modeOff = !settings.is_enabled;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <Toaster />

      {/* En-tête */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-100">
            <Wallet size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900">Caisse</h1>
            <p className="text-sm text-slate-500">
              {settings.branch_name || 'Branche'}
              {canOperate && !isAdmin && ' · Vous êtes caissier'}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex w-fit items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
            modeOff
              ? 'border-slate-200 bg-slate-50 text-slate-500'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${modeOff ? 'bg-slate-400' : 'animate-pulse bg-emerald-500'}`} />
          Mode caisse {modeOff ? 'désactivé' : 'actif'}
        </span>
      </header>

      {/* Onglets */}
      {tabs.length > 1 && (
        <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
          {tabs.map(({ key, label, icon: Icon }) => {
            const active = key === activeTab;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => selectTab(key)}
                className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${
                  active
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon size={16} />
                {label}
                {key === 'queue' && waiting > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {waiting}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Contenu */}
      {activeTab === 'queue' && (
        <>
          {modeOff ? (
            <ModeOffNotice isAdmin={isAdmin} onGoSettings={() => selectTab('settings')} />
          ) : !canOperate ? (
            <div className="flex gap-3 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-700">
              <Lock size={16} className="mt-0.5 shrink-0" />
              <p>
                Vos ventes sont encaissées par le caissier. Suivez ici leur avancement ; vous pouvez annuler
                une vente tant qu'elle n'est pas payée.
              </p>
            </div>
          ) : null}

          <QueueTab
            settings={settings}
            canOperate={canOperate}
            currentUserId={user?.id}
            currency={primaryCurrency}
            formatMoney={formatMoney}
            notify={notify}
            onOrdersChanged={loadSettings}
            onWaitingCountChange={setLiveWaiting}
          />
        </>
      )}

      {activeTab === 'report' && canOperate && (
        <ReportTab settings={settings} isAdmin={isAdmin} formatMoney={formatMoney} />
      )}

      {activeTab === 'settings' && isAdmin && (
        <SettingsTab settings={settings} notify={notify} onSettingsChanged={loadSettings} />
      )}
    </div>
  );
}

function ModeOffNotice({ isAdmin, onGoSettings }: { isAdmin: boolean; onGoSettings: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-3 text-sm text-amber-800">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <p>
          Le mode caisse n'est pas activé sur cette branche : les ventes sont confirmées directement par les
          vendeurs.
          {!isAdmin && " Contactez un administrateur pour l'activer."}
        </p>
      </div>
      {isAdmin && (
        <button
          type="button"
          onClick={onGoSettings}
          className="shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-amber-700"
        >
          Configurer la caisse
        </button>
      )}
    </div>
  );
}
