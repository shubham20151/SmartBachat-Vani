# SmartBachat Vani

> **Smart bill, budget & leak tracker with Indic voice** — Built for the **Sarvam Year-End Hackathon** (**Save More Money** track).

SmartBachat Vani evolves the existing Ruptrix personal finance foundation (**Next.js 15 App Router**, **React 19**, **Prisma + PostgreSQL**, **Clerk Auth**, and **Arcjet**) into an Indic-first savings companion.

---

## Status (Day 1 — Started)

### Currently Live (Inherited from Ruptrix)
- **Multi-Account Management**: Create and manage `CURRENT` and `SAVINGS` accounts with a default account and live balance tracking.
- **Income & Expense Tracking**: Full CRUD for transactions across **6 income categories** and **15 expense categories**, with optional recurring schedules (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`).
- **Receipt Scanner (Legacy)**: Upload/capture receipt images (up to 5 MB) to extract amount, date, merchant/description, and category via Google Gemini Vision (`actions/transaction.js`).
- **Monthly Budget Planning**: Set a monthly budget on your default account with a color-coded progress bar (`green` → `yellow` at 75% → `red` at 90%+).
- **Analytics & Transaction Table**: Dashboard expense pie chart, account income vs. expense bar chart (`7D`, `1M`, `3M`, `6M`, `All Time`), search/filter/sort/paginate, and bulk delete with atomic balance updates.
- **Auth & Rate Limiting**: Clerk middleware protects `/dashboard`, `/account`, and `/transaction`; Arcjet token-bucket rate limiting guards account and transaction creation.

### Started Today (Sarvam Wiring Skeleton)
- **Sarvam Config & Document AI Client Skeleton** ([`lib/sarvam.js`](./lib/sarvam.js)): Provides `getSarvamConfig()`, `getSarvamHeaders()`, `isSarvamConfigured()`, and a starter `createSarvamDocumentJob()` helper using `SARVAM_API_KEY` (`api-subscription-key`). *Not yet connected to the UI or Server Actions.*

### Planned (Not Yet Implemented)
- **Sarvam Document AI (Doc Intelligence)**: Replace/supplement the legacy Gemini receipt scanner with Indic-friendly bill and statement parsing.
- **Sarvam Speech-to-Text (Saarika / STT)**: Voice-first expense logging in Indic languages.
- **Sarvam Text-to-Speech (Bulbul / TTS)**: Spoken budget check-ins and spending-leak alerts.
- **Sarvam LLM / Chat & Leak Detection**: Plain-language savings advice and recurring subscription/leak detection in English and Indic languages.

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
