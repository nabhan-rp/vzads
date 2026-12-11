import { useCallback, useEffect, useRef, useState } from 'react';
import type { VzAccountUser } from '../shared/vzIdentity';

interface AuthStatusResponse {
  authenticated: boolean;
  user: VzAccountUser | null;
  issuer?: string;
}

export interface UseVzAuthResult {
  user: VzAccountUser | null;
  authenticated: boolean;
  loading: boolean;
  busy: boolean;
  error: string | null;
  clearError: () => void;
  refreshStatus: () => Promise<boolean>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

export function useVzAuth(options?: {
  onAuthChange?: (authenticated: boolean, user: VzAccountUser | null) => void;
  popupBlockedMessage?: string;
}): UseVzAuthResult {
  const [user, setUser] = useState<VzAccountUser | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const onAuthChangeRef = useRef(options?.onAuthChange);
  onAuthChangeRef.current = options?.onAuthChange;

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/status', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        setAuthenticated(false);
        setUser(null);
        return false;
      }
      const data = (await res.json()) as AuthStatusResponse;
      const isAuthed = Boolean(data.authenticated && data.user);
      setAuthenticated(isAuthed);
      setUser(isAuthed ? data.user : null);
      return isAuthed;
    } catch {
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Strictly validate both origin and source window reference
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;

      const data = event.data as { type?: string; message?: string } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setBusy(false);
        setError(null);
        void refreshStatus().then((isAuthed) => {
          if (isAuthed) {
            onAuthChangeRef.current?.(true, null);
          }
        });
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setBusy(false);
        setError(data.message || 'Autentikasi Akun VZ gagal atau dibatalkan.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [refreshStatus, stopPolling]);

  const signIn = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/url', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Gagal menyiapkan sesi masuk Akun VZ.');
      }

      const width = 540;
      const height = 700;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const popup = window.open(
        data.url,
        'vz_accounts_oidc',
        `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no`,
      );

      if (!popup) {
        setBusy(false);
        setError(
          options?.popupBlockedMessage ||
            'Jendela masuk Akun VZ diblokir oleh browser. Izinkan pop-up lalu coba lagi.',
        );
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          stopPolling();
          popupRef.current = null;
          setBusy(false);
          void refreshStatus();
        }
      }, 650);
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'Gagal membuka halaman masuk Akun VZ.');
    }
  }, [options?.popupBlockedMessage, refreshStatus, stopPolling]);

  const signOut = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      setAuthenticated(false);
      setUser(null);
      onAuthChangeRef.current?.(false, null);
    } catch {
      setError('Gagal keluar dari sesi Akun VZ.');
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    user,
    authenticated,
    loading,
    busy,
    error,
    clearError: () => setError(null),
    refreshStatus,
    signIn,
    signOut,
  };
}
