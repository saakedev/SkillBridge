# SkillBridge

SkillBridge is an evidence-first career workbench for developers. Pick a target role and the hours you have each week, and it builds a learning plan, checks your public GitHub projects for evidence of each skill, gives every gap a concrete project and a "done when" check, and helps you share the work and rehearse interview answers.

It is a static web app in [`v2/`](./v2/). There is no account, no server of its own and no AI: plans come from a readable skill map, matching is plain keyword overlap, and everything you enter stays in your browser.

- Hosted: [saake.dev/lab/skillbridge](https://saake.dev/lab/skillbridge/)
- About, privacy and terms: [`v2/landing.html`](./v2/landing.html), [`v2/privacy.html`](./v2/privacy.html), [`v2/terms.html`](./v2/terms.html)

## What works

**Career plan** (`#/plan`)
- Your plan drawn as a bridge: one arch per skill, solid when its milestone is done, shaded when your public work already shows a signal, and marked in yellow when it is next.
- Fourteen roles: frontend, backend, full stack, Java, .NET, data science, data engineering, machine learning, mobile (cross-platform, Android, iOS), DevOps / cloud, test automation and application security. Each maps to five or six skills with an official learning resource, a proof project and a completion check.
- Optional GitHub evidence: on request, the browser reads up to 50 of a user's own public, non-fork repositories from the GitHub REST API and matches primary languages and topics to the role's skills. The app states that labels are not proof of proficiency or authorship.
- Milestones ordered gaps first, with time estimates at your weekly pace, progress tracking and next-step notes. Download the plan as text or print it to PDF.
- Proof checks: on request, the browser reads the README, top-level files and language breakdown of up to five of those repositories (at most 15 API requests, cached by last push, stops at the rate limit) and shows, under each milestone, which signals of its "done when" check were found, with links to the matching file or README. These are automated hints, not a verdict.
- If GitHub is unreachable or rate-limited, saved evidence is labelled with its retrieval date; a confirmed 404 retires it.

**Portfolio & résumé** (`#/portfolio`)
- Choose repositories for a project portfolio and a project résumé; download or print either.
- Create a public portfolio link. The URL fragment holds only the selected repository addresses; the visitor page (`portfolio.html`) loads each repository's language share, licence and last push from GitHub, and keeps source links usable offline.

**Interview prep** (`#/interview`)
- Paste a job posting and résumé excerpts, or import a résumé from a PDF or Word (.docx) file. The file is read in the browser (PDF via a vendored copy of pdf.js in `v2/vendor/pdfjs`, Apache-2.0) and never uploaded.
- Each requirement is matched to résumé passages with the shared words highlighted; attach evidence, mark gaps with a next step, and rehearse with template questions and follow-ups.
- Download the prep packet as text or print it to PDF. The draft is saved in this browser until you choose Start blank or Reload sample.

**Everywhere**
- Each view and interview tab has its own URL (`#/plan`, `#/portfolio`, `#/interview`, `#/interview/job`, `#/interview/packet`), so links, reload and back/forward work.
- Sidebar navigation on wide screens, a tab bar on phones, and light and dark themes (system setting by default, or a System / Light / Dark toggle), WCAG AA colour contrast checked by a script, keyboard and screen-reader support, 44px targets, reduced motion and print styles.
- Plan, progress, interview draft and theme choice live in `localStorage`. Clear saved career data removes the plan, Start blank erases the interview draft, and clearing the browser's site data removes everything. See [`v2/privacy.html`](./v2/privacy.html) for exactly what is stored and sent.

### Limits

- Evidence is only what GitHub reports publicly: primary language and topics. It cannot see private repositories, commit history or what you personally wrote.
- Unauthenticated GitHub API requests are limited to 60 an hour per IP address.
- Matching in Interview prep is keyword based; it does not understand synonyms.

## Run it locally

Any static file server works. From the repository root:

```sh
python -m http.server 8000 --directory v2
```

Then open <http://localhost:8000/> for the workspace or <http://localhost:8000/landing.html> for the introduction. No build step, no dependencies and no environment variables are needed.

## Tests

The tests use Node.js 18 or newer. Browser suites drive an installed Google Chrome through `playwright-core`; set `CHROME_PATH` to use another Chrome or Chromium binary.

```sh
cd v2/tests
npm ci
npm test                 # every suite: browser scenarios, unit tests and the contrast check
npm run test:contrast    # only the WCAG contrast check (no browser needed)
node --test career-data.unit.cjs   # only the skill catalogue unit tests (no browser needed)
```

GitHub Actions (`.github/workflows/ci.yml`) runs every suite in Chrome and builds the V1 app on each pull request and push to `main`. The V1 functions have their own unit tests: `cd functions && npm ci && npm test`.

| File | Covers |
| --- | --- |
| `skillbridge.cjs` | Career plan, GitHub evidence and caching, exports, interview workbench, theme toggle, narrow layouts |
| `skillbridge-portfolio-share.cjs` | Public portfolio links and the visitor page |
| `skillbridge-routing.cjs` | Per-view URLs and back/forward |
| `skillbridge-interview-storage.cjs` | Saving and erasing interview drafts, and warnings when the browser can't save |
| `skillbridge-resume-import.cjs`, `resume-import.unit.cjs` | Reading PDF and Word résumés in the browser |
| `interview-bank.unit.cjs` | Interview question bank, question choice, practice sessions and answer checks |
| `posting-match.unit.cjs` | Skills, other tools, closest role and basic facts read from a job posting |
| `skillbridge-proof-checks.cjs`, `proof-checks.unit.cjs` | Checking proof criteria against public repositories |
| `career-data.unit.cjs` | Role and skill catalogue consistency |
| `contrast.cjs` | Colour token contrast in light and dark themes |
| `pages.unit.cjs` | Links and shared head of the about, privacy and terms pages |

## Repository layout

```
v2/            the SkillBridge app (HTML, CSS, vanilla JS) and its tests
               shell.js routes, store.js saved data, bridge.js the plan drawing,
               one script and stylesheet per view, style.css the design tokens
src/, public/  V1 React app (legacy, see below)
functions/     V1 Firebase Functions (legacy)
mcp-servers/   V1 Model Context Protocol tools (legacy, not used by either app)
UI/            unused design export
```

## V1 status

The root of this repository still holds V1, a Create React App dashboard built in mid-2025 with Firebase Functions and Firestore. It is legacy and not where development happens:

- Its GitHub sign-in and Firestore profile storage are real. Sign-in returns you to the site you started from (any origin in `ALLOWED_ORIGINS`).
- The GitHub, skill-gap and roadmap analysis is computed from your public repositories and recent public activity against a fixed skill map for seven roles, and the résumé score uses a published rubric on pasted or `.txt` text (`functions/lib/analysis.js`).
- Profile setup and settings save through `/profilesMe`. A profile you make public is readable without sign-in at `/u/<github-login>`, showing only the fields listed in `functions/lib/public-profile.js`.
- Its API now issues signed, expiring session tokens (`functions/lib/session.js`), which need a `SESSION_SECRET` in `functions/.env` (see `functions/.env.example`). Hosted functions only change after a manual `firebase deploy --only functions`.
- It is deployed by Vercel from this repository's `main` branch ([skillbridgev1.vercel.app](https://skillbridgev1.vercel.app)); the Vercel build runs `npm run build` at the root. Its API address comes from `REACT_APP_API_URL` (see `.env.example`).
- To run it: `npm ci && npm start` at the root, then open <http://localhost:3000>. Sign-in needs the Firebase backend; see `firebase-setup.md`.

New work goes into `v2/`.
