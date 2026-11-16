import { api } from '../../../api/http';
import type { AdminUser, UserAction, UserSession } from '../model/user';

/** Exact, case-insensitive match; the address travels in the query to the BFF only, never in the page URL. */
export async function findUsers(email: string): Promise<AdminUser[]> {
  const body = await api<{ users: AdminUser[] }>(
    `/api/admin/users?email=${encodeURIComponent(email)}`,
  );
  return body.users;
}

export async function userSessions(id: string): Promise<UserSession[]> {
  const body = await api<{ sessions: UserSession[] }>(
    `/api/admin/users/${encodeURIComponent(id)}/sessions`,
  );
  return body.sessions;
}

export function runUserAction(id: string, action: UserAction): Promise<void> {
  return api<void>(`/api/admin/users/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
}

export function setUserRoles(id: string, roles: string[]): Promise<AdminUser> {
  return api<AdminUser>(`/api/admin/users/${encodeURIComponent(id)}/roles`, {
    method: 'PUT',
    body: { roles },
  });
}
