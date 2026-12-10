# SubTrack CRM

A web app for small studios and learning centres. It handles passes (subscriptions), check-in at the front desk, teacher pay, messenger chats, tasks for administrators and marketing reports. The interface is in Russian, Kazakh and English. This is the capstone project.

| Part | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router, TanStack Query, React Hook Form + Zod |
| Backend | Node.js 24, Express 5, TypeScript, Zod |
| Database | PostgreSQL 17 (Docker), Prisma ORM 7 with migrations |
| Auth | JWT in an httpOnly cookie, bcrypt password hashes, three roles |
| Tests | Vitest, Supertest |

## Core features

1. **Login with three roles.** Owner, administrator and teacher each get their own menu. The server checks the role on every request.
2. **Clients and passes.**
   - Client list with search and status filters.
   - Client profile with pass and visit history.
   - The owner creates pass types in the Pass Builder: number of sessions or unlimited, validity, start rule, freezes and allowed classes.
   - Administrators sell passes and freeze them.
3. **Check-in.**
   - Find the client, choose today's class and confirm.
   - One session is deducted inside a database transaction.
   - Checks: frozen or expired passes, full classes, duplicate visits and daily limits.
   - Trial visits are supported, and a check-in can be undone.
4. **Payroll.**
   - Teacher pay is calculated from attendance: per student (with an optional minimum) or a fixed amount per class.
   - The owner confirms a finished month, which saves the totals.
   - Teachers see their own pay.
5. **Inbox (CRM chats).**
   - Chats from Telegram, WhatsApp and Instagram in one list, with unread counters, lead status and the person handling each chat.
   - Telegram works for real through a bot (see below). WhatsApp Business and Instagram are **ready to connect**: the code for the Meta Graph API and the webhook is done, but it needs a Meta business account ([docs/MESSENGERS.md](docs/MESSENGERS.md)). Until then replies are saved and marked "channel not connected", and a **Demo message** button adds a test incoming message.
   - A chat is linked to a client automatically when the phone number matches; otherwise the admin creates a client from the chat (the source is set to the messenger) or links an existing one.
   - Reply templates: pass reminder filled from the client's pass, price list from the pass types on sale, trial invite.
6. **Tasks for administrators.**
   - The owner gives tasks with a due date and an optional target (e.g. 50 calls); administrators see their own tasks and count progress with + / −.
   - "Who to contact today": clients with passes ending soon, recently expired or trial clients without a pass, with call and WhatsApp buttons.
   - The administrator dashboard shows open tasks first.
7. **Marketing analytics (owner).**
   - New clients, paying clients, conversion, sales and advertising cost per source; cost per client and per paying client.
   - Funnel new client → trial → pass, chats by messenger, sales by staff member, first passes vs renewals over six months.
   - The owner enters monthly ad spend per source.
8. **Reports (owner).**
   - Retention: how many passes were renewed within 14 days, by pass type, and monthly cohorts (do new clients keep coming?).
   - Attendance: visits and places filled by class, by teacher, and by weekday and hour.
9. **Automatic reminders.** Once a day (the owner turns it on and picks the hour in **Settings**) SubTrack writes to clients whose pass is ending soon or has just expired, through their messenger chat. Each pass gets each reminder once; clients without a connected chat are listed for a call.
10. **Kaspi QR.** The owner uploads the studio's Kaspi QR in Settings; it shows when a pass is paid with Kaspi. The admin confirms the sale after the payment arrives (automatic confirmation needs a Kaspi merchant agreement).
11. **Import from Excel.** Clients → Import: a CSV file from Excel (UTF-8 or Russian Windows-1251) is checked row by row, duplicates are skipped, and current passes can be brought over.
12. **Personal data (law of Kazakhstan).** Consent is required when a client is added and is recorded with the date; a "No consent" filter finds old clients without it. The owner can download everything stored about a client or erase their personal data on request. Chats with no messages for a year and tasks finished a year ago are deleted automatically.
13. **Security.** Wrong passwords are limited (10 per email or 30 per address in 15 minutes); requests that change data must carry a SubTrack header and come from our own site (CSRF protection).
14. **Three languages.** Рус / Қаз / Eng switch in the menu and on the login page; the choice is remembered in the browser.
15. **Client app (mobile web app).** Each client gets a personal link `/my/<code>` (client card → **Client app** → Create a link, then send it in WhatsApp or Telegram). On the phone the client sees their pass (sessions left, end date, freezes), books and cancels classes for the next 14 days, gets notifications (pass ending or ended, class soon, payment status) and renews the pass with the studio's Kaspi QR. "I paid" creates a task for the admin and a yellow notice on the client card; selling the pass there closes it. The app can be added to the home screen (PWA). Demo: http://localhost:5173/my/demo-client-link

## Connecting the Telegram bot (optional)

1. In Telegram open **@BotFather**, send `/newbot` and follow the steps. Copy the token it gives you.
2. Put it in `server/.env`: `TELEGRAM_BOT_TOKEN="123456:ABC..."`.
3. Restart `npm run dev`. The terminal shows `Telegram inbox connected: messages to @yourbot ...`.
4. Write to the bot from your phone: the message appears in the Inbox within a few seconds, and replies from the Inbox arrive in Telegram. On `/start` the bot asks the person to share their phone number so the chat links to their client card.

The bot uses long polling, so it works on a laptop without a public address. Only one running server may use a token at a time.

## Requirements

- Node.js 24 LTS (with npm 11)
- Docker Desktop (runs PostgreSQL), which must be **running**
- Git (optional)

## First run (Windows PowerShell; the same commands work on macOS and Linux)

Run these from the project root folder (`subtrack-crm`).

```powershell
# 1. Start the database (first time downloads the postgres:17 image)
docker compose up -d

# 2. Create the server config from the example
copy server\.env.example server\.env        # macOS/Linux: cp server/.env.example server/.env

# 3. Install packages for root, server and client
npm run install:all

# 4. Create the tables (applies prisma/migrations) and fill them with demo data
cd server
npx prisma migrate dev
npx prisma generate
npm run db:seed
cd ..

# 5. Start the API (port 4000) and the web app (port 5173) together
npm run dev
```

Open http://localhost:5173 and log in. Every demo account uses the password `subtrack123`.

| Role | Email |
|---|---|
| Owner | owner@subtrack.kz |
| Administrator | admin@subtrack.kz |
| Teacher | arman@subtrack.kz (also saule@, nurlan@, aliya@) |

The demo data is built around **today's date**, so there are always classes today, passes ending soon, trial clients and a full previous month for payroll. Run `npm --prefix server run db:seed` at any time to reset it.

## Everyday commands

| Command (from the root) | What it does |
|---|---|
| `npm run dev` | Runs the API and the web app with live reload |
| `npm test` | Runs the server unit and API tests |
| `npm run build` | Builds the server (`server/dist`) and the client (`client/dist`) |
| `npm run lint` | Lints the client and type-checks the server |
| `npm run db:up` / `npm run db:down` | Starts or stops the PostgreSQL container |
| `npm --prefix server run db:studio` | Opens Prisma Studio to browse the tables |
| `npm --prefix server run db:seed` | Wipes the data and loads the demo data again |

### Changing the database

1. Edit `server/prisma/schema.prisma`.
2. Run `cd server` and then `npx prisma migrate dev --name what_changed`.
3. Prisma writes a new SQL migration in `server/prisma/migrations/` and applies it.
4. Run `npx prisma generate` (Prisma 7 no longer does it during `migrate dev`), then restart `npm run dev`.

After pulling new code that has a new migration, run `npx prisma migrate dev` and `npx prisma generate` in `server`, then `npm run db:seed` if you want fresh demo data.

## Project structure

```
subtrack-crm/
├─ docker-compose.yml        PostgreSQL 17
├─ package.json              root scripts (dev, test, build)
├─ docs/PROJECT.md           project documentation
├─ server/
│  ├─ prisma/
│  │  ├─ schema.prisma       data model
│  │  ├─ migrations/         SQL migrations
│  │  └─ seed.ts             demo data
│  ├─ prisma.config.ts
│  └─ src/
│     ├─ index.ts, app.ts    Express app
│     ├─ middleware/auth.ts  JWT cookie, role checks
│     ├─ routes/             REST endpoints (/api/...)
│     ├─ services/           business rules: pass status, check-in, payroll, inbox, Telegram
│     ├─ lib/                dates (studio time zone), validation, errors
│     └─ tests/              Vitest + Supertest
└─ client/
   └─ src/
      ├─ api/                fetch wrapper, response types
      ├─ auth/               login state, protected routes
      ├─ components/         layout, UI kit, punch strip, dialogs
      ├─ pages/              one file per screen
      └─ lib/                formatting, hooks
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `failed to connect to the docker API ... dockerDesktopLinuxEngine` | Docker Desktop is not running. Start it and wait for "Engine running". If it still fails, run `wsl --update` in an admin PowerShell and restart. |
| `Can't reach database server at localhost:5432` | Run `docker compose up -d` and check `docker ps` shows `subtrack-db`. |
| Port 5432 already in use | Another PostgreSQL is installed locally. Stop it, or change the port mapping to `"5433:5432"` and use port 5433 in `DATABASE_URL`. |
| `Cannot find module '../generated/prisma/...'` | Run `npx prisma generate` in `server`. It also runs automatically after `npm install`. |
| "Too many wrong passwords" when logging in | 10 wrong passwords in 15 minutes lock that email. Wait 15 minutes or restart the API (`npm run dev`). |
| Import shows broken letters (Ð, Ã) | Save the file again from Excel as **CSV UTF-8** or plain **CSV**; both work. |
| The page says "Cannot reach the server" | The API is not running. Use `npm run dev` from the root, not only inside `client`. |
| `Telegram inbox is off: the bot token was rejected` | The token in `server/.env` is wrong or has spaces. Copy it again from @BotFather. |
| `Conflict: terminated by other getUpdates request` | The same bot token is used by another running server. Stop the other one. |
