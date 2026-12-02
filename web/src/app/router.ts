import { useEffect, useState } from 'react';

export interface RouteState {
  hash: string;
  path: string;
  query: URLSearchParams;
}

export function parseHash(rawHash: string = typeof window !== 'undefined' ? window.location.hash : ''): RouteState {
  const stripped = rawHash.replace(/^#/, '');
  const normalized = stripped.startsWith('/') ? stripped : stripped ? `/${stripped}` : '/review';
  const qIdx = normalized.indexOf('?');
  const path = (qIdx >= 0 ? normalized.slice(0, qIdx) : normalized).replace(/\/+$/, '') || '/review';
  const query = new URLSearchParams(qIdx >= 0 ? normalized.slice(qIdx + 1) : '');
  return { hash: `#${normalized}`, path, query };
}

export function navigate(to: string, opts?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  const target = to.startsWith('#') ? to : `#${to.startsWith('/') ? to : `/${to}`}`;
  if (opts?.replace) {
    const base = window.location.href.split('#')[0];
    window.location.replace(`${base}${target}`);
  } else {
    window.location.hash = target;
  }
}

export function goBack(fallback = '#/review'): void {
  if (typeof window === 'undefined') return;
  if (window.history.length > 1) {
    window.history.back();
  } else {
    navigate(fallback, { replace: true });
  }
}

export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const patParts = pattern.split('/').filter(Boolean);
  const pathParts = path.split('/').filter(Boolean);
  if (patParts.length !== pathParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patParts.length; i++) {
    const pp = patParts[i];
    if (pp.startsWith(':')) {
      try {
        params[pp.slice(1)] = decodeURIComponent(pathParts[i]);
      } catch {
        return null;
      }
    } else if (pp !== pathParts[i]) {
      return null;
    }
  }
  return params;
}

export function useRoute(): RouteState {
  const [route, setRoute] = useState<RouteState>(() => parseHash());

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return route;
}
