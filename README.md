# Personal AI Agent (Phases 1–5 Complete)

Your end-to-end Personal AI Agent built with **Angular**, **Node.js + TypeScript**, **MySQL 8**, **Gemini API**, **Google Workspace**, and **Telegram Bot**.

---

## Features Implemented
- **Phase 1 — Core Agent + Telegram Bot:** Gemini function-calling brain, custom topic news, daily AI learning tips, owner-locked Telegram bot (`/start`, `/briefing`, `/watchlists`, `/deals`, `/help`, free chat).
- **Phase 2 — Trusted-Store Shopping Tracker:** Domain-allowlisted shopping search (`new` / `refurbished` / `any` + price limits), shopping watchlists, and duplicate-free deal alerts in MySQL.
- **Phase 3 — Google Workspace:** OAuth2 integration for **Gmail** (read unread + safe draft-only creation), **Google Calendar** (upcoming events), and **Google Drive** (search/recent files) with AES-256-GCM encrypted token storage.
- **Phase 4 — Daily Cron & Angular Dashboard:** `node-cron` daily morning briefing pushed to Telegram + Angular UI (`Dashboard`, `Watchlists & Stores`, `Connections`, `Settings & Logs`).
- **Phase 5 — Hardening:** Exponential-backoff retries, scheduled failure alerts to Telegram, and `TELEGRAM_MODE=polling | webhook` support.

---

## Quick Start

### 1. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env`:

```powershell
Copy-Item backend\.env.example backend\.env
```

Fill in:
- `GEMINI_API_KEY` (from [Google AI Studio](https://aistudio.google.com/apikey))
- `TELEGRAM_BOT_TOKEN` (from `@BotFather` on Telegram)
- `TOKEN_ENCRYPTION_KEY` (any random 32+ character secret)
- *(Optional for Gmail/Calendar/Drive)* `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from Google Cloud Console (redirect URI: `http://localhost:3000/api/auth/google/callback`)

### 2. Start MySQL & Apply Schema
```powershell
docker compose up -d
cd backend
npm run db:migrate
```

### 3. Run Backend & Angular Dashboard
Terminal 1 (`backend/`):
```powershell
cd backend
npm run dev
```

Terminal 2 (`frontend/`):
```powershell
cd frontend
npm start
```

Open `http://localhost:4200` for the Angular dashboard, and message `/start` to your Telegram bot to get your numeric User ID and set `ALLOWED_TELEGRAM_USER_ID` in `backend/.env`.
