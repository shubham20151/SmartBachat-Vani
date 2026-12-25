# Ruptrix — Complete Project Analysis & Documentation

> **Ruptrix** (`v0.1.0`) is a full-stack, AI-powered personal finance and savings web application built with **Next.js 15 (App Router)**, **React 19**, **Prisma + PostgreSQL**, **Clerk Auth**, **Google Gemini AI**, and **Arcjet**.

---

## 1. What This Project Does & Why It Is Used

Ruptrix helps individuals track, organize, and understand their personal finances in one unified dashboard. Instead of manually juggling spreadsheets or bank statements, users can:

- **Manage multiple accounts** (`CURRENT` and `SAVINGS`) with a designated default account and live balance tracking.
- **Record income & expense transactions** with full CRUD support, categorization (6 income categories + 15 expense categories), and optional recurring schedules (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`).
- **Scan paper receipts with AI** using Google Gemini Vision to automatically extract amount, date, merchant/description, and suggested category directly into the transaction form.
- **Plan and monitor monthly budgets** against actual expenses on the default account with a color-coded progress bar (`green` → `yellow` at 75% → `red` at 90%+).
- **Visualize financial trends** through interactive Recharts dashboards:
  - Monthly expense breakdown **Pie Chart** (dashboard)
  - Income vs. Expense **Bar Chart** with date-range filtering (`7D`, `1M`, `3M`, `6M`, `All Time`) per account
- **Search, filter, sort, paginate, and bulk-delete** transactions per account while keeping account balances atomically consistent inside Prisma database transactions.
- **Protect write endpoints** with per-user **Arcjet token-bucket rate limiting** and **Clerk** authentication middleware.

---

## 2. Tech Stack

| Layer | Technology | Version / Notes |
| --- | --- | --- |
| **Framework** | Next.js (App Router + Turbopack) | `15.3.3` |
| **UI Library** | React & React DOM | `19.0.0` |
| **Styling** | Tailwind CSS + `tw-animate-css` | `v4` (`@tailwindcss/postcss`) |
| **Component Primitives** | Radix UI (shadcn/ui style) & Vaul (Drawer) | Dialog, Select, Popover, Switch, Tooltip, Progress, Checkbox, Dropdown Menu, Slot |
| **Icons & Feedback** | Lucide React, Sonner (toasts), `react-spinners` | `lucide-react ^0.515.0`, `sonner ^2.0.5`, `react-spinners ^0.17.0` |
| **3D Hero Visual** | Spline (`@splinetool/react-spline`) | `^4.0.0` (interactive 3D scene on landing page) |
| **Charts** | Recharts | `^2.15.3` (`PieChart`, `BarChart`) |
| **Forms & Validation** | React Hook Form resolvers + Zod | `@hookform/resolvers ^5.1.1`, `zod ^3.25.64` |
| **Dates** | `date-fns` & `react-day-picker` | `date-fns ^4.1.0`, `react-day-picker ^9.7.0` |
| **Authentication** | Clerk (`@clerk/nextjs`) | `^6.22.0` (middleware + Server Component `auth()` / `currentUser()`) |
| **Database & ORM** | PostgreSQL + Prisma | `prisma` / `@prisma/client ^6.9.0` (client generated to `lib/generated/prisma`) |
| **AI / Receipt OCR** | Google Generative AI (`@google/generative-ai`) | `^0.24.1` (receipt parsing from uploaded images) |
| **Rate Limiting / Security** | Arcjet (`@arcjet/next`, `arcjet`) | `^1.0.0-beta.8` (Token Bucket, 10 req / hour per Clerk `userId`) |
| **Background Jobs (Stubbed)** | Inngest | Route exists at `app/api/inngest/route.js` *(see Known Issues)* |
| **Linting** | ESLint + `eslint-config-next` | `eslint ^9`, `eslint-config-next 15.3.3` |

---

## 3. Architecture & Request Flow

```text
Browser / Client Components
        │
        ▼
Next.js Middleware (middleware.js) ──► Clerk Auth guard on /dashboard, /account, /transaction
        │
        ├──► App Router Server Components (page.jsx)
        │         └── Fetch data directly via Server Actions
        │
        └──► Server Actions (actions/*.js)
                  ├── Clerk auth() verification
                  ├── Arcjet token-bucket rate limit (createAccount, createTransaction)
                  ├── Google Gemini AI (scanReceipt)
                  └── Prisma Client (lib/prisma.js) ──► PostgreSQL (DATABASE_URL / DIRECT_URL)
```

### How User Sync Works
- [`components/header.jsx`](file:///c:/project/ruptrix/ruptrix/components/header.jsx) calls [`checkUser()`](file:///c:/project/ruptrix/ruptrix/lib/checkUser.js) on every request.
- `checkUser()` fetches the signed-in Clerk user (`currentUser()`), checks if a matching `User` row exists by `clerkUserId`, and creates one in PostgreSQL automatically if missing.

---

## 4. Core Features in Detail

### 4.1 Landing Page (`/`)
- Interactive **3D Spline** hero scene (`components/home.jsx`).
- Feature highlights grid (`data/landing.js`): Advanced Analytics, Smart Receipt Scanner, Budget Planning, Multi-Account Support, Multi-Currency, Automated Insights.
- 3-step "How It Works" section and CTA linking to `/dashboard`.

### 4.2 Authentication (`/sign-in`, `/sign-up`)
- Powered by Clerk with catch-all auth routes under `app/sign-in/(auth)/`.
- [`middleware.js`](file:///c:/project/ruptrix/ruptrix/middleware.js) protects:
  - `/dashboard(.*)`
  - `/account(.*)`
  - `/transaction(.*)`
- Unauthenticated requests to protected routes are redirected to sign-in.

### 4.3 Dashboard (`/dashboard`)
Implemented in [`app/(main)/dashboard/page.jsx`](file:///c:/project/ruptrix/ruptrix/app/(main)/dashboard/page.jsx):
- **Monthly Budget Progress** (`budget-progress.jsx`):
  - Shows current month's total `EXPENSE` transactions for the default account against the user's monthly `Budget`.
  - Inline edit mode to create/update the budget via `updateBudget()`.
  - Dynamic progress bar coloring: green (`<75%`), yellow (`≥75%`), red (`≥90%`).
- **Recent Transactions & Monthly Expense Breakdown** (`transaction-overview.jsx`):
  - Account switcher dropdown (defaults to the default account).
  - Lists the 5 most recent transactions with directional arrows and color-coded amounts.
  - Recharts `PieChart` showing current-month spending grouped by category.
- **Accounts Grid** (`account-card.jsx` + `create-account-drawer.jsx`):
  - "Add New Account" card opens a Vaul drawer with a Zod-validated form (`name`, `type`, `balance`, `isDefault`).
  - First account created is automatically forced to `isDefault: true`.
  - Toggle switch on each account card to change the default account (prevents turning off the only default account).

### 4.4 Account Details (`/account/[id]`)
Implemented in [`app/(main)/account/[id]/page.jsx`](file:///c:/project/ruptrix/ruptrix/app/(main)/account/[id]/page.jsx):
- **Account Summary Header**: Name, type (`Current` / `Savings`), current balance, and total transaction count.
- **Account Chart** (`account-chart.jsx`):
  - Recharts `BarChart` comparing Income vs. Expense grouped by date.
  - Range selector: `7D` (Last 7 Days), `1M` (Last Month), `3M` (Last 3 Months), `6M` (Last 6 Months), `ALL` (All Time).
  - Summary KPIs: Total Income, Total Expenses, and Net difference.
- **Transaction Table** (`transaction-table.jsx`):
  - Search by description.
  - Filter by type (`INCOME` / `EXPENSE`) and recurring status (`Recurring Only` / `Non-recurring Only`).
  - Sortable columns: `Date`, `Category`, `Amount`.
  - Pagination (10 items per page).
  - Color-coded category badges (`data/categories.js`).
  - Recurring badges with tooltip showing `nextRecurringDate`.
  - Row actions menu (`Edit` → `/transaction/create?edit=<id>`, `Delete`).
  - Multi-select checkboxes with **Bulk Delete** that atomically deletes transactions and reverses their balance impact inside `db.$transaction(...)`.

### 4.5 Create / Edit Transaction (`/transaction/create`)
Implemented in [`app/(main)/transaction/create/page.jsx`](file:///c:/project/ruptrix/ruptrix/app/(main)/transaction/create/page.jsx):
- Dual-mode form (`transaction-form.jsx`) supporting both creation and editing (via `?edit=<transactionId>`).
- **AI Receipt Scanner** (`recipt-scanner.jsx`, shown in create mode):
  - Accepts image files up to **5 MB** (`accept="image/*"`, `capture="environment"` for mobile cameras).
  - Sends the image to the `scanReceipt()` Server Action, which base64-encodes it and prompts Google Gemini to return structured JSON (`amount`, `date`, `description`, `merchantName`, `category`).
  - Automatically populates the form fields on completion.
- **Fields**: Type (`EXPENSE` / `INCOME`), Amount, Account (with inline Create Account drawer), Category (filtered by type), Date picker (`react-day-picker`, future dates disabled), Description, Recurring toggle + interval (`DAILY` / `WEEKLY` / `MONTHLY` / `YEARLY`).
- **Atomic Balance Updates**:
  - Creating a transaction adjusts the account balance inside `db.$transaction(...)`.
  - Updating a transaction calculates `netBalanceChange = newBalanceChange - oldBalanceChange` and increments the account balance atomically.
  - Automatically computes `nextRecurringDate` when `isRecurring` is enabled.

### 4.6 Rate Limiting (`lib/arcjet.js`)
- Uses Arcjet's `tokenBucket` rule in `LIVE` mode, keyed by Clerk `userId`.
- Configuration: `capacity: 10`, `refillRate: 10`, `interval: 3600` (10 requests per hour).
- Enforced on:
  - `createAccount()` in [`actions/dashboard.js`](file:///c:/project/ruptrix/ruptrix/actions/dashboard.js)
  - `createTransaction()` in [`actions/transaction.js`](file:///c:/project/ruptrix/ruptrix/actions/transaction.js)

---

## 5. Database Schema (Prisma + PostgreSQL)

Defined in [`prisma/schema.prisma`](file:///c:/project/ruptrix/ruptrix/prisma/schema.prisma). Generated client lives in `lib/generated/prisma`.

### Models

- **`User`** (`users`):
  - `id` (UUID, PK), `clerkUserId` (unique), `email` (unique), `name?`, `imageUrl?`
  - Relations: `accounts[]`, `transactions[]`, `budgets[]`
- **`Account`** (`accounts`):
  - `id` (UUID, PK), `name`, `type` (`CURRENT` | `SAVINGS`), `balance` (`Decimal`, default `0`), `isDefault` (`Boolean`)
  - Foreign key: `userId` → `User.id` (cascade delete)
  - Index: `@@index([userId])`
- **`Transaction`** (`transactions`):
  - `id` (UUID, PK), `type` (`INCOME` | `EXPENSE`), `amount` (`Decimal`), `description?`, `date` (`DateTime`), `category` (`String`), `receiptUrl?`
  - Recurring fields: `isRecurring` (`Boolean`), `recurringInterval?` (`DAILY` | `WEEKLY` | `MONTHLY` | `YEARLY`), `nextRecurringDate?`, `lastProcessed?`
  - `status` (`PENDING` | `COMPLETED` | `FAILED`, default `COMPLETED`)
  - Foreign keys: `userId` → `User.id`, `accountId` → `Account.id` (cascade delete)
  - Indexes: `@@index([userId])`, `@@index([accountId])`
- **`Budget`** (`budgets`):
  - `id` (UUID, PK), `amount` (`Decimal`), `lastAlertSent?` (`DateTime`)
  - Foreign key: `userId` (unique) → `User.id` (cascade delete)
  - Index: `@@index([userId])`

### Enums
- `TransactionType`: `INCOME`, `EXPENSE`
- `AccountType`: `CURRENT`, `SAVINGS`
- `TransactionStatus`: `PENDING`, `COMPLETED`, `FAILED`
- `RecurringInterval`: `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`

---

## 6. Transaction Categories (`data/categories.js`)

- **Income (6)**: `Salary`, `Freelance`, `Investments`, `Business`, `Rental`, `Other Income`
- **Expense (15)**: `Housing`, `Transportation`, `Groceries`, `Utilities`, `Entertainment`, `Food`, `Shopping`, `Healthcare`, `Education`, `Personal Care`, `Travel`, `Insurance`, `Gifts & Donations`, `Bills & Fees`, `Other Expenses`

Each category defines an `id`, `name`, `type`, hex `color`, Lucide `icon` name, and optional `subcategories`.

---

## 7. Server Actions Reference

| File | Exported Action | Purpose |
| --- | --- | --- |
| `actions/account.js` | `getAccountWithTransactions(accountId)` | Fetches an account with its transactions ordered newest-first |
| `actions/account.js` | `bulkDeleteTransactions(transactionIds)` | Deletes transactions & restores account balances atomically |
| `actions/account.js` | `updateDefaultAccount(accountId)` | Unsets previous default account and sets the new one |
| `actions/budget.js` | `getCurrentBudget(accountId)` | Returns user budget + current month's expense sum for `accountId` |
| `actions/budget.js` | `updateBudget(amount)` | Upserts the user's monthly budget amount |
| `actions/dashboard.js` | `getUserAccounts()` | Lists all user accounts with transaction counts |
| `actions/dashboard.js` | `createAccount(data)` | Arcjet-protected account creation (auto-defaults first account) |
| `actions/dashboard.js` | `getDashboardData()` | Returns all user transactions ordered by date desc |
| `actions/transaction.js` | `createTransaction(data)` | Arcjet-protected transaction creation + atomic balance update |
| `actions/transaction.js` | `getTransaction(id)` | Fetches a single transaction for editing |
| `actions/transaction.js` | `updateTransaction(id, data)` | Updates transaction + atomically applies net balance diff |
| `actions/transaction.js` | `getUserTransactions(query)` | Lists user transactions with optional Prisma filter |
| `actions/transaction.js` | `scanReceipt(file)` | Extracts transaction data from receipt images via Gemini AI |

---

## 8. Project Structure

```text
ruptrix/
├── actions/
│   ├── account.js                # Account & bulk transaction server actions
│   ├── budget.js                 # Budget fetch & upsert server actions
│   ├── dashboard.js              # Accounts & dashboard data server actions
│   ├── transaction.js            # Transaction CRUD & Gemini receipt scanner
│   └── lib/schema.js             # Zod schemas (duplicate of app/lib/schema.js)
├── app/
│   ├── (main)/
│   │   ├── layout.js             # Authenticated app shell layout
│   │   ├── account/
│   │   │   ├── [id]/page.jsx     # Account detail page
│   │   │   └── _components/      # account-chart.jsx, transaction-table.jsx
│   │   ├── dashboard/
│   │   │   ├── layout.js
│   │   │   ├── page.jsx          # Main dashboard page
│   │   │   └── _components/      # account-card.jsx, budget-progress.jsx, transaction-overview.jsx
│   │   └── transaction/
│   │       ├── create/page.jsx   # Create / edit transaction page
│   │       └── _components/      # recipt-scanner.jsx, transaction-form.jsx
│   ├── api/
│   │   ├── inngest/route.js      # Inngest webhook handler (files missing)
│   │   └── seed/route.js         # Seed endpoint (action missing)
│   ├── lib/schema.js             # Zod schemas (duplicate of actions/lib/schema.js)
│   ├── sign-in/(auth)/           # Clerk sign-in & sign-up catch-all routes
│   ├── globals.css               # Tailwind v4 theme tokens & gradient utilities
│   ├── layout.js                 # Root layout with ClerkProvider & Header
│   ├── not-found.jsx             # 404 page
│   └── page.jsx                  # Public landing page
├── components/
│   ├── ui/                       # Radix/shadcn UI primitives
│   ├── create-account-drawer.jsx # Reusable account creation drawer
│   ├── header.jsx                # Fixed navbar + Clerk user sync
│   └── home.jsx                  # Hero section with 3D Spline scene
├── data/
│   ├── categories.js             # Income/expense categories & color map
│   └── landing.js                # Landing page stats, features, steps, testimonials
├── hooks/
│   └── use-fetch.jsx             # Client hook wrapping Server Actions with loading/error/toast
├── lib/
│   ├── generated/prisma/         # Generated Prisma Client output
│   ├── arcjet.js                 # Arcjet token-bucket limiter config
│   ├── checkUser.js              # Clerk → PostgreSQL user sync helper
│   ├── prisma.js                 # Singleton PrismaClient instance
│   └── utils.js                  # Tailwind class merging helper (`cn`)
├── prisma/
│   ├── schema.prisma             # Database models & enums
│   └── migrations/               # Initial migration (`20250613074804_craete_models`)
├── public/                       # Static assets & logo (`ruptrix.png`)
├── middleware.js                 # Clerk route protection
├── next.config.mjs               # Next.js config
└── package.json                  # Dependencies & scripts
```

---

## 9. Environment Variables

Configure the following keys in `.env` (never commit real values):

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk client-side publishable key |
| `CLERK_SECRET_KEY` | Clerk server-side secret key |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Custom sign-in route path |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Custom sign-up route path |
| `DATABASE_URL` | PostgreSQL pooled connection string (runtime) |
| `DIRECT_URL` | PostgreSQL direct connection string (Prisma migrations) |
| `ARCJET_KEY` | Arcjet API key for rate limiting |
| `RESEND_API_KEY` | Resend API key (configured for planned email alerts/reports) |
| `GEMINI_API_KEY` | Google Gemini API key for AI receipt scanning |

---

## 10. Scripts & Local Development

```bash
# Install dependencies
npm install

# Generate Prisma client (if schema changes)
npx prisma generate

# Apply database migrations
npx prisma migrate dev

# Run dev server with Turbopack
npm run dev

# Production build & start
npm run build
npm run start

# Lint
npm run lint
```

---

## 11. Status of Known Issues & Remaining Technical Debt

### Fixed
- ✅ Fixed undefined `serializeTransaction(account)` → `serializeDecimal(account)` in `actions/account.js`.
- ✅ Updated `scanReceipt()` in `actions/transaction.js` from deprecated `gemini-1.5-flash` to `gemini-4-hydrogen` and added Clerk `auth()` verification.
- ✅ Mounted `<Toaster richColors />` in `app/layout.js` so `sonner` toast notifications render.
- ✅ Fixed `toast.error("Transactions deleted successfully")` → `toast.success(...)` in `transaction-table.jsx`.
- ✅ Fixed year-less date sorting in `account-chart.jsx` using a numeric `sortDate` timestamp.
- ✅ Awaited `params` in `app/(main)/account/[id]/page.jsx` and `searchParams` in `app/(main)/transaction/create/page.jsx` for Next.js 15 compatibility.
- ✅ Removed trailing double semicolon in `lib/prisma.js` and unused `SignUpButton` import in `components/header.jsx`.
- ✅ Fixed landing page typo in `app/page.jsx` and `"Welth"` → `"Ruptrix"` branding in `data/landing.js`.

### Remaining Open Items
1. **Missing Inngest & Seed modules:**
   - `app/api/inngest/route.js` imports `@/lib/inngest/client`, `@/lib/inngest/functions`, and `inngest/next`, none of which exist in the repo or `package.json`.
   - `app/api/seed/route.js` imports `@/actions/seed`, which is missing.
2. **Duplicate Zod schema files:** `actions/lib/schema.js` and `app/lib/schema.js` are identical duplicates.
3. **Minor naming/font polish:**
   - Filename `app/(main)/transaction/_components/recipt-scanner.jsx` is misspelled (`receipt`).
   - `app/layout.js` loads the `Inter` font while `app/globals.css` maps `--font-sans` to `--font-geist-sans`.
