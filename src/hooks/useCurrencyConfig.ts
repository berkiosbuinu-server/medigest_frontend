// hooks/useCurrencyConfig.ts
// Devises et taux de change de la pharmacie (réglages). Convention : exchangeRate = unités pour 1 USD.
import { useCallback, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '@/api/client';
import {
  DEFAULT_CURRENCIES,
  canonCode,
  convert,
  normalizeCurrencies,
  setRuntimeCurrencies,
  type CurrencyDef,
} from '@/lib/currency';

type Currency = CurrencyDef;

interface UseCurrencyConfigReturn {
  primaryCurrency: string;
  currencies: Currency[];
  isLoading: boolean;
  error: string | null;
  formatPrice: (amount: number, targetCurrency?: string) => string;
  /** Convertit un montant d'une devise à une autre selon les taux des réglages. */
  convertAmount: (amount: number, fromCurrency: string, toCurrency: string) => number;
  getAvailableCurrencies: () => Currency[];
  getExchangeRate: (fromCurrency: string, toCurrency: string) => number;
}

const DECIMAL_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'JPY'];

export function useCurrencyConfig(pharmacyId?: string): UseCurrencyConfigReturn {
  // Même clé que usePharmacyConfig : un seul chargement, invalidé à l'enregistrement des réglages
  const { data, isLoading, error } = useQuery({
    queryKey: ['pharmacy-config', pharmacyId],
    queryFn: async () => {
      const response = await api.get(`/pharmacies/${pharmacyId}/config`);
      return response.data?.config || response.data;
    },
    enabled: !!pharmacyId,
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });

  const currencies = useMemo(() => normalizeCurrencies((data as any)?.currencies), [data]);
  const primaryCurrency = canonCode((data as any)?.primaryCurrency || 'CDF');

  useEffect(() => {
    setRuntimeCurrencies(currencies);
  }, [currencies]);

  const convertAmount = useCallback(
    (amount: number, from: string, to: string) => convert(amount, from, to, currencies),
    [currencies],
  );

  const getExchangeRate = useCallback(
    (from: string, to: string) => convert(1, from, to, currencies),
    [currencies],
  );

  // Le montant fourni est exprimé dans la devise principale ; il est converti vers targetCurrency.
  const formatPrice = useCallback(
    (amount: number, targetCurrency?: string): string => {
      const code = canonCode(targetCurrency || primaryCurrency);
      const cur = currencies.find((c) => c.code === code);
      const n = Number(amount);
      let value = Number.isFinite(n) ? n : 0;
      if (code !== primaryCurrency) value = convert(value, primaryCurrency, code, currencies);
      const symbol = cur?.symbol || code;
      const text = DECIMAL_CURRENCIES.includes(code)
        ? value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : Math.round(value).toLocaleString('fr-FR');
      return `${text} ${symbol}`;
    },
    [currencies, primaryCurrency],
  );

  const getAvailableCurrencies = useCallback(() => currencies.filter((c) => c.isActive), [currencies]);

  return {
    primaryCurrency,
    currencies: currencies.length ? currencies : DEFAULT_CURRENCIES,
    isLoading,
    error: error ? 'Impossible de charger la configuration des devises' : null,
    formatPrice,
    convertAmount,
    getAvailableCurrencies,
    getExchangeRate,
  };
}

export default useCurrencyConfig;
