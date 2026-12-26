# SmartBachat Vani

> **Smart bill, budget & leak tracker with Indic voice** — Built for the **Sarvam Year-End Hackathon** (**Save More Money** track).

SmartBachat Vani evolves the existing Ruptrix personal finance foundation (**Next.js 15 App Router**, **React 19**, **Prisma + PostgreSQL**, **Clerk Auth**, and **Arcjet**) into an Indic-first savings companion.

---

## Status (Day 2 — Sarvam AI Integrated)

### Currently Live
- **Sarvam Document AI (Bill & Receipt Scanner)**: Replaces legacy Gemini in `actions/transaction.js` (`scanReceipt`) using `/doc-ai/v1/job/extract` with automatic fallback to `/doc-ai/v1/job/parse` + `sarvam-105b` JSON normalization. Accepts images and PDFs.
- **Sarvam Speech-to-Text (`saaras:v4`)**: Indic voice expense logging on `/transaction/create` (`voice-expense-input.jsx` → `parseVoiceTransaction`) with auto-detect and Indian language selection (`codemix` mode), parsed into structured transactions via `sarvam-105b`.
- **Sarvam Chat (`sarvam-105b`)**: Spending-leak & savings coach on `/dashboard` (`sarvam-insights-card.jsx` → `getSavingsInsights`) analyzing your current month's real transactions and budget in English or Indian languages.
- **Sarvam Text-to-Speech (`bulbul:v3`)**: Spoken audio playback for your dashboard insights in English and Indic languages (`speakInsights`, speaker `shubh`).
- **Multi-Account Management**: Create and manage `CURRENT` and `SAVINGS` accounts with a default account and live balance tracking.
- **Income & Expense Tracking**: Full CRUD for transactions across **6 income categories** and **15 expense categories**, with optional recurring schedules (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`).
- **Monthly Budget Planning**: Set a monthly budget on your default account with a color-coded progress bar (`green` → `yellow` at 75% → `red` at 90%+).
- **Analytics & Transaction Table**: Dashboard expense pie chart, account income vs. expense bar chart (`7D`, `1M`, `3M`, `6M`, `All Time`), search/filter/sort/paginate, and bulk delete with atomic balance updates.
- **Auth & Rate Limiting**: Clerk Core 3 middleware protects `/dashboard`, `/account`, and `/transaction`; Arcjet token-bucket rate limiting guards account and transaction creation.

---

## Tech Stack

| Layer | Technology | Status |
| --- | --- | --- |
| **Framework** | Next.js `15.3.3` (App Router, Turbopack, Server Actions) | Live |
| **UI** | React `19`, Tailwind CSS `v4`, Radix UI / Vaul, Lucide React, Sonner | Live |
| **3D Visuals** | `@splinetool/react-spline` | Live |
| **Charts** | Recharts `2.15` | Live |
| **Forms & Validation** | React Hook Form resolvers + Zod `3.25` | Live |
| **Authentication** | Clerk (`@clerk/nextjs` `6.22`) | Live |
| **Database & ORM** | PostgreSQL + Prisma `6.9` (client generated to `lib/generated/prisma`) | Live |
| **Rate Limiting** | Arcjet (`@arcjet/next`) | Live |
| **AI / OCR (Legacy)** | Google Generative AI (`@google/generative-ai`) | Live |
| **Sarvam AI** | `lib/sarvam.js` config helper & Document AI skeleton | Starter only |

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your values (never commit `.env`):

```bash
cp .env.example .env
```

### 3. Set up the database

```bash
npx prisma generate
npx prisma migrate dev
```

### 4. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Scripts

- `npm run dev` — Start development server with Turbopack
- `npm run build` — Create production build
- `npm run start` — Start production server
- `npm run lint` — Run ESLint

---

## Full Documentation

For the inherited architecture diagram, Prisma schema breakdown, Server Actions reference, and open technical debt items, see [PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md).
