const protectedSections = new Set([
  'movies', 'series', 'music', 'library', 'search', 'item', 'discover', 'watch', 'settings', 'my-list'
]);

export function isProtectedPath(pathname: string): boolean {
  return pathname === '/' || protectedSections.has(pathname.split('/')[1] ?? '');
}

export function isCinemaPath(pathname: string): boolean {
  return pathname.startsWith('/watch/');
}

export function isShellPath(pathname: string): boolean {
  return pathname !== '/login' && !isCinemaPath(pathname) && !pathname.startsWith('/dev/');
}

export function routeLocationKey(pathname: string, search: string): string {
  const query = new URLSearchParams(search).toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function isRouteReturnPath(href: string): boolean {
  if (!href.startsWith('/') || href.startsWith('//') || href.includes('\\')) return false;
  const url = new URL(href, 'https://reel.invalid');
  return url.origin === 'https://reel.invalid' && isProtectedPath(url.pathname);
}
