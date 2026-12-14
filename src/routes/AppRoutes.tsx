// routes/AppRoutes.tsx - Version complète et corrigée
import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';


// Pages - Auth
import Login from '@/modules/auth/views/Login';
import Register from '@/pages/Register';
import VerifyOtp from '@/pages/VerifyOtp';
import ActivationCodePage from '@/pages/ActivationCodePage';

// Pages - Publiques (vitrine)
import HomePage from '@/pages/public/HomePage';
import ServicesPage from '@/pages/public/ServicesPage';
import FormationsPage from '@/pages/public/FormationsPage';
import PricingPublicPage from '@/pages/public/PricingPublicPage';
import { ExpiryWarningBanner } from '@/components/ExpiryWarningBanner';

// Layouts
import Sidebar from '@/layouts/Sidebar';
import NewsTicker from '@/components/NewsTicker';

// Vues du Dashboard
import Dashboard from '@/modules/stats/views/Dashboard';
import DashboardDetailScreen from '@/modules/stats/views/DashboardDetailScreen';
import InventoryListView from '@/modules/inventory/views/inventoryListView';
import VendorPos from '@/modules/vendor/VendorPos';
import TransferList from '@/modules/inventory/views/TransferList';
import ProfitAnalysis from '@/modules/benefice/views/benefice';
import FinanceAnalysis from '@/modules/finance/views/FinanceDashboard';
import RevenuePage from '@/modules/finance/revenue/RevenuePage';
import Expense from '@/modules/finance/depense/Expense';
import DebtPage from '@/modules/finance/dette/DebtPage';
import ReturnPage from '@/modules/finance/views/returnPage';
import SubscriptionPage from '@/pages/SubscriptionPage';
import PaymentPage from '@/pages/PaymentPage';
import PaymentSuccessPage from '@/pages/PaymentSuccessPage';
import ConfigViewWrapper from '@/modules/core/ConfigViewWrapper';
import ExchangeOffice from '@/modules/exchange/ExchangeOffice';
import UserGuide from '@/modules/guide/UserGuide';
import FactureManager from '@/modules/sales/views/FactureManager';
import Rapports from '@/modules/sales/views/Rapports';
import Historique from '@/modules/sales/views/Historique';
import OutOfService from '@/modules/core/endehors';
import Monitoring from '@/modules/inventory/views/monitoring';
import Inventory from '@/modules/inventory/views/inventory';
import { useAuthStore } from '@/store/useAuthStore';
import CapitalPage from '@/modules/finance/capital/capital';
import StockReport from '@/modules/vendor/stockReport';
import UserPageControl from '@/pages/users/UserPageControl';
import Alerts from '@/modules/inventory/alerts';
import CorbeillePage from '@/pages/CorbeillePage';
import BranchSelectionPage from '@/pages/BranchSelectionPage';
import ControlPage from '@/pages/ControlPage';
import BranchWelcomePage from '@/pages/BranchWelcomePage';
import CashRegisterPage from '@/modules/cash-register/CashRegisterPage';
import PurchasesPage from '@/modules/purchases/PurchasesPage';
import Suppliers from '@/modules/inventory/views/Suppliers';
import { usePurchaseContext } from '@/modules/purchases/usePurchaseContext';

// ========== COMPOSANTS WRAPPERS ==========

const InventoryWrapper = () => {
  // Pharmacie + branche avec lesquelles l'utilisateur s'est connecté / qu'il a choisies
  const { pharmacyId, branchId, isLoading } = usePurchaseContext();

  if (isLoading && !pharmacyId && !branchId) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    );
  }

  if (!pharmacyId && !branchId) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <p className="text-slate-500">Aucune branche sélectionnée</p>
      </div>
    );
  }

  // key : relance l'inventaire si l'utilisateur change de branche
  return <Inventory key={branchId ?? pharmacyId} pharmacyId={pharmacyId ?? ''} branchId={branchId} />;
};

const MonitoringWrapper = () => {
  const { user } = useAuthStore();
  
  if (!user?.tenant_id) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <p className="text-slate-500">Aucun tenant trouvé</p>
      </div>
    );
  }
  
  return <Monitoring tenantId={user.tenant_id} />;
};

const PlaceholderPage = ({ title }: { title: string }) => (
  <div className="flex flex-col items-center justify-center h-[60vh] text-slate-400">
    <h2 className="text-xl font-bold">{title}</h2>
    <p className="text-sm">Ce module est actuellement en cours de développement.</p>
  </div>
);

const NotFoundPage = () => (
  <div className="flex flex-col items-center justify-center h-screen bg-slate-50 text-slate-500">
    <div className="text-6xl font-black text-slate-200 mb-4">404</div>
    <h1 className="text-xl font-bold text-slate-800 mb-2">Page non trouvée</h1>
    <p className="text-slate-500 mb-6 text-center max-w-xs">
      Désolé, la page que vous recherchez n'existe pas ou a été déplacée.
    </p>
    <button
      onClick={() => (window.location.href = '/dashboard')}
      className="px-6 py-3 bg-blue-600 text-white rounded-2xl font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all"
    >
      Retour au tableau de bord
    </button>
  </div>
);

// ========== LAYOUT ADMIN (CORRIGÉ) ==========
const AdminLayout = () => {
  const { user, isLoading } = useAuthStore();
  const { pathname } = useLocation();
  // La page d'accueil (bienvenue) s'affiche plein écran, sans menu latéral
  const hideSidebar = pathname === '/bienvenue';
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    );
  }
  
  // Le SuperAdmin utilise exclusivement l'application medigest_superadmin.
  if (user?.role === 'super_admin' || user?.role === 'superadmin') {
    return <Navigate to="/login" replace />;
  }

  // Les rôles backoffice du client sont autorisés ; les vendeurs ont leur layout dédié.
  const isAuthorized = user && user.role !== 'seller' && user.role !== 'vendeur';
  
  const isBranchlessAdmin = user?.role === 'admin' && !user.branch_id;
  const hasSelectedBranch = Boolean(localStorage.getItem('active_branch_id'));

  if (isBranchlessAdmin && !hasSelectedBranch) {
    return <Navigate to="/select-branch" replace />;
  }

  if (!isAuthorized) {
    console.log('Accès refusé - AdminLayout:', { role: user?.role });
    return <Navigate to="/login" replace />;
  }
  
  return (
    <div className="flex h-screen overflow-hidden">
      {!hideSidebar && <Sidebar />}
      <div className="flex-1 flex flex-col overflow-hidden">
        <NewsTicker />
        <div className="flex-1 overflow-y-auto p-6">
          <ExpiryWarningBanner />
          <div className="space-y-6">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
};

// ========== LAYOUT VENDEUR ==========
const VendorLayout = () => {
  const { user, isLoading } = useAuthStore();
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    );
  }
  
  // Le vendeur peut avoir le rôle 'seller' ou 'vendeur'
  const isSeller = user?.role === 'seller' || user?.role === 'vendeur';
  
  if (!isSeller) {
    console.log('Accès refusé - VendorLayout:', { role: user?.role });
    return <Navigate to="/login" replace />;
  }
  
  return (
    <div className="min-h-screen bg-gray-50">
      <Outlet />
    </div>
  );
};

// ========== LAYOUT CAISSE ==========
// Un caissier est désigné par l'admin parmi n'importe quel utilisateur de la branche, y compris
// un vendeur (qui n'a pas accès à AdminLayout). On réutilise donc AdminLayout pour le back-office
// et on affiche un cadre plein écran (sans menu latéral) pour les vendeurs.
// Les droits fins (caissier / admin) sont vérifiés par la page ET par le serveur.
const CashRegisterLayout = () => {
  const { user, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const isSeller = user.role === 'seller' || user.role === 'vendeur';
  if (!isSeller) {
    return <AdminLayout />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <a
          href="/vendor-pos"
          className="text-sm font-semibold text-blue-600 hover:text-blue-700"
        >
          ← Retour aux ventes
        </a>
      </div>
      <div className="p-4 sm:p-6">
        <Outlet />
      </div>
    </div>
  );
};

// ========== LAYOUT PUBLIC ==========
const PublicLayout = () => {
  const { isAuthenticated, user, isLoading } = useAuthStore();
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-linear-to-br from-blue-50 to-indigo-100">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
      </div>
    );
  }
  
  if (isAuthenticated && user) {
    // Redirection basée sur le rôle
    switch (user.role) {
      case 'super_admin':
        return <Navigate to="/login" replace />;
      case 'seller':
      case 'vendeur':
        return <Navigate to="/vendor-pos" replace />;
      default:
        // Un admin global doit choisir explicitement sa branche après connexion.
        if (user.role === 'admin' && !user.branch_id) {
          return <Navigate to="/select-branch" replace />;
        }
        return <Navigate to="/bienvenue" replace />;
    }
  }
  
  return (
    <div className="min-h-screen bg-linear-to-br from-blue-50 to-indigo-100">
      <Outlet />
    </div>
  );
};

// ========== COMPOSANT DE CHARGEMENT GLOBAL ==========

const GlobalLoadingSpinner = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50">
    <div className="text-center">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4" />
      <p className="text-slate-500">Chargement de l'application...</p>
    </div>
  </div>
);

// ========== ROUTES PRINCIPALES ==========

export default function AppRoutes() {
  const { isLoading: isAuthLoading } = useAuthStore();
  const [showRoutes, setShowRoutes] = useState(false);
  
  useEffect(() => {
    if (!isAuthLoading) {
      const timer = setTimeout(() => {
        setShowRoutes(true);
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isAuthLoading]);
  
  if (!showRoutes) {
    return <GlobalLoadingSpinner />;
  }
  
  return (
    <Routes>
      {/* Sélection de branche : accessible après authentification */}
      <Route path="/select-branch" element={<BranchSelectionPage />} />

      {/* Centre technique : maintenance des branches (admin), accessible depuis la sélection de branche */}
      <Route path="/control-center" element={<ControlPage />} />

      {/* ROUTES PUBLIQUES */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/formations" element={<FormationsPage />} />
        <Route path="/tarifs" element={<PricingPublicPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify-otp" element={<VerifyOtp />} />
        <Route path="/out-of-service" element={<OutOfService />} />
      </Route>
      
      {/* ROUTES VENDEUR */}
      <Route path="/vendor-pos" element={<VendorLayout />}>
        <Route index element={<VendorPos />} />
        <Route path="stock-report" element={<StockReport />} />
      </Route>
      
      {/* ROUTES ADMIN : réservées aux comptes de gestion de pharmacie */}
      <Route path="/bienvenue" element={<AdminLayout />}>
        <Route index element={<BranchWelcomePage />} />
      </Route>
      
      <Route path="/dashboard" element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="detail/:type" element={<DashboardDetailScreen />} />
      </Route>
      
      {/* CAISSE : caissiers désignés + admins (les vendeurs-caissiers ont un cadre dédié) */}
      <Route path="/cash-register" element={<CashRegisterLayout />}>
        <Route index element={<CashRegisterPage />} />
      </Route>

      {/* GUIDE D'UTILISATION (guides .md dans modules/guide/content) */}
      <Route path="/guide" element={<AdminLayout />}>
        <Route index element={<UserGuide />} />
      </Route>

      {/* BUREAU DE CHANGE : conversion pure selon les taux des paramètres (rien n'est enregistré) */}
      <Route path="/bureau-de-change" element={<AdminLayout />}>
        <Route index element={<ExchangeOffice />} />
      </Route>

      <Route path="/factures" element={<AdminLayout />}>
        <Route index element={<FactureManager />} />
      </Route>
      
      <Route path="/historique" element={<AdminLayout />}>
        <Route index element={<Historique />} />
      </Route>
      
      <Route path="/rapports" element={<AdminLayout />}>
        <Route index element={<Rapports />} />
      </Route>
      
      <Route path="/stock" element={<AdminLayout />}>
        <Route index element={<InventoryListView />} />
      </Route>
      
      <Route path="/inventaire" element={<AdminLayout />}>
        <Route index element={<InventoryWrapper />} />
      </Route>
      
      <Route path="/purchases" element={<AdminLayout />}>
        <Route index element={<PurchasesPage />} />
      </Route>

      <Route path="/suppliers" element={<AdminLayout />}>
        <Route index element={<Suppliers />} />
      </Route>

      
      <Route path="/transfers" element={<AdminLayout />}>
        <Route index element={<TransferList />} />
      </Route>
      
      <Route path="/returns" element={<AdminLayout />}>
        <Route index element={<ReturnPage />} />
      </Route>
      
      <Route path="/monitoring" element={<AdminLayout />}>
        <Route index element={<MonitoringWrapper />} />
      </Route>
      
      <Route path="/finance" element={<AdminLayout />}>
        <Route index element={<RevenuePage />} />
        <Route path="stock" element={<FinanceAnalysis />} />
      </Route>
      
      <Route path="/capital" element={<AdminLayout />}>
        <Route index element={<CapitalPage />} />
      </Route>
      
      <Route path="/pharmacie/:pharmacyId/capital" element={<AdminLayout />}>
        <Route index element={<CapitalPage />} />
      </Route>
      
      <Route path="/expenses" element={<AdminLayout />}>
        <Route index element={<Expense />} />
      </Route>

      <Route path="/debts" element={<AdminLayout />}>
        <Route index element={<DebtPage />} />
      </Route>
      
      <Route path="/profits" element={<AdminLayout />}>
        <Route index element={<ProfitAnalysis />} />
      </Route>

      <Route path="/corbeil" element={<AdminLayout />}>
        <Route index element={<CorbeillePage />} />
      </Route>
      
      <Route path="/clients" element={<AdminLayout />}>
        <Route index element={<PlaceholderPage title="Répertoire Clients" />} />
      </Route>
      
      <Route path="/users" element={<AdminLayout />}>
        <Route index element={<UserPageControl />} />
      </Route>
      
      <Route path="/reports" element={<AdminLayout />}>
        <Route index element={<PlaceholderPage title="Rapports & Statistiques" />} />
      </Route>
      
      <Route path="/subscription" element={<AdminLayout />}>
        <Route index element={<SubscriptionPage />} />
      </Route>
      
      <Route path="/payment" element={<AdminLayout />}>
        <Route index element={<PaymentPage />} />
      </Route>
      
      <Route path="/payment-success" element={<AdminLayout />}>
        <Route index element={<PaymentSuccessPage />} />
      </Route>
      
      <Route path="/activate-code" element={<AdminLayout />}>
        <Route index element={<ActivationCodePage />} />
      </Route>
      
      <Route path="/settings" element={<AdminLayout />}>
        <Route index element={<ConfigViewWrapper />} />
      </Route>
      
      <Route path="/settings/:pharmacyId" element={<AdminLayout />}>
        <Route index element={<ConfigViewWrapper />} />
      </Route>
      
      <Route path="/alerts/:pharmacyId" element={<AdminLayout />}>
        <Route index element={<Alerts />} />
      </Route>
      
      {/* REDIRECTIONS */}
      <Route path="/inventory" element={<Navigate to="/stock" replace />} />
      <Route path="/stock-report" element={<Navigate to="/vendor-pos/stock-report" replace />} />
      
      {/* 404 */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}