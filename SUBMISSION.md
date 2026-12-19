# Devpost submission draft + demo script

> Status: draft for review. Nothing has been submitted to Devpost and no video has been recorded.

## Before submitting (checklist)

- [ ] Confirm the Devpost registration says the right division. The demo video **must** state it in the first sentence: **College+** if he registered as a university student, **Middle/High School** if not. A video without it is ineligible for prizes.
- [ ] Public GitHub repo is live: https://github.com/zero-wabot/jisr
- [ ] Live app is reachable: https://jisr.zero-wabot.workers.dev
- [ ] 2–3 minute video, uploaded somewhere judges can open (YouTube unlisted is fine).
- [ ] Gallery image + 3:2 cover image.
- [ ] Optional but worth 3 bonus points per workshop: attend the **GradBuddy workshop, Dec 20 at 12:30 PM CST (8:30 PM Cairo)** and submit the attendance form. Same for any other workshop watched live or recorded with a takeaway.
- [ ] Built-with tags: `cloudflare-workers`, `javascript`, `gradbuddy-api`, `whatsapp-cloud-api`, `node-test`.

## Project name

Jisr · جسر

## Elevator pitch (tagline)

A WhatsApp assistant that turns an Arab student's question about studying in the US into a real loan plan, in Arabic, using GradBuddy's Plan API.

## Inspiration

An Arab student who wants to study computer science at the University of Minnesota can find the tuition number in English. What they cannot find, in their language, is the answer that actually decides it: how much would my family have to borrow, what would I pay every month, and when would I be done? The information exists — GradBuddy models exactly that — but it is in English, on a web form, in a country where the student's parents are not the audience. Jisr puts that model where the student already is: WhatsApp, in Egyptian Arabic.

## What it does

The student writes a normal sentence: "عايز أدرس علوم حاسب في جامعة مينيسوتا، دخل أهلي ٤٨ ألف دولار". Jisr answers with:

- the yearly cost split into tuition, housing and food, and other expenses;
- the grants GradBuddy estimates for that family income;
- how much they would borrow over four years;
- the suggested monthly payment against the minimum, and the saving;
- the year they would be debt-free, and the first-year salary for that major at that school;
- a link to the full plan on GradBuddy, which the student can open, edit and save.

It also works as a conversation: name a state and it lists real colleges there, pick a college and it lists the majors that college actually offers with their first-year pay, and changing the income rebuilds the plan. English works the same way.

## How we built it

A Cloudflare Worker serves three things: the WhatsApp-shaped web chat, a JSON chat API, and a WhatsApp Cloud API webhook. The conversation engine is deterministic: it normalises Arabic (Arabic-Indic digits, hamza forms, taa marbuta), reads income from "٤٨ ألف" or "4000 a month", resolves colleges and majors against the GradBuddy lists, then asks the API for a plan. No model sits in the request path, so no number can be invented: every figure in a reply is copied from a GradBuddy response.

## Challenges

The hard part was not the API call, it was Arabic. Students write "جامعه" for "جامعة", "٤٨" for 48, "دخلنا ٣٠ الف" with no unit. Every one of those had to become a number the API accepts, without ever guessing wrong: when a college name does not match, Jisr says so and offers the real ones instead of picking a similar college. The second challenge was making the bot honest in the places where a chatbot usually is not — visa questions, admission deadlines, medicine as a bachelor's — where it now refuses and redirects instead of producing a plausible sentence.

## Accomplishments

A working end-to-end product in two languages, with ten tests that include real plans from the live API, and a design where the failure mode is "I cannot reach the data" rather than "here is a number".

## What we learned

That a sponsor API can be the whole product if the interface around it speaks the user's language; and that building the refusal paths first makes the rest of the code simpler, because there is only one place numbers can come from.

## What's next

- A partner id from GradBuddy, so plan links carry the project's name.
- Comparing two or three colleges side by side for the same major and income.
- A masters track, since GradBuddy models that too.
- Running it on a real WhatsApp number with a scholarship-deadline reminder.

## Built with

`cloudflare-workers`, `javascript`, `gradbuddy-plan-api`, `whatsapp-cloud-api`, `node-test`, `html`, `css`

---

# Demo script (2:30)

Record in Arabic with English subtitles, or in English with the Arabic on screen. Keep the screen on the app the whole time.

**0:00 — Division (required).**
"Hi, I'm [name], and I'm in the **College+** division. This is Jisr."

**0:10 — The problem.**
"An Arab student can find a US university's tuition in English. What they can't find, in Arabic, is what their family would actually borrow and what they'd pay every month. That's what I built."

**0:25 — The main demo.**
Open https://jisr.zero-wabot.workers.dev.
Type: `عايز أدرس علوم حاسب في جامعة مينيسوتا، دخل أهلي ٤٨ ألف دولار`
"One sentence, in Egyptian Arabic. It found the college and the major, and it asked GradBuddy for a plan."
Point at the card: yearly cost, grants for that income, the amount to borrow, the suggested monthly payment against the minimum, the debt-free year, the first-year salary.
"Every number here came from GradBuddy's Plan API. Nothing is generated."

**1:00 — The link.**
Tap "افتح الخطة على GradBuddy". The same plan opens on gradbuddy.io, with the student's details.
"This is the same plan the student can edit and save."

**1:15 — It converses.**
Type: `How much does NYU computer science cost for a family earning $40,000?`
English, a different college, a much bigger number.
"Same engine, English."

**1:30 — It refuses to invent.**
Type: `إيه شروط الفيزا؟`
"Visas are not something I have a source for, so it says that instead of making something up."
Type: `عايز أدرس في جامعة الزقازيق` (an Egyptian university, not in the data)
"Same for a college that isn't in the data: it offers the real ones instead of quietly picking a similar one."

**1:50 — How it was built.**
Show the repo: `worker.js`, `engine.js`, `gradbuddy.js`, `data.js`, `test.mjs`.
"A Cloudflare Worker, no framework. The engine normalises Arabic, fills three slots — college, major, income — and calls three GradBuddy endpoints. No AI model at runtime: that's why it can't invent a number."
Show the terminal: `node --test test.mjs` → 10 passing.
"The last tests call the live API, so a broken integration fails the build."

**2:15 — WhatsApp and close.**
Show the webhook section of the README.
"The Worker already speaks the WhatsApp Cloud API, so the same engine answers on a real number: set the webhook, add two secrets, and the bot is on WhatsApp."
"Jisr: a student asks in Arabic, and gets a plan they can act on. Thank you."

## Notes for the recording

- Do not show the GradBuddy plan URL's query string for long; it is long but harmless. The important thing is that the page opens with the right numbers.
- If the live site is cold, open it once before recording.
- Say the division in the first sentence, and put it in the video title or description too.
