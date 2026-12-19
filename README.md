# Jisr · جسر

A WhatsApp assistant for Arab students planning to study in the United States. A student asks in Arabic or English, and Jisr answers with what that degree would really cost their family and how they would pay for it — built on the [GradBuddy Plan API](https://uat.gradbuddy.io/developers).

Built for **Cosmo Hacks 2026** (theme: Tech for Student & Community Life), GradBuddy prize track.

- Live app: https://jisr.zero-wabot.workers.dev
- Demo video: see `SUBMISSION.md`

## The problem

An Egyptian student who wants to study computer science at the University of Minnesota can find the tuition number in English on a university page. What they cannot find, in their language, is the answer to the question that decides everything: *how much would my family actually have to borrow, what would I pay every month, and when would I be free of it?*

That is a language problem and a modelling problem at the same time. Jisr closes both: the student writes the way they actually write, and the answer comes from a real loan plan, not from a tuition page.

## What it does

- **Answers in Arabic and English.** Egyptian Arabic in, Egyptian Arabic out; English in, English out. Arabic-Indic digits (`٤٨ ألف`), thousands words, and "4000 a month" all parse.
- **Builds a real plan.** College + major + family income goes to `POST https://plan.gradbuddy.io/v1/plan`. The reply carries the yearly cost split (tuition / housing and food / other), the estimated grants for that income, the amount to borrow over four years, the suggested monthly payment against the minimum, the debt-free year, and the first-year salary for that major at that school.
- **Hands over the plan, not a quote.** Every answer includes the GradBuddy plan link, so the student can open the same numbers, change them, and save.
- **Guides instead of guessing.** Ask for a state and it lists real colleges there. Pick a college and it lists the majors that college actually offers, with first-year pay. Give two of the three facts and it asks for the third.
- **Refuses to invent.** See below.

## How it works

```
WhatsApp / web chat
        │  "عايز أدرس علوم حاسب في جامعة مينيسوتا، دخل أهلي ٤٨ ألف دولار"
        ▼
Cloudflare Worker  ──►  engine.js
                          │  normalise Arabic (digits, hamza, taa marbuta)
                          │  parse income / state / college / major
                          ▼
                    GradBuddy Plan API
                          │  GET /v1/colleges?state=TX
                          │  GET /v1/colleges/{id}/majors?degree_type=bachelors
                          │  POST /v1/plan
                          ▼
                    reply + plan link  ──►  WhatsApp Cloud API / web page
```

| File | What it is |
| --- | --- |
| `worker.js` | Cloudflare Worker entry: web page, `/api/chat`, `/api/colleges`, WhatsApp webhook, rate limit |
| `engine.js` | The conversation: Arabic normalisation, intent parsing, slot filling, reply copy, plan summary |
| `gradbuddy.js` | GradBuddy Plan API client: timeout, error mapping, 6-hour cache for college and major lists |
| `ui.js` | The WhatsApp-shaped web chat (no build step, no framework) |
| `data.js` | 151 US colleges with their GradBuddy/IPEDS ids and Arabic names, US states in Arabic, major names in Arabic |
| `test.mjs` | Ten tests: parsing, matching, and end-to-end plans against the live API |

## The GradBuddy integration

Jisr uses three endpoints of the sponsor API. No key, no signup: the Plan API is open to partners.

| Call | Why |
| --- | --- |
| `GET /v1/colleges?state=TX` | turns "I want to study in Texas" into real colleges instead of a guess |
| `GET /v1/colleges/{unit_id}/majors?degree_type=bachelors` | only offers majors the college actually lists, with that school's first-year pay |
| `POST /v1/plan` | the plan itself: costs, grants for the family income, borrowing, repayment comparison, plan link |

The request Jisr sends is deliberately small — the API fills and marks the rest:

```json
{ "person": { "college": "174066", "major": "Computer Science",
              "degree_type": "bachelors", "state": "MN", "family_income": 48000 } }
```

**Partner id.** The API can co-brand the plan link with an organisation (`"partner": "your-id"`). Jisr sends none today; a partner id from GradBuddy would put the project's name on every plan link it hands out.

## Refusing to invent

This is the part the design is built around. A wrong number here is not a bad demo — it is a family borrowing money against a figure a chatbot made up.

- **No model in the request path.** Intent parsing is deterministic (normalisation + alias tables + the API's own lists). Nothing generates numbers; numbers are copied from the API response.
- **Unknown college:** "that college is not in the GradBuddy data I have (151 well-known US colleges)", plus real alternatives. It never silently substitutes a similar college.
- **Major the college does not offer:** the API's own `closest` list, offered as choices.
- **Out of scope** (visas, IELTS, admission deadlines): an explicit "I have no reliable source for this and I will not make an answer up", then the offer to price a plan.
- **Graduate-only majors** (medicine, dentistry): explained as graduate study in the US rather than priced as a fake bachelor's.
- **API down or timed out:** "I will not produce numbers without a source." No fallback figures.
- **Family income is required** by the API (it sizes the grant), so Jisr asks for it and says it is only used for that.

## Run it

```bash
npm install
npm test              # 10 tests, the last five hit the live GradBuddy API
npx wrangler dev      # http://localhost:8787
npx wrangler deploy
```

Nothing needs to be configured for the web chat. `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_VERIFY_TOKEN` are only for a real number.

## Putting it on a real WhatsApp number

The Worker already speaks the WhatsApp Cloud API:

1. Create a Meta app with the WhatsApp product and a test number.
2. Set the webhook URL to `https://<worker>/webhook` and the verify token to your `WHATSAPP_VERIFY_TOKEN`.
3. `npx wrangler secret put WHATSAPP_TOKEN` and `npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID` (secrets, never in code).
4. Subscribe the webhook to `messages`.

Each sender gets a session that remembers the college and major for 45 minutes, so the conversation can happen the way it happens on WhatsApp: one short message at a time.

## Tests

```
$ node --test test.mjs
# pass 10
```

They cover: Arabic digits and thousand-words, "4000 a month", state names in both languages, college resolution (including that "Arizona State University" does not resolve to "University of Arizona"), a full Arabic question producing a real plan with a GradBuddy link, the missing-income question, the honest refusal, the unknown college, and changing the income while keeping the college and major.

## AI use

The project was built with an AI coding assistant (Instinct), which wrote the code from the author's brief and tested it against the live API. There is no AI model in the request path at runtime: the parser is deterministic and every number comes from GradBuddy. The author can explain every file — start with `engine.js`.

## License

MIT.
