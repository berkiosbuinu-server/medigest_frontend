// modules/vendor/VendorPos.tsx
import { useEffect, useMemo, useRef, useState, useCallback, memo } from 'react';
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CheckCircle,
  Loader2,
  X,
  Package,
  Percent,
  Banknote,
  Phone,
  Users,
  WifiOff,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Clock,
  AlertTriangle,
  PackageX,
  Wallet,
  LogOut
} from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { Link } from 'react-router-dom';
import { cashRegisterService } from '@/services/cashRegisterService';
import { useOnline } from '@/hooks/useOnline';
import { posService, CartItem, Product, PaymentMethod, CurrencyConfig } from '@/services/posService';
import { useToast } from '@/hooks/useToast';
import { Toaster } from '@/components/ui/Toaster';
import FacturePrinter from '../sales/views/FacturePrinter';
import { useAuthStore } from '@/store/useAuthStore';
import api from '@/api/client';
import { useSaleStore } from '@/store/saleStore';
import { cdfPerUsd, normalizeCurrencies } from '@/lib/currency';

// ============================================
// TYPES
// ============================================

type ProductStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'expiring_soon' | 'expired';

// ============================================
// UTILITAIRES
// ============================================

const getProductStatus = (
  product: Product,
  lowStockThreshold: number = 10,
  expiryWarningDays: number = 30
): ProductStatus => {
  const quantity = product.quantity || 0;
  const expiryDate = product.expiry_date;

  if (expiryDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const expiry = new Date(expiryDate);
    expiry.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return 'expired';
    if (diffDays <= expiryWarningDays) return 'expiring_soon';
  }

  if (quantity <= 0) return 'out_of_stock';
  if (quantity <= lowStockThreshold) return 'low_stock';
  return 'in_stock';
};

// ============================================
// COMPOSANTS UI
// ============================================

const ProductStatusBadge = memo(({ status, stock }: { status: ProductStatus; stock: number }) => {
  const getStatusConfig = () => {
    switch (status) {
      case 'out_of_stock':
        return { icon: PackageX, text: 'Rupture', className: 'bg-red-100 text-red-700' };
      case 'low_stock':
        return { icon: AlertTriangle, text: `Stock bas (${stock})`, className: 'bg-amber-100 text-amber-700' };
      case 'expired':
        return { icon: PackageX, text: 'Expiré', className: 'bg-red-100 text-red-700' };
      case 'expiring_soon':
        return { icon: Clock, text: 'Expire bientôt', className: 'bg-orange-100 text-orange-700' };
      default:
        return { icon: CheckCircle, text: 'En stock', className: 'bg-green-100 text-green-700' };
    }
  };

  const configStatus = getStatusConfig();
  const Icon = configStatus.icon;

  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${configStatus.className}`}>
      <Icon size={10} />
      {configStatus.text}
    </span>
  );
});

ProductStatusBadge.displayName = 'ProductStatusBadge';

// ============================================
// COMPOSANT DE RECHERCHE AUTOCOMPLETE
// ============================================

const SearchAutocomplete = memo(({
  searchValue,
  products,
  onSelectSuggestion,
  inputRef,
  currencyMode,
  currencies,
  exchangeRate,
  lowStockThreshold,
  expiryWarningDays
}: {
  searchValue: string;
  products: Product[];
  onSelectSuggestion: (product: Product) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  currencyMode: 'cdf_only' | 'usd_only' | 'both';
  currencies: CurrencyConfig[];
  exchangeRate: number;
  lowStockThreshold: number;
  expiryWarningDays: number;
}) => {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const isSelectingRef = useRef(false);
  const searchAbortRef = useRef<number | null>(null);

  const filteredSuggestions = useMemo(() => {
    if (!searchValue.trim()) return [];

    const term = searchValue.toLowerCase().trim();

    const matched = products.filter(p =>
      p.name.toLowerCase().includes(term) ||
      p.code?.toLowerCase().includes(term) ||
      p.barcode?.toLowerCase().includes(term)
    );

    const sorted = [...matched].sort((a, b) => {
      const aStartsWith = a.name.toLowerCase().startsWith(term);
      const bStartsWith = b.name.toLowerCase().startsWith(term);

      if (aStartsWith && !bStartsWith) return -1;
      if (!aStartsWith && bStartsWith) return 1;

      return a.name.localeCompare(b.name, 'fr');
    });

    return sorted.slice(0, 15);
  }, [products, searchValue]);

  useEffect(() => {
    if (searchAbortRef.current) clearTimeout(searchAbortRef.current);

    searchAbortRef.current = window.setTimeout(() => {
      setShowSuggestions(filteredSuggestions.length > 0);
      setSelectedIndex(-1);
    }, 100);

    return () => {
      if (searchAbortRef.current) clearTimeout(searchAbortRef.current);
    };
  }, [filteredSuggestions]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(event.target as Node)) {
        if (!isSelectingRef.current) setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (!showSuggestions || filteredSuggestions.length === 0) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex(prev => (prev + 1) % filteredSuggestions.length);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex(prev => (prev - 1 + filteredSuggestions.length) % filteredSuggestions.length);
        break;
      case 'Enter':
        e.preventDefault();
        if (selectedIndex >= 0 && filteredSuggestions[selectedIndex]) {
          isSelectingRef.current = true;
          onSelectSuggestion(filteredSuggestions[selectedIndex]);
          setShowSuggestions(false);
          setSelectedIndex(-1);
          setTimeout(() => { isSelectingRef.current = false; }, 200);
        }
        break;
      case 'Escape':
        setShowSuggestions(false);
        setSelectedIndex(-1);
        break;
    }
  }, [showSuggestions, filteredSuggestions, selectedIndex, onSelectSuggestion]);

  useEffect(() => {
    const inputElement = inputRef.current;
    if (!inputElement) return;
    inputElement.addEventListener('keydown', handleKeyDown);
    return () => inputElement.removeEventListener('keydown', handleKeyDown);
  }, [inputRef, handleKeyDown]);

  const getPriceDisplay = (price: number) => {
    const priceInUSD = price / exchangeRate;

    if (currencyMode === 'cdf_only') {
      const cdfCurrency = currencies.find(c => c.code === 'CDF');
      return `${cdfCurrency?.symbol || 'FC'} ${price.toFixed(2)}`;
    }
    if (currencyMode === 'usd_only') {
      const usdCurrency = currencies.find(c => c.code === 'USD');
      return `${usdCurrency?.symbol || '$'} ${priceInUSD.toFixed(2)}`;
    }
    const cdfCurrency = currencies.find(c => c.code === 'CDF');
    const usdCurrency = currencies.find(c => c.code === 'USD');
    return `${cdfCurrency?.symbol || 'FC'} ${price.toFixed(2)} / ${usdCurrency?.symbol || '$'} ${priceInUSD.toFixed(2)}`;
  };

  if (!showSuggestions) return null;

  return (
    <div ref={suggestionsRef} className="absolute left-0 right-0 top-full z-50 mt-1">
      <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800">
        {filteredSuggestions.map((product, index) => {
          const status = getProductStatus(product, lowStockThreshold, expiryWarningDays);
          const isAvailable = status !== 'out_of_stock' && status !== 'expired';
          return (
            <button
              key={product.id}
              onClick={() => {
                if (!isAvailable) return;
                isSelectingRef.current = true;
                onSelectSuggestion(product);
                setShowSuggestions(false);
                setSelectedIndex(-1);
                setTimeout(() => { isSelectingRef.current = false; }, 200);
              }}
              onMouseEnter={() => setSelectedIndex(index)}
              disabled={!isAvailable}
              className={`w-full px-4 py-3 text-left transition-colors ${index === selectedIndex
                  ? 'bg-blue-50 dark:bg-blue-900/50'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-700'
                } ${index !== filteredSuggestions.length - 1 ? 'border-b border-slate-100 dark:border-slate-700' : ''
                } ${!isAvailable ? 'opacity-60 cursor-not-allowed' : ''
                }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {product.name}
                    </p>
                    <ProductStatusBadge status={status} stock={product.quantity} />
                  </div>
                  <p className="text-xs text-slate-400">
                    Code: {product.code} {product.barcode && `· Barre: ${product.barcode}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-blue-600">{getPriceDisplay(product.selling_price)}</p>
                  <p className="text-xs text-slate-400">Stock: {product.quantity}</p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
});

SearchAutocomplete.displayName = 'SearchAutocomplete';

// ============================================
// MODAL PANIER
// ============================================

const CartModal = memo(({
  isOpen,
  onClose,
  cart,
  onUpdateQuantity,
  onRemove,
  onValidate,
  onUpdateDiscount,
  globalDiscount,
  setGlobalDiscount,
  paymentMethod,
  setPaymentMethod,
  isProcessing,
  currencyMode,
  currencies,
  exchangeRate,
  totalCDF,
  totalUSD,
  subtotalCDF,
  subtotalUSD,
  discountAmountCDF,
  discountAmountUSD,
  totalItems
}: {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  onUpdateQuantity: (index: number, delta: number) => void;
  onRemove: (index: number) => void;
  onValidate: () => void;
  onUpdateDiscount: (index: number, discountPercent: number) => void;
  globalDiscount: number;
  setGlobalDiscount: (value: number) => void;
  paymentMethod: PaymentMethod;
  setPaymentMethod: (method: PaymentMethod) => void;
  isProcessing: boolean;
  currencyMode: 'cdf_only' | 'usd_only' | 'both';
  currencies: CurrencyConfig[];
  exchangeRate: number;
  totalCDF: number;
  totalUSD: number;
  subtotalCDF: number;
  subtotalUSD: number;
  discountAmountCDF: number;
  discountAmountUSD: number;
  totalItems: number;
}) => {
  const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    cash: 'Espèces',
    mobile_money: 'Mobile Money',
    account: 'Compte',
  };

  const getCurrency = (code: string) => currencies.find(c => c.code === code);
  const cdfCurrency = getCurrency('CDF');
  const usdCurrency = getCurrency('USD');

  const formatPrice = (priceCDF: number, priceUSD: number) => {
    if (currencyMode === 'cdf_only') return `${cdfCurrency?.symbol || 'FC'} ${priceCDF.toFixed(2)}`;
    if (currencyMode === 'usd_only') return `${usdCurrency?.symbol || '$'} ${priceUSD.toFixed(2)}`;
    return `${cdfCurrency?.symbol || 'FC'} ${priceCDF.toFixed(2)} / ${usdCurrency?.symbol || '$'} ${priceUSD.toFixed(2)}`;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-lg rounded-t-3xl bg-white shadow-2xl dark:bg-slate-800 sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <ShoppingCart size={20} className="text-blue-600" />
            <h3 className="text-lg font-black text-slate-800 dark:text-slate-200">
              Panier
              <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-600 dark:bg-blue-900 dark:text-blue-400">
                {totalItems}
              </span>
            </h3>
          </div>
          <button onClick={onClose} className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700">
            <X size={20} />
          </button>
        </div>

        <div className="max-h-[50vh] overflow-y-auto p-4">
          {cart.length === 0 ? (
            <div className="py-8 text-center text-sm italic text-slate-400">Panier vide</div>
          ) : (
            <div className="space-y-3">
              {cart.map((item, index) => {
                const unitPriceInCDF = item.unitPrice || 0;
                const subtotalCDFItem = unitPriceInCDF * (item.quantity || 0);
                const discountPercent = item.discount_percent || 0;
                const discountAmountCDFItem = subtotalCDFItem * (discountPercent / 100);
                const totalCDFItem = subtotalCDFItem - discountAmountCDFItem;
                const totalUSDItem = totalCDFItem / exchangeRate;
                const unitPriceUSD = unitPriceInCDF / exchangeRate;

                return (
                  <div key={item.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-700/50">
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">{item.name}</p>
                        <p className="text-xs text-slate-400">
                          {formatPrice(unitPriceInCDF, unitPriceUSD)}/u · Stock: {item.stock}
                        </p>
                        {discountPercent > 0 && (
                          <p className="text-xs text-green-600">
                            Remise: {discountPercent}% (-{formatPrice(discountAmountCDFItem, discountAmountCDFItem / exchangeRate)})
                          </p>
                        )}
                      </div>
                      <button onClick={() => onRemove(index)} className="text-red-400 transition-colors hover:text-red-600">
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => onUpdateQuantity(index, -1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white transition-colors hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
                        >
                          <Minus size={12} />
                        </button>
                        <span className="min-w-5 text-center text-sm font-bold">{item.quantity}</span>
                        <button
                          onClick={() => onUpdateQuantity(index, 1)}
                          disabled={item.quantity >= (item.stock || 0)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            const newDiscount = prompt('Remise en % (0-100):', String(discountPercent));
                            if (newDiscount !== null) {
                              const val = parseFloat(newDiscount);
                              if (!isNaN(val) && val >= 0 && val <= 100) onUpdateDiscount(index, val);
                            }
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white transition-colors hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
                        >
                          <Percent size={12} />
                        </button>
                        <p className="text-sm font-black text-blue-600">
                          {formatPrice(totalCDFItem, totalUSDItem)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-700/50">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
              <span>Sous-total</span>
              <span>{formatPrice(subtotalCDF, subtotalUSD)}</span>
            </div>

            {cart.length > 0 && (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Percent size={16} className="text-green-600" />
                  <span className="text-sm text-slate-600 dark:text-slate-400">Remise globale</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={globalDiscount}
                    onChange={(e) => setGlobalDiscount(parseFloat(e.target.value) || 0)}
                    className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm dark:border-slate-600 dark:bg-slate-700"
                  />
                  <span className="text-sm">%</span>
                </div>
              </div>
            )}

            {globalDiscount > 0 && (
              <div className="flex items-center justify-between text-sm text-green-600">
                <span>Remise</span>
                <span>-{formatPrice(discountAmountCDF, discountAmountUSD)}</span>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-lg font-black text-slate-800 dark:border-slate-600 dark:text-slate-200">
              <span>Total</span>
              <span className="text-xl text-blue-600">{formatPrice(totalCDF, totalUSD)}</span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              {(['cash', 'mobile_money', 'account'] as PaymentMethod[]).map((method) => (
                <button
                  key={method}
                  onClick={() => setPaymentMethod(method)}
                  className={`rounded-xl p-2 transition-all ${paymentMethod === method
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-500 hover:border-blue-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-400'
                    }`}
                >
                  <div className="flex flex-col items-center gap-1">
                    {method === 'cash' && <Banknote size={16} />}
                    {method === 'mobile_money' && <Phone size={16} />}
                    {method === 'account' && <Users size={16} />}
                    <span className="text-[10px] font-bold">{PAYMENT_METHOD_LABELS[method]}</span>
                  </div>
                </button>
              ))}
            </div>

            <button
              onClick={onValidate}
              disabled={cart.length === 0 || isProcessing}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 font-bold text-white transition-colors hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-600"
            >
              {isProcessing ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle size={18} />}
              {isProcessing ? 'Traitement...' : 'Valider la vente'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

CartModal.displayName = 'CartModal';

// ============================================
// COMPOSANT PRINCIPAL VendorPos
// ============================================

const VendorPos = observer(() => {
  const isOnline = useOnline();
  const { toast } = useToast();
  const { user, logout } = useAuthStore();

  const handleLogout = useCallback(() => {
    if (window.confirm('Voulez-vous vraiment vous déconnecter ?')) {
      logout();
    }
  }, [logout]);

  // Mode caisse : lien vers /cash-register (caissier → encaisser ; vendeur → suivre ses ventes)
  const [cashMode, setCashMode] = useState<{ enabled: boolean; isCashier: boolean }>({
    enabled: false,
    isCashier: false,
  });
  useEffect(() => {
    let cancelled = false;
    cashRegisterService
      .getSettings()
      .then((s) => {
        if (!cancelled) setCashMode({ enabled: s.is_enabled, isCashier: s.current_user_is_cashier });
      })
      .catch(() => {
        /* non bloquant : sans mode caisse, l'écran de vente reste inchangé */
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  const { fetchSales, addSaleFromApi } = useSaleStore();

  // États
  const [loading, setLoading] = useState(true);
  const [showCartModal, setShowCartModal] = useState(false);
  const [showProductsModal, setShowProductsModal] = useState(false);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [isProcessingSale, setIsProcessingSale] = useState(false);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [expiryWarningDays, setExpiryWarningDays] = useState(30);
  const [productsPage, setProductsPage] = useState(1);
  const [productsSearch, setProductsSearch] = useState('');
  const [currentSaleForInvoice, setCurrentSaleForInvoice] = useState<any>(null);
  const [showInvoice, setShowInvoice] = useState(false);
  const [customerName, setCustomerName] = useState('Passager');

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Services
  const products = posService.products;
  const cart = posService.cart;
  const paymentMethod = posService.paymentMethod;
  const cashierInfo = posService.cashierInfo;
  const config = posService.config;
  const isProcessing = posService.isProcessing;

  // ============================================
  // CALCULS
  // ============================================

  const currencyMode = useMemo(() => {
    const currencies = config.currencies;
    if (currencies.length === 0) return 'both';
    const activeCurrencies = currencies.filter(c => c.isActive);
    const hasCDF = activeCurrencies.some(c => c.code === 'CDF');
    const hasUSD = activeCurrencies.some(c => c.code === 'USD');
    if (hasCDF && !hasUSD) return 'cdf_only';
    if (hasUSD && !hasCDF) return 'usd_only';
    return 'both';
  }, [config.currencies]);

  // Taux des paramètres : nombre de FC pour 1 USD (indépendant de la devise principale choisie)
  const usdRate = useMemo(() => cdfPerUsd(normalizeCurrencies(config.currencies as any)), [config.currencies]);

  const subtotalCDF = useMemo(() => {
    return cart.reduce((acc, item) => {
      const itemPrice = (item.unitPrice || 0) * (item.quantity || 0);
      const itemDiscount = itemPrice * ((item.discount_percent || 0) / 100);
      return acc + (itemPrice - itemDiscount);
    }, 0);
  }, [cart]);

  const totalCDF = useMemo(() => subtotalCDF * (1 - (globalDiscount / 100)), [subtotalCDF, globalDiscount]);
  const totalUSD = useMemo(() => (usdRate > 0 ? totalCDF / usdRate : 0), [totalCDF, usdRate]);
  const subtotalUSD = useMemo(() => (usdRate > 0 ? subtotalCDF / usdRate : 0), [subtotalCDF, usdRate]);
  const discountAmountCDF = useMemo(() => subtotalCDF * (globalDiscount / 100), [subtotalCDF, globalDiscount]);
  const discountAmountUSD = useMemo(() => (usdRate > 0 ? discountAmountCDF / usdRate : 0), [discountAmountCDF, usdRate]);
  const totalItems = useMemo(() => cart.reduce((acc, item) => acc + (item.quantity || 0), 0), [cart]);

  const filteredProductsForModal = useMemo(() => {
    let filtered = [...products];
    if (productsSearch.trim()) {
      const term = productsSearch.toLowerCase().trim();
      filtered = filtered.filter(p =>
        p.name.toLowerCase().includes(term) ||
        p.code?.toLowerCase().includes(term) ||
        p.barcode?.toLowerCase().includes(term)
      );
    }
    return filtered.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [products, productsSearch]);

  const ITEMS_PER_PAGE = 20;
  const totalPages = Math.ceil(filteredProductsForModal.length / ITEMS_PER_PAGE);
  const paginatedProducts = filteredProductsForModal.slice(
    (productsPage - 1) * ITEMS_PER_PAGE,
    productsPage * ITEMS_PER_PAGE
  );

  // ============================================
  // EFFETS
  // ============================================

  useEffect(() => {
    console.log('=== VendorPos - Informations utilisateur ===');
    console.log('User from auth:', user);
    console.log('CashierInfo:', cashierInfo);
  }, [user, cashierInfo]);

  useEffect(() => {
    const loadThresholds = async () => {
      try {
        const pharmacyId = cashierInfo.pharmacy_id;
        if (pharmacyId) {
          const pharmacyConfig = await import('@/services/inventoryService').then(m => m.inventoryService.getPharmacyConfig(pharmacyId));
          setLowStockThreshold(pharmacyConfig.lowStockThreshold || 10);
          setExpiryWarningDays(pharmacyConfig.expiryWarningDays || 30);
        }
      } catch (error) {
        console.warn('Erreur chargement seuils:', error);
      }
    };
    loadThresholds();
  }, [cashierInfo.pharmacy_id]);


  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        if (!cashierInfo.pharmacy_id && user?.pharmacy_id) {
          posService.setCashierInfo({ pharmacy_id: user.pharmacy_id });
        }
        
        // 1. Charger les données de base (utilisateur, produits)
        await posService.loadUserInfo();
        await posService.loadProducts();
        
        // 2. Extraire les catégories depuis les produits (ne dépend pas de l'API)
        // La méthode loadCategories a été modifiée pour extraire depuis this.products
        await posService.loadCategories();
        
        // 3. Charger les stats (non bloquant)
        try {
          await posService.loadDailyStats();
        } catch (statsError) {
          console.warn('Erreur chargement stats (non bloquante):', statsError);
        }
        
        // 4. Charger la configuration de la pharmacie
        if (cashierInfo.pharmacy_id || user?.pharmacy_id) {
          const pharmacyId = cashierInfo.pharmacy_id || user?.pharmacy_id;
          try {
            await posService.loadConfig(pharmacyId as string);
          } catch (configError) {
            console.warn('Erreur chargement config (non bloquante):', configError);
          }
        }
        
        localStorage.setItem('pharmacy_config', JSON.stringify(posService.config));
        
        console.log('✅ Données chargées depuis le serveur');
        
      } catch (error) {
        console.error('❌ Erreur chargement données POS:', error);
        toast({ 
          title: "Erreur", 
          description: "Impossible de charger les données", 
          variant: "destructive" 
        });
      } finally {
        setLoading(false);
      }
    };
    
    loadData();
  }, [toast, user, cashierInfo.pharmacy_id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape' && showCartModal) setShowCartModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCartModal]);

  // ============================================
  // GESTIONNAIRES
  // ============================================

  const handleSelectSuggestion = useCallback((product: Product) => {
    if (product.quantity <= 0) {
      toast({ title: "Rupture de stock", description: `${product.name} n'est plus disponible`, variant: "destructive" });
      return;
    }
    posService.addToCart(product);
    posService.setSearch('');
    searchInputRef.current?.focus();
    toast({ title: "Ajouté au panier", description: `${product.name} a été ajouté`, variant: "success" });
  }, [toast]);

  const handleUpdateQuantity = useCallback((index: number, delta: number) => posService.updateQuantity(index, delta), []);
  
  const handleUpdateDiscount = useCallback((index: number, discountPercent: number) => {
    const newCart = [...cart];
    if (newCart[index]) {
      newCart[index] = { ...newCart[index], discount_percent: discountPercent };
      posService.setCart(newCart);
    }
  }, [cart]);
  
  const handleRemoveFromCart = useCallback((index: number) => posService.removeFromCart(index), []);
  
  const handleAddProductFromModal = useCallback((product: Product) => {
    if (product.quantity <= 0) {
      toast({ title: "Rupture de stock", description: `${product.name} n'est plus disponible`, variant: "destructive" });
      return;
    }
    posService.addToCart(product);
    toast({ title: "Ajouté au panier", description: `${product.name} a été ajouté`, variant: "success" });
  }, [toast]);

  const handleCloseInvoice = useCallback(() => {
    setShowInvoice(false);
    setCurrentSaleForInvoice(null);
  }, []);

  // ============================================
  // VALIDATION DE VENTE
  // ============================================

  const handleValidateSale = useCallback(async () => {
    if (cart.length === 0) {
      toast({ title: "Panier vide", description: "Ajoutez des produits avant de valider", variant: "destructive" });
      return;
    }

    if (isProcessing || isProcessingSale) {
      toast({ title: "Vente en cours", description: "Une vente est déjà en cours de validation", variant: "warning" });
      return;
    }

    if (!isOnline) {
      toast({ title: "Pas de connexion", description: "Vous devez être connecté à internet pour effectuer une vente", variant: "destructive" });
      return;
    }

    const pharmacyId = cashierInfo.pharmacy_id || user?.pharmacy_id;
    if (!pharmacyId) {
      toast({ title: "Erreur", description: "Pharmacie non identifiée", variant: "destructive" });
      return;
    }

    setIsProcessingSale(true);
    setShowCartModal(false);

    try {
      // Construction des items
      const saleItems = cart.map(item => ({
        product_id: item.id,
        quantity: item.quantity,
        discount_percent: item.discount_percent || 0,
      }));

      // Construction des données de vente
      const saleData = {
        items: saleItems,
        payment_method: paymentMethod,
        customer_name: customerName,
        pharmacy_id: pharmacyId,
        global_discount: globalDiscount > 0 ? globalDiscount : undefined,
      };

      console.log('📤 Envoi de la vente au serveur:', JSON.stringify(saleData, null, 2));

      const response = await api.post('/sales', saleData);
      console.log('✅ Vente enregistrée sur le serveur:', response.data);

      // Extraire les données de la réponse
      const saleResponse = response.data?.sale || response.data;
      const receiptNumber = saleResponse?.receipt_number ||
        response.data?.receipt_number ||
        `VENTE-${Date.now()}`;

      // 🔧 AJOUT CRUCIAL : Ajouter la vente au store avec tous ses détails
      if (saleResponse && saleResponse.id) {
        console.log('Items dans la réponse:', saleResponse.items);
        addSaleFromApi(saleResponse);
      }

      // Recharger les produits pour mettre à jour les stocks
      await posService.loadProducts();

      // Recharger l'historique des ventes
      await fetchSales();

      const saleForInvoice = {
        id: saleResponse?.id || `sale_${Date.now()}`,
        receiptNumber: receiptNumber,
        items: cart.map(item => ({
          id: item.id,
          name: item.name,
          price: item.unitPrice,
          quantity: item.quantity,
          code: item.code,
          discount_percent: item.discount_percent || 0,
          discount_amount: ((item.unitPrice * item.quantity) * ((item.discount_percent || 0) / 100))
        })),
        subtotal: subtotalCDF,
        total: totalCDF,
        discount_percent: globalDiscount,
        discount_amount: discountAmountCDF,
        paymentMethod: paymentMethod,
        timestamp: Date.now(),
        cashierName: cashierInfo.name,
        cashierId: cashierInfo.id,
        posName: cashierInfo.posName,
        branchId: pharmacyId,
        sessionNumber: cashierInfo.sessionNumber,
        customerName: customerName,
      };

      setCurrentSaleForInvoice(saleForInvoice);
      posService.setCart([]);
      setGlobalDiscount(0);

      toast({ title: "Succès", description: `Vente enregistrée avec succès. Réf: ${receiptNumber}`, variant: "success" });
      setShowInvoice(true);

    } catch (error: any) {
      console.error('❌ Erreur lors de la validation de la vente:', error);

      if (error.response) {
        console.error('📡 Réponse serveur:', {
          status: error.response.status,
          statusText: error.response.statusText,
          data: error.response.data,
        });
      }

      let errorMessage = "La validation de la vente a échoué";
      if (error.response?.data?.detail) {
        const detail = error.response.data.detail;
        if (typeof detail === 'string') {
          errorMessage = detail;
        } else if (typeof detail === 'object' && detail.message) {
          errorMessage = detail.message;
        } else if (typeof detail === 'object' && detail.unavailable_items) {
          const unavailable = detail.unavailable_items;
          errorMessage = `Stock insuffisant: ${unavailable.map((u: any) => `${u.product_name} (dispo: ${u.available})`).join(', ')}`;
        } else {
          errorMessage = JSON.stringify(detail);
        }
      } else if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.response?.data?.error) {
        errorMessage = error.response.data.error;
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({ title: "Erreur", description: errorMessage, variant: "destructive" });
      setCurrentSaleForInvoice(null);
    } finally {
      setIsProcessingSale(false);
    }
  }, [cart, isProcessing, isProcessingSale, globalDiscount, toast, posService, subtotalCDF, totalCDF, paymentMethod, cashierInfo, discountAmountCDF, discountAmountUSD, customerName, isOnline, user, addSaleFromApi, fetchSales]);

  // ============================================
  // RENDU
  // ============================================

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="text-center">
          <Loader2 className="mx-auto mb-4 animate-spin text-blue-600" size={40} />
          <p className="text-slate-600 dark:text-slate-400">Chargement de la caisse vendeur...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <Toaster />

      {!isOnline && (
        <div className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-amber-500 py-2 text-sm font-medium text-white">
          <WifiOff size={16} />
          Mode hors-ligne - Connexion requise pour les ventes
        </div>
      )}

      <header className="border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-600 px-3 py-1.5 text-lg font-black text-white">
              {config.pharmacyInfo?.name?.charAt(0) || 'P'}
            </div>
            <div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {config.pharmacyInfo?.name || 'Pharmacie'}
              </p>
              <p className="text-xs text-slate-400">
                {new Date().toLocaleString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 dark:bg-slate-700">
              <div className="h-6 w-6 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 dark:bg-blue-900 dark:text-blue-400">
                <span className="text-xs font-bold">{cashierInfo?.name?.charAt(0) || 'V'}</span>
              </div>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{cashierInfo?.name || 'Vendeur'}</span>
            </div>
            {(cashMode.enabled || cashMode.isCashier) && (
              <Link
                to="/cash-register"
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700"
              >
                <Wallet size={14} />
                {cashMode.isCashier ? 'Caisse' : 'Mes ventes en caisse'}
              </Link>
            )}
            {!isOnline && <WifiOff size={16} className="text-amber-500" />}
            <button
              type="button"
              onClick={handleLogout}
              title="Se déconnecter"
              className="flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-100 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      <main className="p-4">
        <div className="relative mb-4">
          <Search className="absolute left-4 top-3.5 text-slate-400" size={20} />
          <input
            ref={searchInputRef}
            type="text"
            className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-lg outline-none transition-shadow focus:ring-2 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
            placeholder="Rechercher un produit (nom, code, code-barres)..."
            value={posService.search}
            onChange={(e) => posService.setSearch(e.target.value)}
            autoFocus
          />
          <SearchAutocomplete
            searchValue={posService.search}
            products={products}
            onSelectSuggestion={handleSelectSuggestion}
            inputRef={searchInputRef}
            currencyMode={currencyMode}
            currencies={config.currencies}
            exchangeRate={usdRate}
            lowStockThreshold={lowStockThreshold}
            expiryWarningDays={expiryWarningDays}
          />
        </div>

        <div className="mb-4 flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-xs dark:bg-amber-900/20">
          <div className="flex items-center gap-2">
            <DollarSign size={14} className="text-amber-600" />
            <span className="text-amber-700 dark:text-amber-400">
              {currencyMode === 'cdf_only' && 'Vente en FC'}
              {currencyMode === 'usd_only' && 'Vente en USD'}
              {currencyMode === 'both' && 'Vente en FC / USD'}
            </span>
          </div>
          {cart.length > 0 && <div className="text-amber-700 dark:text-amber-400">{totalItems} article{totalItems > 1 ? 's' : ''}</div>}
        </div>

        <div className="mb-4 flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          <span>⌘/Ctrl + K pour rechercher</span>
          <div className="flex-1" />
          <span>Client:</span>
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value || 'Passager')}
            className="rounded-lg border border-slate-200 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-700"
            placeholder="Nom client"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => setShowProductsModal(true)}
            className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-4 font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"
          >
            <Package size={20} />
            Voir produits ({products.length})
          </button>

          <button
            onClick={() => setShowCartModal(true)}
            className="relative flex items-center justify-center gap-2 rounded-2xl bg-blue-600 py-4 font-semibold text-white transition-colors hover:bg-blue-700"
          >
            <ShoppingCart size={20} />
            Panier
            {totalItems > 0 && (
              <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-xs font-bold text-white">
                {totalItems}
              </span>
            )}
          </button>
        </div>

        {cart.length > 0 && (
          <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm dark:bg-slate-800">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Total</p>
                <p className="text-xl font-black text-blue-600">
                  {currencyMode === 'cdf_only'
                    ? `${config.currencies.find(c => c.code === 'CDF')?.symbol || 'FC'} ${totalCDF.toFixed(2)}`
                    : currencyMode === 'usd_only'
                      ? `${config.currencies.find(c => c.code === 'USD')?.symbol || '$'} ${totalUSD.toFixed(2)}`
                      : `${config.currencies.find(c => c.code === 'CDF')?.symbol || 'FC'} ${totalCDF.toFixed(2)}`
                  }
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400">Articles</p>
                <p className="text-xl font-black text-slate-800 dark:text-slate-200">{totalItems}</p>
              </div>
            </div>
            <button onClick={() => setShowCartModal(true)} className="mt-3 w-full rounded-xl bg-blue-600 py-2 text-sm font-semibold text-white">
              Voir le panier et valider
            </button>
          </div>
        )}
      </main>

      <CartModal
        isOpen={showCartModal}
        onClose={() => setShowCartModal(false)}
        cart={cart}
        onUpdateQuantity={handleUpdateQuantity}
        onRemove={handleRemoveFromCart}
        onValidate={handleValidateSale}
        onUpdateDiscount={handleUpdateDiscount}
        globalDiscount={globalDiscount}
        setGlobalDiscount={setGlobalDiscount}
        paymentMethod={paymentMethod}
        setPaymentMethod={(method) => posService.setPaymentMethod(method)}
        isProcessing={isProcessing || isProcessingSale}
        currencyMode={currencyMode}
        currencies={config.currencies}
        exchangeRate={usdRate}
        totalCDF={totalCDF}
        totalUSD={totalUSD}
        subtotalCDF={subtotalCDF}
        subtotalUSD={subtotalUSD}
        discountAmountCDF={discountAmountCDF}
        discountAmountUSD={discountAmountUSD}
        totalItems={totalItems}
      />

      {/* Modal produits */}
      {showProductsModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white shadow-2xl dark:bg-slate-800 sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-slate-700">
              <h3 className="flex items-center gap-2 text-lg font-black text-slate-800 dark:text-slate-200">
                <Package size={20} />
                Tous les produits ({filteredProductsForModal.length})
              </h3>
              <button
                onClick={() => {
                  setShowProductsModal(false);
                  setProductsSearch('');
                  setProductsPage(1);
                }}
                className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
                <input
                  type="text"
                  placeholder="Filtrer les produits..."
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700"
                  value={productsSearch}
                  onChange={(e) => {
                    setProductsSearch(e.target.value);
                    setProductsPage(1);
                  }}
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 pt-0">
              <div className="grid gap-2">
                {paginatedProducts.map((product) => {
                  const isAvailable = (product.quantity || 0) > 0;
                  const status = getProductStatus(product, lowStockThreshold, expiryWarningDays);
                  return (
                    <div key={product.id} className={`flex items-center justify-between rounded-xl border border-slate-100 p-3 dark:border-slate-700 ${!isAvailable ? 'opacity-60' : ''}`}>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{product.name}</p>
                          <ProductStatusBadge status={status} stock={product.quantity} />
                        </div>
                        <p className="text-xs text-slate-400">Code: {product.code}</p>
                        <p className="text-xs text-slate-400">Stock: {product.quantity || 0}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-blue-600">
                          {currencyMode === 'cdf_only'
                            ? `${config.currencies.find(c => c.code === 'CDF')?.symbol || 'FC'} ${(product.selling_price || 0).toFixed(2)}`
                            : currencyMode === 'usd_only'
                              ? `${config.currencies.find(c => c.code === 'USD')?.symbol || '$'} ${((product.selling_price || 0) / usdRate).toFixed(2)}`
                              : `${config.currencies.find(c => c.code === 'CDF')?.symbol || 'FC'} ${(product.selling_price || 0).toFixed(2)}`
                          }
                        </p>
                        <button
                          onClick={() => {
                            handleAddProductFromModal(product);
                            if (isAvailable) {
                              setShowProductsModal(false);
                              setProductsSearch('');
                              setProductsPage(1);
                            }
                          }}
                          disabled={!isAvailable}
                          className={`mt-1 rounded-lg px-3 py-1 text-xs font-semibold ${isAvailable ? 'bg-blue-600 text-white hover:bg-blue-700' : 'cursor-not-allowed bg-slate-200 text-slate-400'
                            }`}
                        >
                          Ajouter
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {paginatedProducts.length === 0 && <div className="py-8 text-center text-slate-400">Aucun produit trouvé</div>}

              {totalPages > 1 && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button onClick={() => setProductsPage(p => Math.max(1, p - 1))} disabled={productsPage === 1} className="rounded-lg border border-slate-200 p-1 disabled:opacity-50">
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-sm">Page {productsPage} / {totalPages}</span>
                  <button onClick={() => setProductsPage(p => Math.min(totalPages, p + 1))} disabled={productsPage === totalPages} className="rounded-lg border border-slate-200 p-1 disabled:opacity-50">
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showInvoice && currentSaleForInvoice && (
        <FacturePrinter
          sale={currentSaleForInvoice}
          pharmacyId={cashierInfo.pharmacy_id}
          onClose={handleCloseInvoice}
        />
      )}
    </div>
  );
});

export default VendorPos;