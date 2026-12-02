import { useEffect, useState } from 'react';

// Hash routes for the farmer area: no router dependency, no vercel.json SPA
// rewrite, and a refresh keeps the page. The public app is the empty hash.
export type Route =
  | { name: 'home' }
  | { name: 'login' }
  | { name: 'farm' }
  | { name: 'plot'; id: string }
  | { name: 'cycle'; id: string }
  | { name: 'profile' }
  | { name: 'profileEdit' }
  | { name: 'offices' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
  if (parts[0] === 'ingresar') return { name: 'login' };
  if (parts[0] !== 'finca') return { name: 'home' };
  if (parts[1] === 'lote' && parts[2]) return { name: 'plot', id: parts[2] };
  if (parts[1] === 'ciclo' && parts[2]) return { name: 'cycle', id: parts[2] };
  if (parts[1] === 'perfil') return parts[2] === 'editar' ? { name: 'profileEdit' } : { name: 'profile' };
  if (parts[1] === 'oficinas') return { name: 'offices' };
  return { name: 'farm' };
}

export function hrefFor(route: Route): string {
  switch (route.name) {
    case 'home': return '#/';
    case 'login': return '#/ingresar';
    case 'farm': return '#/finca';
    case 'plot': return `#/finca/lote/${route.id}`;
    case 'cycle': return `#/finca/ciclo/${route.id}`;
    case 'profile': return '#/finca/perfil';
    case 'profileEdit': return '#/finca/perfil/editar';
    case 'offices': return '#/finca/oficinas';
  }
}

export function navigate(route: Route): void {
  window.location.hash = hrefFor(route);
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return route;
}

// Query string inside the hash, e.g. #/finca/ciclo/abc?s=fertilization.
export function hashParam(name: string): string | null {
  const query = window.location.hash.split('?')[1];
  return query ? new URLSearchParams(query).get(name) : null;
}
