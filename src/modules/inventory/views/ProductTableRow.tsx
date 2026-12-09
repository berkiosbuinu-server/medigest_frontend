// components/inventory/ProductTableRow.tsx
import { memo } from 'react';
import { Eye, Edit2, Package, CalendarClock } from 'lucide-react';
import type { Product, SalesType, Category } from '@/types/inventory.types';
import { canonCode, convertRuntime } from '@/lib/currency';

interface ProductTableRowProps {
  product: Product;
  onEdit: (product: Product) => void;
  onView: (product: Product) => void;
  formatPrice: (price: number | undefined | null, currency?: string | null) => string;
  salesType?: SalesType;
  exchangeRate?: number;
  primaryCurrency?: 'CDF' | 'USD';
}

// Helper function pour afficher la catégorie
const getCategoryName = (category: string | Category | undefined): string => {
  if (!category) return '-';
  if (typeof category === 'string') return category;
  return category.name || '-';
};

// Helper pour obtenir le statut d'expiration
const getExpiryStatus = (expiryDate: string | null | undefined): 'expired' | 'critical' | 'warning' | 'valid' | null => {
  if (!expiryDate) return null;
  
  const expiry = new Date(expiryDate);
  const now = new Date();
  const daysLeft = Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  
  if (daysLeft < 0) return 'expired';
  if (daysLeft < 7) return 'critical';
  if (daysLeft < 30) return 'warning';
  return 'valid';
};

// Helper pour le texte du statut d'expiration
const getExpiryStatusText = (status: 'expired' | 'critical' | 'warning' | 'valid' | null): string => {
  switch (status) {
    case 'expired': return 'Expiré';
    case 'critical': return 'Expire < 7j';
    case 'warning': return 'Expire < 30j';
    default: return '';
  }
};

// Helper pour le style du statut d'expiration
const getExpiryStatusStyle = (status: 'expired' | 'critical' | 'warning' | 'valid' | null): string => {
  switch (status) {
    case 'expired': return 'bg-red-100 text-red-800 border-red-200';
    case 'critical': return 'bg-orange-100 text-orange-800 border-orange-200';
    case 'warning': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    default: return '';
  }
};

// Helper pour le style du statut de stock
const getStockStatusStyle = (status: string | undefined): string => {
  switch (status) {
    case 'out_of_stock': return 'bg-red-100 text-red-800 border-red-200';
    case 'low_stock': return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'over_stock': return 'bg-blue-100 text-blue-800 border-blue-200';
    default: return 'bg-green-100 text-green-800 border-green-200';
  }
};

// Helper pour le texte du statut de stock
const getStockStatusText = (status: string | undefined, quantity: number, threshold: number): string => {
  switch (status) {
    case 'out_of_stock': return 'Rupture';
    case 'low_stock': return `Stock faible (${quantity}/${threshold})`;
    case 'over_stock': return 'Surstock';
    default: return 'Normal';
  }
};

function ProductTableRowImpl({
  product,
  onEdit,
  onView,
  formatPrice,
  salesType = 'both',
}: ProductTableRowProps) {
  
  // Obtenir le prix de vente selon le type de vente
  const getSellingPrice = (): number => {
    if (salesType === 'wholesale') {
      return (product as any).selling_price_wholesale || product.selling_price || 0;
    }
    if (salesType === 'retail') {
      return (product as any).selling_price_retail || product.selling_price || 0;
    }
    return product.selling_price || 0;
  };

  // Obtenir le prix d'achat
  const getPurchasePrice = (): number => {
    return product.purchase_price || 0;
  };

  const expiryStatus = getExpiryStatus(product.expiry_date);
  const sellingPrice = getSellingPrice();
  const purchasePrice = getPurchasePrice();

  return (
    <tr className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
      {/* Colonne 1: Code produit */}
      <td className="px-4 py-3">
        <div className="font-mono text-sm text-slate-600">
          {product.code || '-'}
        </div>
      </td>

      {/* Colonne 2: Produit (Nom + Catégorie) */}
      <td className="px-4 py-3">
        <div className="font-medium text-slate-800">{product.name}</div>
        <div className="text-xs text-slate-400 mt-0.5">{getCategoryName(product.category)}</div>
      </td>

      {/* Colonne 3: Stock (Quantité + Unité) */}
      <td className="px-4 py-3 text-right">
        <div className="flex flex-col items-end">
          <span className={`font-semibold ${
            (product.quantity || 0) === 0 ? 'text-red-600' :
            (product.quantity || 0) <= (product.alert_threshold || 0) ? 'text-amber-600' : 
            'text-slate-700'
          }`}>
            {product.quantity || 0}
          </span>
          <span className="text-xs text-slate-400">{product.unit || 'unité'}</span>
        </div>
      </td>

      {/* Colonne 4: Prix d'achat (dans la devise du produit) */}
      <td className="px-4 py-3 text-right">
        <div className="font-medium text-slate-700">
          {formatPrice(purchasePrice, product.currency)}
        </div>
      </td>

      {/* Colonne 5: Prix de vente (dans la devise du produit) */}
      <td className="px-4 py-3 text-right">
        <div className="flex flex-col items-end">
          <span className="font-bold text-medical">
            {formatPrice(sellingPrice, product.currency)}
          </span>
          {sellingPrice > 0 && (() => {
            // Équivalent dans l'autre devise principale, au taux des paramètres
            const own = canonCode(product.currency);
            const alt = own === 'USD' ? 'FC' : 'USD';
            return (
              <span className="text-xs text-slate-400">
                ≈ {formatPrice(convertRuntime(sellingPrice, own, alt), alt)}
              </span>
            );
          })()}
        </div>
        {salesType === 'both' && (product as any).selling_price_wholesale && (
          <div className="text-xs text-slate-400 mt-0.5">
            Gros: {formatPrice((product as any).selling_price_wholesale, product.currency)}
          </div>
        )}
      </td>

      {/* Colonne 6: Statut (Stock + Expiration) */}
      <td className="px-4 py-3">
        <div className="flex flex-col gap-1">
          {/* Statut de stock */}
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium w-fit ${getStockStatusStyle(product.stock_status)}`}>
            <Package size={10} />
            {getStockStatusText(product.stock_status, product.quantity || 0, product.alert_threshold || 0)}
          </span>

          {/* Statut d'expiration */}
          {expiryStatus && expiryStatus !== 'valid' && (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium w-fit ${getExpiryStatusStyle(expiryStatus)}`}>
              <CalendarClock size={10} />
              {getExpiryStatusText(expiryStatus)}
            </span>
          )}
        </div>
      </td>

      {/* Colonne 7: Actions */}
      <td className="px-4 py-3 text-center">
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={() => onView(product)}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
            title="Voir détails"
          >
            <Eye size={16} className="text-slate-400 hover:text-medical transition-colors" />
          </button>
          <button
            onClick={() => onEdit(product)}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
            title="Modifier"
          >
            <Edit2 size={16} className="text-slate-400 hover:text-medical transition-colors" />
          </button>
        </div>
      </td>
    </tr>
  );
}

// Mémoïsé : ne se re-rend que si le produit (ou les props) change réellement
const ProductTableRow = memo(ProductTableRowImpl);
export default ProductTableRow;
