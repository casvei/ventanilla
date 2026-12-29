// `--against`: every request goes to a server on this machine that stands in for the official hosts.
import { isIP } from 'node:net';

export type Lookup = (hostname: string) => Promise<{ address: string; family: number }[]>;

const isLoopback = (address: string): boolean =>
  address === '::1' || (isIP(address) === 4 && address.startsWith('127.'));

// The base URL, when everything it can lead to is loopback.
export async function loopbackBase(value: string, lookup: Lookup): Promise<URL> {
  const refused = new Error(
    '--against must be an http or https URL of a loopback address, without credentials, query or fragment',
  );
  const base = URL.parse(value);
  if (!base || !['http:', 'https:'].includes(base.protocol)) throw refused;
  if (base.username || base.password || /[?#]/.test(value)) throw refused;
  const host = base.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host)
    ? [host]
    : (await lookup(host).catch(() => [])).map(({ address }) => address);
  if (addresses.length === 0 || !addresses.every(isLoopback)) throw refused;
  return base;
}

// `<base>/<host>/<path>`, with the path and the query as they are.
export function againstUrl(base: URL, url: string): string {
  const { host, pathname, search } = new URL(url);
  return `${base.href.replace(/\/$/, '')}/${host}${pathname}${search}`;
}
