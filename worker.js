// Jisr — Cloudflare Worker.
//
// Routes:
//   GET  /                the WhatsApp-shaped web chat
//   GET  /api/hello       the opening message
//   POST /api/chat        one turn of the conversation
//   GET  /api/colleges    colleges GradBuddy knows, optionally ?state=TX
//   GET  /webhook         WhatsApp Cloud API verification
//   POST /webhook         WhatsApp Cloud API messages in, replies out
//   GET  /health          liveness

import { page } from './ui.js';
import { respond, greeting, defaultState } from './engine.js';
import { colleges as gbColleges } from './gradbuddy.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 90;
const rate = new Map();

function limited(ip) {
  const now = Date.now();
  const row = rate.get(ip);
  if (!row || now > row.resetAt) {
    rate.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  row.count += 1;
  if (rate.size > 5000) rate.clear();
  return row.count > RATE_MAX;
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });

// --------------------------------------------------------------- WhatsApp

const WA_TTL_MS = 45 * 60 * 1000;
const waSessions = new Map();

async function whatsappSend(env, to, text) {
  const id = env.WHATSAPP_PHONE_NUMBER_ID;
  const token = env.WHATSAPP_TOKEN;
  if (!id || !token) return { skipped: true };
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: String(text).slice(0, 3900) } }),
  });
  return { status: res.status };
}

async function handleWhatsAppMessage(env, msg) {
  const from = msg.from;
  const text = (msg.text && msg.text.body) || (msg.button && msg.button.text) || (msg.interactive && msg.interactive.button_reply && msg.interactive.button_reply.title) || '';
  if (!from || !text) return;
  const now = Date.now();
  const row = waSessions.get(from);
  const state = row && now - row.at < WA_TTL_MS ? row.state : defaultState();
  const out = await respond({ message: text, state, channel: 'whatsapp' });
  waSessions.set(from, { state: out.state, at: now });
  if (waSessions.size > 5000) {
    for (const [k, v] of waSessions) if (now - v.at > WA_TTL_MS) waSessions.delete(k);
  }
  await whatsappSend(env, from, out.reply);
}

// ------------------------------------------------------------------ worker

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (path === '/' || path === '/index.html') {
      return new Response(page(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
    }

    if (path === '/health') {
      return json({ ok: true, service: 'jisr', data: 'gradbuddy-plan-api' });
    }

    if (path === '/api/hello') {
      return json({ greeting: greeting(url.searchParams.get('lang') === 'en' ? 'en' : 'ar') });
    }

    if (path === '/api/chat' && request.method === 'POST') {
      const ip = request.headers.get('cf-connecting-ip') || 'unknown';
      if (limited(ip)) return json({ reply: 'Too many messages. Try again in a few minutes.', state: defaultState() }, 429);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ reply: 'Send JSON: {"message": "...", "state": {...}}' }, 400);
      }
      const out = await respond({ message: body.message, state: body.state, lang: body.lang, channel: 'web' });
      return json(out);
    }

    if (path === '/api/colleges' && request.method === 'GET') {
      const state = (url.searchParams.get('state') || '').toUpperCase();
      if (state && !/^[A-Z]{2}$/.test(state)) return json({ error: 'state must be a two letter code' }, 400);
      try {
        const list = await gbColleges(state || undefined);
        return json({ count: list.length, colleges: list.slice(0, 200).map((c) => ({ id: c.unit_id, name: c.name, state: c.state, city: c.city, degrees: c.degrees })) });
      } catch (err) {
        return json({ error: 'GradBuddy is unavailable', detail: err.message }, 502);
      }
    }

    // WhatsApp Cloud API verification handshake.
    if (path === '/webhook' && request.method === 'GET') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && env.WHATSAPP_VERIFY_TOKEN && token === env.WHATSAPP_VERIFY_TOKEN) {
        return new Response(challenge || '', { status: 200 });
      }
      return new Response('forbidden', { status: 403 });
    }

    if (path === '/webhook' && request.method === 'POST') {
      let payload = null;
      try {
        payload = await request.json();
      } catch {
        return new Response('bad request', { status: 400 });
      }
      const jobs = [];
      for (const entry of (payload && payload.entry) || []) {
        for (const change of entry.changes || []) {
          const value = change.value || {};
          for (const msg of value.messages || []) jobs.push(handleWhatsAppMessage(env, msg).catch(() => {}));
        }
      }
      await Promise.all(jobs);
      return new Response('ok', { status: 200 });
    }

    return json({ error: 'not found' }, 404);
  },
};
