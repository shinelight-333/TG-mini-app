import { createContext, useContext } from 'react';
import { requestJson } from './api.ts';
import type { ApiClient } from './api.ts';
export const CommerceContext = createContext<{ request: ApiClient; demo: boolean }>({ request: requestJson, demo: false });
export const useCommerce = () => useContext(CommerceContext);
