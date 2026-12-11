import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { SYSTEM_PROMPT, EMIT_BUILD_TOOL } from './prompt.js';
import type { BuildSchema } from '../src/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const PORT = Number(process.env.PORT || 8787);
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

const SUPA_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SUPA_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_KEY || '';
const supabase = SUPA_URL && SUPA_KEY ? createClient(SUPA_URL, SUPA_KEY) : null;

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));

function countBricks(s: BuildSchema): number {
  return (s.structures || []).reduce((n, st) => n + (st.bricks?.length || 0), 0);
}

app.post('/api/generate', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const conceptImage = typeof req.body?.conceptImage === 'string' ? req.body.conceptImage as string : '';
  const prev = req.body?.previousSchema && typeof req.body.previousSchema === 'object' ? req.body.previousSchema : null;
  const m = conceptImage.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  if (!prompt) {
    send('error', { message: 'Missing prompt' });
    return res.end();
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    send('error', { message: 'Set ANTHROPIC_API_KEY in .env' });
    return res.end();
  }

  let closed = false;
  res.on('close', () => { closed = true; });

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    send('status', { message: prev ? 'Applying your edit…' : 'Designing scene…' });

    // Note: Sonnet 5.5 / Opus 5.5 reject forced tool_choice, so use auto + prompt instruction.
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      system: SYSTEM_PROMPT,
      tools: [EMIT_BUILD_TOOL as unknown as Anthropic.Tool],
      tool_choice: { type: 'auto' },
      output_config: { effort: (process.env.CLAUDE_EFFORT as 'low' | 'medium' | 'high') || 'low' },
      messages: [{
        role: 'user',
        content: prev
          ? `CURRENT DIORAMA SCHEMA (JSON):\n${JSON.stringify(prev)}\n\nEDIT REQUEST from the user: "${prompt}"\n\n` +
            `Apply the edit and return the FULL updated diorama via emit_build. Rules: keep every structure, minifig and baseplate the user did not ask to change EXACTLY identical ` +
            `(same names, types, coordinates, sizes, heights, colors, rotation). To expand the scene, add baseplates adjacent to the existing ones (extend the grid outward) and place new structures there. ` +
            `New structures must not overlap existing footprints. Only change environment/sky if asked. Update title/description only if the theme changed.\n\nCall emit_build now.`
          : m
          ? [
              { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
              { type: 'text', text: `Design a brick diorama for: ${prompt}\n\nThe attached image is CONCEPT ART for this diorama. Use it as the blueprint: match its layout (what sits where), the key structures, their silhouettes, proportions and color palette (map colors to the closest PALETTE hex), and the characters shown. Translate it faithfully into the schema.\n\nCall emit_build now.` },
            ]
          : `Design a brick diorama for: ${prompt}\n\nCall emit_build now.`,
      }],
    } as Anthropic.MessageStreamParams);

    let chars = 0;
    let lastSent = 0;
    let announcedPlanning = false;
    let announcedStructures = false;
    let announcedFigs = false;
    let buf = '';

    for await (const ev of stream) {
      if (closed) { stream.abort(); return; }
      if (ev.type === 'content_block_start' && ev.content_block.type === 'tool_use' && !announcedPlanning) {
        announcedPlanning = true;
        send('status', { message: 'Planning structures…' });
      }
      if (ev.type === 'content_block_delta' && ev.delta.type === 'input_json_delta') {
        const pj = ev.delta.partial_json;
        chars += pj.length;
        buf += pj;
        if (!announcedStructures && buf.includes('"structures"')) {
          announcedStructures = true;
          send('status', { message: 'Placing structures…' });
        }
        if (!announcedFigs && buf.includes('"minifigs"')) {
          announcedFigs = true;
          send('status', { message: 'Populating minifigs…' });
        }
        if (chars - lastSent >= 200) {
          lastSent = chars;
          send('progress', { chars });
        }
      }
    }

    const msg = await stream.finalMessage();
    send('progress', { chars });

    if (msg.stop_reason === 'refusal') throw new Error('Model declined this prompt');
    if (msg.stop_reason === 'max_tokens') throw new Error('Scene too large (hit max_tokens)');

    const toolUse = msg.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'emit_build',
    );
    if (!toolUse) throw new Error('Model did not return a build');

    let schema = toolUse.input as BuildSchema;
    if (typeof schema === 'string') schema = JSON.parse(schema);
    if (!schema || !Array.isArray(schema.structures) || !Array.isArray(schema.baseplates)) {
      throw new Error('Invalid build schema from model');
    }
    schema.minifigs ||= [];

    send('status', { message: 'Saving build…' });
    let id: string | null = null;
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('builds')
          .insert({ prompt, title: schema.title, schema, brick_count: countBricks(schema) })
          .select('id')
          .single();
        if (error) console.warn('supabase insert failed:', error.message);
        else id = data?.id ?? null;
      } catch (e) {
        console.warn('supabase insert threw:', e);
      }
    }

    send('schema', { id, schema });
    send('done', {});
  } catch (err) {
    console.error('generate error:', err);
    const message = err instanceof Anthropic.APIError ? `Claude API error ${err.status}: ${err.message}`
      : err instanceof Error ? err.message : String(err);
    send('error', { message });
  } finally {
    res.end();
  }
});

// ---------- Nano Banana (Gemini image) ----------
const IMAGE_MODELS = [process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3', 'gemini-3-pro-image-preview', 'gemini-2.5-flash-image'];

const IMAGE_PROMPTS: Record<string, (p: string) => string> = {
  concept: (p) =>
    `Concept art blueprint for a toy brick (LEGO-style) diorama: "${p}". Isometric 3/4 top-down view of a square studded baseplate ` +
    `with all structures clearly separated and readable, built entirely from plastic toy bricks with visible studs, a few minifigures placed between buildings. ` +
    `Bright saturated classic brick colors, soft studio lighting, clean plain background, no text, no logos.`,
  backdrop: (p) =>
    `Ultra-wide panoramic landscape background scenery for a scene about "${p}". Distant horizon only: sky, far mountains/skyline/clouds/planets as appropriate, ` +
    `NO foreground objects, NO people, nothing in the lower third except distant ground, horizon line at about 40% from the bottom, ` +
    `photorealistic, real-world location photography, shot on a full-frame camera, golden-hour natural light, high dynamic range, ` +
    `rich atmospheric color, seamless edges left and right. No text.`,
};

app.post('/api/image', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const kind = req.body?.kind === 'backdrop' ? 'backdrop' : 'concept';
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) return res.status(400).json({ error: 'Set GEMINI_API_KEY in .env' });
  if (!prompt) return res.status(400).json({ error: 'Missing prompt' });
  const body = {
    contents: [{ parts: [{ text: IMAGE_PROMPTS[kind](prompt) }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: kind === 'backdrop' ? '21:9' : '4:3' } },
  };
  let lastErr = '';
  for (const model of [...new Set(IMAGE_MODELS)]) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
      });
      const j = (await r.json()) as {
        error?: { message?: string };
        candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } }> } }>;
      };
      if (!r.ok) { lastErr = `${model}: ${j.error?.message || r.status}`; console.warn('[image]', lastErr); if (r.status === 404 || r.status === 400) continue; break; }
      const parts = j.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        const d = part.inlineData ?? (part.inline_data && { mimeType: part.inline_data.mime_type, data: part.inline_data.data });
        if (d?.data) return res.json({ dataUrl: `data:${d.mimeType || 'image/png'};base64,${d.data}`, model, kind });
      }
      lastErr = `${model}: no image in response`;
    } catch (e) {
      lastErr = `${model}: ${(e as Error).message}`;
    }
  }
  res.status(502).json({ error: lastErr || 'Image generation failed' });
});

app.get('/api/builds', async (_req, res) => {
  if (!supabase) return res.json([]);
  const { data, error } = await supabase
    .from('builds')
    .select('id, prompt, title, created_at')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data ?? []);
});

app.get('/api/builds/:id', async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase not configured' });
  const { data, error } = await supabase
    .from('builds')
    .select('id, prompt, title, schema, created_at')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Not found' });
  res.json(data);
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`[api] listening on http://localhost:${PORT} (model ${MODEL})`);
  });
}

export default app;
