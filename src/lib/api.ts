import type { BuildSchema } from '../types';

type Handlers = {
  onStatus?: (msg: string) => void;
  onProgress?: (chars: number) => void;
  onSchema: (payload: { id?: string; schema: BuildSchema }) => void;
  onError: (msg: string) => void;
};

/** POST /api/generate and parse the SSE stream. */
export async function generate(prompt: string, h: Handlers, signal?: AbortSignal, conceptImage?: string | null, previousSchema?: BuildSchema | null) {
  let res: Response;
  try {
    res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, conceptImage: conceptImage ?? undefined, previousSchema: previousSchema ?? undefined }),
      signal,
    });
  } catch (e) {
    h.onError(`API unreachable: ${(e as Error).message}`);
    return;
  }
  if (!res.ok || !res.body) {
    h.onError(`API error ${res.status}`);
    return;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      let event = 'message';
      const dataLines: string[] = [];
      for (const line of raw.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
      }
      const data = dataLines.join('\n');
      let parsed: unknown = data;
      try { parsed = JSON.parse(data); } catch { /* plain text */ }
      const msg = typeof parsed === 'object' && parsed && 'message' in parsed ? String((parsed as { message: unknown }).message) : String(parsed);
      if (event === 'status') h.onStatus?.(msg);
      else if (event === 'progress') {
        const p = parsed as { chars?: number } | number;
        h.onProgress?.(typeof p === 'number' ? p : Number(p?.chars ?? 0));
      } else if (event === 'schema') {
        const p = parsed as { id?: string; schema?: BuildSchema } & BuildSchema;
        h.onSchema(p.schema ? { id: p.id, schema: p.schema } : { schema: p });
      } else if (event === 'error') h.onError(msg);
    }
  }
}

export async function listBuilds(): Promise<Array<{ id: string; prompt: string; title: string; created_at: string }>> {
  try {
    const r = await fetch('/api/builds');
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j) ? j : j.builds ?? [];
  } catch { return []; }
}

export async function getBuild(id: string): Promise<BuildSchema | null> {
  try {
    const r = await fetch(`/api/builds/${id}`);
    if (!r.ok) return null;
    const j = await r.json();
    return j.schema ?? j;
  } catch { return null; }
}

/** Nano Banana image via /api/image. kind: concept (blueprint art) | backdrop (panorama) */
export async function genImage(prompt: string, kind: 'concept' | 'backdrop', timeoutMs = 60000): Promise<{ dataUrl?: string; error?: string; model?: string }> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch('/api/image', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, kind }), signal: ac.signal,
    });
    return await r.json();
  } catch (e) {
    return { error: (e as Error).name === 'AbortError' ? 'timed out' : (e as Error).message };
  } finally { clearTimeout(t); }
}
