import { test } from 'node:test';
import assert from 'node:assert/strict';
import { respond, defaultState, parseIncome, matchState, matchColleges, normalize } from './engine.js';

test('income is read from Arabic digits, thousands words and monthly pay', () => {
  assert.equal(parseIncome('دخل أهلي ٤٨ ألف دولار'), 48000);
  assert.equal(parseIncome('family income is $48,000 a year'), 48000);
  assert.equal(parseIncome('my family makes 4000 a month'), 48000);
  assert.equal(parseIncome('دخلنا 30 الف'), 30000);
  assert.equal(parseIncome('I graduate in 2028'), null);
});

test('state names are read in both languages', () => {
  assert.equal(matchState('عايز أدرس في تكساس'), 'TX');
  assert.equal(matchState('colleges in California'), 'CA');
  assert.equal(matchState('عايز أدرس علوم حاسب'), null);
});

test('college names resolve, and a campus name does not steal another campus', () => {
  assert.equal(matchColleges('جامعة مينيسوتا').exact.name, 'University of Minnesota-Twin Cities');
  assert.equal(matchColleges('computer science at Arizona State University').exact.name, 'Arizona State University Campus Immersion');
  assert.equal(matchColleges('NYU').exact.name, 'New York University');
  assert.equal(matchColleges('somewhere in Texas').exact, null);
});

test('normalisation folds Arabic variants together', () => {
  assert.equal(normalize('جامعة'), normalize('جامعه'));
  assert.equal(normalize('٤٨'), '48');
});

test('a full Arabic question produces a real GradBuddy plan', async () => {
  const out = await respond({ message: 'عايز أدرس علوم حاسب في جامعة مينيسوتا، دخل أهلي ٤٨ ألف دولار', state: defaultState() });
  assert.ok(out.plan, 'expected a plan');
  assert.ok(out.plan.borrowed > 0);
  assert.ok(out.plan.monthly > 0);
  assert.match(out.plan.link, /^https:\/\/uat\.gradbuddy\.io\/undergrad-planner\?plan=/);
  assert.ok(out.reply.includes('GradBuddy'));
});

test('an English question produces a plan too', async () => {
  const out = await respond({ message: 'How much does NYU computer science cost for a family earning $40,000?', state: defaultState() });
  assert.ok(out.plan);
  assert.ok(out.plan.borrowed > 0);
});

test('a missing income is asked for, and nothing is invented', async () => {
  let out = await respond({ message: 'جامعة مينيسوتا', state: defaultState() });
  out = await respond({ message: 'علوم حاسب', state: out.state });
  assert.equal(out.plan, undefined);
  assert.match(out.reply, /دخل/);
});

test('a question outside study costs gets an honest no', async () => {
  const out = await respond({ message: 'إيه شروط الفيزا؟', state: defaultState() });
  assert.equal(out.plan, undefined);
  assert.match(out.reply, /مش هخترع/);
});

test('an unknown college does not become a plan', async () => {
  const out = await respond({ message: 'عايز أدرس في جامعة الزقازيق', state: defaultState() });
  assert.equal(out.plan, undefined);
  assert.ok((out.options || []).length > 0);
});

test('changing the income keeps the college and the major', async () => {
  let out = await respond({ message: 'علوم حاسب في جامعة مينيسوتا، دخل أهلي ٤٨ ألف دولار', state: defaultState() });
  assert.ok(out.plan);
  const first = out.plan.borrowed;
  out = await respond({ message: 'ولو دخلنا 25 ألف؟', state: out.state });
  assert.ok(out.plan);
  assert.equal(out.plan.college, 'University of Minnesota-Twin Cities');
  assert.notEqual(out.plan.borrowed, first);
});
