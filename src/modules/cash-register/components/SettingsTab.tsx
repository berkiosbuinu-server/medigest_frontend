// src/modules/cash-register/components/SettingsTab.tsx
import { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Search, ShieldCheck, Trash2, UserPlus, Zap } from 'lucide-react';
import api from '@/api/client';
import {
  cashRegisterService,
  getCashErrorCode,
  getCashErrorMessage,
  type CashSettings,
} from '@/services/cashRegisterService';
import CashModal from './CashModal';
import type { NotifyFn } from './QueueTab';

interface Props {
  settings: CashSettings;
  notify: NotifyFn;
  onSettingsChanged: () => Promise<void> | void;
}

interface BranchUser {
  id: string;
  nom_complet?: string;
  full_name?: string;
  email: string;
  role: string;
  actif?: boolean;
  branch_id?: string | null;
  active_branch_id?: string | null;
}

const userName = (u: BranchUser) => u.nom_complet || u.full_name || u.email;

export default function SettingsTab({ settings, notify, onSettingsChanged }: Props) {
  const activeCashiers = useMemo(() => settings.cashiers.filter((c) => c.is_active), [settings.cashiers]);

  const [savingMode, setSavingMode] = useState(false);
  const [savingDirect, setSavingDirect] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);

  const [removing, setRemoving] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  const [users, setUsers] = useState<BranchUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  // Charge les utilisateurs quand le sélecteur est ouvert (recherche avec délai)
  useEffect(() => {
    if (!pickerOpen) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setUsersLoading(true);
      setUsersError(null);
      try {
        const { data } = await api.get('/users', {
          params: { limit: 100, actif: true, ...(query.trim() ? { search: query.trim() } : {}) },
        });
        const list: BranchUser[] = Array.isArray(data) ? data : (data?.users ?? data?.items ?? []);
        if (!cancelled) setUsers(list);
      } catch (e) {
        if (!cancelled) setUsersError(getCashErrorMessage(e, 'Impossible de charger les utilisateurs.'));
      } finally {
        if (!cancelled) setUsersLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [pickerOpen, query]);

  const candidates = useMemo(() => {
    const taken = new Set(activeCashiers.map((c) => c.user_id));
    const inBranch = (u: BranchUser) =>
      u.branch_id === settings.branch_id || u.active_branch_id === settings.branch_id;
    return users
      .filter((u) => u.actif !== false && !taken.has(u.id))
      .sort((a, b) => Number(inBranch(b)) - Number(inBranch(a)))
      .map((u) => ({ user: u, member: inBranch(u) }));
  }, [users, activeCashiers, settings.branch_id]);

  // ---------------------------------------------------------------------------
  const changeMode = async (enabled: boolean) => {
    setSavingMode(true);
    try {
      await cashRegisterService.updateSettings(
        { is_enabled: enabled, direct_sale_enabled: enabled ? settings.direct_sale_enabled : false },
        settings.branch_id
      );
      await onSettingsChanged();
      notify({
        title: enabled ? 'Mode caisse activé' : 'Mode caisse désactivé',
        description: enabled
          ? 'Les nouvelles ventes passeront par la caisse avant validation.'
          : 'Les ventes sont de nouveau confirmées directement.',
        variant: 'success',
      });
    } catch (e) {
      notify({
        title: getCashErrorCode(e) === 'no_cashier' ? 'Aucun caissier désigné' : 'Action impossible',
        description: getCashErrorMessage(e),
        variant: 'destructive',
      });
    } finally {
      setSavingMode(false);
      setConfirmDisable(false);
    }
  };

  const changeDirect = async (enabled: boolean) => {
    setSavingDirect(true);
    try {
      await cashRegisterService.updateSettings(
        { is_enabled: settings.is_enabled, direct_sale_enabled: enabled },
        settings.branch_id
      );
      await onSettingsChanged();
      notify({ title: enabled ? 'Vente directe activée' : 'Vente directe désactivée', variant: 'success' });
    } catch (e) {
      notify({ title: 'Action impossible', description: getCashErrorMessage(e), variant: 'destructive' });
    } finally {
      setSavingDirect(false);
    }
  };

  const addCashier = async (user: BranchUser) => {
    setAdding(user.id);
    try {
      await cashRegisterService.assignCashier(user.id, settings.branch_id);
      await onSettingsChanged();
      notify({ title: 'Caissier désigné', description: userName(user), variant: 'success' });
    } catch (e) {
      notify({ title: 'Désignation impossible', description: getCashErrorMessage(e), variant: 'destructive' });
    } finally {
      setAdding(null);
    }
  };

  const removeCashier = async (userId: string, name: string) => {
    setRemoving(userId);
    try {
      await cashRegisterService.removeCashier(userId, settings.branch_id);
      await onSettingsChanged();
      notify({ title: 'Caissier retiré', description: name, variant: 'success' });
    } catch (e) {
      notify({ title: 'Retrait impossible', description: getCashErrorMessage(e), variant: 'destructive' });
    } finally {
      setRemoving(null);
    }
  };

  const noCashier = activeCashiers.length === 0;

  // ---------------------------------------------------------------------------
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Mode caisse */}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Mode caisse</h3>
              <p className="mt-0.5 text-sm text-slate-500">
                Les ventes des vendeurs sont mises en file d'attente : le caissier encaisse puis valide.
              </p>
            </div>
          </div>
          <Toggle
            checked={settings.is_enabled}
            loading={savingMode}
            disabled={!settings.is_enabled && noCashier}
            label="Activer le mode caisse"
            onChange={(next) => (next ? changeMode(true) : setConfirmDisable(true))}
          />
        </div>

        {!settings.is_enabled && noCashier && (
          <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-700">
            Désignez au moins un caissier avant d'activer le mode caisse.
          </p>
        )}

        <div
          className={`flex items-start justify-between gap-4 rounded-2xl border p-4 ${
            settings.is_enabled ? 'border-slate-200' : 'border-slate-100 opacity-50'
          }`}
        >
          <div className="flex gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Zap size={18} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Vente directe</h4>
              <p className="mt-0.5 text-xs text-slate-500">
                La vente est envoyée immédiatement à la caisse. En cas de coupure internet, elle est
                enregistrée localement puis transmise au retour de la connexion.
              </p>
            </div>
          </div>
          <Toggle
            checked={settings.direct_sale_enabled}
            loading={savingDirect}
            disabled={!settings.is_enabled}
            label="Activer la vente directe"
            onChange={changeDirect}
          />
        </div>

        {settings.enabled_at && settings.is_enabled && (
          <p className="text-xs text-slate-400">
            Activé le{' '}
            {new Date(settings.enabled_at.endsWith('Z') ? settings.enabled_at : `${settings.enabled_at}Z`).toLocaleString('fr-FR')}
          </p>
        )}
      </section>

      {/* Caissiers */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900">Caissiers de la branche</h3>
            <p className="text-sm text-slate-500">
              {activeCashiers.length} caissier{activeCashiers.length > 1 ? 's' : ''} désigné
              {activeCashiers.length > 1 ? 's' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white transition hover:bg-blue-700"
          >
            <UserPlus size={16} /> Ajouter
          </button>
        </div>

        {activeCashiers.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
            Aucun caissier désigné
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {activeCashiers.map((c) => {
              const name = c.user_name || c.user_email || 'Utilisateur';
              return (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-black text-emerald-700">
                    {name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {c.user_email}
                      {c.user_role ? ` · ${c.user_role}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCashier(c.user_id, name)}
                    disabled={removing === c.user_id}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-red-500 transition hover:bg-red-50 disabled:opacity-50"
                    title="Retirer"
                    aria-label={`Retirer ${name}`}
                  >
                    {removing === c.user_id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {settings.is_enabled && activeCashiers.length === 1 && (
          <p className="text-xs text-slate-400">
            Conseil : désignez un second caissier pour assurer la continuité en cas d'absence.
          </p>
        )}
      </section>

      {/* Sélecteur de caissier */}
      <CashModal
        open={pickerOpen}
        onClose={() => {
          setPickerOpen(false);
          setQuery('');
        }}
        title="Désigner un caissier"
        subtitle="Choisissez un utilisateur actif de la branche."
      >
        <div className="space-y-3">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher par nom ou email…"
              className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          {usersLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="animate-spin text-blue-500" />
            </div>
          ) : usersError ? (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{usersError}</p>
          ) : candidates.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">Aucun utilisateur disponible.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {candidates.map(({ user, member }) => (
                <li key={user.id} className="flex items-center gap-3 py-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600">
                    {userName(user).charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{userName(user)}</p>
                    <p className="truncate text-xs text-slate-500">
                      {user.role}
                      {!member && <span className="ml-2 font-semibold text-amber-600">Autre branche</span>}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addCashier(user)}
                    disabled={adding !== null}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 px-3 text-xs font-bold text-blue-700 transition hover:bg-blue-50 disabled:opacity-50"
                  >
                    {adding === user.id ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    Désigner
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CashModal>

      {/* Confirmation de désactivation */}
      <CashModal
        open={confirmDisable}
        onClose={() => setConfirmDisable(false)}
        locked={savingMode}
        maxWidth="md"
        title="Désactiver le mode caisse ?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmDisable(false)}
              disabled={savingMode}
              className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Garder activé
            </button>
            <button
              type="button"
              onClick={() => changeMode(false)}
              disabled={savingMode}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-6 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {savingMode && <Loader2 size={16} className="animate-spin" />} Désactiver
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Les nouvelles ventes seront confirmées directement par les vendeurs, sans passer par la caisse.
          {settings.waiting_orders > 0 && (
            <strong className="mt-3 block rounded-xl bg-amber-50 px-4 py-2.5 text-amber-700">
              {settings.waiting_orders} vente{settings.waiting_orders > 1 ? 's sont' : ' est'} encore en attente
              d'encaissement : pensez à les valider ou à les annuler.
            </strong>
          )}
        </p>
      </CashModal>
    </div>
  );
}

// ============================================================================
function Toggle({
  checked,
  onChange,
  loading,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  loading?: boolean;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled || loading}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-emerald-500' : 'bg-slate-300'
      }`}
    >
      <span
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      >
        {loading && <Loader2 size={12} className="animate-spin text-slate-500" />}
      </span>
    </button>
  );
}
