import { useEffect, useState } from 'react';
import { requestJson } from './api.ts';

interface TelegramApp {
  initData: string;
  ready(): void;
  expand(): void;
  BackButton: { show(): void; hide(): void; onClick(callback: () => void): void; offClick(callback: () => void): void };
  enableClosingConfirmation(): void;
  disableClosingConfirmation(): void;
}
declare global { interface Window { Telegram?: { WebApp?: TelegramApp } } }
export interface Login { token: string; expiresAt: string; user: { id: string; telegramId: string; firstName: string; isAdmin: boolean; canMessage?: boolean } }
type Auth = { status: 'loading' } | { status: 'demo' } | { status: 'verified'; login: Login } | { status: 'error'; message: string };

// Shared only for this page lifetime, including React StrictMode. Never persist session credentials.
let loginRequest: Promise<Login> | undefined;
export function useTelegram(): Auth {
  const [auth, setAuth] = useState<Auth>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    const tg = window.Telegram?.WebApp;
    tg?.ready();
    tg?.expand();
    if (!tg?.initData) {
      const telegramLaunch = /(?:^|[?#&])tgWebAppData=/.test(location.hash) || new URLSearchParams(location.search).has('tgWebAppData');
      setAuth(telegramLaunch ? { status: 'error', message: 'Не удалось загрузить Telegram. Закройте приложение и откройте его заново.' } : { status: 'demo' });
      return;
    }
    loginRequest ??= requestJson<Login>('/api/auth/telegram', { method: 'POST', body: JSON.stringify({ initData: tg.initData }) });
    void loginRequest.then((login) => { if (active) setAuth({ status: 'verified', login }); })
      .catch((error: unknown) => { if (active) setAuth({ status: 'error', message: error instanceof Error ? error.message : 'Не удалось подтвердить вход.' }); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (auth.status !== 'verified') return;
    const timer = window.setTimeout(() => setAuth({ status: 'error', message: 'Сессия завершена. Откройте приложение из бота заново.' }),
      Math.max(0, new Date(auth.login.expiresAt).getTime() - Date.now()));
    return () => window.clearTimeout(timer);
  }, [auth]);
  return auth;
}

export function useTelegramNavigation(open: boolean, onClose: () => void, hasCart: boolean) {
  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (!tg?.initData) return;
    if (open) { tg.BackButton.show(); tg.BackButton.onClick(onClose); }
    else tg.BackButton.hide();
    return () => { tg.BackButton.offClick(onClose); tg.BackButton.hide(); };
  }, [open, onClose]);
  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (!tg?.initData) return;
    if (hasCart) tg.enableClosingConfirmation(); else tg.disableClosingConfirmation();
    return () => tg.disableClosingConfirmation();
  }, [hasCart]);
}
