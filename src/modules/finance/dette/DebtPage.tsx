// src/modules/finance/dette/DebtPage.tsx
// Gestion des dettes clients — branchée sur le serveur (plus aucune donnée fictive).
//  - Recherche produit en autocomplétion (dès 1 lettre, requêtes serveur)
//  - Acompte facultatif à la création d'une dette
//  - Paiement d'une dette + facture automatique quand la dette est soldée
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Box,
  TextField,
  Button,
  Typography,
  Paper,
  Card,
  CardContent,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tabs,
  Tab,
  CircularProgress,
  Chip,
  IconButton,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Autocomplete,
  Snackbar,
  Alert,
  InputAdornment,
  Tooltip,
} from '@mui/material';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Payment as PaymentIcon,
  History as HistoryIcon,
  Close as CloseIcon,
  CreditCard as CreditCardIcon,
  Receipt as ReceiptIcon,
  Search as SearchIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { format } from '@/utils/date';
import { formatMoney } from '@/modules/formatters';
import { useAuthStore } from '@/store/useAuthStore';
import { FacturePrinter } from '@/modules/sales/views/FacturePrinter';
import type { Product } from '@/types/inventory.types';
import {
  debtService,
  extractErrorMessage,
  type ApiDebt,
  type ApiDebtPayment,
  type CustomerOption,
} from '@/services/debtService';

// ============================================
// TYPES & CONSTANTES
// ============================================

interface DebtCartItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  currency: string;
  max_quantity: number;
}

interface HistoryRow extends ApiDebtPayment {
  debt_number: string;
  customer_name: string;
  currency: string;
}

type TabType = 'new' | 'payment' | 'list' | 'history';
type FilterType = 'all' | 'pending' | 'partially_paid' | 'overdue' | 'paid';

const DATE_FMT = 'DD/MM/YYYY';
const ISO_FMT = 'YYYY-MM-DD';

const PAYMENT_METHODS: { value: string; label: string }[] = [
  { value: 'cash', label: 'Espèces' },
  { value: 'mobile_money', label: 'Mobile Money' },
  { value: 'bank_transfer', label: 'Virement bancaire' },
  { value: 'card', label: 'Carte' },
  { value: 'check', label: 'Chèque' },
];

const methodLabel = (m?: string | null) =>
  PAYMENT_METHODS.find((p) => p.value === m)?.label ?? (m || '—');

const debtNumber = (d: { id: string }) => `DET-${d.id.slice(0, 8).toUpperCase()}`;

const todayIso = () => format(new Date(), ISO_FMT);
const plusDaysIso = (days: number) => format(new Date(Date.now() + days * 86400000), ISO_FMT);

/** Statut affiché : une dette non soldée dont l'échéance est dépassée est « en retard ». */
type DisplayStatus = 'pending' | 'partially_paid' | 'overdue' | 'paid' | 'cancelled';
function displayStatus(d: ApiDebt): DisplayStatus {
  if (d.status === 'cancelled') return 'cancelled';
  if (d.status === 'paid' || d.remaining_amount <= 0) return 'paid';
  if (d.status === 'overdue' || d.status === 'defaulted') return 'overdue';
  if (d.due_date && d.due_date.slice(0, 10) < todayIso()) return 'overdue';
  return d.paid_amount > 0 ? 'partially_paid' : 'pending';
}

const STATUS_UI: Record<DisplayStatus, { label: string; color: 'default' | 'success' | 'info' | 'warning' | 'error' }> = {
  pending: { label: 'En attente', color: 'warning' },
  partially_paid: { label: 'Partiel', color: 'info' },
  overdue: { label: 'En retard', color: 'error' },
  paid: { label: 'Payé', color: 'success' },
  cancelled: { label: 'Annulé', color: 'default' },
};

const FILTERS: { value: FilterType; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'pending', label: 'En attente' },
  { value: 'partially_paid', label: 'Partiel' },
  { value: 'overdue', label: 'En retard' },
  { value: 'paid', label: 'Payé' },
];

const stockOf = (p: Product) => Number(p.available_quantity ?? p.quantity ?? 0);

// ============================================
// COMPOSANT PRINCIPAL
// ============================================

export default function DebtPage() {
  const { user } = useAuthStore();

  const [activeTab, setActiveTab] = useState<TabType>('new');
  const [loading, setLoading] = useState(false);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'info' }>({
    open: false,
    message: '',
    severity: 'success',
  });
  const showSnackbar = useCallback((message: string, severity: 'success' | 'error' | 'info' = 'success') => {
    setSnackbar({ open: true, message, severity });
  }, []);

  // ---------- Nouvelle dette ----------
  const [productOptions, setProductOptions] = useState<Product[]>([]);
  const [productInput, setProductInput] = useState('');
  const [productLoading, setProductLoading] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [debtCart, setDebtCart] = useState<DebtCartItem[]>([]);

  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerPhone, setCustomerPhone] = useState('');
  const [dueDate, setDueDate] = useState(plusDaysIso(30));
  const [deposit, setDeposit] = useState(''); // facultatif
  const [depositMethod, setDepositMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [savingDebt, setSavingDebt] = useState(false);

  // ---------- Dettes / paiements ----------
  const [debts, setDebts] = useState<ApiDebt[]>([]);
  const [debtsError, setDebtsError] = useState<string | null>(null);
  const [debtQuery, setDebtQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterType>('all');

  const [selectedDebt, setSelectedDebt] = useState<ApiDebt | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);

  // ---------- Historique ----------
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyWarning, setHistoryWarning] = useState<string | null>(null);

  // ---------- Facture ----------
  const [invoiceSale, setInvoiceSale] = useState<any | null>(null);
  const [invoiceLoadingId, setInvoiceLoadingId] = useState<string | null>(null);

  // ============================================
  // CHARGEMENT DES DETTES (serveur)
  // ============================================
  const loadDebts = useCallback(async () => {
    try {
      const rows = await debtService.listDebts();
      setDebts(rows);
      setDebtsError(null);
      return rows;
    } catch (error) {
      console.error('Erreur chargement dettes:', error);
      const msg = extractErrorMessage(error, 'Impossible de charger les dettes');
      setDebtsError(msg);
      showSnackbar(msg, 'error');
      return [] as ApiDebt[];
    }
  }, [showSnackbar]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await loadDebts();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDebts]);

  // ============================================
  // AUTOCOMPLÉTION PRODUIT (recherche serveur dès 1 lettre)
  // ============================================
  const productReq = useRef(0);
  useEffect(() => {
    const q = productInput.trim();
    if (!q) {
      setProductOptions([]);
      setProductLoading(false);
      return;
    }
    const reqId = ++productReq.current;
    setProductLoading(true);
    const timer = setTimeout(async () => {
      try {
        const results = await debtService.searchProducts(q, { limit: 20 });
        if (reqId === productReq.current) setProductOptions(results);
      } catch (error) {
        console.error('Erreur recherche produits:', error);
        if (reqId === productReq.current) {
          setProductOptions([]);
          showSnackbar(extractErrorMessage(error, 'Recherche de produits impossible'), 'error');
        }
      } finally {
        if (reqId === productReq.current) setProductLoading(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [productInput, showSnackbar]);

  // ============================================
  // AUTOCOMPLÉTION CLIENT (facultative : on peut aussi saisir un nouveau nom)
  // ============================================
  const customerReq = useRef(0);
  useEffect(() => {
    const q = customerName.trim();
    if (!q || customerId) {
      if (!q) setCustomerOptions([]);
      return;
    }
    const reqId = ++customerReq.current;
    const timer = setTimeout(async () => {
      try {
        const results = await debtService.searchCustomers(q);
        if (reqId === customerReq.current) setCustomerOptions(results);
      } catch {
        if (reqId === customerReq.current) setCustomerOptions([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [customerName, customerId]);

  // ============================================
  // PANIER
  // ============================================
  const cartCurrency = debtCart[0]?.currency;
  const cartTotal = useMemo(() => debtCart.reduce((s, i) => s + i.total_amount, 0), [debtCart]);
  const depositValue = deposit.trim() === '' ? 0 : Number(deposit);
  const depositInvalid = !Number.isFinite(depositValue) || depositValue < 0;
  const depositTooHigh = !depositInvalid && cartTotal > 0 && depositValue >= cartTotal;
  const remainingAfterDeposit = Math.max(0, cartTotal - (depositInvalid ? 0 : depositValue));

  const addToDebtCart = () => {
    if (!selectedProduct) {
      showSnackbar('Veuillez sélectionner un produit', 'error');
      return;
    }
    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0) {
      showSnackbar('Quantité invalide', 'error');
      return;
    }
    const currency = selectedProduct.currency || 'FC';
    if (debtCart.length > 0 && cartCurrency && cartCurrency !== currency) {
      showSnackbar(`Une dette ne peut contenir qu'une seule devise (${cartCurrency}).`, 'error');
      return;
    }

    const available = stockOf(selectedProduct);
    const existing = debtCart.find((i) => i.product_id === String(selectedProduct.id));
    const newQty = (existing?.quantity ?? 0) + qty;
    if (newQty > available) {
      showSnackbar(`Stock insuffisant. Disponible: ${available}`, 'error');
      return;
    }

    const price = Number(selectedProduct.selling_price) || 0;
    if (existing) {
      setDebtCart(
        debtCart.map((i) =>
          i.product_id === existing.product_id ? { ...i, quantity: newQty, total_amount: newQty * i.unit_price } : i,
        ),
      );
    } else {
      setDebtCart([
        ...debtCart,
        {
          product_id: String(selectedProduct.id),
          product_name: selectedProduct.name,
          quantity: qty,
          unit_price: price,
          total_amount: qty * price,
          currency,
          max_quantity: available,
        },
      ]);
    }

    setSelectedProduct(null);
    setProductInput('');
    setProductOptions([]);
    setQuantity('1');
  };

  const removeFromDebtCart = (index: number) => setDebtCart((c) => c.filter((_, i) => i !== index));

  // ============================================
  // ENREGISTREMENT DE LA DETTE (serveur)
  // ============================================
  const saveDebt = async () => {
    if (debtCart.length === 0) {
      showSnackbar('Ajoutez au moins un produit', 'error');
      return;
    }
    if (!customerName.trim()) {
      showSnackbar('Nom du client requis', 'error');
      return;
    }
    if (!dueDate) {
      showSnackbar("Date d'échéance requise", 'error');
      return;
    }
    if (depositInvalid) {
      showSnackbar("Montant de l'acompte invalide", 'error');
      return;
    }
    if (depositTooHigh) {
      showSnackbar("L'acompte doit être inférieur au total (sinon ce n'est plus une dette).", 'error');
      return;
    }

    setSavingDebt(true);
    try {
      const sale = await debtService.createDebt({
        items: debtCart.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
        customer_id: customerId,
        customer_name: customerName,
        customer_phone: customerPhone,
        due_date: dueDate,
        deposit: depositValue, // 0 si vide : l'acompte est facultatif
        payment_method: depositMethod,
        notes,
        pharmacy_id: user?.pharmacy_id || undefined,
      });

      const ref = sale?.invoice_number || sale?.reference;
      showSnackbar(
        depositValue > 0
          ? `Dette enregistrée avec acompte de ${formatMoney(depositValue, cartCurrency)}${ref ? ` (${ref})` : ''}`
          : `Dette enregistrée${ref ? ` (${ref})` : ''}`,
        'success',
      );

      setDebtCart([]);
      setCustomerName('');
      setCustomerId(null);
      setCustomerPhone('');
      setDeposit('');
      setDepositMethod('cash');
      setNotes('');
      setDueDate(plusDaysIso(30));

      await loadDebts();
    } catch (error) {
      console.error('Erreur enregistrement dette:', error);
      showSnackbar(extractErrorMessage(error, "Erreur lors de l'enregistrement"), 'error');
    } finally {
      setSavingDebt(false);
    }
  };

  // ============================================
  // FACTURE (dette soldée)
  // ============================================
  const openInvoice = useCallback(
    async (debt: ApiDebt) => {
      setInvoiceLoadingId(debt.id);
      try {
        let sale: any = null;
        if (debt.sale_id) {
          try {
            sale = await debtService.getSale(debt.sale_id);
          } catch (e) {
            console.warn('Vente liée introuvable, facture générée depuis la dette', e);
          }
        }

        if (sale && Array.isArray(sale.items) && sale.items.length > 0) {
          setInvoiceSale({
            ...sale,
            customer_name: sale.customer_name || debt.customer_name || undefined,
            currency: sale.currency || debt.currency,
            // La facture reflète une dette intégralement réglée
            status: 'completed',
          });
        } else {
          // Dette sans vente liée : facture synthétique à partir de la dette
          setInvoiceSale({
            id: debt.id,
            receiptNumber: debtNumber(debt),
            items: [
              {
                id: debt.id,
                name: debt.notes?.trim() || 'Solde de dette client',
                price: debt.initial_amount,
                quantity: 1,
                currency: debt.currency,
              },
            ],
            subtotal: debt.initial_amount,
            total: debt.initial_amount,
            paymentMethod: 'cash',
            timestamp: new Date(debt.last_payment_date || debt.updated_at || Date.now()).getTime(),
            cashierName: (user as any)?.full_name || (user as any)?.name || '',
            posName: 'Caisse Principale',
            sessionNumber: `SESS-${todayIso()}`,
            customerName: debt.customer_name || undefined,
            currency: debt.currency,
            status: 'completed',
          });
        }
      } finally {
        setInvoiceLoadingId(null);
      }
    },
    [user],
  );

  // ============================================
  // PAIEMENT D'UNE DETTE (serveur)
  // ============================================
  const openPaymentModal = (debt: ApiDebt) => {
    setSelectedDebt(debt);
    setPaymentAmount('');
    setPaymentMethod('cash');
    setPaymentNotes('');
    setPaymentModalVisible(true);
  };

  const processPayment = async () => {
    if (!selectedDebt) return;

    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) {
      showSnackbar('Montant invalide', 'error');
      return;
    }
    if (amount > selectedDebt.remaining_amount + 0.0001) {
      showSnackbar(
        `Le montant dépasse le solde restant (${formatMoney(selectedDebt.remaining_amount, selectedDebt.currency)})`,
        'error',
      );
      return;
    }

    setProcessingPayment(true);
    try {
      await debtService.payDebt(selectedDebt.id, {
        amount,
        payment_method: paymentMethod,
        notes: paymentNotes,
      });

      // Source de vérité : l'état de la dette sur le serveur
      let updated: ApiDebt | null = null;
      try {
        updated = await debtService.getDebt(selectedDebt.id);
      } catch {
        updated = null;
      }
      await loadDebts();
      setHistory([]); // sera rechargé à l'ouverture de l'historique

      setPaymentModalVisible(false);

      const fullyPaid = updated
        ? displayStatus(updated) === 'paid'
        : Math.abs(amount - selectedDebt.remaining_amount) < 0.0001;

      if (fullyPaid) {
        showSnackbar('Dette soldée — facture générée', 'success');
        await openInvoice(updated ?? { ...selectedDebt, remaining_amount: 0, paid_amount: selectedDebt.initial_amount, status: 'paid' });
      } else {
        showSnackbar('Paiement enregistré avec succès', 'success');
      }
    } catch (error) {
      console.error('Erreur paiement:', error);
      showSnackbar(extractErrorMessage(error, 'Erreur lors du paiement'), 'error');
    } finally {
      setProcessingPayment(false);
    }
  };

  // ============================================
  // HISTORIQUE (paiements lus sur le serveur, dette par dette)
  // ============================================
  const loadHistory = useCallback(async () => {
    const withPayments = debts.filter((d) => d.paid_amount > 0);
    if (withPayments.length === 0) {
      setHistory([]);
      setHistoryWarning(null);
      return;
    }
    setHistoryLoading(true);
    try {
      const results = await Promise.allSettled(withPayments.map((d) => debtService.getDebtPayments(d.id)));
      const rows: HistoryRow[] = [];
      let failed = 0;
      results.forEach((r, i) => {
        const d = withPayments[i];
        if (r.status === 'fulfilled') {
          r.value.forEach((p) =>
            rows.push({
              ...p,
              debt_number: debtNumber(d),
              customer_name: d.customer_name || '—',
              currency: d.currency,
            }),
          );
        } else {
          failed += 1;
        }
      });
      rows.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setHistory(rows);
      setHistoryWarning(
        failed > 0
          ? failed === withPayments.length
            ? "Le serveur n'a pas renvoyé l'historique des paiements (GET /debts/{id}/payments)."
            : `${failed} dette(s) dont l'historique n'a pas pu être chargé.`
          : null,
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [debts]);

  useEffect(() => {
    if (activeTab === 'history') void loadHistory();
  }, [activeTab, loadHistory]);

  // ============================================
  // FILTRAGE DES DETTES
  // ============================================
  const matchesQuery = useCallback(
    (d: ApiDebt) => {
      const q = debtQuery.trim().toLowerCase();
      if (!q) return true;
      return (d.customer_name || '').toLowerCase().includes(q) || debtNumber(d).toLowerCase().includes(q);
    },
    [debtQuery],
  );

  const SearchDebtsField = (
    <TextField
      size="small"
      placeholder="Rechercher un client ou un n° de dette"
      value={debtQuery}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDebtQuery(e.target.value)}
      sx={{ mb: 2, minWidth: { xs: '100%', sm: 340 } }}
      slotProps={{
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
        },
      }}
    />
  );

  // ============================================
  // ONGLET : NOUVELLE DETTE
  // ============================================
  const renderNewDebtTab = () => (
    <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 3 }}>
      {/* Produits */}
      <Box sx={{ flex: { md: 7 }, width: '100%' }}>
        <Paper sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>
            🛍️ Produits à emprunter
          </Typography>

          <Autocomplete<Product, false, false, false>
            fullWidth
            autoHighlight
            options={productOptions}
            loading={productLoading}
            value={selectedProduct}
            inputValue={productInput}
            // Le filtrage est fait par le serveur : on garde la liste telle quelle
            filterOptions={(x) => x}
            isOptionEqualToValue={(o, v) => String(o.id) === String(v.id)}
            getOptionLabel={(o) => o.name}
            noOptionsText={productInput.trim() ? (productLoading ? 'Recherche…' : 'Aucun produit trouvé') : 'Tapez une ou plusieurs lettres'}
            loadingText="Recherche…"
            onChange={(_e, v) => setSelectedProduct(v)}
            onInputChange={(_e, v, reason) => {
              // 'reset' = MUI remet le libellé après sélection : on ne relance pas de recherche
              if (reason === 'input' || reason === 'clear') setProductInput(v);
              else if (reason === 'reset') setProductInput(v);
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Rechercher un produit (nom ou code)"
                placeholder="Tapez 1, 2 ou 3 lettres…"
                variant="outlined"
                size="small"
                slotProps={{
                  input: {
                    ...params.InputProps,
                    endAdornment: (
                      <>
                        {productLoading ? <CircularProgress color="inherit" size={18} /> : null}
                        {params.InputProps.endAdornment}
                      </>
                    ),
                  },
                }}
              />
            )}
            renderOption={(props, option) => {
              const { key, ...rest } = props as any;
              const stock = stockOf(option);
              return (
                <li key={key} {...rest}>
                  <Box sx={{ width: '100%' }}>
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {option.name}
                    </Typography>
                    <Typography variant="caption" color={stock > 0 ? 'text.secondary' : 'error'}>
                      {option.code ? `${option.code} · ` : ''}
                      Prix: {formatMoney(option.selling_price, option.currency)} · Stock: {stock}
                    </Typography>
                  </Box>
                </li>
              );
            }}
          />

          {selectedProduct && (
            <Box sx={{ mt: 2, p: 2, bgcolor: '#E3F2FD', borderRadius: 1 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }} color="primary">
                {selectedProduct.name}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Prix: {formatMoney(selectedProduct.selling_price, selectedProduct.currency)} · Stock disponible:{' '}
                {stockOf(selectedProduct)}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, mt: 2, alignItems: 'center' }}>
                <TextField
                  type="number"
                  label="Quantité"
                  value={quantity}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuantity(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addToDebtCart();
                  }}
                  size="small"
                  sx={{ width: 110 }}
                  slotProps={{ htmlInput: { min: 1 } }}
                  autoFocus
                />
                <Button variant="contained" color="primary" onClick={addToDebtCart} startIcon={<AddIcon />}>
                  Ajouter
                </Button>
              </Box>
            </Box>
          )}

          {debtCart.length > 0 && (
            <Box sx={{ mt: 3 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }} gutterBottom>
                📋 Panier d'emprunt
              </Typography>
              <TableContainer component={Paper} variant="outlined">
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Produit</TableCell>
                      <TableCell align="right">Quantité</TableCell>
                      <TableCell align="right">Prix unitaire</TableCell>
                      <TableCell align="right">Total</TableCell>
                      <TableCell align="center">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {debtCart.map((item, index) => (
                      <TableRow key={item.product_id}>
                        <TableCell>{item.product_name}</TableCell>
                        <TableCell align="right">{item.quantity}</TableCell>
                        <TableCell align="right">{formatMoney(item.unit_price, item.currency)}</TableCell>
                        <TableCell align="right">{formatMoney(item.total_amount, item.currency)}</TableCell>
                        <TableCell align="center">
                          <IconButton size="small" color="error" onClick={() => removeFromDebtCart(index)}>
                            <DeleteIcon />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell colSpan={3} align="right" sx={{ fontWeight: 'bold' }}>
                        Total:
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 'bold', color: 'primary.main' }}>
                        {formatMoney(cartTotal, cartCurrency)}
                      </TableCell>
                      <TableCell />
                    </TableRow>
                    {depositValue > 0 && !depositInvalid && (
                      <>
                        <TableRow>
                          <TableCell colSpan={3} align="right">
                            Acompte:
                          </TableCell>
                          <TableCell align="right" sx={{ color: 'success.main' }}>
                            − {formatMoney(depositValue, cartCurrency)}
                          </TableCell>
                          <TableCell />
                        </TableRow>
                        <TableRow>
                          <TableCell colSpan={3} align="right" sx={{ fontWeight: 'bold' }}>
                            Reste à payer:
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 'bold', color: 'error.main' }}>
                            {formatMoney(remainingAfterDeposit, cartCurrency)}
                          </TableCell>
                          <TableCell />
                        </TableRow>
                      </>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </Paper>
      </Box>

      {/* Client + acompte */}
      <Box sx={{ flex: { md: 5 }, width: '100%' }}>
        <Paper sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>
            👤 Informations client
          </Typography>

          <Autocomplete<CustomerOption | string, false, false, true>
            freeSolo
            fullWidth
            options={customerOptions}
            filterOptions={(x) => x}
            getOptionLabel={(o) => (typeof o === 'string' ? o : o.full_name)}
            inputValue={customerName}
            onInputChange={(_e, v, reason) => {
              if (reason === 'input') {
                setCustomerName(v);
                setCustomerId(null); // saisie libre => nouveau client (créé par le serveur)
              } else if (reason === 'clear') {
                setCustomerName('');
                setCustomerId(null);
                setCustomerPhone('');
              }
            }}
            onChange={(_e, v) => {
              if (v && typeof v !== 'string') {
                setCustomerId(v.id);
                setCustomerName(v.full_name);
                if (v.telephone) setCustomerPhone(v.telephone);
              }
            }}
            renderOption={(props, option) => {
              const { key, ...rest } = props as any;
              const o = option as CustomerOption;
              return (
                <li key={key} {...rest}>
                  <Box>
                    <Typography variant="body2">{o.full_name}</Typography>
                    <Typography variant="caption" color="textSecondary">
                      {o.telephone || 'Sans téléphone'}
                      {o.dette_actuelle ? ` · Dette actuelle: ${formatMoney(o.dette_actuelle)}` : ''}
                    </Typography>
                  </Box>
                </li>
              );
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Nom du client *"
                margin="normal"
                required
                helperText={customerId ? 'Client existant' : 'Nouveau client (sera créé automatiquement)'}
              />
            )}
          />

          <TextField
            fullWidth
            label="Téléphone (optionnel)"
            value={customerPhone}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCustomerPhone(e.target.value)}
            margin="normal"
          />

          <TextField
            fullWidth
            label="Date d'échéance"
            type="date"
            value={dueDate}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDueDate(e.target.value)}
            margin="normal"
            slotProps={{ inputLabel: { shrink: true } }}
          />

          {/* ACOMPTE — facultatif */}
          <Box sx={{ mt: 2, p: 2, border: '1px dashed', borderColor: 'divider', borderRadius: 1 }}>
            <Typography variant="subtitle2" gutterBottom>
              💵 Acompte <Typography component="span" variant="caption" color="textSecondary">(facultatif)</Typography>
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' } }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Montant de l'acompte"
                value={deposit}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDeposit(e.target.value)}
                placeholder="Laisser vide = sans acompte"
                error={depositInvalid || depositTooHigh}
                helperText={
                  depositInvalid
                    ? 'Montant invalide'
                    : depositTooHigh
                      ? "L'acompte doit être inférieur au total"
                      : depositValue > 0
                        ? `Reste à payer: ${formatMoney(remainingAfterDeposit, cartCurrency)}`
                        : undefined
                }
                slotProps={{ htmlInput: { min: 0 } }}
              />
              <FormControl size="small" sx={{ minWidth: 160 }} disabled={!(depositValue > 0)}>
                <InputLabel>Mode</InputLabel>
                <Select value={depositMethod} label="Mode" onChange={(e) => setDepositMethod(e.target.value)}>
                  {PAYMENT_METHODS.map((m) => (
                    <MenuItem key={m.value} value={m.value}>
                      {m.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
          </Box>

          <TextField
            fullWidth
            label="Notes (optionnel)"
            value={notes}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNotes(e.target.value)}
            margin="normal"
            multiline
            rows={3}
          />

          <Button
            fullWidth
            variant="contained"
            color="success"
            onClick={saveDebt}
            disabled={savingDebt || debtCart.length === 0}
            sx={{ mt: 2 }}
          >
            {savingDebt ? <CircularProgress size={24} /> : "💾 Enregistrer l'emprunt"}
          </Button>
        </Paper>
      </Box>
    </Box>
  );

  // ============================================
  // ONGLET : PAIEMENT
  // ============================================
  const renderPaymentTab = () => {
    const unpaidDebts = debts.filter((d) => {
      const s = displayStatus(d);
      return s !== 'paid' && s !== 'cancelled' && matchesQuery(d);
    });

    return (
      <Box>
        {SearchDebtsField}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
          {unpaidDebts.length === 0 ? (
            <Box sx={{ width: '100%' }}>
              <Paper sx={{ p: 5, textAlign: 'center' }}>
                <CreditCardIcon sx={{ fontSize: 64, color: '#ccc' }} />
                <Typography variant="h6" color="textSecondary">
                  Aucune dette à payer
                </Typography>
              </Paper>
            </Box>
          ) : (
            unpaidDebts.map((debt) => {
              const st = STATUS_UI[displayStatus(debt)];
              return (
                <Box key={debt.id} sx={{ width: { xs: '100%', md: 'calc(50% - 16px)' } }}>
                  <Card>
                    <CardContent>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
                        <Typography variant="subtitle2" color="primary">
                          {debtNumber(debt)}
                        </Typography>
                        <Chip label={st.label} color={st.color} size="small" />
                      </Box>

                      <Typography variant="h6" gutterBottom>
                        👤 {debt.customer_name || 'Client'}
                      </Typography>

                      <Box sx={{ my: 2 }}>
                        <Typography variant="body2">
                          Total: <strong>{formatMoney(debt.initial_amount, debt.currency)}</strong>
                        </Typography>
                        <Typography variant="body2" color="textSecondary">
                          Payé (acompte inclus): {formatMoney(debt.paid_amount, debt.currency)}
                        </Typography>
                        <Typography variant="body2" color="error">
                          Reste: {formatMoney(debt.remaining_amount, debt.currency)}
                        </Typography>
                      </Box>

                      <Typography variant="caption" color="textSecondary">
                        Échéance: {format(debt.due_date, DATE_FMT)}
                      </Typography>

                      <Button
                        fullWidth
                        variant="contained"
                        color="primary"
                        onClick={() => openPaymentModal(debt)}
                        startIcon={<PaymentIcon />}
                        sx={{ mt: 2 }}
                      >
                        Payer
                      </Button>
                    </CardContent>
                  </Card>
                </Box>
              );
            })
          )}
        </Box>
      </Box>
    );
  };

  // ============================================
  // ONGLET : LISTE
  // ============================================
  const renderListTab = () => {
    const filteredDebts = debts.filter((d) => {
      if (!matchesQuery(d)) return false;
      if (filterStatus === 'all') return true;
      return displayStatus(d) === filterStatus;
    });

    return (
      <Box>
        {SearchDebtsField}
        <Box sx={{ mb: 2, display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          {FILTERS.map((f) => (
            <Chip
              key={f.value}
              label={f.label}
              onClick={() => setFilterStatus(f.value)}
              color={filterStatus === f.value ? 'primary' : 'default'}
              variant={filterStatus === f.value ? 'filled' : 'outlined'}
            />
          ))}
          <Tooltip title="Actualiser">
            <IconButton size="small" onClick={() => void loadDebts()}>
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>

        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>N° Dette</TableCell>
                <TableCell>Client</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Payé</TableCell>
                <TableCell align="right">Reste</TableCell>
                <TableCell>Statut</TableCell>
                <TableCell>Échéance</TableCell>
                <TableCell align="center">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredDebts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 5 }}>
                    <Typography color="textSecondary">
                      {debtsError ? debtsError : 'Aucune dette'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filteredDebts.map((debt) => {
                  const s = displayStatus(debt);
                  const st = STATUS_UI[s];
                  return (
                    <TableRow key={debt.id}>
                      <TableCell>{debtNumber(debt)}</TableCell>
                      <TableCell>{debt.customer_name || '—'}</TableCell>
                      <TableCell align="right">{formatMoney(debt.initial_amount, debt.currency)}</TableCell>
                      <TableCell align="right">{formatMoney(debt.paid_amount, debt.currency)}</TableCell>
                      <TableCell align="right" sx={{ color: debt.remaining_amount > 0 ? 'error.main' : 'success.main' }}>
                        {formatMoney(debt.remaining_amount, debt.currency)}
                      </TableCell>
                      <TableCell>
                        <Chip label={st.label} color={st.color} size="small" />
                      </TableCell>
                      <TableCell>{format(debt.due_date, DATE_FMT)}</TableCell>
                      <TableCell align="center">
                        {s === 'paid' ? (
                          <Tooltip title="Voir / imprimer la facture">
                            <span>
                              <IconButton
                                color="success"
                                onClick={() => void openInvoice(debt)}
                                disabled={invoiceLoadingId === debt.id}
                              >
                                {invoiceLoadingId === debt.id ? <CircularProgress size={20} /> : <ReceiptIcon />}
                              </IconButton>
                            </span>
                          </Tooltip>
                        ) : s !== 'cancelled' ? (
                          <Tooltip title="Payer">
                            <IconButton color="primary" onClick={() => openPaymentModal(debt)}>
                              <PaymentIcon />
                            </IconButton>
                          </Tooltip>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
    );
  };

  // ============================================
  // ONGLET : HISTORIQUE
  // ============================================
  const renderHistoryTab = () => (
    <Box>
      {historyWarning && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {historyWarning}
        </Alert>
      )}
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>N° Dette</TableCell>
              <TableCell>Client</TableCell>
              <TableCell align="right">Montant</TableCell>
              <TableCell>Méthode</TableCell>
              <TableCell>Date</TableCell>
              <TableCell>Note</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {historyLoading ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                  <CircularProgress size={28} />
                </TableCell>
              </TableRow>
            ) : history.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                  <HistoryIcon sx={{ fontSize: 48, color: '#ccc' }} />
                  <Typography color="textSecondary">Aucun historique de paiement</Typography>
                </TableCell>
              </TableRow>
            ) : (
              history.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.debt_number}</TableCell>
                  <TableCell>{p.customer_name}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold', color: 'success.main' }}>
                    {formatMoney(p.amount, p.currency)}
                  </TableCell>
                  <TableCell>{methodLabel(p.payment_method)}</TableCell>
                  <TableCell>{format(p.created_at, 'DD MMM YYYY HH:mm')}</TableCell>
                  <TableCell>{p.notes || (p.reference?.startsWith('ADV-') ? 'Acompte' : '')}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );

  // ============================================
  // MODAL DE PAIEMENT
  // ============================================
  const renderPaymentModal = () => (
    <Dialog open={paymentModalVisible} onClose={() => !processingPayment && setPaymentModalVisible(false)} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          Effectuer un paiement
          <IconButton onClick={() => setPaymentModalVisible(false)} disabled={processingPayment}>
            <CloseIcon />
          </IconButton>
        </Box>
      </DialogTitle>

      <DialogContent>
        {selectedDebt && (
          <Box>
            <Paper variant="outlined" sx={{ p: 2, mb: 2, bgcolor: '#f5f5f5' }}>
              <Typography variant="subtitle2" color="textSecondary">
                {debtNumber(selectedDebt)}
              </Typography>
              <Typography variant="h6" gutterBottom>
                {selectedDebt.customer_name}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Total: {formatMoney(selectedDebt.initial_amount, selectedDebt.currency)} · Déjà payé:{' '}
                {formatMoney(selectedDebt.paid_amount, selectedDebt.currency)}
              </Typography>
              <Typography variant="h5" color="error" sx={{ fontWeight: 'bold', mt: 1 }}>
                Montant restant: {formatMoney(selectedDebt.remaining_amount, selectedDebt.currency)}
              </Typography>
            </Paper>

            <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
              <TextField
                fullWidth
                label="Montant à payer"
                type="number"
                value={paymentAmount}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPaymentAmount(e.target.value)}
                margin="normal"
                placeholder="Ex: 5000"
                autoFocus
              />
              <Button
                sx={{ mt: 2.5, whiteSpace: 'nowrap' }}
                variant="outlined"
                onClick={() => setPaymentAmount(String(selectedDebt.remaining_amount))}
              >
                Tout solder
              </Button>
            </Box>

            <FormControl fullWidth margin="normal">
              <InputLabel>Mode de paiement</InputLabel>
              <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} label="Mode de paiement">
                {PAYMENT_METHODS.map((m) => (
                  <MenuItem key={m.value} value={m.value}>
                    {m.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              fullWidth
              label="Note (optionnel)"
              value={paymentNotes}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPaymentNotes(e.target.value)}
              margin="normal"
            />
          </Box>
        )}
      </DialogContent>

      <DialogActions>
        <Button onClick={() => setPaymentModalVisible(false)} disabled={processingPayment}>
          Annuler
        </Button>
        <Button onClick={processPayment} variant="contained" color="primary" disabled={processingPayment}>
          {processingPayment ? <CircularProgress size={24} /> : 'Confirmer le paiement'}
        </Button>
      </DialogActions>
    </Dialog>
  );

  // ============================================
  // RENDU PRINCIPAL
  // ============================================
  return (
    <Box sx={{ flexGrow: 1, bgcolor: '#f5f5f5', minHeight: '100vh' }}>
      <Paper square sx={{ bgcolor: '#2196F3', color: 'white', p: 2, borderRadius: 0 }}>
        <Typography variant="h5" sx={{ fontWeight: 'bold' }}>
          💰 Gestion des Dettes
        </Typography>
      </Paper>

      <Paper square sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Tabs value={activeTab} onChange={(_e, v: TabType) => setActiveTab(v)} variant="fullWidth">
          <Tab label="📝 Nouvel emprunt" value="new" />
          <Tab label="💸 Paiement" value="payment" />
          <Tab label="📋 Liste" value="list" />
          <Tab label="📜 Historique" value="history" />
        </Tabs>
      </Paper>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 400 }}>
          <CircularProgress />
          <Typography sx={{ ml: 2 }}>Chargement...</Typography>
        </Box>
      ) : (
        <Box sx={{ p: 3 }}>
          {debtsError && activeTab !== 'list' && (
            <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void loadDebts()}>Réessayer</Button>}>
              {debtsError}
            </Alert>
          )}
          {activeTab === 'new' && renderNewDebtTab()}
          {activeTab === 'payment' && renderPaymentTab()}
          {activeTab === 'list' && renderListTab()}
          {activeTab === 'history' && renderHistoryTab()}
        </Box>
      )}

      {renderPaymentModal()}

      {/* Facture affichée quand une dette est soldée (ou depuis la liste) */}
      {invoiceSale && (
        <FacturePrinter
          sale={invoiceSale}
          pharmacyId={invoiceSale.pharmacy_id || user?.pharmacy_id || undefined}
          onClose={() => setInvoiceSale(null)}
        />
      )}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert onClose={() => setSnackbar((s) => ({ ...s, open: false }))} severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
