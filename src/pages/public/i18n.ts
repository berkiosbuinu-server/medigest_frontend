import { useCallback, useEffect, useState } from 'react';

export type Lang = 'fr' | 'en' | 'es';
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'fr', label: 'FR' },
  { code: 'en', label: 'EN' },
  { code: 'es', label: 'ES' },
];

const STORAGE_KEY = 'medigest_public_lang';

function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as Lang | null;
    if (saved && ['fr', 'en', 'es'].includes(saved)) return saved;
  } catch {
    /* ignore */
  }
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'fr').slice(0, 2);
  return nav === 'en' || nav === 'es' ? (nav as Lang) : 'fr';
}

/** Hook de langue partagé entre toutes les pages publiques (persisté + synchronisé). */
export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLangState] = useState<Lang>(detectLang);

  useEffect(() => {
    const onChange = () => setLangState(detectLang());
    window.addEventListener('medigest-lang', onChange);
    return () => window.removeEventListener('medigest-lang', onChange);
  }, []);

  const setLang = useCallback((l: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = l;
    window.dispatchEvent(new Event('medigest-lang'));
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return [lang, setLang];
}

type Dict = Record<Lang, string>;
const t = (fr: string, en: string, es: string): Dict => ({ fr, en, es });

export const TXT = {
  nav: {
    home: t('Accueil', 'Home', 'Inicio'),
    services: t('Nos services', 'Our services', 'Servicios'),
    training: t('Formations', 'Training', 'Formaciones'),
    pricing: t('Tarifs', 'Pricing', 'Precios'),
    download: t('Télécharger', 'Download', 'Descargar'),
    login: t('Se connecter', 'Log in', 'Iniciar sesión'),
    signup: t('Créer un compte', 'Create an account', 'Crear una cuenta'),
    menu: t('Menu', 'Menu', 'Menú'),
  },
  home: {
    badge: t('La gestion de pharmacie, enfin simple', 'Pharmacy management, finally simple', 'La gestión de farmacia, por fin simple'),
    title1: t('Pilotez votre pharmacie', 'Run your pharmacy', 'Dirija su farmacia'),
    title2: t('sans perdre une minute.', 'without losing a minute.', 'sin perder un minuto.'),
    sub: t(
      "Stock, ventes, dettes, dépenses, péremptions et bénéfices : MedigestPro réunit tout votre officine dans un seul outil rapide, fiable et utilisable même sans connexion.",
      'Stock, sales, debts, expenses, expiry dates and profits: MedigestPro brings your whole pharmacy into one fast, reliable tool that even works offline.',
      'Stock, ventas, deudas, gastos, caducidades y beneficios: MedigestPro reúne toda su farmacia en una herramienta rápida, fiable y que funciona incluso sin conexión.',
    ),
    ctaPrimary: t('Commencer gratuitement', 'Start for free', 'Empezar gratis'),
    ctaSecondary: t('Voir les tarifs', 'See pricing', 'Ver precios'),
    note: t('Sans carte bancaire · Prêt en quelques minutes', 'No credit card · Ready in minutes', 'Sin tarjeta · Listo en minutos'),
    statsLabel: t('Aperçu en direct', 'Live overview', 'Resumen en vivo'),
    kpi1: t('Ventes du jour', "Today's sales", 'Ventas de hoy'),
    kpi2: t('Bénéfice', 'Profit', 'Beneficio'),
    kpi3: t('Alertes stock', 'Stock alerts', 'Alertas de stock'),
    kpi4: t('Péremptions < 30 j', 'Expiring < 30 d', 'Caducan < 30 d'),
    featTitle: t('Tout ce dont une officine a besoin', 'Everything a pharmacy needs', 'Todo lo que necesita una farmacia'),
    featSub: t(
      'Des outils pensés avec des pharmaciens, pour gagner du temps au comptoir comme en arrière-boutique.',
      'Tools designed with pharmacists, to save time at the counter and in the back office.',
      'Herramientas pensadas con farmacéuticos para ganar tiempo en el mostrador y en la trastienda.',
    ),
    features: [
      {
        k: 'pos',
        title: t('Caisse rapide (POS)', 'Fast checkout (POS)', 'Caja rápida (TPV)'),
        desc: t(
          'Encaissez en quelques secondes, scannez les codes-barres, imprimez factures et tickets.',
          'Check out in seconds, scan barcodes, print invoices and receipts.',
          'Cobre en segundos, escanee códigos de barras e imprima facturas y tickets.',
        ),
      },
      {
        k: 'stock',
        title: t('Stock & péremptions', 'Stock & expiry', 'Stock y caducidades'),
        desc: t(
          'Alertes de rupture et de péremption, inventaires, transferts entre dépôts.',
          'Out-of-stock and expiry alerts, inventories, transfers between depots.',
          'Alertas de rotura y caducidad, inventarios y traspasos entre almacenes.',
        ),
      },
      {
        k: 'finance',
        title: t('Finances & bénéfices', 'Finance & profit', 'Finanzas y beneficios'),
        desc: t(
          'Dépenses, dettes fournisseurs, capital et marge : votre rentabilité en un coup d’œil.',
          'Expenses, supplier debts, capital and margin: your profitability at a glance.',
          'Gastos, deudas con proveedores, capital y margen: su rentabilidad de un vistazo.',
        ),
      },
      {
        k: 'multi',
        title: t('Multi-pharmacies', 'Multi-pharmacy', 'Multi-farmacia'),
        desc: t(
          'Gérez plusieurs branches, des équipes et des rôles avec des droits précis.',
          'Manage several branches, teams and roles with precise permissions.',
          'Gestione varias sucursales, equipos y roles con permisos precisos.',
        ),
      },
      {
        k: 'offline',
        title: t('Fonctionne hors ligne', 'Works offline', 'Funciona sin conexión'),
        desc: t(
          'Coupure internet ? Vous continuez à vendre, tout se synchronise ensuite.',
          'Internet down? Keep selling, everything syncs afterwards.',
          '¿Sin internet? Siga vendiendo, todo se sincroniza después.',
        ),
      },
      {
        k: 'security',
        title: t('Sécurisé & traçable', 'Secure & auditable', 'Seguro y trazable'),
        desc: t(
          'Journaux d’audit, sauvegardes et accès par rôle pour garder le contrôle.',
          'Audit logs, backups and role-based access to stay in control.',
          'Registros de auditoría, copias de seguridad y acceso por roles.',
        ),
      },
    ],
    stepsTitle: t('Opérationnel en 3 étapes', 'Up and running in 3 steps', 'Operativo en 3 pasos'),
    steps: [
      {
        title: t('Créez votre compte', 'Create your account', 'Cree su cuenta'),
        desc: t('Inscription en moins de deux minutes.', 'Sign up in under two minutes.', 'Registro en menos de dos minutos.'),
      },
      {
        title: t('Importez vos produits', 'Import your products', 'Importe sus productos'),
        desc: t('Depuis Excel, ou ajoutez-les au scanner.', 'From Excel, or add them with the scanner.', 'Desde Excel o añádalos con el escáner.'),
      },
      {
        title: t('Vendez et analysez', 'Sell and analyze', 'Venda y analice'),
        desc: t('Vos rapports se construisent tout seuls.', 'Your reports build themselves.', 'Sus informes se generan solos.'),
      },
    ],
    ctaTitle: t('Prêt à reprendre la main sur votre officine ?', 'Ready to take back control of your pharmacy?', '¿Listo para retomar el control de su farmacia?'),
    ctaSub: t(
      'Rejoignez les pharmaciens qui ont remplacé cahiers et tableurs par MedigestPro.',
      'Join the pharmacists who replaced notebooks and spreadsheets with MedigestPro.',
      'Únase a los farmacéuticos que cambiaron cuadernos y hojas de cálculo por MedigestPro.',
    ),
  },
  services: {
    title: t('Nos services', 'Our services', 'Nuestros servicios'),
    sub: t(
      "Au-delà de MedigestPro, notre équipe vous accompagne dans toute votre transformation numérique.",
      'Beyond MedigestPro, our team supports your entire digital transformation.',
      'Más allá de MedigestPro, nuestro equipo le acompaña en toda su transformación digital.',
    ),
    items: [
      {
        k: 'dev',
        title: t('Développement de solutions informatiques', 'Software development', 'Desarrollo de soluciones informáticas'),
        desc: t(
          'Applications web et mobiles, ERP et outils métier développés sur mesure, de la conception à la mise en production.',
          'Custom web and mobile apps, ERPs and business tools, from design to production.',
          'Aplicaciones web y móviles, ERP y herramientas a medida, desde el diseño hasta la producción.',
        ),
        points: [
          t('Applications web & mobiles', 'Web & mobile apps', 'Aplicaciones web y móviles'),
          t('ERP / logiciels métier', 'ERP / business software', 'ERP / software de gestión'),
          t('API et intégrations', 'APIs & integrations', 'API e integraciones'),
        ],
      },
      {
        k: 'auto',
        title: t('Automatisation des tâches', 'Task automation', 'Automatización de tareas'),
        desc: t(
          'Supprimez les saisies répétitives : synchronisation de données, rapports automatiques, notifications et flux de travail.',
          'Eliminate repetitive data entry: data sync, automatic reports, notifications and workflows.',
          'Elimine la entrada repetitiva: sincronización de datos, informes automáticos, notificaciones y flujos de trabajo.',
        ),
        points: [
          t('Rapports automatiques', 'Automatic reports', 'Informes automáticos'),
          t('Flux entre vos outils', 'Flows between your tools', 'Flujos entre sus herramientas'),
          t('Alertes intelligentes', 'Smart alerts', 'Alertas inteligentes'),
        ],
      },
      {
        k: 'ai',
        title: t('Intelligence artificielle', 'Artificial intelligence', 'Inteligencia artificial'),
        desc: t(
          'Assistants, analyse prédictive et traitement de documents pour décider plus vite et mieux.',
          'Assistants, predictive analytics and document processing to decide faster and better.',
          'Asistentes, análisis predictivo y procesamiento de documentos para decidir más rápido y mejor.',
        ),
        points: [
          t('Assistants & chatbots', 'Assistants & chatbots', 'Asistentes y chatbots'),
          t('Prévision des ventes et du stock', 'Sales & stock forecasting', 'Previsión de ventas y stock'),
          t('Extraction de documents', 'Document extraction', 'Extracción de documentos'),
        ],
      },
      {
        k: 'host',
        title: t('Hébergement de sites web', 'Website hosting', 'Alojamiento web'),
        desc: t(
          'Hébergement rapide et sécurisé, nom de domaine, certificat SSL, sauvegardes et supervision.',
          'Fast, secure hosting with domain name, SSL certificate, backups and monitoring.',
          'Alojamiento rápido y seguro con dominio, certificado SSL, copias de seguridad y supervisión.',
        ),
        points: [
          t('Domaine + SSL inclus', 'Domain + SSL included', 'Dominio + SSL incluidos'),
          t('Sauvegardes quotidiennes', 'Daily backups', 'Copias diarias'),
          t('Supervision 24/7', '24/7 monitoring', 'Supervisión 24/7'),
        ],
      },
    ],
    trainingTitle: t('Nos formations', 'Our training', 'Nuestras formaciones'),
    trainingSub: t(
      'Des formations pratiques pour les particuliers, les professionnels et les entreprises.',
      'Hands-on training for individuals, professionals and companies.',
      'Formaciones prácticas para particulares, profesionales y empresas.',
    ),
    trainingCardDesc: t(
      'Informatique, langues, entrepreneuriat et encadrement des enfants à domicile : découvrez toutes nos formations.',
      'IT, languages, entrepreneurship and in-home child tutoring: discover all our training programs.',
      'Informática, idiomas, emprendimiento y acompañamiento de niños a domicilio: descubra todas nuestras formaciones.',
    ),
    trainingCardCta: t('Découvrir les formations', 'Discover our training', 'Descubrir las formaciones'),
    solutionsTitle: t('Solutions & hébergement', 'Solutions & hosting', 'Soluciones y alojamiento'),
    training: [
      {
        k: 'it',
        title: t('Formation informatique', 'IT training', 'Formación informática'),
        desc: t(
          'Du premier code aux outils professionnels : apprenez les compétences numériques les plus demandées.',
          'From your first line of code to professional tools: learn the most in-demand digital skills.',
          'Del primer código a las herramientas profesionales: aprenda las competencias digitales más demandadas.',
        ),
        points: [
          t('Intelligence artificielle', 'Artificial intelligence', 'Inteligencia artificial'),
          t('Programmation informatique', 'Computer programming', 'Programación informática'),
          t('Développement de sites web', 'Website development', 'Desarrollo de sitios web'),
          t('Création de jeux vidéo', 'Video game creation', 'Creación de videojuegos'),
          t('Excel pour les entreprises', 'Excel for business', 'Excel para empresas'),
          t('Bases de données', 'Databases', 'Bases de datos'),
        ],
      },
      {
        k: 'lang',
        title: t('Formation de langues', 'Language training', 'Formación de idiomas'),
        desc: t(
          'Apprenez à parler, lire et écrire avec des formateurs : français, anglais, espagnol, ainsi que l’alphabétisation.',
          'Learn to speak, read and write with trainers: French, English, Spanish, plus literacy.',
          'Aprenda a hablar, leer y escribir con formadores: francés, inglés, español y alfabetización.',
        ),
        points: [
          t('Français', 'French', 'Francés'),
          t('Anglais', 'English', 'Inglés'),
          t('Espagnol', 'Spanish', 'Español'),
          t('Alphabétisation', 'Literacy', 'Alfabetización'),
        ],
      },
      {
        k: 'kids',
        title: t('Encadrement des enfants à domicile', 'In-home child tutoring', 'Acompañamiento de niños a domicilio'),
        desc: t(
          'Un accompagnement personnalisé pour vos enfants, directement chez vous.',
          'Personalized support for your children, right at home.',
          'Un acompañamiento personalizado para sus hijos, directamente en su domicilio.',
        ),
        points: [],
      },
      {
        k: 'entre',
        title: t('Entrepreneuriat', 'Entrepreneurship', 'Emprendimiento'),
        desc: t(
          'Les clés pour lancer, piloter et sécuriser votre activité.',
          'The keys to launching, running and protecting your business.',
          'Las claves para lanzar, dirigir y proteger su actividad.',
        ),
        points: [
          t('Création et gestion des entreprises', 'Starting and managing a business', 'Creación y gestión de empresas'),
          t('Élaboration et gestion de projets', 'Project design and management', 'Elaboración y gestión de proyectos'),
          t('Gestion des risques', 'Risk management', 'Gestión de riesgos'),
        ],
      },
    ],
    ctaTitle: t('Un projet en tête ?', 'Have a project in mind?', '¿Tiene un proyecto en mente?'),
    ctaSub: t(
      'Créez votre compte MedigestPro ou connectez-vous pour nous contacter.',
      'Create your MedigestPro account or log in to get in touch.',
      'Cree su cuenta MedigestPro o inicie sesión para contactarnos.',
    ),
  },
  pricing: {
    title: t('Des tarifs simples et transparents', 'Simple, transparent pricing', 'Precios simples y transparentes'),
    sub: t(
      'Choisissez le plan adapté à votre officine. Changez ou arrêtez à tout moment.',
      'Pick the plan that fits your pharmacy. Switch or cancel anytime.',
      'Elija el plan que se adapta a su farmacia. Cambie o cancele cuando quiera.',
    ),
    monthly: t('Mensuel', 'Monthly', 'Mensual'),
    annual: t('Annuel', 'Yearly', 'Anual'),
    perMonth: t('/mois', '/month', '/mes'),
    perYear: t('/an', '/year', '/año'),
    popular: t('Le plus choisi', 'Most popular', 'El más elegido'),
    choose: t('Choisir ce plan', 'Choose plan', 'Elegir plan'),
    note: t(
      "Les montants sont indicatifs. Le tarif définitif est confirmé lors de l’abonnement.",
      'Amounts are indicative. The final price is confirmed when you subscribe.',
      'Los importes son orientativos. El precio final se confirma al suscribirse.',
    ),
    plans: [
      {
        k: 'starter',
        name: 'Starter',
        price: 5,
        desc: t('Pour les petites officines de quartier.', 'For small neighborhood pharmacies.', 'Para pequeñas farmacias de barrio.'),
        limit: t('1 pharmacie', '1 pharmacy', '1 farmacia'),
        features: [
          t('1 utilisateur', '1 user', '1 usuario'),
          t('Gestion de stock de base', 'Basic stock management', 'Gestión de stock básica'),
          t('Ventes (POS)', 'Sales (POS)', 'Ventas (TPV)'),
          t('Rapports quotidiens', 'Daily reports', 'Informes diarios'),
        ],
      },
      {
        k: 'pro',
        name: 'Pro',
        price: 8,
        popular: true,
        desc: t('Le choix idéal pour une pharmacie en croissance.', 'The ideal choice for a growing pharmacy.', 'La opción ideal para una farmacia en crecimiento.'),
        limit: t('Jusqu’à 3 pharmacies', 'Up to 3 pharmacies', 'Hasta 3 farmacias'),
        features: [
          t('5 utilisateurs', '5 users', '5 usuarios'),
          t('Transferts inter-stocks', 'Inter-stock transfers', 'Traspasos entre stocks'),
          t('Gestion des dettes', 'Debt management', 'Gestión de deudas'),
          t('Mode hors ligne (PWA)', 'Offline mode (PWA)', 'Modo sin conexión (PWA)'),
          t('Support prioritaire', 'Priority support', 'Soporte prioritario'),
        ],
      },
      {
        k: 'enterprise',
        name: 'Entreprise',
        price: 15,
        desc: t('Pour les chaînes de pharmacies et groupements.', 'For pharmacy chains and groups.', 'Para cadenas y grupos de farmacias.'),
        limit: t('Pharmacies illimitées', 'Unlimited pharmacies', 'Farmacias ilimitadas'),
        features: [
          t('Utilisateurs illimités', 'Unlimited users', 'Usuarios ilimitados'),
          t('Analytique avancée', 'Advanced analytics', 'Analítica avanzada'),
          t('API d’inventaire', 'Inventory API', 'API de inventario'),
          t('Journaux d’audit complets', 'Full audit logs', 'Registros de auditoría completos'),
          t('Gestion multi-dépôts', 'Multi-depot management', 'Gestión multi-almacén'),
        ],
      },
    ],
    faqTitle: t('Questions fréquentes', 'Frequently asked questions', 'Preguntas frecuentes'),
    faq: [
      {
        q: t('Puis-je essayer avant de payer ?', 'Can I try before paying?', '¿Puedo probar antes de pagar?'),
        a: t(
          'Oui. Créez un compte et profitez d’une période d’essai pour découvrir toutes les fonctionnalités.',
          'Yes. Create an account and enjoy a trial period to explore every feature.',
          'Sí. Cree una cuenta y disfrute de un periodo de prueba para descubrir todas las funciones.',
        ),
      },
      {
        q: t('Que se passe-t-il sans internet ?', 'What happens without internet?', '¿Qué pasa sin internet?'),
        a: t(
          'Avec le mode hors ligne, vous continuez à vendre. Les données se synchronisent dès le retour de la connexion.',
          'With offline mode you keep selling. Data syncs as soon as the connection returns.',
          'Con el modo sin conexión sigue vendiendo. Los datos se sincronizan al volver la conexión.',
        ),
      },
      {
        q: t('Puis-je changer de plan ?', 'Can I change plan?', '¿Puedo cambiar de plan?'),
        a: t(
          'À tout moment, depuis votre espace abonnement.',
          'Anytime, from your subscription area.',
          'En cualquier momento, desde su área de suscripción.',
        ),
      },
    ],
  },
  news: {
    label: t('Actualité', 'News', 'Noticias'),
    items: [
      t(
        'Bientôt, l’application pour le centre médical sera disponible',
        'Coming soon: the medical center application will be available',
        'Próximamente: la aplicación para el centro médico estará disponible',
      ),
    ],
  },
  footer: {
    tagline: t(
      'La solution complète pour gérer votre pharmacie.',
      'The complete solution to manage your pharmacy.',
      'La solución completa para gestionar su farmacia.',
    ),
    rights: t('Tous droits réservés.', 'All rights reserved.', 'Todos los derechos reservados.'),
    product: t('Produit', 'Product', 'Producto'),
    account: t('Compte', 'Account', 'Cuenta'),
  },
};

export const tr = (d: Dict, lang: Lang) => d[lang];
