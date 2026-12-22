export type PublicRedirect = {
  pathname: string;
  hash?: string;
};

export function publicRedirectFor(pathname: string): PublicRedirect | null {
  if (pathname === "/pricing") return { pathname: "/", hash: "pricing" };
  if (pathname === "/login") return { pathname: "/signin" };
  return null;
}

export function publicRedirectLocation(pathname: string, search: string): string | null {
  const redirect = publicRedirectFor(pathname);
  if (!redirect) return null;
  const query = search.startsWith("?") ? search : search ? `?${search}` : "";
  return `${redirect.pathname}${query}${redirect.hash ? `#${redirect.hash}` : ""}`;
}
