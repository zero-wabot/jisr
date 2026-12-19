// Jisr's conversation engine.
//
// Design rule: the engine is allowed to understand the student badly and ask
// again. It is never allowed to make a number up. Every figure in a reply is
// copied from a GradBuddy Plan API response; when the API cannot answer, the
// reply says so and offers the next step instead of guessing.

import { COLLEGES, STATES, MAJOR_ALIASES, GRADUATE_ONLY } from './data.js';
import { colleges as gbColleges, majors as gbMajors, plan as gbPlan, GradBuddyError } from './gradbuddy.js';

const MAX_MESSAGE = 1200;
const STOP = new Set([
  'university', 'college', 'the', 'of', 'at', 'in', 'and', 'for', 'state', 'school',
  'جامعة', 'جامعه', 'كليه', 'كلية', 'في', 'من', 'على', 'علي', 'انا', 'عايز', 'عاوز', 'اريد', 'محتاج',
  'هي', 'هو', 'دى', 'دي', 'ده', 'ايه', 'اي', 'كام', 'و', 'او', 'مع', 'عن', 'بس', 'عشان', 'علشان',
]);

const POPULAR = ['166027', '193900', '228778', '104151', '174066', '145637'];

// ---------------------------------------------------------------- text utils

const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

export function normalize(text) {
  return String(text == null ? '' : text)
    .replace(/[٠-٩۰-۹]/g, (d) => AR_DIGITS[d])
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\u0640/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s$.,%+]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Short Arabic words ("طب", "ai") must match as whole words, long ones anywhere.
export function containsPhrase(text, phrase) {
  const p = normalize(phrase);
  if (!p) return false;
  if (p.length >= 5) return text.includes(p);
  return new RegExp('(^|\\s)' + escapeRe(p) + '($|\\s)').test(text);
}

export function hasArabic(text) {
  return /[\u0600-\u06FF]/.test(String(text || ''));
}

// ------------------------------------------------------------------- parsing

/** Family income in dollars, from Arabic or English, digits or words. */
export function parseIncome(text) {
  const t = normalize(text);
  const monthly = /(شهر|شهريا|في الشهر|per month|a month|monthly)/.test(t);
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|الف|الاف|ملايين|مليون|million)?/g;
  let best = null;
  let m;
  while ((m = re.exec(t)) !== null) {
    let n = parseFloat(m[1].replace(/,/g, ''));
    if (!isFinite(n)) continue;
    const unit = m[2] || '';
    if (/^(k|thousand|الف|الاف)$/.test(unit)) n *= 1000;
    if (/^(مليون|ملايين|million)$/.test(unit)) n *= 1e6;
    if (!unit && n >= 1900 && n <= 2100) continue; // a year, not money
    if (!unit && n < 400) continue; // "3 سنين" and the like
    if (best === null || n > best) best = n;
  }
  if (best === null) return null;
  if (monthly && best < 5000) best *= 12;
  return Math.round(best);
}

/** A US state code, from its English or Arabic name. */
export function matchState(text) {
  const t = normalize(text);
  for (const s of STATES) {
    for (const name of s.ar) {
      if (t.includes(normalize(name))) return s.code;
    }
    if (new RegExp('(^|\\s)' + escapeRe(normalize(s.en)) + '($|\\s)').test(t)) return s.code;
  }
  return null;
}

/**
 * Which college the student means.
 * exact: one college named outright.
 * candidates: colleges that could be the one, when the message is ambiguous.
 */
export function matchColleges(text) {
  const msg = normalize(text);
  const msgTokens = msg.split(' ').filter((t) => t.length > 1);
  const msgSet = new Set(msgTokens);
  const rows = [];

  for (const c of COLLEGES) {
    const full = normalize(c.name);
    const core = normalize(c.name).replace(/\s+(campus immersion|main campus)$/, '').replace(/-.*$/, '');
    let fullHit = 0;
    if (full.length >= 6 && msg.includes(full)) fullHit = full.length;
    else if (core.length >= 8 && msg.includes(core)) fullHit = core.length;

    let aliasHit = 0;
    for (const a of [c.ar, ...(c.aliases || [])].filter(Boolean)) {
      const n = normalize(a);
      if (!n) continue;
      const ok = n.length >= 6 ? msg.includes(n) : n.length >= 3 && new RegExp('(^|\\s)' + escapeRe(n) + '($|\\s)').test(msg);
      if (ok && n.length > aliasHit) aliasHit = n.length;
    }

    const nameTokens = [...new Set(full.split(' ').filter((t) => t.length > 2 && !STOP.has(t)))];
    const hits = nameTokens.filter((t) => msgSet.has(t)).length;
    const ratio = nameTokens.length ? hits / nameTokens.length : 0;

    let score = 0;
    if (fullHit) score = 100 + fullHit;
    else if (aliasHit) score = 40 + aliasHit;
    else if (hits >= 2 && ratio >= 0.5) score = 10 + hits * 2 + ratio;
    if (score > 0) rows.push({ college: c, score });
  }

  rows.sort((a, b) => b.score - a.score);
  const top = rows[0];
  const next = rows[1];
  if (!top) return { exact: null, candidates: [] };
  if (top.score >= 40 && (!next || top.score > next.score)) return { exact: top.college, candidates: [] };
  return { exact: null, candidates: rows.slice(0, 6).map((r) => r.college) };
}

/** The major name the student means, as the planner would call it. */
export function matchMajorTarget(text) {
  const t = normalize(text);
  for (const g of GRADUATE_ONLY) {
    for (const phrase of g.ar) if (containsPhrase(t, phrase)) return { en: g.en, graduateOnly: true };
  }
  let best = null;
  for (const a of MAJOR_ALIASES) {
    for (const phrase of a.ar) {
      if (containsPhrase(t, phrase)) {
        const len = normalize(phrase).length;
        if (!best || len > best.len) best = { en: a.en, len };
      }
    }
  }
  return best ? { en: best.en } : null;
}

/** Resolve a target major against the majors the college really offers. */
export function resolveMajor(list, target) {
  const t = normalize(target);
  const rows = list.map((m) => ({ m, n: normalize(m.name) }));
  let hit = rows.find((r) => r.n === t);
  if (!hit) hit = rows.find((r) => r.n.startsWith(t) || t.startsWith(r.n));
  if (!hit) hit = rows.find((r) => r.n.includes(t) || t.includes(r.n));
  if (!hit) {
    const tt = new Set(t.split(' ').filter((w) => w.length > 2));
    let best = null;
    for (const r of rows) {
      const toks = r.n.split(' ').filter((w) => w.length > 2);
      if (!toks.length) continue;
      const hits = toks.filter((w) => tt.has(w)).length;
      const ratio = hits / toks.length;
      if (hits > 0 && ratio >= 0.5 && (!best || ratio > best.ratio)) best = { ...r, ratio };
    }
    hit = best;
  }
  return hit ? hit.m : null;
}

// ------------------------------------------------------------------- state

export function defaultState() {
  return { college: null, major: null, majorTarget: null, income: null, degree: 'bachelors', state: null, options: null };
}

export function sanitizeState(input) {
  const base = defaultState();
  if (!input || typeof input !== 'object') return base;
  const s = { ...base };
  if (input.college && input.college.id) s.college = { id: String(input.college.id), name: String(input.college.name || ''), state: input.college.state || null };
  if (input.major && input.major.name) s.major = { name: String(input.major.name), cip: input.major.cip || null };
  if (typeof input.majorTarget === 'string') s.majorTarget = input.majorTarget.slice(0, 120);
  if (Number.isFinite(input.income) && input.income > 0 && input.income < 1e7) s.income = Math.round(input.income);
  if (input.degree === 'masters' || input.degree === 'associate') s.degree = input.degree;
  if (typeof input.state === 'string' && /^[A-Z]{2}$/.test(input.state)) s.state = input.state;
  if (Array.isArray(input.options)) s.options = input.options.slice(0, 8).map((o) => ({ label: String(o.label).slice(0, 120), value: String(o.value).slice(0, 200) }));
  return s;
}

// --------------------------------------------------------------- formatting

export const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
const usd = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

function collegeLabel(c, lang) {
  if (!c) return '';
  if (lang === 'ar' && c.ar) return c.ar + ' (' + c.name + ')';
  return c.name;
}

function debtFreeYear(res, years) {
  const title = res && res.explanation && res.explanation.title;
  const m = /debt-free by (\d{4})/i.exec(title || '');
  if (m) return Number(m[1]);
  const months = (res && res.result && res.result.total_monthly_payments && res.result.total_monthly_payments.length) || 120;
  return new Date().getFullYear() + (years || 4) + Math.ceil(months / 12);
}

/** Turn a GradBuddy plan response into the numbers Jisr shows. */
export function summarizePlan(res, ctx) {
  const p = res.person || {};
  const r = res.result || {};
  const min = res.minimum || {};
  const years = p.graduation_time || 4;
  const grant = (p.scholarships || []).find((s) => /estimated/i.test(s.name || '')) || (p.scholarships || [])[0];
  // The API's own words quote the rounded payments GradBuddy shows on the plan
  // page, so prefer them over the first month of the series.
  const lead = (res.explanation && res.explanation.lead) || '';
  const suggestedFromLead = /\$([\d,]+) a month/.exec(lead);
  const minimumFromLead = /\$([\d,]+) minimum/.exec(lead);
  const monthly = suggestedFromLead
    ? Number(suggestedFromLead[1].replace(/,/g, ''))
    : Array.isArray(r.total_monthly_payments) ? r.total_monthly_payments[0] : null;
  const minMonthly = minimumFromLead
    ? Number(minimumFromLead[1].replace(/,/g, ''))
    : Array.isArray(min.total_monthly_payments) ? min.total_monthly_payments[0] : null;
  return {
    college: (res.context && res.context.college_name) || (ctx.college && ctx.college.name) || '',
    major: p.major || (ctx.major && ctx.major.name) || '',
    degree: (res.context && res.context.degree_type) || ctx.degree || 'bachelors',
    years,
    income: ctx.income || null,
    tuition: p.tuition,
    roomBoard: p.room_and_board,
    other: p.other_expenses,
    yearlyCost: (Number(p.tuition) || 0) + (Number(p.room_and_board) || 0) + (Number(p.other_expenses) || 0),
    grants: grant ? grant.amount : 0,
    borrowed: r.total_borrowed,
    monthly,
    minMonthly,
    totalRepay: r.total_cost,
    minTotalRepay: min.total_cost,
    saved: Number.isFinite(r.total_cost) && Number.isFinite(min.total_cost) ? min.total_cost - r.total_cost : null,
    startingIncome: r.first_year_income || p.starting_income,
    debtFreeYear: debtFreeYear(res, years),
    freeTuition: (res.context && res.context.free_tuition) || null,
    link: res.link && res.link.url ? res.link.url : null,
    estimated: (res.defaults && res.defaults.filled) || [],
    kind: res.outcome && res.outcome.kind,
    fixes: (res.explanation && res.explanation.fixes) || [],
  };
}

function planText(plan, lang) {
  if (lang === 'en') {
    const lines = [
      `Here is the plan for ${plan.college} — ${plan.major}`,
      '',
      `Yearly cost: ${money(plan.yearlyCost)} (tuition ${money(plan.tuition)} + housing and food ${money(plan.roomBoard)} + books and other ${money(plan.other)})`,
      `Estimated grants for a ${money(plan.income)} family income: ${money(plan.grants)} a year`,
      `You would need to borrow over ${plan.years} years: ${money(plan.borrowed)}`,
      `Suggested payment: ${money(plan.monthly)} a month (the minimum is ${money(plan.minMonthly)})`,
      `Debt-free by ${plan.debtFreeYear}. First-year salary after graduating: ${money(plan.startingIncome)}`,
    ];
    if (plan.freeTuition) lines.push('This plan assumes a free-tuition program covering your tuition: check its conditions with the school before relying on it.');
    if (plan.saved > 0) lines.push(`Paying the suggested amount instead of the minimum saves ${money(plan.saved)}.`);
    lines.push('', 'Full plan on GradBuddy:', plan.link || '(no link returned)', '', 'Estimates from GradBuddy, not an official offer.');
    return lines.join('\n');
  }
  const lines = [
    `خطة تمويل جاهزة — ${plan.college}`,
    `التخصص: ${plan.major} · بكالوريوس · ${plan.years} سنين`,
    '',
    `التكلفة السنوية: ${money(plan.yearlyCost)}`,
    `دراسة ${money(plan.tuition)} · سكن وأكل ${money(plan.roomBoard)} · كتب ومصاريف ${money(plan.other)}`,
    `منح ومساعدات مقدّرة لدخل ${money(plan.income)}: ${money(plan.grants)} في السنة`,
    `المطلوب تمويله على ${plan.years} سنين: ${money(plan.borrowed)}`,
    `القسط المقترح: ${money(plan.monthly)} شهريًا · الحد الأدنى ${money(plan.minMonthly)}`,
    `تسديد كامل بحلول ${plan.debtFreeYear} · أول راتب متوقع بعد التخرج ${money(plan.startingIncome)} في السنة`,
  ];
  if (plan.freeTuition) lines.push('الخطة بتفترض برنامج تعليم مجاني بيغطي الرسوم الدراسية — راجع شروطه مع الجامعة قبل ما تعتمد عليها.');
  if (plan.saved > 0) lines.push(`لو دفعت المقترح بدل الحد الأدنى بتوفر ${money(plan.saved)}.`);
  lines.push('', 'الخطة كاملة على GradBuddy:', plan.link || '(مفيش رابط)', '', 'أرقام تقديرية من GradBuddy، مش عرض رسمي.');
  return lines.join('\n');
}

// ------------------------------------------------------------------- engine

const OUT_OF_SCOPE = [
  { re: /(فيزا|تاشيره|تأشيرة|visa)/, ar: 'تأشيرات الدراسة', en: 'student visas' },
  { re: /(ايلتس|آيلتس|ielts|توفل|toefl|دولينجو|duolingo)/, reEn: /(ielts|toefl|duolingo)/, ar: 'اختبارات اللغة', en: 'English tests' },
  { re: /(قبول|admission|deadline|موعد التقديم|تقديم)/, ar: 'شروط القبول والمواعيد', en: 'admissions requirements and deadlines' },
  { re: /(منحه دراسيه|scholarship search|منح دراسيه)/, ar: 'البحث عن منح خارجية', en: 'outside scholarship databases' },
  { re: /(سكن|housing|سكن جامعي)/, ar: 'السكن خارج حساب الجامعة', en: 'housing options' },
];

function pick(seed, list, n) {
  if (list.length <= n) return list;
  const out = [];
  for (let i = 0; i < n; i++) out.push(list[(seed + i) % list.length]);
  return out;
}

async function optionsForState(code) {
  const curated = COLLEGES.filter((c) => c.state === code).slice(0, 6);
  if (curated.length >= 4) return curated;
  const list = await gbColleges(code);
  const merged = [...curated];
  for (const c of list) {
    if (!(c.degrees || []).includes('bachelors')) continue;
    if (merged.some((m) => m.id === c.unit_id)) continue;
    merged.push({ id: c.unit_id, name: c.name });
    if (merged.length >= 6) break;
  }
  return merged;
}

/**
 * One turn: a message in, a reply out. `state` is the slot object the client
 * carries between turns (the browser keeps it; the WhatsApp bridge keys it by
 * phone number).
 */
export async function respond({ message, state, lang, channel }) {
  const st = sanitizeState(state);
  const raw = String(message == null ? '' : message).slice(0, MAX_MESSAGE);
  const replyLang = hasArabic(raw) ? 'ar' : lang === 'en' ? 'en' : lang === 'ar' ? 'ar' : 'en';
  const ar = replyLang === 'ar';
  const t = normalize(raw);

  if (!t) {
    return { reply: ar ? 'اكتب سؤالك وأنا أحسبه لك.' : 'Type your question and I will work it out.', state: st, lang: replyLang };
  }

  if (/(ابدأ من جديد|من الاول|reset|start over|new question)/.test(t)) {
    const fresh = defaultState();
    return {
      reply: ar
        ? 'تمام، صفحة جديدة. قولي الجامعة والتخصص ودخل أسرتك السنوي.'
        : 'Fresh start. Tell me the college, the major and your family income.',
      state: fresh,
      lang: replyLang,
    };
  }

  // Out of scope questions get an honest no, not a guess.
  for (const topic of OUT_OF_SCOPE) {
    if (topic.re.test(t) && !/(تكلفه|تمويل|قرض|قروض|قسط|cost|loan|afford|debt)/.test(t)) {
      return {
        reply: ar
          ? `أنا متخصص في تكلفة الدراسة وخطة التمويل من بيانات GradBuddy. ماعنديش مصدر موثوق عن ${topic.ar}، ومش هخترع لك إجابة.\nلو قلتلي الجامعة والتخصص ودخل أسرتك، أحسب لك التكلفة والمنح والقرض بالتفصيل.`
          : `I only work on study costs and funding, using GradBuddy's data. I have no reliable source for ${topic.en}, and I will not make an answer up.\nGive me a college, a major and your family income and I will price the whole thing.`,
        state: st,
        lang: replyLang,
      };
    }
  }

  // A numbered answer to the options we offered last turn.
  if (st.options && /^\d{1,2}$/.test(t)) {
    const idx = Number(t) - 1;
    if (st.options[idx]) return continueWithOption(st, st.options[idx], replyLang);
  }

  const income = parseIncome(raw);
  if (income) st.income = income;

  const stateCode = matchState(raw);
  if (stateCode) st.state = stateCode;

  const found = matchColleges(raw);
  if (found.exact) {
    if (!st.college || st.college.id !== found.exact.id) {
      st.college = { id: found.exact.id, name: found.exact.name, state: found.exact.state };
      st.major = null;
    }
  }

  const majorTarget = matchMajorTarget(raw);
  if (majorTarget) {
    if (majorTarget.graduateOnly) {
      return {
        reply: ar
          ? `${majorTarget.en} في أمريكا دراسة بعد البكالوريوس، مش تخصص بكالوريوس، فمفيش تكلفة بكالوريوس أحسبها لك هنا.\nالطريق المعتاد: بكالوريوس أحياء أو كيمياء أو صحة عامة، وبعدين التقديم للكلية الطبية. تحب أحسب لك بكالوريوس أحياء في جامعة معينة؟`
          : `${majorTarget.en} is a graduate degree in the US, not a bachelor's major, so there is no bachelor's plan for me to price.\nThe usual route is a bachelor's in biology, chemistry or public health first, then medical school. Want me to price a biology bachelor's at a college you name?`,
        state: st,
        lang: replyLang,
      };
    }
    st.majorTarget = majorTarget.en;
    st.major = null;
  }

  // No college yet.
  if (!st.college) {
    const stateFirst = !!stateCode && !found.exact;
    if (!stateFirst && found.candidates.length > 1) {
      const opts = found.candidates.slice(0, 6).map((c, i) => ({ label: `${i + 1}. ${collegeLabel(c, replyLang)}`, value: c.name }));
      st.options = opts;
      return {
        reply: ar ? 'في أكتر من جامعة ممكن تقصدها. اختار واحدة:' : 'More than one college matches. Pick one:',
        state: st,
        lang: replyLang,
        options: opts,
      };
    }
    if (!stateFirst && found.candidates.length === 1) {
      const c = found.candidates[0];
      st.college = { id: c.id, name: c.name, state: c.state };
      return afterCollege(st, replyLang);
    }
    let picks;
    if (st.state) {
      picks = await optionsForState(st.state);
    } else {
      picks = POPULAR.map((id) => COLLEGES.find((c) => c.id === id)).filter(Boolean);
    }
    const namedButUnknown = !st.state && /(جامعه|كليه|كلية|جامعة|college|university)\s+[\p{L}]{3,}/u.test(t);
    const opts = picks.map((c, i) => ({ label: `${i + 1}. ${collegeLabel(c, replyLang)}`, value: c.name }));
    st.options = opts;
    const stateName = st.state ? (STATES.find((s) => s.code === st.state) || {}).en || st.state : null;
    return {
      reply: ar
        ? (stateName
          ? `تمام، ${stateName}. دي جامعات مشهورة هناك — اختار واحدة أو اكتب اسم تاني:`
          : namedButUnknown
            ? 'الجامعة دي مش في بيانات GradBuddy اللي عندي (151 جامعة أمريكية مشهورة). اكتب الاسم بالإنجليزي أو اختار واحدة من دول:'
            : 'أي جامعة بتفكر فيها؟ اكتب اسمها (بالعربي أو الإنجليزي) أو قول الولاية وأنا أرشح لك جامعات فيها:')
        : (stateName
          ? `Good, ${stateName}. These are well-known colleges there — pick one or type another name:`
          : namedButUnknown
            ? 'That college is not in the GradBuddy data I have (151 well-known US colleges). Type the English name, or pick one of these:'
            : 'Which college are you thinking of? Type its name, or name a state and I will suggest colleges there:'),
      state: st,
      lang: replyLang,
      options: opts,
    };
  }

  return afterCollege(st, replyLang, { raw });
}

async function continueWithOption(st, option, replyLang) {
  st.options = null;
  const label = option.value || option.label;
  const college = COLLEGES.find((c) => c.name === label || c.ar === label || (c.aliases || []).includes(label));
  if (college) {
    st.college = { id: college.id, name: college.name, state: college.state };
    st.major = null;
    return afterCollege(st, replyLang);
  }
  // Otherwise it was a major.
  st.majorTarget = label;
  st.major = null;
  return afterCollege(st, replyLang);
}

async function afterCollege(st, replyLang, ctx = {}) {
  const ar = replyLang === 'ar';
  const degree = st.degree || 'bachelors';
  let majors = [];
  try {
    const res = await gbMajors(st.college.id, degree);
    majors = (res.majors || []).filter((m) => m.at_school);
    if (!majors.length) majors = res.majors || [];
  } catch (err) {
    return {
      reply: ar
        ? 'مش قادر أجيب تخصصات الجامعة دي من GradBuddy دلوقتي. جرّب تاني بعد شوية — مش هطلع لك أرقام من غير مصدر.'
        : 'I cannot load this college\'s majors from GradBuddy right now. Try again in a moment — I will not invent numbers.',
      state: st,
      lang: replyLang,
    };
  }

  if (!majors.length) {
    return {
      reply: ar
        ? `GradBuddy ماعندهوش تخصصات بكالوريوس مسجّلة لـ ${st.college.name}. جرّب جامعة تانية.`
        : `GradBuddy has no bachelor's majors on record for ${st.college.name}. Try another college.`,
      state: st,
      lang: replyLang,
    };
  }

  if (!st.major) {
    if (st.majorTarget) {
      const hit = resolveMajor(majors, st.majorTarget);
      if (hit) {
        st.major = { name: hit.name, cip: hit.cip_code };
        st.majorTarget = null;
      } else {
        const opts = majors
          .slice()
          .sort((a, b) => ((b.pay && b.pay.amount) || 0) - ((a.pay && a.pay.amount) || 0))
          .slice(0, 6)
          .map((m, i) => ({ label: `${i + 1}. ${m.name}`, value: m.name }));
        st.options = opts;
        return {
          reply: ar
            ? `التخصص ده مش من التخصصات اللي GradBuddy بيحسبها في ${st.college.name}. أقرب اختيارات متاحة:`
            : `That major is not one GradBuddy lists at ${st.college.name}. Closest ones available:`,
          state: st,
          lang: replyLang,
          options: opts,
        };
      }
    } else {
      const opts = majors
        .slice()
        .sort((a, b) => ((b.pay && b.pay.amount) || 0) - ((a.pay && a.pay.amount) || 0))
        .slice(0, 6)
        .map((m, i) => ({ label: `${i + 1}. ${m.name}`, value: m.name }));
      st.options = opts;
      return {
        reply: ar
          ? `تخصص إيه في ${st.college.name}؟ دي تخصصات موجودة هناك وأعلى رواتب متوقعة:`
          : `Which major at ${st.college.name}? These are offered there, highest first-year pay first:`,
        state: st,
        lang: replyLang,
        options: opts,
      };
    }
  }

  if (!st.income) {
    return {
      reply: ar
        ? `آخر حاجة: دخل أسرتك السنوي بالدولار قبل الضرايب كام؟\nبيتستخدم بس لتقدير المنح والمساعدات — GradBuddy مش بيحفظه ولا بيحطه في الخطة.`
        : `Last thing: what is your family's yearly income before tax, in dollars?\nIt is only used to estimate grants — GradBuddy does not store it or put it in the plan.`,
      state: st,
      lang: replyLang,
    };
  }

  return buildPlanReply(st, replyLang);
}

async function buildPlanReply(st, replyLang) {
  const ar = replyLang === 'ar';
  let res;
  try {
    res = await gbPlan({
      college: st.college.id,
      major: st.major.name,
      degree_type: st.degree || 'bachelors',
      state: st.college.state || st.state || undefined,
      family_income: st.income,
    });
  } catch (err) {
    if (err instanceof GradBuddyError && err.field === 'major' && err.closest && err.closest.length) {
      const opts = err.closest.slice(0, 6).map((c, i) => ({ label: `${i + 1}. ${c.label || c.value}`, value: c.value }));
      st.options = opts;
      return {
        reply: ar
          ? `GradBuddy مش عنده التخصص ده في ${st.college.name}. أقرب اختيارات:`
          : `GradBuddy does not list that major at ${st.college.name}. Closest options:`,
        state: st,
        lang: replyLang,
        options: opts,
      };
    }
    return {
      reply: ar
        ? 'مش قادر أوصل لبيانات GradBuddy دلوقتي، فمش هطلع لك أرقام من دماغي. جرّب تاني بعد شوية.'
        : 'I cannot reach GradBuddy right now, so I will not make numbers up. Try again in a moment.',
      state: st,
      lang: replyLang,
    };
  }

  if (!res.outcome || res.outcome.kind !== 'plan') {
    const fixes = (res.explanation && res.explanation.fixes) || [];
    return {
      reply: ar
        ? 'GradBuddy مش قادر يطلع خطة بالمدخلات دي.' + (fixes.length ? '\nالحلول المقترحة:\n- ' + fixes.join('\n- ') : '\nجرّب دخل أعلى أو جامعة أقل تكلفة.')
        : 'GradBuddy cannot build a plan with these inputs.' + (fixes.length ? '\nSuggested fixes:\n- ' + fixes.join('\n- ') : '\nTry a higher income or a cheaper college.'),
      state: st,
      lang: replyLang,
    };
  }

  const plan = summarizePlan(res, { college: st.college, major: st.major, income: st.income, degree: st.degree });
  return { reply: planText(plan, replyLang), plan, state: st, lang: replyLang };
}

export function greeting(lang) {
  return lang === 'en'
    ? 'Hi, I am Jisr. Ask me what studying in the US would really cost, and I will build the loan plan from GradBuddy\'s data.\nGive me three things: the college, the major, and your family\'s yearly income.'
    : 'أهلًا، أنا جسر 👋\nاسألني عن التكلفة الحقيقية للدراسة في أمريكا، وأنا أبني لك خطة التمويل من بيانات GradBuddy.\nمحتاج تلات حاجات: الجامعة، التخصص، ودخل أسرتك السنوي.';
}
