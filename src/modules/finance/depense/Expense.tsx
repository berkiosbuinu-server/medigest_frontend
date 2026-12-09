// src/modules/finance/depense/Expense.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Search, Pencil, Trash2, Check, X, Receipt, Wallet, Clock, CheckCircle2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { usePharmacy } from '@/contexts/PharmacyContext';
import { useAuthStore } from '@/store/useAuthStore';
import {
  EXPENSE_TYPES,
  PAYMENT_METHODS,
  expenseService,
  extractErrorMessage,
  type Expense as ExpenseT,
  type ExpensePayload,
} from '@/services/expenseService';

const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => today().slice(0, 8) + '01';
const typeLabel = (v: string) => EXPENSE_TYPES.find((t) => t.value === v)?.label || v;
const methodLabel = (v?: string | null) => PAYMENT_METHODS.find((t) => t.value === v)?.label || v || '—';
const money = (v: number, cur?: string | null) =>
  `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(v || 0)} ${cur || 'FC'}`;
const fdate = (d: string) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'En attente', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'Approuvée', cls: 'bg-green-100 text-green-800' },
  rejected: { label: 'Rejetée', cls: 'bg-red-100 text-red-800' },
};

const ALL = 'all';
const PAGE_SIZE = 15;

const emptyForm = (branchId: string) => ({
  branch_id: branchId,
  expense_date: today(),
  expense_type: 'diverse',
  amount: '',
  tax_amount: '',
  currency: 'FC',
  supplier: '',
  payee: '',
  payment_method: 'cash',
  payment_reference: '',
  invoice_number: '',
  description: '',
  notes: '',
});

const Expense: React.FC = () => {
  const qc = useQueryClient();
  const { user } = useAuthStore() as any;
  const { branches } = usePharmacy() as any;

  const storedBranch = (() => {
    try {
      return localStorage.getItem('active_branch_id') || '';
    } catch {
      return '';
    }
  })();
  const defaultBranch = storedBranch || user?.branch_id || '';

  const [branchFilter, setBranchFilter] = useState<string>(defaultBranch || ALL);
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [startDate, setStartDate] = useState(monthStart());
  const [endDate, setEndDate] = useState(today());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseT | null>(null);
  const [form, setForm] = useState(emptyForm(defaultBranch));
  const [toDelete, setToDelete] = useState<ExpenseT | null>(null);
  const [toReject, setToReject] = useState<ExpenseT | null>(null);
  const [reason, setReason] = useState('');

  const role = String(user?.role || '').toLowerCase();
  const canApprove = ['admin', 'super_admin', 'manager', 'owner', 'proprietaire', 'gerant'].includes(role) || !role;

  const branchList: any[] = useMemo(() => (branches || []).filter((b: any) => b.is_active !== false), [branches]);
  const branchName = (id?: string | null) => branchList.find((b) => b.id === id)?.name || '—';

  const filters = {
    branch_id: branchFilter !== ALL ? branchFilter : undefined,
    expense_type: typeFilter !== ALL ? typeFilter : undefined,
    approval_status: statusFilter !== ALL ? statusFilter : undefined,
    start_date: startDate || undefined,
    end_date: endDate || undefined,
    search: search.trim() || undefined,
  };

  const { data: expenses = [], isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['expenses', filters],
    queryFn: () => expenseService.listAll(filters),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['expenses'] });

  const saveMut = useMutation({
    mutationFn: (p: { id?: string; data: ExpensePayload }) =>
      p.id ? expenseService.update(p.id, p.data) : expenseService.create(p.data),
    onSuccess: () => {
      toast.success(editing ? 'Dépense modifiée' : 'Dépense enregistrée');
      setFormOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => expenseService.remove(id),
    onSuccess: () => {
      toast.success('Dépense supprimée');
      setToDelete(null);
      invalidate();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const approveMut = useMutation({
    mutationFn: (p: { id: string; approved: boolean; reason?: string }) =>
      expenseService.approve(p.id, p.approved, p.reason),
    onSuccess: (_d, v) => {
      toast.success(v.approved ? 'Dépense approuvée' : 'Dépense rejetée');
      setToReject(null);
      setReason('');
      invalidate();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  // ---- Agrégats (calculés sur les dépenses de la sélection) ----
  const stats = useMemo(() => {
    const byCur: Record<string, number> = {};
    const byType: Record<string, number> = {};
    let pending = 0;
    let approved = 0;
    expenses.forEach((e) => {
      const c = e.currency || 'FC';
      byCur[c] = (byCur[c] || 0) + e.total_amount;
      byType[e.expense_type] = (byType[e.expense_type] || 0) + e.total_amount;
      if (e.approval_status === 'pending') pending++;
      if (e.approval_status === 'approved') approved++;
    });
    const chart = Object.entries(byType)
      .map(([k, v]) => ({ name: typeLabel(k), total: v }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
    return { byCur, pending, approved, chart };
  }, [expenses]);

  const totalPages = Math.max(1, Math.ceil(expenses.length / PAGE_SIZE));
  const pageItems = expenses.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const setF = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm(branchFilter !== ALL ? branchFilter : defaultBranch));
    setFormOpen(true);
  };

  const openEdit = (e: ExpenseT) => {
    setEditing(e);
    setForm({
      branch_id: e.branch_id || '',
      expense_date: (e.expense_date || today()).slice(0, 10),
      expense_type: e.expense_type,
      amount: String(e.amount),
      tax_amount: e.tax_amount ? String(e.tax_amount) : '',
      currency: e.currency || 'FC',
      supplier: e.supplier || '',
      payee: e.payee || '',
      payment_method: e.payment_method || 'cash',
      payment_reference: e.payment_reference || '',
      invoice_number: e.invoice_number || '',
      description: e.description || '',
      notes: e.notes || '',
    });
    setFormOpen(true);
  };

  const submit = () => {
    const amount = Number(String(form.amount).replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Le montant doit être supérieur à 0');
    if (!form.expense_date) return toast.error('La date est obligatoire');
    if (form.expense_date > today()) return toast.error('La date ne peut pas être dans le futur');
    const tax = Number(String(form.tax_amount || '0').replace(',', '.')) || 0;
    saveMut.mutate({
      id: editing?.id,
      data: {
        branch_id: form.branch_id || undefined,
        expense_date: form.expense_date,
        expense_type: form.expense_type,
        amount,
        tax_amount: tax,
        currency: form.currency,
        supplier: form.supplier,
        payee: form.payee,
        payment_method: form.payment_method,
        payment_reference: form.payment_reference,
        invoice_number: form.invoice_number,
        description: form.description,
        notes: form.notes,
      },
    });
  };

  const errMsg = error ? extractErrorMessage(error) : null;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Dépenses</h1>
          <p className="text-sm text-muted-foreground">
            {branchFilter === ALL ? 'Toutes les branches' : `Branche : ${branchName(branchFilter)}`} · {expenses.length}{' '}
            dépense(s)
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> Actualiser
          </Button>
          <Button onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" /> Nouvelle dépense
          </Button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {Object.keys(stats.byCur).length === 0 ? (
              <div className="text-xl font-bold">0</div>
            ) : (
              Object.entries(stats.byCur).map(([c, v]) => (
                <div key={c} className="text-xl font-bold">
                  {money(v, c)}
                </div>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Nombre</CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{expenses.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">En attente</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{stats.pending}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Approuvées</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{stats.approved}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filtres */}
      <Card>
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1">
            <Label>Branche</Label>
            <Select
              value={branchFilter}
              onValueChange={(v) => {
                setBranchFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Branche" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Toutes les branches</SelectItem>
                {branchList.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Type</Label>
            <Select
              value={typeFilter}
              onValueChange={(v) => {
                setTypeFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les types</SelectItem>
                {EXPENSE_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Statut</Label>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les statuts</SelectItem>
                {Object.entries(STATUS).map(([k, s]) => (
                  <SelectItem key={k} value={k}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Du</Label>
            <Input type="date" value={startDate} max={endDate || undefined} onChange={(e) => { setStartDate(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label>Au</Label>
            <Input type="date" value={endDate} min={startDate || undefined} max={today()} onChange={(e) => { setEndDate(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label>Recherche</Label>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Description, fournisseur…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Graphique */}
      {stats.chart.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Dépenses par type</CardTitle>
            <CardDescription>Sur la sélection actuelle</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.chart}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(v: any) => new Intl.NumberFormat('fr-FR').format(Number(v))} />
                <Bar dataKey="total" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Liste */}
      <Card>
        <CardHeader>
          <CardTitle>Liste des dépenses</CardTitle>
        </CardHeader>
        <CardContent>
          {errMsg && (
            <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              Impossible de charger les dépenses : {errMsg}
            </div>
          )}
          {isLoading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Branche</TableHead>
                    <TableHead>Paiement</TableHead>
                    <TableHead className="text-right">Montant</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageItems.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                        Aucune dépense pour cette sélection.
                      </TableCell>
                    </TableRow>
                  )}
                  {pageItems.map((e) => {
                    const st = STATUS[e.approval_status] || STATUS.pending;
                    return (
                      <TableRow key={e.id}>
                        <TableCell>{fdate(e.expense_date)}</TableCell>
                        <TableCell>{typeLabel(e.expense_type)}</TableCell>
                        <TableCell className="max-w-[240px]">
                          <div className="truncate">{e.description || e.supplier || e.payee || '—'}</div>
                          {e.invoice_number && <div className="text-xs text-muted-foreground">Facture {e.invoice_number}</div>}
                        </TableCell>
                        <TableCell>{e.branch_name || branchName(e.branch_id)}</TableCell>
                        <TableCell>{methodLabel(e.payment_method)}</TableCell>
                        <TableCell className="text-right font-medium">{money(e.total_amount, e.currency)}</TableCell>
                        <TableCell>
                          <Badge className={st.cls} variant="secondary" title={e.rejection_reason || undefined}>
                            {st.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            {canApprove && e.approval_status === 'pending' && (
                              <>
                                <Button size="icon" variant="ghost" title="Approuver" onClick={() => approveMut.mutate({ id: e.id, approved: true })}>
                                  <Check className="h-4 w-4 text-green-600" />
                                </Button>
                                <Button size="icon" variant="ghost" title="Rejeter" onClick={() => setToReject(e)}>
                                  <X className="h-4 w-4 text-red-600" />
                                </Button>
                              </>
                            )}
                            <Button size="icon" variant="ghost" title="Modifier" onClick={() => openEdit(e)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="icon" variant="ghost" title="Supprimer" onClick={() => setToDelete(e)}>
                              <Trash2 className="h-4 w-4 text-red-600" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {expenses.length > PAGE_SIZE && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span>
                Page {page} / {totalPages}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Précédent
                </Button>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Suivant
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Création / modification */}
      <Dialog open={formOpen} onOpenChange={(o) => !saveMut.isPending && setFormOpen(o)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Modifier la dépense' : 'Nouvelle dépense'}</DialogTitle>
            <DialogDescription>Les champs marqués * sont obligatoires.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Date *</Label>
              <Input type="date" max={today()} value={form.expense_date} onChange={(e) => setF('expense_date', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Type *</Label>
              <Select value={form.expense_type} onValueChange={(v) => setF('expense_type', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Montant *</Label>
              <Input inputMode="decimal" placeholder="0" value={form.amount} onChange={(e) => setF('amount', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Devise</Label>
              <Select value={form.currency} onValueChange={(v) => setF('currency', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="FC">FC (franc congolais)</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Taxe (optionnel)</Label>
              <Input inputMode="decimal" placeholder="0" value={form.tax_amount} onChange={(e) => setF('tax_amount', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Branche</Label>
              <Select value={form.branch_id || 'none'} onValueChange={(v) => setF('branch_id', v === 'none' ? '' : v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Aucune (générale)</SelectItem>
                  {branchList.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Mode de paiement</Label>
              <Select value={form.payment_method} onValueChange={(v) => setF('payment_method', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Référence de paiement</Label>
              <Input value={form.payment_reference} onChange={(e) => setF('payment_reference', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Fournisseur</Label>
              <Input value={form.supplier} onChange={(e) => setF('supplier', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Bénéficiaire</Label>
              <Input value={form.payee} onChange={(e) => setF('payee', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>N° de facture</Label>
              <Input value={form.invoice_number} onChange={(e) => setF('invoice_number', e.target.value)} />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Description</Label>
              <Input maxLength={500} value={form.description} onChange={(e) => setF('description', e.target.value)} />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Notes</Label>
              <Input value={form.notes} onChange={(e) => setF('notes', e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saveMut.isPending}>
              Annuler
            </Button>
            <Button onClick={submit} disabled={saveMut.isPending}>
              {saveMut.isPending ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer la dépense'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suppression */}
      <Dialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Supprimer la dépense ?</DialogTitle>
            <DialogDescription>
              {toDelete && `${typeLabel(toDelete.expense_type)} — ${money(toDelete.total_amount, toDelete.currency)} du ${fdate(toDelete.expense_date)}`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>
              Annuler
            </Button>
            <Button variant="destructive" disabled={delMut.isPending} onClick={() => toDelete && delMut.mutate(toDelete.id)}>
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rejet */}
      <Dialog open={!!toReject} onOpenChange={(o) => !o && setToReject(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeter la dépense</DialogTitle>
            <DialogDescription>Indiquez la raison du rejet.</DialogDescription>
          </DialogHeader>
          <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Raison du rejet" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setToReject(null)}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              disabled={!reason.trim() || approveMut.isPending}
              onClick={() => toReject && approveMut.mutate({ id: toReject.id, approved: false, reason: reason.trim() })}
            >
              Rejeter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Expense;
