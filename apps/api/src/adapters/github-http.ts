// Global fetch for the GitHub API. A redirect is returned, not followed: the token stays on the host.
import type { GithubHttp } from './notifier/github-issue.ts';

export const githubHttp: GithubHttp = (url, init) => fetch(url, { ...init, redirect: 'manual' });
