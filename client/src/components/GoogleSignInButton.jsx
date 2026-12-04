import { useEffect, useRef, useState } from 'react';
import * as authApi from '../api/auth';
import Button from './Button';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let gisScriptPromise = null;

function loadGoogleIdentityScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window unavailable'));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script.')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Could not load Google Sign-In. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export default function GoogleSignInButton({ mode = 'signin', disabled = false, onSuccess, onError }) {
  const envClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const [clientId, setClientId] = useState(envClientId);
  const [configLoaded, setConfigLoaded] = useState(Boolean(envClientId));
  const [gsiReady, setGsiReady] = useState(false);

  const buttonHostRef = useRef(null);
  const callbacksRef = useRef({ onSuccess, onError });

  useEffect(() => {
    callbacksRef.current = { onSuccess, onError };
  }, [onSuccess, onError]);

  useEffect(() => {
    if (envClientId) return;
    let active = true;
    authApi.googleConfig()
      .then((cfg) => {
        if (!active) return;
        if (cfg?.googleClientId) {
          setClientId(cfg.googleClientId);
        }
      })
      .catch(() => {
        // Server unavailable or misconfigured; handled cleanly when clicked
      })
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [envClientId]);

  useEffect(() => {
    if (!configLoaded || !clientId) return;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !buttonHostRef.current) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!response?.credential) {
              callbacksRef.current.onError?.('Google did not return a sign-in token.');
              return;
            }
            try {
              await callbacksRef.current.onSuccess?.({ credential: response.credential });
            } catch (err) {
              callbacksRef.current.onError?.(err?.message || 'Google sign-in failed.');
            }
          },
        });

        const host = buttonHostRef.current;
        host.innerHTML = '';
        const isDark = document.documentElement.classList.contains('dark');
        const width = Math.max(240, Math.min(384, host.offsetWidth || 360));

        window.google.accounts.id.renderButton(host, {
          type: 'standard',
          theme: isDark ? 'filled_black' : 'outline',
          size: 'large',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          shape: 'pill',
          width,
        });
        setGsiReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          callbacksRef.current.onError?.(err?.message || 'Could not initialize Google Sign-In.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, configLoaded, mode]);

  const label = mode === 'signup' ? 'Sign up with Google' : 'Continue with Google';

  if (clientId) {
    return (
      <div className={disabled ? 'pointer-events-none opacity-60' : ''}>
        <div ref={buttonHostRef} className="flex min-h-11 w-full items-center justify-center" />
        {!gsiReady && (
          <div className="flex min-h-11 w-full items-center justify-center rounded-full border border-[#dfe2d9] bg-white px-5 text-sm font-medium text-[#596459] dark:border-[#39443a] dark:bg-[#1b231c] dark:text-[#c3ccc2]">
            Loading Google Sign-In…
          </div>
        )}
      </div>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      disabled={disabled || !configLoaded}
      onClick={() => {
        callbacksRef.current.onError?.(
          'Google Sign-In requires a Google OAuth Web Client ID. Set GOOGLE_CLIENT_ID in server/.env (and add http://localhost:5173 to Authorized JavaScript origins in Google Cloud Console), then restart the server.',
        );
      }}
    >
      <GoogleIcon />
      <span>{label}</span>
    </Button>
  );
}
