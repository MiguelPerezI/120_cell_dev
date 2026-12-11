// Shared GitHub Gist helpers used by both NotebookModal and ChatModal.
// All calls go directly from the browser to api.github.com using the
// caller-provided PAT. The gist ID is passed in (no module-level
// hardcode) so each modal can target a user-chosen gist.

const API_BASE = 'https://api.github.com';
const USER_URL = `${API_BASE}/user`;

export interface GistEntry {
  id: number;
  body: string;
  created_at: string;
  updated_at: string;
  user: { login: string } | null;
}

export interface GistSummary {
  id: string;
  description: string | null;
  public: boolean;
  created_at: string;
  updated_at: string;
  files: Record<string, { filename: string }>;
}

const githubHeaders = (pat: string): HeadersInit => ({
  Authorization: `token ${pat}`,
  Accept: 'application/vnd.github+json',
});

/** Probes the PAT against /user. Returns the GitHub login on success. */
export async function probePat(pat: string): Promise<string> {
  const res = await fetch(USER_URL, { headers: githubHeaders(pat) });
  if (res.status === 401 || res.status === 403) {
    throw new Error('token rejected (401/403)');
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data || typeof data.login !== 'string') {
    throw new Error('unexpected response shape');
  }
  return data.login;
}

/** Lists every gist the authenticated user owns, newest first. */
export async function listMyGists(pat: string): Promise<GistSummary[]> {
  const out: GistSummary[] = [];
  let url: string | null = `${API_BASE}/gists?per_page=100`;
  while (url) {
    const res: Response = await fetch(url, {
      headers: githubHeaders(pat),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const page = (await res.json()) as GistSummary[];
    out.push(...page);
    const link = res.headers.get('Link') || '';
    const m = link.match(/<([^>]+)>;\s*rel="next"/);
    url = m ? m[1] : null;
  }
  out.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  return out;
}

/** Creates a new secret gist with one placeholder file. Returns it. */
export async function createGist(
  pat: string,
  filename: string,
  description: string,
): Promise<GistSummary> {
  const res = await fetch(`${API_BASE}/gists`, {
    method: 'POST',
    headers: { ...githubHeaders(pat), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      description,
      public: false,
      files: {
        [filename]: { content: ' ' },
      },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail.slice(0, 80)}` : ''}`);
  }
  return (await res.json()) as GistSummary;
}

/** Fetches every comment on a specific gist, newest first. */
export async function fetchAllComments(
  pat: string,
  gistId: string,
): Promise<GistEntry[]> {
  const out: GistEntry[] = [];
  let url: string | null =
    `${API_BASE}/gists/${gistId}/comments?per_page=100`;
  while (url) {
    const res: Response = await fetch(url, {
      headers: githubHeaders(pat),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const page = (await res.json()) as GistEntry[];
    out.push(...page);
    const link = res.headers.get('Link') || '';
    const m = link.match(/<([^>]+)>;\s*rel="next"/);
    url = m ? m[1] : null;
  }
  out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return out;
}

/** Posts a new comment to a specific gist. */
export async function postComment(
  pat: string,
  gistId: string,
  body: string,
): Promise<GistEntry> {
  const res = await fetch(`${API_BASE}/gists/${gistId}/comments`, {
    method: 'POST',
    headers: { ...githubHeaders(pat), 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail.slice(0, 80)}` : ''}`);
  }
  return (await res.json()) as GistEntry;
}

/** Updates an existing gist comment in-place (PATCH). */
export async function updateComment(
  pat: string,
  gistId: string,
  commentId: number,
  body: string,
): Promise<GistEntry> {
  const res = await fetch(
    `${API_BASE}/gists/${gistId}/comments/${commentId}`,
    {
      method: 'PATCH',
      headers: { ...githubHeaders(pat), 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail.slice(0, 80)}` : ''}`);
  }
  return (await res.json()) as GistEntry;
}
