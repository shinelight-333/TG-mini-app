import { createDemoApi } from './demo-store.ts';
import type { ApiClient } from './api.ts';
// No network fallback: demo never uses a Telegram session or administrative API.
export const demoRequest: ApiClient = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const run = () => createDemoApi(localStorage)<T>(path, init);
  return navigator.locks ? navigator.locks.request('coffee-grounds-demo', run) : run();
};
