// components/inventory/ProductFormModal.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Barcode,
  Building2,
  Camera,
  Loader2,
  Save,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';

import { inventoryService } from '@/services/inventoryService';
import type {
  PharmacyConfig,
  Product,
  ProductCreate,
  ProductUpdate,
  SalesType,
} from '@/types/inventory.types';

interface ProductFormModalProps {
  product?: Product | null;
  pharmacyId?: string;
  branchId?: string;
  config?: PharmacyConfig | null;
  salesType?: SalesType;
  onClose: () => void;
  onSuccess: () => void;
}

type FormState = {
  name: string;
  code: string;
  barcode: string;
  category: string;
  commercial_name: string;
  description: string;
  quantity: number;
  purchase_price: number;
  selling_price: number;
  selling_price_wholesale: number;
  selling_price_retail: number;
  expiry_date: string;
  alert_threshold: number;
  minimum_stock: number;
  location: string;
  supplier: string;
  batch_number: string;
  unit: string;
  has_tva: boolean;
  tva_rate: number;
  is_active: boolean;
};

const UNIT_OPTIONS = [
  { value: 'unité', label: 'Unité' },
  { value: 'boîte', label: 'Boîte' },
  { value: 'flacon', label: 'Flacon' },
  { value: 'comprimé', label: 'Comprimé' },
  { value: 'gélule', label: 'Gélule' },
  { value: 'ampoule', label: 'Ampoule' },
  { value: 'sachet', label: 'Sachet' },
  { value: 'tube', label: 'Tube' },
  { value: 'pot', label: 'Pot' },
  { value: 'bouteille', label: 'Bouteille' },
];

function extractErrorMessage(err: unknown): string {
  const e = err as {
    response?: {
      data?: {
        detail?: unknown;
        message?: string;
      };
      status?: number;
    };
    message?: string;
  };

  const detail = e.response?.data?.detail;

  if (typeof detail === 'string') {
    return detail;
  }

  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return String(obj.msg ?? obj.message ?? JSON.stringify(obj));
        }
        return String(item);
      })
      .join(', ');
  }

  if (detail && typeof detail === 'object') {
    return JSON.stringify(detail);
  }

  if (typeof e.response?.data?.message === 'string') {
    return e.response.data.message;
  }

  if (typeof e.message === 'string' && e.message.trim()) {
    return e.message;
  }

  return 'Une erreur est survenue lors de la sauvegarde.';
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function todayInputDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().split('T')[0];
}

export default function ProductFormModal({
  product,
  pharmacyId,
  branchId,
  config,
  salesType = 'both',
  onClose,
  onSuccess,
}: ProductFormModalProps) {
  const queryClient = useQueryClient();
  const isEditing = Boolean(product);

  /**
   * On capture l'ID du parent à l'ouverture du modal.
   * Tant que le modal est monté, l'enfant garde cet ID.
   */
  const lockedParentPharmacyIdRef = useRef<string>(pharmacyId?.trim() || '');
  const lockedParentBranchIdRef = useRef<string>(branchId?.trim() || '');

  const effectivePharmacyId = lockedParentPharmacyIdRef.current;
  const effectiveBranchId = lockedParentBranchIdRef.current || undefined;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingBarcode, setIsGeneratingBarcode] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isLoadingCategories, setIsLoadingCategories] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Array<{ id: string; name: string; parent_id?: string | null }>>([]);

  const defaultMargin =
    config?.marginConfig?.defaultMargin ??
    config?.marge_par_defaut ??
    25;

  const defaultTaxRate =
    config?.taxRate ??
    config?.taux_tva ??
    0;

  const defaultLowStockThreshold =
    config?.lowStockThreshold ??
    10;

  const isAutoPricingEnabled =
    config?.automaticPricing?.enabled ??
    config?.calcul_auto_prix ??
    false;

  const autoPricingMethod =
    config?.automaticPricing?.method ?? 'percentage';

  const autoPricingValue =
    config?.automaticPricing?.value ??
    config?.marge_par_defaut ??
    defaultMargin;

  const initialState = useMemo<FormState>(
    () => ({
      name: '',
      code: '',
      barcode: '',
      category: '',
      commercial_name: '',
      description: '',
      quantity: 0,
      purchase_price: 0,
      selling_price: 0,
      selling_price_wholesale: 0,
      selling_price_retail: 0,
      expiry_date: '',
      alert_threshold: defaultLowStockThreshold,
      minimum_stock: defaultLowStockThreshold,
      location: '',
      supplier: '',
      batch_number: '',
      unit: 'unité',
      has_tva: true,
      tva_rate: defaultTaxRate,
      is_active: true,
    }),
    [defaultLowStockThreshold, defaultTaxRate],
  );

  const [formData, setFormData] = useState<FormState>(initialState);

  useEffect(() => {
    if (!effectivePharmacyId) return;

    let cancelled = false;

    const loadCategories = async () => {
      setIsLoadingCategories(true);
      try {
        const data = await inventoryService.getSimpleCategories();
        if (!cancelled) {
          setCategories(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Erreur chargement catégories:', err);
        if (!cancelled) {
          setCategories([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingCategories(false);
        }
      }
    };

    loadCategories();

    return () => {
      cancelled = true;
    };
  }, [effectivePharmacyId]);

  useEffect(() => {
    if (!product) {
      setFormData(initialState);
      return;
    }

    setFormData({
      name: product.name ?? '',
      code: product.code ?? '',
      barcode: product.barcode ?? '',
      category:
        typeof product.category === 'string'
          ? product.category
          : product.category?.name ?? '',
      commercial_name: (product as Product & { commercial_name?: string }).commercial_name ?? '',
      description: (product as Product & { description?: string }).description ?? '',
      quantity: toNumber(product.quantity, 0),
      purchase_price: toNumber(product.purchase_price, 0),
      selling_price: toNumber(product.selling_price, 0),
      selling_price_wholesale: toNumber(
        (product as Product & { selling_price_wholesale?: number }).selling_price_wholesale,
        toNumber(product.selling_price, 0),
      ),
      selling_price_retail: toNumber(
        (product as Product & { selling_price_retail?: number }).selling_price_retail,
        toNumber(product.selling_price, 0),
      ),
      expiry_date: todayInputDate(product.expiry_date),
      alert_threshold: toNumber(product.alert_threshold, defaultLowStockThreshold),
      minimum_stock: toNumber(
        product.minimum_stock,
        toNumber(product.alert_threshold, defaultLowStockThreshold),
      ),
      location: product.location ?? '',
      supplier: product.supplier ?? '',
      batch_number: (product as Product & { batch_number?: string }).batch_number ?? '',
      unit: product.unit ?? 'unité',
      has_tva: product.has_tva ?? true,
      tva_rate: toNumber(product.tva_rate, defaultTaxRate),
      is_active: product.is_active ?? true,
    });
  }, [product, initialState, defaultLowStockThreshold, defaultTaxRate]);

  const calculateSellingPrice = useCallback(
    (purchasePrice: number): number => {
      if (!isAutoPricingEnabled || purchasePrice <= 0) {
        return 0;
      }

      let computed = 0;

      switch (autoPricingMethod) {
        case 'coefficient':
          computed = purchasePrice * autoPricingValue;
          break;
        case 'margin':
          computed =
            autoPricingValue >= 100
              ? purchasePrice
              : purchasePrice / (1 - autoPricingValue / 100);
          break;
        case 'percentage':
        default:
          computed = purchasePrice * (1 + autoPricingValue / 100);
          break;
      }

      if (formData.has_tva && formData.tva_rate > 0) {
        computed *= 1 + formData.tva_rate / 100;
      }

      return Math.round(computed * 100) / 100;
    },
    [
      autoPricingMethod,
      autoPricingValue,
      formData.has_tva,
      formData.tva_rate,
      isAutoPricingEnabled,
    ],
  );

  const suggestedPrices = useMemo(() => {
    const purchasePrice = toNumber(formData.purchase_price, 0);
    const retail = calculateSellingPrice(purchasePrice);

    let wholesaleDiscount = 0.15;
    if (config?.marginConfig?.maxMargin && config?.marginConfig?.minMargin) {
      wholesaleDiscount =
        0.1 + (config.marginConfig.maxMargin - config.marginConfig.minMargin) / 200;
      wholesaleDiscount = Math.min(0.3, Math.max(0.05, wholesaleDiscount));
    }

    const wholesale = Math.round(retail * (1 - wholesaleDiscount) * 100) / 100;

    return { retail, wholesale };
  }, [calculateSellingPrice, config, formData.purchase_price]);

  useEffect(() => {
    if (!isAutoPricingEnabled || toNumber(formData.purchase_price, 0) <= 0) {
      return;
    }

    setFormData((prev) => {
      const next = { ...prev };

      if (salesType === 'wholesale') {
        next.selling_price_wholesale = suggestedPrices.wholesale;
        next.selling_price = suggestedPrices.wholesale;
      } else if (salesType === 'retail') {
        next.selling_price_retail = suggestedPrices.retail;
        next.selling_price = suggestedPrices.retail;
      } else {
        next.selling_price_wholesale = suggestedPrices.wholesale;
        next.selling_price_retail = suggestedPrices.retail;
        next.selling_price = suggestedPrices.retail;
      }

      return next;
    });
  }, [
    formData.purchase_price,
    isAutoPricingEnabled,
    salesType,
    suggestedPrices.retail,
    suggestedPrices.wholesale,
  ]);

  const getCurrentSellingPrice = useCallback((): number => {
    if (salesType === 'wholesale') {
      return toNumber(formData.selling_price_wholesale, suggestedPrices.wholesale);
    }
    if (salesType === 'retail') {
      return toNumber(formData.selling_price_retail, suggestedPrices.retail);
    }
    return toNumber(formData.selling_price_retail, suggestedPrices.retail);
  }, [
    formData.selling_price_retail,
    formData.selling_price_wholesale,
    salesType,
    suggestedPrices.retail,
    suggestedPrices.wholesale,
  ]);

  const checkBarcodeExists = useCallback(
    async (barcode: string): Promise<boolean> => {
      if (!effectivePharmacyId || !barcode.trim()) {
        return false;
      }

      try {
        const response = await inventoryService.getProducts({
          skip: 0,
          limit: 5,
          pharmacy_id: effectivePharmacyId,
          search: barcode.trim(),
        });

        return response.products.some((item) => {
          const sameBarcode = item.barcode?.trim() === barcode.trim();
          const differentId = item.id !== product?.id;
          return sameBarcode && differentId;
        });
      } catch (err) {
        console.error('Erreur vérification code-barres:', err);
        return false;
      }
    },
    [effectivePharmacyId, product?.id],
  );

  const generateBarcode = useCallback(async () => {
    setIsGeneratingBarcode(true);
    try {
      let candidate = '';
      let exists = true;
      let tries = 0;

      while (exists && tries < 5) {
        candidate = `${Date.now().toString().slice(-8)}${Math.floor(Math.random() * 10000)
          .toString()
          .padStart(4, '0')}`;
        exists = await checkBarcodeExists(candidate);
        tries += 1;
      }

      setFormData((prev) => ({
        ...prev,
        barcode: candidate || `GEN${Date.now().toString().slice(-12)}`,
      }));
    } catch (err) {
      console.error('Erreur génération code-barres:', err);
      setFormData((prev) => ({
        ...prev,
        barcode: `ERR${Date.now().toString().slice(-12)}`,
      }));
    } finally {
      setIsGeneratingBarcode(false);
    }
  }, [checkBarcodeExists]);

  const handleScanBarcode = useCallback(() => {
    setIsScanning(true);

    window.setTimeout(() => {
      setFormData((prev) => ({
        ...prev,
        barcode: `SCAN${Date.now().toString().slice(-8)}`,
      }));
      setIsScanning(false);
    }, 500);
  }, []);

  const handleChange = useCallback(
    <K extends keyof FormState>(field: K, value: FormState[K]) => {
      setFormData((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  const canOpenForm = Boolean(effectivePharmacyId);

  const salesTypeLabel = useMemo(() => {
    if (salesType === 'wholesale') return 'Vente en gros';
    if (salesType === 'retail') return 'Vente au détail';
    return 'Gros & détail';
  }, [salesType]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!effectivePharmacyId) {
      setError("Impossible d'enregistrer: aucune pharmacie parente n'a été fournie.");
      return;
    }

    if (!formData.name.trim()) {
      setError('Le nom du produit est requis.');
      return;
    }
    if (!formData.category.trim() || !categories.some((item) => item.name.toLowerCase() === formData.category.trim().toLowerCase())) {
      setError('Sélectionnez une catégorie existante. Créez d’abord la catégorie si nécessaire.');
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: ProductCreate = {
        name: formData.name.trim(),
        code: formData.code.trim() || `PROD-${Date.now()}`,
        barcode: formData.barcode.trim() || undefined,
        category: formData.category.trim() || undefined,
        commercial_name: formData.commercial_name.trim() || undefined,
        description: formData.description.trim() || undefined,
        quantity: toNumber(formData.quantity, 0),
        purchase_price: toNumber(formData.purchase_price, 0),
        selling_price: getCurrentSellingPrice(),
        selling_price_wholesale:
          salesType === 'retail'
            ? undefined
            : toNumber(formData.selling_price_wholesale, suggestedPrices.wholesale),
        selling_price_retail:
          salesType === 'wholesale'
            ? undefined
            : toNumber(formData.selling_price_retail, suggestedPrices.retail),
        expiry_date: formData.expiry_date || undefined,
        alert_threshold: toNumber(formData.alert_threshold, defaultLowStockThreshold),
        minimum_stock: toNumber(formData.minimum_stock, defaultLowStockThreshold),
        location: formData.location.trim() || undefined,
        supplier: formData.supplier.trim() || undefined,
        batch_number: formData.batch_number.trim() || undefined,
        unit: formData.unit || 'unité',
        has_tva: formData.has_tva,
        tva_rate: formData.has_tva ? toNumber(formData.tva_rate, defaultTaxRate) : 0,
        is_active: formData.is_active,
        pharmacy_id: effectivePharmacyId,
        branch_id: effectiveBranchId,
      };

      const timeoutPromise = new Promise<never>((_, reject) => {
        window.setTimeout(() => {
          reject(new Error("Le serveur ne répond pas. Vérifiez votre connexion."));
        }, 10000);
      });

      if (isEditing && product?.id) {
        // La quantité n'est jamais envoyée en modification : le stock évolue uniquement via l'approvisionnement
        const { quantity: _ignoredQuantity, ...payloadWithoutQuantity } = payload;
        const updatePayload: ProductUpdate = {
          ...payloadWithoutQuantity,
          pharmacy_id: effectivePharmacyId,
          branch_id: effectiveBranchId,
        };

        await Promise.race([
          inventoryService.updateProduct(product.id, updatePayload),
          timeoutPromise,
        ]);
      } else {
        await Promise.race([
          inventoryService.createProduct(payload),
          timeoutPromise,
        ]);
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['stock-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['stock-alerts'] }),
      ]);

      onSuccess();
    } catch (err) {
      console.error('Erreur sauvegarde produit:', err);
      setError(extractErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!product?.id) return;

    const confirmed = window.confirm(
      'Êtes-vous sûr de vouloir supprimer ce produit ? Cette action est irréversible.',
    );

    if (!confirmed) return;

    setIsSubmitting(true);
    setError(null);

    try {
      await inventoryService.deleteProduct(product.id);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['stock-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['stock-alerts'] }),
      ]);

      onSuccess();
    } catch (err) {
      console.error('Erreur suppression produit:', err);
      setError(extractErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!canOpenForm) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
          <div className="mb-4 flex items-center gap-3 text-red-600">
            <AlertCircle size={24} />
            <h2 className="text-lg font-semibold">Pharmacie parent manquante</h2>
          </div>

          <p className="text-sm text-slate-600">
            Le formulaire enfant ne peut pas s’ouvrir correctement sans l’ID
            pharmacie de son parent.
          </p>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-medical px-4 py-2 text-white hover:bg-medical-dark"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleCreateCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) return;
    setIsCreatingCategory(true);
    setError(null);
    try {
      const created = await inventoryService.createCategory({ name, is_active: true });
      setCategories((current) => [...current, { id: created.id, name: created.name, parent_id: created.parent_id ?? null }]);
      setFormData((current) => ({ ...current, category: created.name }));
      setNewCategoryName('');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setIsCreatingCategory(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800">
              {isEditing ? 'Modifier le produit' : 'Ajouter un produit'}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{salesTypeLabel}</span>
              <span className="h-1 w-1 rounded-full bg-slate-300" />
              <span>TVA: {defaultTaxRate}%</span>
              <span className="h-1 w-1 rounded-full bg-slate-300" />
              <span className="inline-flex items-center gap-1">
                <Building2 size={12} />
                Pharmacie parent: {effectivePharmacyId}
              </span>
              {effectiveBranchId && (
                <>
                  <span className="h-1 w-1 rounded-full bg-slate-300" />
                  <span>Branche parent: {effectiveBranchId}</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-2 transition-colors hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <div className="flex-1 whitespace-pre-wrap text-sm">{error}</div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="shrink-0 text-red-400 hover:text-red-600"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {config && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-medical/20 bg-medical/5 p-3 text-xs text-slate-600">
              <Settings2 size={14} className="text-medical" />
              <span>
                Marge défaut: {defaultMargin}% •
                {isAutoPricingEnabled
                  ? ` Prix auto (${autoPricingMethod} : ${autoPricingValue})`
                  : ' Prix manuel'} •
                Seuil stock: {defaultLowStockThreshold}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Nom du produit <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-medical"
                placeholder="Ex: Paracétamol 500mg"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Code produit
              </label>
              <input
                type="text"
                value={formData.code}
                onChange={(e) => handleChange('code', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
                placeholder="Auto-généré si vide"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Code-barres
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={formData.barcode}
                  onChange={(e) => handleChange('barcode', e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
                  placeholder="Scanner ou générer"
                />
                <button
                  type="button"
                  onClick={generateBarcode}
                  disabled={isGeneratingBarcode || isSubmitting}
                  className="rounded-lg bg-slate-100 px-3 py-2 hover:bg-slate-200 disabled:opacity-50"
                  title="Générer un code-barres"
                >
                  {isGeneratingBarcode ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <Barcode size={18} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleScanBarcode}
                  disabled={isScanning || isSubmitting}
                  className="rounded-lg bg-slate-100 px-3 py-2 hover:bg-slate-200 disabled:opacity-50"
                  title="Scanner un code-barres"
                >
                  {isScanning ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <Camera size={18} />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Catégorie <span className="text-red-500">*</span>
              </label>
              <select
                value={formData.category}
                onChange={(e) => handleChange('category', e.target.value)}
                required
                disabled={isLoadingCategories || categories.length === 0}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical disabled:bg-slate-100"
              >
                <option value="">{isLoadingCategories ? 'Chargement...' : 'Sélectionner une catégorie'}</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>{cat.name}</option>
                ))}
              </select>
              {categories.length === 0 && !isLoadingCategories && (
                <p className="mt-1 text-xs text-amber-700">Aucune catégorie. Créez-en une avant d’enregistrer ce produit.</p>
              )}
              <div className="mt-2 flex gap-2">
                <input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Nom de la nouvelle catégorie"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleCreateCategory}
                  disabled={!newCategoryName.trim() || isCreatingCategory}
                  className="rounded-lg bg-medical px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {isCreatingCategory ? 'Création...' : 'Créer'}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Nom commercial
              </label>
              <input
                type="text"
                value={formData.commercial_name}
                onChange={(e) => handleChange('commercial_name', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
                placeholder="Ex: Doliprane"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Description
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => handleChange('description', e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
                placeholder="Description du produit"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                {isEditing ? 'Quantité en stock' : 'Quantité'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={formData.quantity}
                onChange={(e) => handleChange('quantity', toNumber(e.target.value, 0))}
                disabled={isEditing}
                title={isEditing ? "Le stock se modifie uniquement via l'onglet Approvisionnement" : undefined}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
              />
              {isEditing && (
                <p className="mt-1 text-xs text-slate-500">
                  Non modifiable ici : utilisez l'onglet « Approvisionnement » pour augmenter le stock.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Unité
              </label>
              <select
                value={formData.unit}
                onChange={(e) => handleChange('unit', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              >
                {UNIT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Date d’expiration
              </label>
              <input
                type="date"
                value={formData.expiry_date}
                onChange={(e) => handleChange('expiry_date', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Prix d’achat
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formData.purchase_price}
                onChange={(e) => handleChange('purchase_price', toNumber(e.target.value, 0))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              />
            </div>

            {(salesType === 'retail' || salesType === 'both') && (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Prix vente détail
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.selling_price_retail}
                  onChange={(e) =>
                    handleChange('selling_price_retail', toNumber(e.target.value, 0))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
                />
                {isAutoPricingEnabled && (
                  <p className="mt-1 text-xs text-slate-500">
                    Suggéré: {suggestedPrices.retail}
                  </p>
                )}
              </div>
            )}

            {(salesType === 'wholesale' || salesType === 'both') && (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Prix vente gros
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.selling_price_wholesale}
                  onChange={(e) =>
                    handleChange('selling_price_wholesale', toNumber(e.target.value, 0))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
                />
                {isAutoPricingEnabled && (
                  <p className="mt-1 text-xs text-slate-500">
                    Suggéré: {suggestedPrices.wholesale}
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Seuil d’alerte
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={formData.alert_threshold}
                onChange={(e) => handleChange('alert_threshold', toNumber(e.target.value, 0))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Stock minimum
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={formData.minimum_stock}
                onChange={(e) => handleChange('minimum_stock', toNumber(e.target.value, 0))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Fournisseur
              </label>
              <input
                type="text"
                value={formData.supplier}
                onChange={(e) => handleChange('supplier', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Emplacement
              </label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => handleChange('location', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                N° lot
              </label>
              <input
                type="text"
                value={formData.batch_number}
                onChange={(e) => handleChange('batch_number', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={formData.has_tva}
                onChange={(e) => handleChange('has_tva', e.target.checked)}
                className="h-4 w-4"
              />
              <span className="text-sm text-slate-700">Appliquer la TVA</span>
            </label>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Taux TVA (%)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formData.tva_rate}
                onChange={(e) => handleChange('tva_rate', toNumber(e.target.value, 0))}
                disabled={!formData.has_tva}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-medical disabled:bg-slate-100"
              />
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={formData.is_active}
                onChange={(e) => handleChange('is_active', e.target.checked)}
                className="h-4 w-4"
              />
              <span className="text-sm text-slate-700">Produit actif</span>
            </label>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
              <p>
                <span className="font-medium">Pharmacie liée :</span> {effectivePharmacyId}
              </p>
              <p>
                <span className="font-medium">Branche liée :</span>{' '}
                {effectiveBranchId || 'Aucune'}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Ces identifiants viennent du parent et sont forcés à la sauvegarde.
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse justify-between gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center">
            <div>
              {isEditing && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-50 px-4 py-2 text-red-600 hover:bg-red-100 disabled:opacity-50"
                >
                  <Trash2 size={16} />
                  Supprimer
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="rounded-lg border border-slate-200 px-4 py-2 text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>

              <button
                type="submit"
                disabled={isSubmitting || !effectivePharmacyId}
                className="inline-flex items-center gap-2 rounded-lg bg-medical px-4 py-2 text-white hover:bg-medical-dark disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Save size={16} />
                )}
                {isEditing ? 'Enregistrer' : 'Créer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}