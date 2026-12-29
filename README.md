# SmartBachat Vani

> **Smart bill, budget, bill-splitting & spending-leak tracker with Indic voice**  
> Built for the **Sarvam Year-End Hackathon** (**Save More Money** track).  
> **Live Demo:** [https://smartbachatvani.vercel.app](https://smartbachatvani.vercel.app) · **GitHub:** [shubham20151/SmartBachat-Vani](https://github.com/shubham20151/SmartBachat-Vani)

SmartBachat Vani is an Indic-first personal finance and shared-expense companion built with **Next.js 15**, **React 19**, **Prisma + PostgreSQL**, **Clerk**, **Arcjet**, and **all 6 Sarvam AI models**. It combines natural Indian-language voice & receipt workflows with a **strictly deterministic integer-paise math core** so AI handles language, OCR, and coaching while exact code handles every rupee.

---

## Why SmartBachat Vani?

1. **Zero-friction Indic input:** Scan any receipt PDF/image or speak naturally in Hindi, Hinglish, or 10+ Indian languages (*"Aaj lunch pe 320 rupaye kharch kiye Swiggy se"*) to auto-fill transactions.
2. **Deterministic Bill Splitting (No LLM Math):** Split bills from scanned receipts or manual entries in **Equal**, **Custom % (basis points)**, or **Exact Paise** modes. Every rupee is stored as integer paise (`₹1 = 100 paise`).
3. **Voice Deal Researcher:** Speak what you want to buy (*"mere ko 1 burger lena hai"*) — SmartBachat Vani researches live online offers, compares Indian platforms, and calculates exact split savings.
4. **Proactive Leak & Subscription Alerts:** Automatically flags upcoming 7-day renewals, recurring price hikes (e.g., `₹499 → ₹649`), and duplicate charges within 3 days.
5. **Multilingual Spoken Coach:** Ask questions in text or Indic voice scoped to **All | Personal | Splits | Leaks**, translate replies on demand, and listen via neural Indian TTS.

---

## All 6 Sarvam AI Models Integrated

| # | Sarvam Model / API | Endpoint | Role in SmartBachat Vani |
| --- | --- | --- | --- |
| 1 | **Sarvam Document AI** | `POST /doc-ai/v1/job/extract` & `/parse` (+ async job polling) | Extracts total, date, merchant, category & line items from receipt images and PDFs up to `10 MB` |
| 2 | **Saaras v4 (`saaras:v4`)** | `POST /speech-to-text` (`mode: codemix`) | Transcribes Hinglish & Indic voice notes for expense logging, AI Coach Q&A, and Deal Finder |
| 3 | **Sarvam-105B (`sarvam-105b-conversations`)** | `POST /v2/chat/completions` | Parses spoken/scanned text to JSON, powers scoped savings Q&A, and summarizes live web deals |
| 4 | **Sarvam Prism (`sarvam-prism`)** | `POST /v2/systemone` (Decisions API) | Single-pass System-1 risk scoring (`Overspend Risk %`, `Primary Focus Area`, `Savings Health`) |
| 5 | **Mayura v1 (`mayura:v1`)** | `POST /translate` (auto-chunked `< 950` chars) | Translates insights, coach replies, and deal advice across 11 Indian languages |
| 6 | **Bulbul v3 (`bulbul:v3`)** | `POST /text-to-speech` (`speaker: shubh`) | Speaks monthly summaries, coach replies, and deal advice aloud in natural Indian speech |

---

## Key Features

- **5-Tab Clean Dashboard (`/dashboard`):**
  - **Overview:** Monthly budget progress bar (`green → amber → red`), Essential vs. Non-Essential spend breakdown, category pie chart, and searchable/filterable transaction table.
  - **AI Coach:** Scoped Sarvam-105B + Sarvam Prism analysis (**All | Personal | Splits | Leaks**), quick prompts, text + Saaras v4 voice Q&A, Mayura translation, and Bulbul voice playback.
  - **Deal Finder:** Voice/text deal researcher (*"mere ko 1 burger lena hai"*) combining Saaras v4, live web deal search, curated Indian platform playbooks, and exact split-savings math.
  - **Splits:** Pending vs. Settled summary cards (`Owed to You`, `You Owe`, `Net Pending Balance`, `Total Settled`), **Who Owes Whom** list, one-click **Mark as Paid**, and shared bill history.
  - **Leaks:** Deterministic **Price-Hike Flags**, **Upcoming Renewals (Next 7 Days)**, and **Possible Duplicate Charges (3-day window)**.
- **Receipt-to-Split Flow (`/transaction/create`):**
  - Scan a bill with Document AI or log via Saaras v4 voice, then toggle **Split this bill** (`Equal`, `Custom %`, `Exact Paise`) and optionally track shared subscriptions with previous cycle price & renewal date.
- **Security & Validation:**
  - **Clerk** middleware protects `/dashboard`, `/account`, and `/transaction`.
  - **Arcjet** token-bucket rate limiting guards mutations (`createTransaction`, `createSharedExpense`, `markSettlementPaid`, `deleteSharedExpense`, `getSmartSavingsAdvice`, `transcribeDealQuery`).
  - **Zod** schemas validate all inputs; `lib/split-math.js` recomputes all shares and settlements server-side inside `db.$transaction(...)`.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js `15.5.31` (App Router, Turbopack, Server Actions) |
| **Frontend** | React `19`, Tailwind CSS `v4`, Radix UI, Recharts, `@splinetool/react-spline` (lazy-loaded) |
| **AI Suite** | Sarvam Document AI, Saaras v4, Sarvam-105B, Sarvam Prism, Mayura v1, Bulbul v3 |
| **Database & ORM** | PostgreSQL + Prisma `6.9` (`User`, `Account`, `Transaction`, `Budget`, `SharedExpense`, `SplitParticipant`, `Settlement`) |
| **Auth & Security** | Clerk (`@clerk/nextjs`), Arcjet (`@arcjet/next`), Zod (`zod`) |

---

## How to Run Locally

### Prerequisites
- **Node.js** `20+`
- **PostgreSQL** database (e.g., Supabase, Neon, or local Postgres)
- API keys for **Clerk**, **Sarvam AI**, and **Arcjet**

### 1. Clone the repository

```bash
git clone https://github.com/shubham20151/SmartBachat-Vani.git
cd SmartBachat-Vani
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and fill in your credentials (never commit `.env`):

```bash
cp .env.example .env
```

Required variables in `.env`:
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` & `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in`
- `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up`
- `DATABASE_URL` & `DIRECT_URL`
- `ARCJET_KEY`
- `SARVAM_API_KEY`

### 4. Set up the database

```bash
npx prisma generate
npx prisma db push
```

*(Optional)* Seed realistic demo transactions, splits, and leak flags for an existing signed-in user by editing `TARGET_EMAIL` in `prisma/seed-demo-user.mjs` and running:

```bash
node prisma/seed-demo-user.mjs
```

### 5. Run the app

**Development mode:**
```bash
npm run dev
```

**Production mode (fastest load times):**
```bash
npm run build
npm run start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Project Structure

```text
├── actions/
│   ├── budget.js              # Monthly budget fetch & upsert
│   ├── dashboard.js           # Dashboard transactions (250 latest)
│   ├── sarvam.js              # Saaras STT, Sarvam-105B Q&A, Prism, Mayura, Bulbul TTS
│   ├── savings-advisor.js     # Voice deal researcher + live web search
│   ├── splits.js              # SharedExpense, Settlement & leak Server Actions
│   └── transaction.js         # Transaction CRUD + Sarvam Document AI receipt scan
├── app/
│   ├── (main)/dashboard/      # 5-tab dashboard, AI Coach, Deal Finder, Splits & Leaks
│   ├── (main)/transaction/    # Create/edit transaction + Receipt-to-Split UI
│   ├── lib/schema.js          # Zod validation schemas
│   └── page.jsx               # Public landing page
├── components/                # Shared UI, Header, lazy-loaded 3D Spline mascot
├── data/categories.js         # 6 income & 15 essential/non-essential expense categories
├── lib/
│   ├── arcjet.js              # Arcjet token-bucket rate limiter
│   ├── checkUser.js           # React-cached Clerk-to-Postgres user sync
│   ├── sarvam.js              # Sarvam REST API client (all 6 models)
│   ├── savings-advisor.js     # Deterministic split-savings & Indian platform playbooks
│   └── split-math.js          # Pure integer-paise split, settlement & leak math
└── prisma/schema.prisma       # PostgreSQL schema
```

---

## Verification

- `npm run lint` — Zero ESLint warnings or errors
- `npm run build` — Production Next.js build verified
- Deterministic unit assertions (`lib/split-math.js`, `lib/savings-advisor.js`) — Verified
- Automated Playwright headless browser suite — Public routes, mobile responsiveness, Clerk auth redirects, and 404 handling verified
