# CLAUDE.md: Hangr Consultant

Working rules for this repo. This is where Hangr Consultant is built now (moved into Claude Code on
11 Dec 2026; before that it was built in Claude on the web, one `claude/...` branch per change).
The older private repo `DavidHudson84/hangr-consultant` holds the knowledge base sources, the pitch
and the pre-September history; it is not the live app any more.

## What this is

An AI consultant for Australian dry cleaning operators, built by David Hudson (Master Dry Cleaners).
Each business signs up, describes itself in Onboarding, and gets Chat, Problem Solver, Letters, Staff,
Claims (Fair Claims Guide), Bill Compare, Training (courses with quizzes and sign-off) and Users.

- **Live:** https://hangr.au (landing page, `index.html`) and https://hangr.au/app/ (the app).
  Since 11 Dec 2026 the landing page is the front door for **all of Hangr** (Ops, Marketing,
  Consultant, SameDay, Lab, TrainingDay: a products section and sign-in links at the top, the
  Consultant detail below it from `#consultant`). The enquiry form has a "What are you interested
  in?" tick list that rides at the top of the message; `?want=marketing` pre-ticks one.
  `marketing/index.html` is the Hangr Marketing page (https://hangr.au/marketing/): Huward's July
  2026 design and **draft** prices ($400/$800 build, $179/mo Engine, from $400/mo consulting).
  Never change a price figure there without David.
  A push to `main` is a live deploy through GitHub Pages. The repo is **public**.
- **App:** `app/index.html`, one ~12,000-line file, vanilla JS, no build step.
- **Backend:** Supabase project `hangr-consultant` (`cntwhojxperdrrufpokl`, Sydney). Auth with
  optional TOTP, `businesses` (whole business state as one JSON blob, `data`) and `memberships`
  (owner / admin / manager / staff), RLS per business. Edge functions: `ai` (Anthropic key in Vault,
  model set at the top of `supabase/functions/ai/index.ts`), `manage-access`, `request-trial`,
  `send-letter` (Resend), `state`.
- **Docs:** `docs/USERS.md` (roles and how they are enforced), `docs/TRAINING.md` (training engine),
  `docs/CLAIMS.md`, `docs/DNS.md`, `docs/EMAIL.md`, `docs/MOCK.md`, and the course scopes.
- **Demo tenant:** Main Street Dry Cleaners, Bendigo (`mock/`, `docs/MOCK.md`). `node mock/verify.mjs`
  runs the app's own functions against the built demo data. Hangr Ops' public demo uses the same
  made-up business, so keep names consistent between the two.
- **Run locally:** launch config `hangr-consultant-static` in the AIOS workspace (port 8782), then
  `/` is the landing page and `/app/` the app.

## Common answers on the forms

Since 11 Dec 2026 (branch `consultant-dropdowns`, after the Hangr database move) a "Common answers" drop-down sits
under the problem report, the letter builder's facts, the claims register (brand, fabric, colour, TAB) and the Send to
Hangr Lab form. A pick writes into the box; free typing always stays. Hangr's lists are `QP_LISTS` / `QP_FIELDS` in
`app/index.html` and change only when David approves wording (AIOS `plans/2026-12-11-common-answer-dropdowns.md`).
A business's own answers are `quickPicks` in its business record; owners, admins and managers add and remove them
(the state function writes the key only for the `claims` capability), staff only use them. Staff names, sites and
brands come from the business's own data. There is deliberately no Hangr list of TAB references (rule 3).
`supabase/functions/consultant-state/` is the source of the function deployed to hangr-ops; the Lab has the same lists
for its test screens. `mock/verify.mjs` checks every drop-down names a real list and a real letter fact.

## Who you're talking to

David is the owner, not a developer. Plain business English: outcomes, cost, risk, time. Australian
spelling and Australian legal and tax context (Fair Work, MA000096, ACL, GST, Privacy Act, state
WHS/EPA) without being prompted. Lead with the recommendation. Commit and push; never hand David a
file to upload.

## Non-negotiables

1. **Tenant isolation is a promise.** No data is ever shared between businesses. RLS on tables and
   storage, deny by default.
2. **The API key never goes in the browser.** Server-side only, in edge functions.
3. **Never invent a source.** No made-up DLI TAB numbers, Award clauses or facts on a letter; missing
   facts become bracketed placeholders, flagged to the user.
4. **The maths stays as code.** The Fair Claims Guide calculation is JavaScript, checked against the
   Guide's worked examples. Never hand it to the model.
5. **Advice notes carry the disclaimer; customer-facing letters do not.**
6. **Letter and PDF sheets stay paper-white.**
7. **A role is enforced three ways** (sections, what the prompt is given, and the server), never by
   hiding a tab alone. Staff never see HR, claims or financials, and the prompt never contains them.
8. **No outside operator relies on this until terms and liability are settled in writing.**
9. **Public repo:** no service-role key, no real customer or staff data, no live passwords other than
   the demo tenant's.
10. **`legal.html` is generated** from `LEGAL_DOCS` in `app/index.html` by `tools/build-legal.py`.

## Before pushing

`node --check` the extracted script if you changed much JS, run `node mock/verify.mjs`, and open the
app locally on the demo tenant. Bump nothing else; Pages serves the repo root.

## Where it is heading

The Hangr single login plan (AIOS `plans/2026-12-11-hangr-platform.md`) puts Hangr Consultant on the
same login as Hangr Ops, SameDay and Hangr Lab, and moves its Training into a shared Hangr Training
module. Don't build login or training changes here without checking that plan first.
