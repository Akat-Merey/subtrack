# SubTrack CRM

A web app for small studios and learning centres. It handles passes (subscriptions), check-in at the front desk, teacher pay, messenger chats, tasks for administrators and marketing reports, plus a mobile client app where the studio's clients see their pass, book classes and renew with Kaspi. The interface is in Russian, Kazakh and English. This is the capstone project.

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
15. **Client app (mobile web app).** Each client gets a personal link `/my/<code>` and a 6-digit login code (client card → **Client app** → Give access to the app; send the link in WhatsApp or Telegram, tell the code). The client opens the link, or logs in at http://localhost:5173/my/login with their phone number and the code; the login page has a demo button. On the phone the client sees their pass (sessions left, end date, freezes), books and cancels classes for the next 14 days, gets notifications (pass ending or ended, class soon, payment status) and renews the pass with the studio's Kaspi QR. "I paid" creates a task for the admin and a yellow notice on the client card; selling the pass there closes it. The app can be added to the home screen (PWA). Demo: http://localhost:5173/my/login → **Client** button (code `123456`), or http://localhost:5173/my/demo-client-link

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

## How it runs

One command, `npm run dev`, starts everything:

| What | Where it runs | Address |
|---|---|---|
| API server (Express) | port 4000 | used by the web app; you do not open it |
| SubTrack CRM for the studio (owner, admin, teacher) | port 5173 | http://localhost:5173 |
| Client app for the studio's clients (mobile web app) | the same web app, pages under `/my` | http://localhost:5173/my |

The database (PostgreSQL) runs in Docker and must be started first.

## First run (Windows PowerShell; the same commands work on macOS and Linux)

Run these from the project root folder (`subtrack-crm`). Docker Desktop must be open.

```powershell
# 1. Start the database (first time downloads the postgres:17 image)
docker compose up -d

# 2. Create the server config from the example
copy server\.env.example server\.env        # macOS/Linux: cp server/.env.example server/.env

# 3. Install packages for root, server and client
npm run install:all

# 4. Create the tables, generate the database code and fill in demo data
cd server
npx prisma migrate dev
npx prisma generate
npm run db:seed
cd ..

# 5. Start the API and the web app together
npm run dev
```

Stop it with `Ctrl+C`. Next time only `docker compose up -d` (if Docker was closed) and `npm run dev` are needed.

## After getting new code (git pull, or new files from a teammate)

New code may bring new tables. From the project root:

```powershell
npm run install:all          # only if package.json files changed
cd server
npx prisma migrate dev       # applies new migrations, if any
npx prisma generate          # Prisma 7 does not do this during migrate dev
npm run db:seed              # optional: fresh demo data
cd ..
npm run dev
```

If the terminal shows `Cannot read properties of undefined` for something like `prisma.booking`, `npx prisma generate` was skipped.

## Logging in

### SubTrack CRM (studio staff)

Open http://localhost:5173 and press one of the demo buttons on the login page, or type the email. Every demo account uses the password `subtrack123`.

| Role | Email |
|---|---|
| Owner | owner@subtrack.kz |
| Administrator | admin@subtrack.kz |
| Teacher | arman@subtrack.kz (also saule@, nurlan@, aliya@) |

### Client app (the studio's clients)

Open http://localhost:5173/my/login and press the **Client** demo button (it fills in the phone number and the code `123456`), then **Log in**. The direct demo link http://localhost:5173/my/demo-client-link works too.

For a real client: the admin opens the client's card → **Client app** → **Give access to the app**. SubTrack shows a personal link and a 6-digit login code (shown only once). The client opens the link, or logs in with their phone number and the code. In the browser, press `F12` and the phone icon (`Ctrl+Shift+M`) to see the app at phone size.

### Opening the client app on a real phone

The phone and the computer must be on the same Wi-Fi.

1. Instead of `npm run dev`, run `npm run dev:phone`.
2. The terminal shows a line like `Network: http://192.168.1.25:5173`.
3. On the phone open `http://192.168.1.25:5173/my/login` (with your own address). If Windows asks about the firewall, press **Allow**.
4. In the phone's browser menu choose **Add to Home screen** (iPhone: **Share → Add to Home Screen**) to get an app icon.

The demo data is built around **today's date**, so there are always classes today, passes ending soon, trial clients and a full previous month for payroll. Run `npm --prefix server run db:seed` at any time to reset it.

## Deploying to Vercel (open it from any phone)

Vercel serves the web app (CRM and client app) and runs the API as a serverless function (`api/index.js`, settings in `vercel.json`). The database is a free **Neon** PostgreSQL connected through Vercel.

1. **Import the project.** On vercel.com → **Add New → Project** → import the GitHub repository. Leave *Root Directory* as the repository root; `vercel.json` sets the build. Do not press Deploy yet if it asks for variables; add them first (step 3).
2. **Create the database.** In the project → **Storage** → **Create Database** → **Neon** (free plan) → connect it to the project. Vercel adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` itself.
3. **Add variables** (project → **Settings → Environment Variables**):

   | Name | Value |
   |---|---|
   | `JWT_SECRET` | any long random string (40+ characters) |
   | `CRON_SECRET` | another random string; Vercel Cron uses it to start the daily reminders |
   | `STUDIO_TIME_ZONE` | `Asia/Almaty` |
   | `CLIENT_ORIGIN` | your address, e.g. `https://subtrack-crm.vercel.app` |
   | `SHOW_DEMO_LOGIN` | `true` while you demo the project (shows the **Client** demo button in the client app); remove it for real use |

4. **Deploy** (Deployments → Redeploy). The build compiles the server, creates the tables (`prisma migrate deploy`) and builds the web app.
5. **Load the demo data once, from your computer.** Copy `DATABASE_URL_UNPOOLED` from Vercel (Storage → your database → `.env.local` tab), then in PowerShell from the project root:

   ```powershell
   $env:DATABASE_URL="postgresql://...paste here..."
   npm --prefix server run db:seed
   Remove-Item Env:DATABASE_URL
   ```

6. Open `https://<your-project>.vercel.app` (CRM) and `https://<your-project>.vercel.app/my/login` (client app) from any phone.

What is different on Vercel:
- **Telegram inbox is off.** The bot uses long polling, which needs a server that runs all the time. Leave `TELEGRAM_BOT_TOKEN` empty there; the inbox still works with the demo chats.
- **Daily reminders** run once a day at 12:00 Astana time through Vercel Cron (`/api/cron/daily`). Keep the reminder hour in Settings at 12:00 or earlier.
- The **Client** demo button in the client app shows only with `SHOW_DEMO_LOGIN=true`; the staff demo buttons always show. Demo passwords (`subtrack123`, code `123456`) are public, so change them before real use.
- Neon keeps data in Europe or the USA. That is fine for a demo, but real client data must be stored in Kazakhstan (personal data law), so a real launch needs a server in Kazakhstan.

## Everyday commands

| Command (from the root) | What it does |
|---|---|
| `npm run dev` | Runs the API and the web app (CRM + client app) with live reload |
| `npm run dev:phone` | The same, and lets phones on the same Wi-Fi open it |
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
│     ├─ services/           business rules: pass status, check-in, payroll, inbox, Telegram, client app (portal.ts)
│     ├─ lib/                dates (studio time zone), validation, errors
│     └─ tests/              Vitest + Supertest
└─ client/
   ├─ public/                icons, manifest and service worker of the client app
   └─ src/
      ├─ api/                fetch wrapper, response types
      ├─ auth/               login state, protected routes
      ├─ components/         layout, UI kit, punch strip, dialogs
      ├─ pages/              one file per screen; pages/portal/ = the client app (/my)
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
| The client app on a phone does not open | Use `npm run dev:phone`, the `Network:` address from the terminal, the same Wi-Fi, and allow Node.js in the Windows firewall. |
| "Wrong phone number or code" in the client app | The code changes each time the admin presses **New link and code**. For the demo client run `npm --prefix server run db:seed` and use the **Client** button. |
| `Telegram inbox is off: the bot token was rejected` | The token in `server/.env` is wrong or has spaces. Copy it again from @BotFather. |
| `Conflict: terminated by other getUpdates request` | The same bot token is used by another running server. Stop the other one. |
