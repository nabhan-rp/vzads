import { useEffect, useState } from 'react';
import type { CurrencyCode } from '../shared/adsTypes';

const STORAGE_KEY = 'vz_ads_currency';

export function useCurrency() {
  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'IDR' || saved === 'USD') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'IDR';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, currency);
    } catch {
      // Ignore storage errors
    }
  }, [currency]);

  return { currency, setCurrency };
}
