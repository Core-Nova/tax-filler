import type { components } from '@taxfiller/api-types';

import { api } from '../../../api/http';

export type Me = components['schemas']['AdminMe'];

export const LOGIN_URL = '/api/admin/auth/login';

export function fetchMe(): Promise<Me> {
  return api<Me>('/api/admin/me');
}

export function signOut(): Promise<void> {
  return api<void>('/api/admin/auth/logout', { method: 'POST' });
}
