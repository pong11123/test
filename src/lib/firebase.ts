import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { handleStaticApi } from './staticEngine.ts';

export type RuntimeMode = 'server' | 'static';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

let detectedModePromise: Promise<RuntimeMode> | null = null;
let resolvedMode: RuntimeMode | null = null;

export function detectRuntimeMode(): Promise<RuntimeMode> {
  if (resolvedMode) return Promise.resolve(resolvedMode);
  if (!detectedModePromise) {
    detectedModePromise = (async () => {
      if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
        resolvedMode = 'static';
        return resolvedMode;
      }
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3000);
        const res = await fetch('/api/health', {
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(timer);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { status?: string };
          if (data?.status === 'ok') {
            resolvedMode = 'server';
            return resolvedMode;
          }
        }
      } catch {
        // No Express backend reachable (static hosting)
      }
      resolvedMode = 'static';
      return resolvedMode;
    })();
  }
  return detectedModePromise;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const mode = await detectRuntimeMode();
  if (mode === 'static') {
    return handleStaticApi(input, init);
  }

  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนดำเนินการ');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
