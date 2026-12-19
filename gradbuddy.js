// Thin client for the GradBuddy Plan API (https://uat.gradbuddy.io/developers).
// No key is required: the sponsor API is open to partners and students.
// Every number Jisr shows comes from these responses, never from a model.

const BASE = 'https://plan.gradbuddy.io';
const TIMEOUT_MS = 12000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const cache = new Map();

export class GradBuddyError extends Error {
  constructor(message, { status, field, closest, see } = {}) {
    super(message);
    this.name = 'GradBuddyError';
    this.status = status;
    this.field = field;
    this.closest = Array.isArray(closest) ? closest : [];
    this.see = see;
  }
}

async function request(path, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(BASE + path, {
      ...init,
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(init.headers || {}),
      },
    });
  } catch (err) {
    clearTimeout(timer);
    throw new GradBuddyError('GradBuddy is unreachable', { status: 0 });
  }

  try {
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      throw new GradBuddyError('GradBuddy sent a response we could not read', { status: res.status });
    }
    if (!res.ok) {
      throw new GradBuddyError(data && data.error ? data.error : 'GradBuddy rejected the request', {
        status: res.status,
        field: data && data.field,
        closest: data && data.closest,
        see: data && data.see,
      });
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function cached(key, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return Promise.resolve(hit.data);
  return load().then((data) => {
    cache.set(key, { at: Date.now(), data });
    return data;
  });
}

/** Colleges the API knows about, optionally only one state. */
export function colleges(state) {
  const key = 'colleges:' + (state || 'all');
  const path = '/v1/colleges' + (state ? '?state=' + encodeURIComponent(state) : '');
  return cached(key, () => request(path));
}

/** Every major the planner lists for a college and degree, with first-year pay. */
export function majors(unitId, degreeType = 'bachelors') {
  const key = `majors:${unitId}:${degreeType}`;
  const path = `/v1/colleges/${encodeURIComponent(unitId)}/majors?degree_type=${encodeURIComponent(degreeType)}`;
  return cached(key, () => request(path));
}

/**
 * One request in, one plan out: yearly costs, grants for the family income,
 * the loan plan, the repayment comparison and a shareable plan link.
 */
export function plan(person) {
  return request('/v1/plan', { method: 'POST', body: JSON.stringify({ person }) });
}

export function clearCache() {
  cache.clear();
}
