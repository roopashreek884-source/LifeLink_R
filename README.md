# LifeLink — Blood Donation & Donor Management Platform

> **Every Drop Counts. Every Donor Matters.**

Full-stack blood donation and donor management web application built with **React 19, TypeScript, Vite, Tailwind CSS v4, Express, Drizzle ORM, PostgreSQL, and Firebase Authentication**.

## Quick Start in VS Code

### 1. Prerequisites
- **Node.js 20+** (with `npm`)
- **PostgreSQL 14+** running locally (or a hosted PostgreSQL instance)
- **VS Code** (open this folder directly; recommended extensions are configured in `.vscode/extensions.json`)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your local PostgreSQL credentials:

```env
APP_URL="http://localhost:3000"
SQL_HOST="localhost"
SQL_PORT="5432"
SQL_USER="lifelink_user"
SQL_PASSWORD="your_password"
SQL_DB_NAME="lifelink"
SQL_ADMIN_USER="lifelink_user"
SQL_ADMIN_PASSWORD="your_password"
ADMIN_EMAILS="you@example.com"
```

Create the empty database in PostgreSQL:
```sql
CREATE DATABASE lifelink;
```

### 4. Push Schema & Seed Reference Tables
```bash
npm run db:push
npm run db:seed
```
`db:seed` idempotently creates the 3 canonical roles (`donor`, `seeker`, `admin`) and 8 blood groups (`O-`, `O+`, `A-`, `A+`, `B-`, `B+`, `AB-`, `AB+`).

### 5. Run in Development
```bash
npm run dev
```
Open **http://localhost:3000**. Express serves both the REST API (`/api/*`) and the React/Vite app on port 3000.

### 6. Build & Type-Check
```bash
npm run lint
npm run build
```

### Optional Production Run
```bash
NODE_ENV=production npm start
```

## Available npm Scripts
| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Express API + Vite dev middleware on port 3000 |
| `npm run lint` / `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run build` | Build production React bundle into `dist/` |
| `npm run start` | Start Express server (`tsx server.ts`) |
| `npm run db:push` | Push Drizzle schema to PostgreSQL |
| `npm run db:seed` | Seed canonical `roles` and `blood_groups` |
| `npm run db:studio` | Open Drizzle Studio database inspector |

## Project Structure
```text
├── server.ts                         # Express entry point + API mounting + Vite middleware
├── firebase-applet-config.json       # Firebase web config for Google Sign-In
├── src/
│   ├── App.tsx                       # Router & role-protected routes
│   ├── index.css                     # Tailwind CSS v4 theme tokens
│   ├── db/
│   │   ├── schema.ts                 # 17 normalized PostgreSQL tables (Drizzle ORM)
│   │   ├── index.ts                  # Lazy pg.Pool connection manager
│   │   ├── drizzle.config.ts         # Drizzle Kit configuration
│   │   └── seed.ts                   # Idempotent roles & blood groups seed
│   ├── lib/
│   │   ├── firebase.ts               # Client Firebase Google Sign-In helper
│   │   └── firebase-admin.ts         # Server ID token verification
│   ├── middleware/
│   │   └── auth.ts                   # requireAuth & requireRole RBAC middleware
│   ├── shared/
│   │   └── bloodCompatibility.ts     # Validated ABO/Rh RBC compatibility matrix
│   ├── server/
│   │   ├── helpers.ts                # Audit logs, notifications, CSV escaping, error helpers
│   │   └── routes/                   # public, auth, donors, seekers, requests, camps, donations, inventory, communications, admin
│   ├── context/                      # AuthContext & ToastContext
│   ├── services/api.ts               # Axios client attaching fresh Bearer tokens
│   ├── components/                   # Reusable layout, dialogs, donor search, notifications
│   └── pages/                        # HomePage, LoginPage, OnboardingPage, Donor, Seeker, Admin
└── .vscode/                          # Workspace settings & recommended extensions
```

## Authentication & Demo Data Notes
- Authentication uses **Firebase Google Sign-In** with server-side ID token verification via `firebase-admin`. In Firebase Console, make sure `localhost` is listed under **Authentication → Settings → Authorized domains** for local VS Code testing.
- The first signed-in account (or any email listed in `ADMIN_EMAILS`) receives the **Administrator** role. Subsequent users pick **Donor** or **Blood Seeker** during onboarding.
- Real database records start empty; administrators can click **Load sample demo data** in **Admin → Analytics & Reports** to load clearly labeled demonstration data and clear it in one click later.

## Core API Route Groups
- `/api/health` — API health check
- `/api/public/*` — Stats, blood groups, camps, announcements, privacy-safe donor search, contact form
- `/api/auth/*` — Token sync, current user profile, role selection onboarding
- `/api/donors/*` — Donor profile/consent, compatible search, matching requests, donation history
- `/api/seekers/*` — Seeker profile management
- `/api/blood-requests/*` — Blood request lifecycle, status history, donor responses
- `/api/camps/*` — Donation camps and capacity-checked transactional registration
- `/api/donations/*` — Completed donation logging and admin verification
- `/api/inventory/*` — Transactional blood stock management with audit trails
- `/api/communications/*` — Notifications and role-scoped announcements
- `/api/admin/*` — Analytics, users, donor verification, inquiries, audit logs, CSV exports, sample-data controls
