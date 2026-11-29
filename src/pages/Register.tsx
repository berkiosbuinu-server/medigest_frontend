import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  User, Mail, Lock, Phone, MapPin, 
  Building2, CheckCircle2, ArrowRight, ShieldCheck,
  AlertCircle, ChevronRight, Stethoscope, Calendar,
  Gift, Clock, Star, Users, Package, Store,
  Award, Sparkles, BadgeCheck, Loader2,
  Eye, EyeOff, Check, X
} from 'lucide-react';
import { authService } from '@/services/authService';
import api from '@/api/client';
import { useAuthStore } from '@/store/useAuthStore';

// Types
interface Plan {
  id: string;
  name: string;
  price: string;
  features: string[];
  popular: boolean;
  icon: React.ElementType;
  limits: {
    max_users: number;
    max_products: number;
    max_pharmacies: number;
  };
}

interface PharmacyType {
  id: string;
  label: string;
}

interface FormData {
  email: string;
  password: string;
  confirm_password: string;
  admin_telephone: string;
  nom_complet: string;
  nom_pharmacie: string;
  ville: string;
  adresse: string;
  heure_debut: string;
  heure_fin: string;
  jours_service: string[];
  telephone: string;
  type_pharmacie: string;
  pays: string;
  plan: string;
  plan_name: string;
  subscription_months: number;
  manager_nom_complet: string;
  manager_email: string;
  manager_telephone: string;
  manager_password: string;
  manager_confirm_password: string;
  branch_name: string;
  branch_heure_debut: string;
  branch_heure_fin: string;
  branch_jours_service: string[];
}

interface ConflictError {
  error?: string;
  message?: string;
  suggestion?: string;
  suggestions?: string[];
}

interface PasswordValidation {
  length: boolean;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
}

interface AvailabilityCheck {
  email: { available: boolean; message: string } | null;
  pharmacy_name: { available: boolean; message: string; alternatives?: string[] } | null;
  phone: { available: boolean; message: string } | null;
}

// Constantes
const PLANS: Plan[] = [
  { 
    id: 'starter', 
    name: 'Starter', 
    price: '5 USD', 
    features: ['5 Utilisateurs', '1500 Produits', 'Support email'],
    popular: false,
    icon: Users,
    limits: { max_users: 5, max_products: 1500, max_pharmacies: 1 }
  },
  { 
    id: 'professional', 
    name: 'Professionnel', 
    price: '8 USD', 
    features: ['20 Utilisateurs', '3000 Produits', 'Transferts inter-stocks', 'Support prioritaire'],
    popular: false,
    icon: Package,
    limits: { max_users: 20, max_products: 3000, max_pharmacies: 3 }
  },
  { 
    id: 'enterprise', 
    name: 'Entreprise', 
    price: '15 USD', 
    features: ['20 Utilisateurs', '10000 Produits', 'API d\'inventaire', 'Support 24/7'],
    popular: false,
    icon: Store,
    limits: { max_users: 20, max_products: 10000, max_pharmacies: 0 }
  },
  { 
    id: 'infinite', 
    name: 'Infinite', 
    price: '30 USD', 
    features: ['Utilisateurs illimités', 'Produits illimités', 'Multi-dépôts', 'Support dédié'],
    popular: false,
    icon: Award,
    limits: { max_users: 0, max_products: 0, max_pharmacies: 0 }
  },
];

const PHARMACY_TYPES: PharmacyType[] = [
  { id: 'officine', label: 'Pharmacie d’officine — Pharmacie classique ouverte au public' },
  { id: 'hospitaliere', label: 'Pharmacie hospitalière — Approvisionnement des services médicaux' },
  { id: 'communautaire', label: 'Pharmacie communautaire — Membres et prix préférentiels' },
  { id: 'grossiste', label: 'Pharmacie grossiste-répartiteur — Distribution en gros' },
  { id: 'clinique', label: 'Pharmacie de clinique — Pharmacie interne à une clinique' },
  { id: 'specialisee', label: 'Pharmacie spécialisée — Oncologie, diabète, dermatologie, etc.' },
  { id: 'preparation_magistrale', label: 'Pharmacie de préparation magistrale — Préparations personnalisées' },
  { id: 'en_ligne', label: 'Pharmacie en ligne — Vente sur Internet selon la réglementation' },
  { id: 'humanitaire', label: 'Pharmacie humanitaire — ONG et programmes humanitaires' },
  { id: 'veterinaire', label: 'Pharmacie vétérinaire — Médicaments pour animaux' },
];

const validatePhone = (phone: string): boolean => {
  const cleaned = phone.replace(/\D/g, '');
  return cleaned.length >= 9 && cleaned.length <= 12;
};

const formatPhone = (phone: string): string => {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 9) return cleaned;
  if (cleaned.length === 11 && cleaned.startsWith('243')) return cleaned;
  if (cleaned.length === 12 && cleaned.startsWith('243')) return cleaned.slice(1);
  return cleaned;
};

// Validation du mot de passe selon les règles backend
const validatePassword = (password: string): PasswordValidation => {
  return {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
  };
};

const isPasswordValid = (validation: PasswordValidation): boolean => {
  return validation.length && validation.uppercase && validation.lowercase && validation.number;
};

export default function Register(): React.ReactElement {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [step, setStep] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [conflict, setConflict] = useState<ConflictError | null>(null);
  const [pendingSession, setPendingSession] = useState<{ user: any; access_token: string; refresh_token?: string } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<string>('mobile_money');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [paymentSubmitted, setPaymentSubmitted] = useState<boolean>(false);
  const [categoryName, setCategoryName] = useState<string>('');
  const [createdCategories, setCreatedCategories] = useState<string[]>([]);
  const [categorySaving, setCategorySaving] = useState<boolean>(false);
  const [passwordError, setPasswordError] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);
  const [passwordValidation, setPasswordValidation] = useState<PasswordValidation>({
    length: false,
    uppercase: false,
    lowercase: false,
    number: false,
  });
  
  // État pour les vérifications de disponibilité en temps réel
  const [availability, setAvailability] = useState<AvailabilityCheck>({
    email: null,
    pharmacy_name: null,
    phone: null,
  });
  const [checkingAvailability, setCheckingAvailability] = useState<{
    email: boolean;
    pharmacy_name: boolean;
    phone: boolean;
  }>({
    email: false,
    pharmacy_name: false,
    phone: false,
  });
  
  const [formData, setFormData] = useState<FormData>({
    email: '',
    password: '',
    confirm_password: '',
    admin_telephone: '',
    nom_complet: '',
    nom_pharmacie: '',
    ville: '',
    adresse: '',
    heure_debut: '08:00',
    heure_fin: '20:00',
    jours_service: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    telephone: '',
    type_pharmacie: 'officine',
    pays: 'CD',
    plan: 'starter',
    plan_name: 'Starter',
    subscription_months: 3,
    manager_nom_complet: '',
    manager_email: '',
    manager_telephone: '',
    manager_password: '',
    manager_confirm_password: '',
    branch_name: 'Succursale principale',
    branch_heure_debut: '08:00',
    branch_heure_fin: '20:00',
    branch_jours_service: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  });

  // Debounce timers
  const [emailTimeout, setEmailTimeout] = useState<NodeJS.Timeout | null>(null);
  const [pharmacyNameTimeout, setPharmacyNameTimeout] = useState<NodeJS.Timeout | null>(null);
  const [phoneTimeout, setPhoneTimeout] = useState<NodeJS.Timeout | null>(null);

  // Validation du mot de passe en temps réel
  useEffect(() => {
    const validation = validatePassword(formData.password);
    setPasswordValidation(validation);
    
    if (formData.password || formData.confirm_password) {
      if (formData.password.length > 0 && !validation.length) {
        setPasswordError('Le mot de passe doit contenir au moins 8 caractères');
      } else if (!validation.uppercase) {
        setPasswordError('Le mot de passe doit contenir au moins une majuscule');
      } else if (!validation.lowercase) {
        setPasswordError('Le mot de passe doit contenir au moins une minuscule');
      } else if (!validation.number) {
        setPasswordError('Le mot de passe doit contenir au moins un chiffre');
      } else if (formData.confirm_password && formData.password !== formData.confirm_password) {
        setPasswordError('Les mots de passe ne correspondent pas');
      } else {
        setPasswordError('');
      }
    } else {
      setPasswordError('');
    }
  }, [formData.password, formData.confirm_password]);

  // Mise à jour du plan_name
  useEffect(() => {
    const selectedPlan = PLANS.find(p => p.id === formData.plan);
    if (selectedPlan) {
      setFormData(prev => ({ ...prev, plan_name: selectedPlan.name }));
    }
  }, [formData.plan]);

  // Vérification de disponibilité en temps réel - EMAIL
  const checkEmailAvailability = useCallback(async (email: string) => {
    if (!email || email.length < 3) return;
    
    setCheckingAvailability(prev => ({ ...prev, email: true }));
    try {
      const result = await authService.checkAvailability({ email });
      
      if (result && result.checks) {
        const emailCheck = result.checks.find(c => c.field === 'email');
        if (emailCheck) {
          setAvailability(prev => ({
            ...prev,
            email: {
              available: emailCheck.available,
              message: emailCheck.message
            }
          }));
          
          if (!emailCheck.available && result.suggestions) {
            const emailSuggestion = result.suggestions.find(s => s.field === 'email');
            if (emailSuggestion) {
              setConflict({
                error: 'email_already_used',
                message: emailCheck.message,
                suggestion: emailSuggestion.message
              });
            }
          } else if (emailCheck.available && conflict?.error === 'email_already_used') {
            setConflict(null);
          }
        }
      }
    } catch (error) {
      console.error('Erreur vérification email:', error);
      setAvailability(prev => ({
        ...prev,
        email: { available: true, message: "Vérification temporairement indisponible" }
      }));
    } finally {
      setCheckingAvailability(prev => ({ ...prev, email: false }));
    }
  }, [conflict]);

  // Vérification de disponibilité - NOM PHARMACIE
  const checkPharmacyNameAvailability = useCallback(async (name: string) => {
    if (!name || name.length < 2) return;
    
    setCheckingAvailability(prev => ({ ...prev, pharmacy_name: true }));
    try {
      const result = await authService.checkAvailability({ pharmacy_name: name });
      
      if (result && result.checks) {
        const pharmacyCheck = result.checks.find(c => c.field === 'pharmacy_name');
        if (pharmacyCheck) {
          setAvailability(prev => ({
            ...prev,
            pharmacy_name: {
              available: pharmacyCheck.available,
              message: pharmacyCheck.message,
              alternatives: result.suggestions?.find(s => s.field === 'pharmacy_name')?.alternatives
            }
          }));
          
          if (!pharmacyCheck.available) {
            const suggestion = result.suggestions?.find(s => s.field === 'pharmacy_name');
            if (suggestion && suggestion.alternatives && suggestion.alternatives.length > 0) {
              setConflict({
                error: 'pharmacy_name_exists',
                message: pharmacyCheck.message,
                suggestion: suggestion.alternatives[0]
              });
            }
          } else if (conflict?.error === 'pharmacy_name_exists') {
            setConflict(null);
          }
        }
      }
    } catch (error) {
      console.error('Erreur vérification nom pharmacie:', error);
      setAvailability(prev => ({
        ...prev,
        pharmacy_name: { available: true, message: "Vérification temporairement indisponible" }
      }));
    } finally {
      setCheckingAvailability(prev => ({ ...prev, pharmacy_name: false }));
    }
  }, [conflict]);

  // Vérification de disponibilité - TELEPHONE
  const checkPhoneAvailability = useCallback(async (phone: string) => {
    if (!phone || phone.length < 6) return;
    
    setCheckingAvailability(prev => ({ ...prev, phone: true }));
    try {
      const result = await authService.checkPhoneExists(phone);
      
      setAvailability(prev => ({
        ...prev,
        phone: {
          available: !result.exists,
          message: result.exists ? 'Ce numéro est déjà utilisé' : 'Numéro disponible'
        }
      }));
      
      if (result.exists) {
        setConflict({
          error: 'phone_already_used',
          message: result.message || 'Ce numéro de téléphone est déjà utilisé',
          suggestion: result.email_hint || 'Utilisez un autre numéro'
        });
      } else if (conflict?.error === 'phone_already_used') {
        setConflict(null);
      }
    } catch (error) {
      console.error('Erreur vérification téléphone:', error);
      setAvailability(prev => ({
        ...prev,
        phone: { available: true, message: "Vérification temporairement indisponible" }
      }));
    } finally {
      setCheckingAvailability(prev => ({ ...prev, phone: false }));
    }
  }, [conflict]);

  // Debounced checks
  useEffect(() => {
    if (emailTimeout) clearTimeout(emailTimeout);
    const timeout = setTimeout(() => {
      if (formData.email) {
        checkEmailAvailability(formData.email);
      }
    }, 500);
    setEmailTimeout(timeout);
    
    return () => clearTimeout(timeout);
  }, [formData.email, checkEmailAvailability]);

  useEffect(() => {
    if (pharmacyNameTimeout) clearTimeout(pharmacyNameTimeout);
    const timeout = setTimeout(() => {
      if (formData.nom_pharmacie) {
        checkPharmacyNameAvailability(formData.nom_pharmacie);
      }
    }, 500);
    setPharmacyNameTimeout(timeout);
    
    return () => clearTimeout(timeout);
  }, [formData.nom_pharmacie, checkPharmacyNameAvailability]);

  useEffect(() => {
    if (phoneTimeout) clearTimeout(phoneTimeout);
    const timeout = setTimeout(() => {
      if (formData.telephone && formData.telephone.length >= 6) {
        checkPhoneAvailability(formData.telephone);
      }
    }, 500);
    setPhoneTimeout(timeout);
    
    return () => clearTimeout(timeout);
  }, [formData.telephone, checkPhoneAvailability]);

  const updateFormField = useCallback(<K extends keyof FormData>(field: K, value: FormData[K]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (field !== 'email' && field !== 'nom_pharmacie' && field !== 'telephone') {
      setConflict(null);
    }
  }, []);

  // Étape 1 : informations de la pharmacie
  const isStep1Valid = (): boolean => {
    const pharmacyNameValid = availability.pharmacy_name === null || availability.pharmacy_name?.available === true;
    const phoneValid = availability.phone === null || (availability.phone?.available === true && validatePhone(formData.telephone));
    return formData.nom_pharmacie.trim() !== '' && formData.ville.trim() !== '' &&
      formData.adresse.trim() !== '' && formData.jours_service.length > 0 &&
      formData.telephone.trim() !== '' && pharmacyNameValid && phoneValid &&
      formData.heure_debut < formData.heure_fin;
  };

  // Étape 2 : compte administrateur
  const isStep2Valid = (): boolean => {
    const emailValid = availability.email === null || availability.email?.available === true;
    return formData.nom_complet.trim() !== '' && formData.email.trim() !== '' &&
      validatePhone(formData.admin_telephone) && isPasswordValid(passwordValidation) && formData.password === formData.confirm_password && emailValid;
  };

  const isStep4Valid = (): boolean => {
    return formData.branch_name.trim() !== '' && formData.manager_nom_complet.trim() !== '' &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.manager_email) &&
      validatePhone(formData.manager_telephone) && formData.manager_password.length >= 8 &&
      /[A-Z]/.test(formData.manager_password) && /[a-z]/.test(formData.manager_password) &&
      /[0-9]/.test(formData.manager_password) &&
      formData.manager_password === formData.manager_confirm_password &&
      formData.branch_jours_service.length > 0 && formData.branch_heure_debut < formData.branch_heure_fin;
  };

  // Vérifier si l'étape 3 est valide
  const isStep3Valid = (): boolean => {
    return formData.plan !== '';
  };

  // Debug logging
  useEffect(() => {
    console.log('🔍 Debug validation:', {
      step: step,
      email: { value: formData.email, availability: availability.email },
      password: { valid: isPasswordValid(passwordValidation), matches: formData.password === formData.confirm_password },
      nom_complet: !!formData.nom_complet,
      nom_pharmacie: !!formData.nom_pharmacie,
      ville: !!formData.ville,
      telephone: { value: formData.telephone, valid: validatePhone(formData.telephone), availability: availability.phone },
      isStep1Valid: isStep1Valid(),
      isStep2Valid: isStep2Valid()
    });
  }, [formData, availability, step, passwordValidation]);

  const handleNextStep = (): void => {
    if (step === 1) {
      if (isStep1Valid()) setStep(2);
      else if (availability.pharmacy_name?.available === false) {
        setConflict({ error: 'pharmacy_name_exists', message: 'Ce nom de pharmacie est déjà utilisé', suggestion: availability.pharmacy_name.alternatives?.[0] || 'Ajoutez votre localisation' });
      } else if (availability.phone?.available === false) {
        setConflict({ error: 'phone_already_used', message: 'Ce numéro de téléphone est déjà utilisé', suggestion: 'Utilisez un autre numéro' });
      } else if (!validatePhone(formData.telephone)) alert('Numéro de téléphone invalide (9-12 chiffres requis)');
      else if (formData.heure_debut >= formData.heure_fin) alert("L'heure de fin doit être postérieure à l'heure de début.");
    } else if (step === 2) {
      if (isStep2Valid()) setStep(3);
      else if (availability.email?.available === false) setPasswordError('Veuillez utiliser un email non utilisé');
      else if (!isPasswordValid(passwordValidation)) setPasswordError('Veuillez respecter toutes les règles de sécurité du mot de passe');
      else if (formData.password !== formData.confirm_password) setPasswordError('Les mots de passe ne correspondent pas');
    } else if (step === 3 && isStep3Valid()) {
      setStep(4);
    }
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    
    if (step < 4) {
      handleNextStep();
      return;
    }

    if (!isStep1Valid() || !isStep2Valid() || !isStep3Valid() || !isStep4Valid()) {
      if (!isStep1Valid()) setStep(1);
      else if (!isStep2Valid()) setStep(2);
      else if (!isStep3Valid()) setStep(3);
      else setStep(4);
      return;
    }

    setLoading(true);
    setConflict(null);

    try {
      // Préparer les données pour l'API selon le schema TenantRegisterSchema
      const submissionData = {
        email: formData.email.toLowerCase().trim(),
        password: formData.password,
        confirm_password: formData.confirm_password,
        admin_telephone: formatPhone(formData.admin_telephone),
        nom_complet: formData.nom_complet.trim(),
        nom_pharmacie: formData.nom_pharmacie.trim(),
        ville: formData.ville.trim(),
        adresse: formData.adresse.trim(),
        heure_debut: formData.heure_debut,
        heure_fin: formData.heure_fin,
        jours_service: formData.jours_service,
        telephone: formatPhone(formData.telephone),
        type_pharmacie: formData.type_pharmacie,
        plan: formData.plan,
        plan_name: formData.plan_name,
        subscription_months: formData.subscription_months,
        pays: formData.pays,
        manager_nom_complet: formData.manager_nom_complet.trim(),
        manager_email: formData.manager_email.toLowerCase().trim(),
        manager_telephone: formatPhone(formData.manager_telephone),
        manager_password: formData.manager_password,
        manager_confirm_password: formData.manager_confirm_password,
        branch_name: formData.branch_name.trim(),
        branch_address: formData.adresse.trim(),
        branch_city: formData.ville.trim(),
        branch_heure_debut: formData.branch_heure_debut,
        branch_heure_fin: formData.branch_heure_fin,
        branch_jours_service: formData.branch_jours_service
      };

      await authService.register(submissionData);
      // Connexion immédiate afin de réaliser les étapes paiement et catalogue.
      const loginResponse = await authService.login({ email: formData.email, password: formData.password });
      if (!loginResponse.access_token) throw new Error('Compte créé, mais connexion automatique impossible. Connectez-vous manuellement.');
      // Conserver le token temporairement pour les appels API des étapes 5 et 6,
      // sans déclencher la redirection globale avant la fin de l'inscription.
      setPendingSession(loginResponse);
      localStorage.setItem('access_token', loginResponse.access_token);
      if (loginResponse.refresh_token) localStorage.setItem('refresh_token', loginResponse.refresh_token);
      setStep(5);
      
    } catch (error: any) {
      const errorData = error.response?.data?.detail;
      
      if (errorData && typeof errorData === 'object') {
        setConflict(errorData);
        
        if (errorData.error === 'pharmacy_name_exists' || errorData.error === 'phone_already_used') {
          setStep(1);
        } else if (errorData.error === 'manager_email_already_used') {
          setStep(4);
        } else if (errorData.error === 'email_already_used') {
          setStep(2);
        } else if (errorData.error === 'tenant_creation_failed' || 
                   errorData.error === 'admin_creation_failed' ||
                   errorData.error === 'pharmacy_creation_failed' ||
                   errorData.error === 'association_failed' ||
                   errorData.error === 'subscription_creation_failed' ||
                   errorData.error === 'database_error') {
          alert(`${errorData.message}\n${errorData.suggestion || 'Contactez le support'}`);
        }
      } else {
        const errorMessage = typeof errorData === 'string' 
          ? errorData 
          : "Erreur lors de l'inscription. Veuillez réessayer.";
        alert(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const finishRegistration = (destination: '/dashboard' | '/stock') => {
    if (pendingSession) {
      setAuth(pendingSession.user, pendingSession.access_token, pendingSession.refresh_token);
    }
    navigate(destination);
  };

  const handleSuggestionClick = useCallback((suggestion: string): void => {
    updateFormField('nom_pharmacie', suggestion);
    setTimeout(() => {
      checkPharmacyNameAvailability(suggestion);
    }, 100);
  }, [updateFormField, checkPharmacyNameAvailability]);

  const ValidationItem = ({ label, isValid }: { label: string; isValid: boolean }) => (
    <li className={`flex items-center gap-2 text-xs ${isValid ? 'text-green-600' : 'text-slate-400'}`}>
      {isValid ? (
        <Check className="w-3 h-3 text-green-500" />
      ) : (
        <X className="w-3 h-3 text-slate-300" />
      )}
      <span className={isValid ? 'text-green-700' : 'text-slate-500'}>{label}</span>
    </li>
  );

  const AvailabilityIndicator = ({ 
    isAvailable, 
    isChecking, 
    message 
  }: { 
    isAvailable: boolean | null; 
    isChecking: boolean; 
    message: string | null;
  }) => {
    if (isChecking) {
      return (
        <div className="flex items-center gap-1 mt-1">
          <Loader2 className="w-3 h-3 animate-spin text-slate-400" />
          <span className="text-xs text-slate-400">Vérification...</span>
        </div>
      );
    }
    
    if (isAvailable === null) return null;
    
    return (
      <div className={`flex items-center gap-1 mt-1 ${isAvailable ? 'text-green-600' : 'text-orange-600'}`}>
        {isAvailable ? (
          <CheckCircle2 className="w-3 h-3" />
        ) : (
          <AlertCircle className="w-3 h-3" />
        )}
        <span className="text-xs">{message}</span>
      </div>
    );
  };


  return (
    <div className="min-h-screen bg-linear-to-br from-blue-50 via-indigo-50 to-purple-50 flex flex-col items-center justify-center p-4 font-sans">
      <div className="max-w-5xl w-full grid md:grid-cols-12 bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100">
        
        {/* Sidebar avec offres d’abonnement */}
        <div className="md:col-span-4 bg-linear-to-br from-blue-600 to-indigo-700 p-8 text-white flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 w-40 h-40 bg-white/10 rounded-full -mr-20 -mt-20"></div>
          <div className="absolute bottom-0 left-0 w-40 h-40 bg-white/10 rounded-full -ml-20 -mb-20"></div>
          
          <div>
            <div className="text-2xl font-bold tracking-tighter mb-8 flex items-center gap-2">
              <span className="bg-white rounded-xl p-1.5 h-11 w-11 flex items-center justify-center"><img src="/logo-icon.png" alt="" className="h-full w-full object-contain" /></span>
              Medigest
            </div>
            
            <div className="bg-linear-to-r from-yellow-400 to-orange-500 text-gray-900 p-4 rounded-xl mb-8 shadow-lg transform hover:scale-105 transition-transform">
              <div className="flex items-center gap-3">
                <div className="bg-white/30 p-2 rounded-full">
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-black text-sm uppercase tracking-wider">Offre Spéciale</p>
                  <p className="text-xl font-black">INSCRIPTION GRATUITE</p>
                </div>
              </div>
              <div className="mt-2 text-xs opacity-90 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>Inscription gratuite • Abonnement payé séparément</span>
              </div>
            </div>

            <div className="space-y-6 relative z-10">
              {[
                { s: 1, t: "Pharmacie", d: "Établissement et horaires", icon: Building2 },
                { s: 2, t: "Administrateur", d: "Vos accès personnels", icon: User },
                { s: 3, t: "Abonnement", d: "Offre et durée en USD", icon: Gift },
                { s: 4, t: "Succursale et gérant", d: "Responsable de la succursale", icon: Store },
                { s: 5, t: "Paiement", d: "Activation de l'abonnement", icon: ShieldCheck },
                { s: 6, t: "Produits", d: "Catégories et catalogue", icon: Package }
              ].map((item) => {
                const Icon = item.icon;
                const isActive = step === item.s;
                const isCompleted = step > item.s;
                
                return (
                  <div key={item.s} className={`flex gap-4 items-center transition-all duration-300 ${isActive ? 'opacity-100 scale-105' : 'opacity-50'}`}>
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center border-2 transition-all ${
                      isActive 
                        ? 'bg-white text-blue-600 border-white shadow-lg' 
                        : isCompleted 
                          ? 'bg-green-500 text-white border-green-500' 
                          : 'border-white/30'
                    }`}>
                      {isCompleted ? <CheckCircle2 size={18}/> : <Icon size={18} />}
                    </div>
                    <div>
                      <p className="text-sm font-bold">{item.t}</p>
                      <p className="text-[10px] uppercase tracking-wider font-medium text-blue-100">{item.d}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-8 space-y-3">
              {[
                'Création du compte gratuite',
                'Un abonnement par succursale',
                'Un mois bonus selon la durée',
                'Aucun essai gratuit'
              ].map((avantage, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs text-blue-100">
                  <BadgeCheck className="w-4 h-4 text-yellow-400" />
                  <span>{avantage}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 text-xs text-blue-100 font-medium leading-relaxed bg-white/10 p-3 rounded-xl backdrop-blur-sm">
            <ShieldCheck className="inline mr-2 mb-1" size={14} />
            Sécurité bancaire. Données chiffrées. Paiement sécurisé de l’abonnement.
          </div>
        </div>

        {/* Formulaire */}
        <div className="md:col-span-8 p-8 md:p-12">
          <form onSubmit={handleSubmit} className="space-y-6">
            
            {/* ÉTAPE 2 : ADMIN */}
            {step === 2 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="flex items-center gap-3 mb-6">
                  <div className="bg-blue-100 p-2 rounded-xl">
                    <User className="text-blue-600" size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-slate-800">Créez votre accès admin</h2>
                    <p className="text-sm text-slate-500">Informations du compte principal</p>
                  </div>
                </div>
                
                {conflict?.error === 'email_already_used' && (
                  <div className="mb-6 p-4 bg-orange-50 border border-orange-100 rounded-xl flex items-start gap-3">
                    <AlertCircle className="text-orange-500 shrink-0" size={20} />
                    <div>
                      <p className="text-sm font-bold text-orange-800">{conflict.message}</p>
                      <p className="text-xs text-orange-600 mt-1">{conflict.suggestion}</p>
                      <Link to="/login" className="text-sm text-orange-700 underline flex items-center mt-2 font-medium">
                        Se connecter à ce compte <ChevronRight size={14} />
                      </Link>
                    </div>
                  </div>
                )}

                <div className="grid gap-4">
                  <div className="relative group">
                    <User className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                    <input 
                      required 
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all" 
                      placeholder="Nom complet"
                      value={formData.nom_complet}
                      onChange={e => updateFormField('nom_complet', e.target.value)}
                    />
                  </div>
                  
                  <div>
                    <div className="relative group">
                      <Mail className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                      <input 
                        required 
                        type="email"
                        className={`w-full pl-10 pr-4 py-3 rounded-xl border outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all ${
                          conflict?.error === 'email_already_used' ? 'border-orange-300' : 
                          availability.email?.available === false ? 'border-orange-300' :
                          availability.email?.available === true ? 'border-green-500' : 'border-slate-200'
                        }`}
                        placeholder="Email professionnel"
                        value={formData.email}
                        onChange={e => updateFormField('email', e.target.value)}
                      />
                    </div>
                    <AvailabilityIndicator 
                      isAvailable={availability.email?.available ?? null}
                      isChecking={checkingAvailability.email}
                      message={availability.email?.message || null}
                    />
                  </div>
                  
                  <div className="relative group">
                    <Phone className="absolute left-3 top-3 text-slate-400" size={18} />
                    <input required type="tel" placeholder="Téléphone de l'administrateur" className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 outline-none focus:ring-2 focus:ring-blue-500" value={formData.admin_telephone} onChange={e => updateFormField('admin_telephone', e.target.value)} />
                  </div>
                  <div>
                    <div className="relative group">
                      <Lock className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                      <input 
                        required 
                        type={showPassword ? "text" : "password"}
                        placeholder="Mot de passe"
                        className={`w-full pl-10 pr-12 py-3 rounded-xl border outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all ${
                          passwordError && formData.password ? 'border-red-300' : 'border-slate-200'
                        } ${isPasswordValid(passwordValidation) && formData.password ? 'border-green-500' : ''}`}
                        value={formData.password}
                        onChange={e => updateFormField('password', e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    
                    {formData.password && (
                      <div className="mt-2">
                        <div className="flex gap-1 h-1.5 mb-2">
                          <div className={`flex-1 rounded-full transition-all ${
                            passwordValidation.length ? 'bg-green-500' : 'bg-slate-200'
                          }`} />
                          <div className={`flex-1 rounded-full transition-all ${
                            passwordValidation.uppercase ? 'bg-green-500' : 'bg-slate-200'
                          }`} />
                          <div className={`flex-1 rounded-full transition-all ${
                            passwordValidation.lowercase ? 'bg-green-500' : 'bg-slate-200'
                          }`} />
                          <div className={`flex-1 rounded-full transition-all ${
                            passwordValidation.number ? 'bg-green-500' : 'bg-slate-200'
                          }`} />
                        </div>
                        
                        <ul className="grid grid-cols-2 gap-1 mt-2">
                          <ValidationItem label="8 caractères minimum" isValid={passwordValidation.length} />
                          <ValidationItem label="Une majuscule" isValid={passwordValidation.uppercase} />
                          <ValidationItem label="Une minuscule" isValid={passwordValidation.lowercase} />
                          <ValidationItem label="Un chiffre" isValid={passwordValidation.number} />
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="relative group">
                    <Lock className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                    <input 
                      required 
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="Confirmer le mot de passe"
                      className={`w-full pl-10 pr-12 py-3 rounded-xl border outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all ${
                        formData.confirm_password && formData.password !== formData.confirm_password ? 'border-red-300' : 
                        formData.confirm_password && formData.password === formData.confirm_password ? 'border-green-500' : 'border-slate-200'
                      }`}
                      value={formData.confirm_password}
                      onChange={e => updateFormField('confirm_password', e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                    >
                      {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  
                  {passwordError && (
                    <p className="text-xs text-red-500 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      {passwordError}
                    </p>
                  )}
                  
                  {isPasswordValid(passwordValidation) && formData.confirm_password === formData.password && formData.confirm_password && (
                    <p className="text-xs text-green-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Mot de passe valide
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ÉTAPE 1 : PHARMACIE */}
            {step === 1 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="flex items-center gap-3 mb-6">
                  <div className="bg-blue-100 p-2 rounded-xl">
                    <Building2 className="text-blue-600" size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-slate-800">Détails de l'établissement</h2>
                    <p className="text-sm text-slate-500">Informations de votre pharmacie</p>
                  </div>
                </div>
                
                {conflict?.error === 'pharmacy_name_exists' && conflict.suggestion && (
                  <div className="mb-6 p-4 bg-blue-50 border border-blue-100 rounded-xl">
                    <p className="text-sm font-bold text-blue-800 mb-2">{conflict.message}</p>
                    <div className="flex flex-wrap gap-2">
                      <button 
                        type="button"
                        onClick={() => handleSuggestionClick(conflict.suggestion!)}
                        className="text-xs bg-white border border-blue-200 text-blue-600 px-3 py-1.5 rounded-full hover:bg-blue-600 hover:text-white transition-colors"
                      >
                        Utiliser : {conflict.suggestion}
                      </button>
                      {availability.pharmacy_name?.alternatives?.map((alt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSuggestionClick(alt)}
                          className="text-xs bg-white border border-blue-200 text-blue-600 px-3 py-1.5 rounded-full hover:bg-blue-600 hover:text-white transition-colors"
                        >
                          {alt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {conflict?.error === 'phone_already_used' && (
                  <div className="mb-6 p-4 bg-orange-50 border border-orange-100 rounded-xl">
                    <p className="text-sm font-bold text-orange-800">{conflict.message}</p>
                    <p className="text-xs text-orange-600 mt-1">{conflict.suggestion}</p>
                  </div>
                )}

                <div className="grid gap-4">
                  <div>
                    <div className="relative group">
                      <Building2 className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                      <input 
                        required
                        className={`w-full pl-10 pr-4 py-3 rounded-xl border outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all ${
                          conflict?.error === 'pharmacy_name_exists' ? 'border-orange-300' :
                          availability.pharmacy_name?.available === false ? 'border-orange-300' :
                          availability.pharmacy_name?.available === true ? 'border-green-500' : 'border-slate-200'
                        }`}
                        placeholder="Nom de la pharmacie"
                        value={formData.nom_pharmacie}
                        onChange={e => updateFormField('nom_pharmacie', e.target.value)}
                      />
                    </div>
                    <AvailabilityIndicator 
                      isAvailable={availability.pharmacy_name?.available ?? null}
                      isChecking={checkingAvailability.pharmacy_name}
                      message={availability.pharmacy_name?.message || null}
                    />
                  </div>

                  <div className="relative group">
                    <Stethoscope className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                    <select 
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all appearance-none bg-white"
                      value={formData.type_pharmacie}
                      onChange={e => updateFormField('type_pharmacie', e.target.value)}
                    >
                      {PHARMACY_TYPES.map(t => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="relative group">
                      <MapPin className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                      <input 
                        required
                        className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                        placeholder="Ville"
                        value={formData.ville}
                        onChange={e => updateFormField('ville', e.target.value)}
                      />
                    </div>
                    <div>
                      <div className="relative group">
                        <Phone className="absolute left-3 top-3 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={18} />
                        <input 
                          required
                          className={`w-full pl-10 pr-4 py-3 rounded-xl border outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all ${
                            conflict?.error === 'phone_already_used' ? 'border-orange-300' :
                            availability.phone?.available === false ? 'border-orange-300' :
                            availability.phone?.available === true ? 'border-green-500' : 'border-slate-200'
                          }`}
                          placeholder="Téléphone (ex: 0812345678)"
                          value={formData.telephone}
                          onChange={e => updateFormField('telephone', e.target.value)}
                        />
                      </div>
                      <AvailabilityIndicator 
                        isAvailable={availability.phone?.available ?? null}
                        isChecking={checkingAvailability.phone}
                        message={availability.phone?.message || null}
                      />
                    </div>
                  </div>
                  <div className="mt-4">
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Adresse complète</label>
                    <input
                      required
                      value={formData.adresse}
                      onChange={(e) => updateFormField('adresse', e.target.value)}
                      placeholder="Rue, numéro, quartier..."
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-slate-700">Heure de début</label>
                      <input type="time" value={formData.heure_debut} onChange={(e) => updateFormField('heure_debut', e.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-slate-700">Heure de fin</label>
                      <input type="time" value={formData.heure_fin} onChange={(e) => updateFormField('heure_fin', e.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3" />
                    </div>
                  </div>
                  <div className="mt-4">
                    <label className="mb-2 block text-sm font-semibold text-slate-700">Jours de service</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        ['monday','Lundi'],['tuesday','Mardi'],['wednesday','Mercredi'],['thursday','Jeudi'],
                        ['friday','Vendredi'],['saturday','Samedi'],['sunday','Dimanche']
                      ].map(([day,label]) => (
                        <label key={day} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm">
                          <input
                            type="checkbox"
                            checked={formData.jours_service.includes(day)}
                            onChange={(e) => updateFormField('jours_service', e.target.checked
                              ? [...formData.jours_service, day]
                              : formData.jours_service.filter((value) => value !== day))}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ÉTAPE 3 : OFFRE D’ABONNEMENT */}
            {step === 3 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="bg-linear-to-r from-green-500 to-emerald-600 text-white p-6 rounded-2xl mb-8 shadow-lg">
                  <div className="flex items-center justify-between flex-wrap gap-4">
                    <div className="flex items-center gap-4">
                      <div className="bg-white/20 p-3 rounded-full">
                        <Gift className="w-8 h-8" />
                      </div>
                      <div>
                        <h3 className="text-xl font-black flex items-center gap-2">
                          <Sparkles className="w-5 h-5" />
                          INSCRIPTION GRATUITE
                          <Sparkles className="w-5 h-5" />
                        </h3>
                        <p className="text-sm opacity-90 flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          La création du compte est gratuite. L’abonnement choisi est payable séparément.
                        </p>
                      </div>
                    </div>
                    <div className="bg-white/20 px-4 py-2 rounded-full text-sm font-bold">
                      Aucun frais d’inscription
                    </div>
                  </div>
                </div>

                <h2 className="text-2xl font-bold text-slate-800 mb-2">Choisissez votre plan</h2>
                <p className="text-sm text-slate-500 mb-6">
                  Choisissez votre offre. Le paiement initial couvre 3 mois et ajoute 1 mois bonus.
                </p>
                
                <div className="mb-6 rounded-xl border border-blue-100 bg-blue-50 p-4">
                  <p className="mb-3 text-sm font-semibold text-slate-700">Durée du premier abonnement</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[3, 6, 12, 36].map((months) => (
                      <button
                        key={months}
                        type="button"
                        onClick={() => updateFormField('subscription_months', months)}
                        className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
                          formData.subscription_months === months
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {months === 12 ? '1 an' : months === 36 ? '3 ans' : `${months} mois`}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-600">Tarif en USD. Un mois bonus est ajouté à cette première activation.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {PLANS.map(plan => {
                    const Icon = plan.icon;
                    const isSelected = formData.plan === plan.id;
                    
                    return (
                      <div 
                        key={plan.id} 
                        onClick={() => {
                          updateFormField('plan', plan.id);
                          updateFormField('plan_name', plan.name);
                        }}
                        className={`relative p-5 rounded-2xl border-2 cursor-pointer transition-all duration-300 flex flex-col ${
                          isSelected 
                            ? 'border-blue-600 bg-blue-50/50 shadow-xl scale-105 z-10' 
                            : 'border-slate-100 hover:border-slate-200 hover:shadow-lg bg-white'
                        } ${plan.popular ? 'ring-2 ring-yellow-400 ring-offset-2' : ''}`}
                      >
                        {plan.popular && (
                          <div className="absolute -top-3 left-1/2 transform -translate-x-1/2 bg-linear-to-r from-yellow-400 to-orange-500 text-white text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider whitespace-nowrap">
                            <Star className="inline w-3 h-3 mr-1" />
                            Le plus populaire
                          </div>
                        )}
                        
                        {isSelected && (
                          <div className="absolute -top-2 -right-2 bg-blue-600 text-white rounded-full p-1 shadow-lg">
                            <CheckCircle2 size={16} />
                          </div>
                        )}
                        
                        <div className="flex items-start justify-between mb-3">
                          <div className={`p-2 rounded-xl ${isSelected ? 'bg-blue-100' : 'bg-slate-100'}`}>
                            <Icon className={isSelected ? 'text-blue-600' : 'text-slate-600'} size={20} />
                          </div>
                          <div className="text-right">
                            <p className={`font-bold ${isSelected ? 'text-blue-700' : 'text-slate-800'}`}>
                              {plan.name}
                            </p>
                            <p className="text-xl font-black text-slate-900">
                              {plan.price}<span className="text-[10px] text-slate-400 font-normal">/mois</span>
                            </p>
                            <p className="mt-1 text-xs font-semibold text-blue-700">
                              Total : {(Number.parseFloat(plan.price) * formData.subscription_months).toFixed(2)} USD
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {formData.subscription_months} mois payés + 1 mois bonus
                            </p>
                          </div>
                        </div>
                        
                        <ul className="space-y-2 mb-4 flex-1">
                          {plan.features.map(feature => (
                            <li key={feature} className="flex items-start gap-2 text-[11px] text-slate-600">
                              <CheckCircle2 size={14} className="text-green-500 shrink-0 mt-0.5" />
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>

                        <div className="mt-auto pt-3 border-t border-dashed border-slate-200">
                          <div className="flex items-center justify-center gap-1 text-[10px] font-medium text-green-600 bg-green-50 py-2 rounded-lg">
                            <Gift size={12} />
                            <span>Abonnement sans période d'essai</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 bg-linear-to-r from-blue-50 to-indigo-50 p-4 rounded-xl border border-blue-100">
                  <div className="flex items-start gap-3">
                    <div className="bg-blue-100 p-2 rounded-full">
                      <Award className="w-4 h-4 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-blue-900 mb-1">
                        Votre inscription est gratuite
                      </p>
                      <p className="text-xs text-blue-700">
                        • Aucun frais de création de compte • Abonnement réglé séparément
                      </p>
                      <p className="text-xs text-blue-700 mt-1">
                        • Un mois bonus est ajouté à la durée payée • Aucun essai gratuit
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  <p className="text-[11px] text-slate-500 text-center">
                    Besoin d'une solution sur mesure pour une chaîne de plus de 10 pharmacies ? 
                    <button 
                      type="button"
                      className="text-blue-600 font-bold ml-1 hover:underline"
                      onClick={() => window.location.href = 'mailto:support@medigest.com'}
                    >
                      Contactez notre équipe
                    </button>
                  </p>
                </div>
              </div>
            )}
            
            {step === 4 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-5">
                <div className="flex items-center gap-3 mb-4">
                  <div className="bg-blue-100 p-2 rounded-xl"><Store className="text-blue-600" size={24} /></div>
                  <div><h2 className="text-2xl font-bold text-slate-800">Première succursale et son gérant</h2><p className="text-sm text-slate-500">Le gérant est un compte distinct de l'administrateur.</p></div>
                </div>
                {conflict?.error === 'manager_email_already_used' && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{conflict.message} {conflict.suggestion}</p>}
                <label className="block text-sm font-semibold text-slate-700">Nom de la succursale
                  <input required className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3" value={formData.branch_name} onChange={e => updateFormField('branch_name', e.target.value)} />
                </label>
                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <h3 className="font-bold text-slate-800">Compte du gérant</h3>
                  <input required placeholder="Nom complet du gérant" className="w-full rounded-xl border border-slate-200 px-4 py-3" value={formData.manager_nom_complet} onChange={e => updateFormField('manager_nom_complet', e.target.value)} />
                  <input required type="email" placeholder="Email du gérant" className="w-full rounded-xl border border-slate-200 px-4 py-3" value={formData.manager_email} onChange={e => updateFormField('manager_email', e.target.value)} />
                  <input required placeholder="Téléphone du gérant" className="w-full rounded-xl border border-slate-200 px-4 py-3" value={formData.manager_telephone} onChange={e => updateFormField('manager_telephone', e.target.value)} />
                  <input required type="password" placeholder="Mot de passe (8 caractères, majuscule, chiffre)" className="w-full rounded-xl border border-slate-200 px-4 py-3" value={formData.manager_password} onChange={e => updateFormField('manager_password', e.target.value)} />
                  <input required type="password" placeholder="Confirmer le mot de passe" className="w-full rounded-xl border border-slate-200 px-4 py-3" value={formData.manager_confirm_password} onChange={e => updateFormField('manager_confirm_password', e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm font-semibold text-slate-700">Heure de début<input type="time" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-3" value={formData.branch_heure_debut} onChange={e => updateFormField('branch_heure_debut', e.target.value)} /></label>
                  <label className="text-sm font-semibold text-slate-700">Heure de fin<input type="time" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-3" value={formData.branch_heure_fin} onChange={e => updateFormField('branch_heure_fin', e.target.value)} /></label>
                </div>
                <div><p className="mb-2 text-sm font-semibold text-slate-700">Jours de service de la succursale</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['monday','Lundi'],['tuesday','Mardi'],['wednesday','Mercredi'],['thursday','Jeudi'],['friday','Vendredi'],['saturday','Samedi'],['sunday','Dimanche']].map(([day,label]) => <label key={day} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm"><input type="checkbox" checked={formData.branch_jours_service.includes(day)} onChange={e => updateFormField('branch_jours_service', e.target.checked ? [...formData.branch_jours_service, day] : formData.branch_jours_service.filter(v => v !== day))}/>{label}</label>)}</div></div>
              </div>
            )}

            {step === 5 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-5">
                <div className="flex items-center gap-3"><div className="rounded-xl bg-blue-100 p-2"><ShieldCheck className="text-blue-600" size={24}/></div><div><h2 className="text-2xl font-bold text-slate-800">Paiement de l'abonnement</h2><p className="text-sm text-slate-500">Votre inscription est gratuite. L'activation intervient après vérification du paiement.</p></div></div>
                <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
                  <p className="text-sm text-slate-600">Montant à payer</p>
                  <p className="text-3xl font-black text-blue-800">{(Number.parseFloat(PLANS.find(p => p.id === formData.plan)?.price || '0') * formData.subscription_months).toFixed(2)} USD</p>
                  <p className="text-xs text-slate-600">{formData.subscription_months} mois payés + 1 mois bonus</p>
                </div>
                {paymentSubmitted ? <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900"><strong>Demande enregistrée.</strong> Le paiement est en attente de vérification. Vous pouvez préparer votre catalogue de produits.</div> : <>
                  <label className="block text-sm font-semibold text-slate-700">Mode de paiement<select className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}><option value="mobile_money">Mobile Money</option><option value="bank_transfer">Virement bancaire</option><option value="cash">Espèces / agence</option><option value="visa">Carte Visa</option></select></label>
                  <label className="block text-sm font-semibold text-slate-700">Référence de paiement (si disponible)<input className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3" value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder="Référence de transaction" /></label>
                  <p className="text-xs text-slate-500">Ne transmettez jamais votre mot de passe. Une référence ne constitue pas une preuve de paiement : le service doit confirmer la transaction.</p>
                </>}
              </div>
            )}

            {step === 6 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-5">
                <div className="flex items-center gap-3"><div className="rounded-xl bg-blue-100 p-2"><Package className="text-blue-600" size={24}/></div><div><h2 className="text-2xl font-bold text-slate-800">Préparer votre catalogue</h2><p className="text-sm text-slate-500">Créez vos catégories avant d'enregistrer les produits.</p></div></div>
                <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">Chaque nouveau produit doit être rattaché à une catégorie. Les applications Flutter historiques conservent leur compatibilité avec l'ancien champ texte de catégorie.</div>
                {paymentSubmitted && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Votre demande de paiement a été enregistrée et attend la vérification du SuperAdmin.</div>}
                <div className="flex gap-2"><input value={categoryName} onChange={e => setCategoryName(e.target.value)} placeholder="Ex. Médicaments, Parapharmacie..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-4 py-3"/><button type="button" disabled={!categoryName.trim() || categorySaving} onClick={async () => { setCategorySaving(true); try { const response = await api.post('/categories/', { name: categoryName.trim(), is_active: true }); setCreatedCategories(prev => [...prev, response.data.name || categoryName.trim()]); setCategoryName(''); } catch (err: any) { alert(err.response?.data?.detail || 'Impossible de créer cette catégorie.'); } finally { setCategorySaving(false); } }} className="rounded-xl bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-50">{categorySaving ? '...' : 'Créer'}</button></div>
                {createdCategories.length > 0 && <ul className="space-y-2">{createdCategories.map(name => <li key={name} className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800"><CheckCircle2 size={16}/>{name}</li>)}</ul>}
                <div className="rounded-xl border border-slate-200 p-4"><p className="font-semibold text-slate-800">Vous pourrez ensuite :</p><ul className="mt-2 list-disc pl-5 text-sm text-slate-600"><li>Importer un fichier de produits depuis le module Stock</li><li>Enregistrer les produits un par un</li><li>Associer chaque produit à une catégorie existante</li></ul></div>
              </div>
            )}

            <div className="pt-6 flex items-center justify-between border-t border-slate-100">
              {step > 1 && step <= 4 && (
                <button 
                  type="button" 
                  onClick={() => setStep(step - 1)} 
                  className="text-sm font-bold text-slate-400 hover:text-slate-600 flex items-center gap-1 transition-colors"
                  disabled={loading}
                >
                  <ChevronRight className="rotate-180" size={16} />
                  Retour
                </button>
              )}
              
              {step < 4 ? (
                <button 
                  type="button"
                  onClick={handleNextStep}
                  disabled={
                    loading || 
                    (step === 1 && !isStep1Valid()) ||
                    (step === 2 && !isStep2Valid()) ||
                    (step === 3 && !isStep3Valid())
                  }
                  className={`bg-linear-to-r from-blue-600 to-indigo-600 text-white px-8 py-3 rounded-xl font-bold flex items-center gap-2 hover:from-blue-700 hover:to-indigo-700 transition-all shadow-lg shadow-blue-200 disabled:opacity-50 disabled:cursor-not-allowed ${
                    step === 1 ? 'ml-auto' : ''
                  }`}
                >
                  Continuer
                  <ArrowRight size={18} />
                </button>
              ) : step === 4 ? (
                <button type="submit" disabled={loading || !isStep4Valid()} className="bg-linear-to-r from-blue-600 to-indigo-600 text-white px-8 py-3 rounded-xl font-bold flex items-center gap-2 shadow-lg disabled:opacity-50 ml-auto">
                  {loading ? <><Loader2 className="w-4 h-4 animate-spin"/>Création...</> : <>Créer le compte et continuer<ArrowRight size={18}/></>}
                </button>
              ) : step === 5 ? (
                <button type="button" onClick={async () => { if (paymentSubmitted) { setStep(6); return; } setLoading(true); try { await authService.createSubscriptionPayment({ plan: formData.plan, billing_period: ({3:'quarterly',6:'semiannual',12:'yearly',36:'triennial'} as Record<number,string>)[formData.subscription_months], months: formData.subscription_months, payment_method: paymentMethod, amount: Number.parseFloat(PLANS.find(p => p.id === formData.plan)?.price || '0') * formData.subscription_months, reference: paymentReference || undefined }); setPaymentSubmitted(true); setStep(6); } catch (err: any) { alert(err.response?.data?.detail || 'Impossible d’enregistrer la demande de paiement.'); } finally { setLoading(false); } }} disabled={loading} className="bg-linear-to-r from-blue-600 to-indigo-600 text-white px-8 py-3 rounded-xl font-bold flex items-center gap-2 shadow-lg disabled:opacity-50 ml-auto">{loading ? 'Enregistrement...' : 'Déclarer le paiement'}<ArrowRight size={18}/></button>
              ) : step === 6 ? (
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  <button type="button" onClick={() => finishRegistration('/dashboard')} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600">Terminer sans importer</button>
                  <button type="button" onClick={() => finishRegistration('/stock')} className="bg-linear-to-r from-blue-600 to-indigo-600 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 shadow-lg">Importer / ajouter des produits<ArrowRight size={18}/></button>
                </div>
              ) : null}
            </div>
          </form>
        </div>
      </div>
      
      <p className="mt-8 text-sm text-slate-500">
        Déjà inscrit ? <Link to="/login" className="text-blue-600 font-bold hover:underline">Se connecter</Link>
      </p>
    </div>
  );
}