import type { Role } from '../api/types';

export const MOCK_ACCESS_TOKEN = 'design-only-access-token';
// sessionStorage wins over the env setting, so one server can show every role:
// sessionStorage.setItem('design:role', 'guest'), then reload.
export const mockRole = sessionStorage.getItem('design:role') ?? import.meta.env.VITE_MOCK_ROLE ?? 'eboard';
const roles = ['guest', 'user', 'member', 'eboard', 'owner'];
if (!roles.includes(mockRole)) throw new Error(`Unsupported mock role: ${mockRole}`);

let signedIn = mockRole !== 'guest';
const listeners = new Set<() => void>();
export const getSignedIn = () => signedIn;
export function subscribeAuth(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setSignedIn(value: boolean) {
  signedIn = value;
  listeners.forEach((listener) => listener());
}

// Session-only mutations: reloading the page restores the selected persona.
export const memberships = new Map<number, Role>(
  mockRole === 'user' ? [] : [
    [1, mockRole === 'guest' ? 'member' : mockRole as Role],
    [2, 'member'],
    [3, 'owner'],
  ],
);
