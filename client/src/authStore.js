import { create } from 'zustand';
import { GoogleAuthProvider, onIdTokenChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, firebaseConfigured } from './firebase.js';

const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api');
let unsubscribe = null;
const sessionsInFlight = new Map();

async function request(path, token, options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
    });
  } catch {
    throw new Error('Could not reach GameVerse. Check that the server is running.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'Request failed. Please try again.');
  return result.data;
}

async function syncFirebaseAccount(account, set) {
  if (sessionsInFlight.has(account.uid)) return sessionsInFlight.get(account.uid);
  const operation = (async () => {
    const token = await account.getIdToken();
    const data = await request('/auth/session', null, { method: 'POST', body: JSON.stringify({ idToken: token }) });
    set({ user: data.user, token, loading: false, authReady: true, error: '' });
    return true;
  })().catch(error => {
    set({ user: null, token: null, loading: false, authReady: true, error: error.message });
    return false;
  }).finally(() => sessionsInFlight.delete(account.uid));
  sessionsInFlight.set(account.uid, operation);
  return operation;
}

export const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  loading: false,
  authReady: false,
  error: '',
  clearError: () => set({ error: '' }),
  initialize: () => {
    if (!firebaseConfigured || !auth) {
      set({ authReady: true, error: 'Add the Firebase web configuration to client/.env.local to enable Google sign-in.' });
      return () => {};
    }
    if (unsubscribe) return unsubscribe;
    unsubscribe = onIdTokenChanged(auth, async account => {
      if (!account) {
        set({ user: null, token: null, loading: false, authReady: true });
        return;
      }
      set({ loading: true, error: '' });
      await syncFirebaseAccount(account, set);
    });
    return unsubscribe;
  },
  signInWithGoogle: async () => {
    if (!auth) { set({ error: 'Add the Firebase web configuration to client/.env.local first.' }); return false; }
    set({ loading: true, error: '' });
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      return await syncFirebaseAccount(result.user, set);
    } catch (error) {
      const messages = {
        'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
        'auth/popup-blocked': 'Your browser blocked the sign-in popup. Allow popups for this site and try again.',
        'auth/unauthorized-domain': 'Add this site to Firebase Authentication’s authorized domains.',
        'auth/operation-not-allowed': 'Enable Google as a sign-in provider in the Firebase console.',
      };
      set({ loading: false, error: messages[error.code] || error.message || 'Google sign-in failed.' });
      return false;
    }
  },
  restore: async () => {
    const account = auth?.currentUser;
    if (!account) return;
    try {
      const token = await account.getIdToken();
      const data = await request('/profile/me', token);
      set({ user: data.user, token, authReady: true });
    } catch (error) {
      if (error.message.includes('expired') || error.message.includes('invalid')) await signOut(auth);
      else set({ error: error.message });
    }
  },
  logout: async () => {
    if (auth) await signOut(auth);
    set({ user: null, token: null, error: '' });
  },
}));
