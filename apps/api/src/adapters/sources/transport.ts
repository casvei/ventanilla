import type { Transport } from './fetch-source.ts';

// Global fetch with no redirect following, no cookies and no extra headers. The body is the web
// stream itself: its async iterator cancels the connection on return(), even before any next().
export const transport: Transport = async (url, { headers, signal }) => {
  const response = await fetch(url, { headers, signal, redirect: 'manual' });
  return {
    status: response.status,
    headers: response.headers,
    body: response.body ?? (async function* () {})(),
  };
};
