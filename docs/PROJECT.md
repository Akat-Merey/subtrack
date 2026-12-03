# SubTrack CRM: MVP documentation

## 1. Project name

**SubTrack CRM**: subscription and attendance tracking for small dance studios.

## 2. Description

SubTrack is a web application for the front desk and the owner of a small dance studio. It replaces the notebook, the Excel sheet and the WhatsApp messages most small studios use today. The administrator finds a client, picks today's class and confirms the visit. The system deducts one session from the client's pass and shows how many are left. The owner defines which passes the studio sells and sees which clients need attention. At the end of the month the owner gets each teacher's pay, calculated from the visits already recorded.

The MVP is a working full-stack application:

- a React single-page app;
- a REST API on Express;
- a PostgreSQL database managed through Prisma migrations;
- role-based access control enforced on the server;
- automated tests for the business rules.

## 3. Target audience and problem

**Users**

| Role | Who | Main task in SubTrack |
|---|---|---|
| Owner | Studio owner, often also teaches | Pass offer, overview of the studio, teacher payroll |
| Administrator | Front-desk staff | Check-in, registering clients, selling and freezing passes |
| Teacher | Hourly instructor | Own schedule, who came to a class, own pay |

**Problem.** Small studios (1–3 halls, 50–300 active clients) track passes by hand. Our interviews and the literature review point to four recurring failures:

1. **Visits are not deducted, or are deducted twice.** Nobody knows how many sessions a client really has left, and disputes follow.
2. **Expiry is noticed too late.** Passes run out without a reminder, so clients are not offered a renewal and income is lost.
3. **Freezes are agreed verbally.** End dates are moved inconsistently.
4. **Teacher pay is reconstructed from memory.** Under per-student pay, a missed check-in means the teacher is underpaid.

Generic CRMs such as Bitrix24 or amoCRM are built for sales funnels, not for punch-card passes. Fitness platforms such as Mindbody are expensive and built for gyms. SubTrack covers only the studio's daily loop, so it stays small enough to learn in a day.

## 4. Implemented features (MVP scope)

### 4.1 Authentication and roles

- Email and password login. Passwords are hashed with bcrypt.
- The session is a JWT in an **httpOnly** cookie, so browser JavaScript cannot read it. It lasts 12 hours.
- Every API route checks the role on the server, and each role gets its own menu:

| Role | Menu |
|---|---|
| Owner | Dashboard, Check-in, Clients, Passes, Schedule, Staff, Payroll |
| Administrator | Dashboard, Check-in, Clients, Passes, Schedule |
| Teacher | Dashboard, Schedule, My pay |

- A teacher can open only their own classes and their own pay.
- A wrong email and a wrong password return the same message, so nobody can find out which emails exist.

### 4.2 Clients and passes

- **Client list:**
  - search by name or phone digits;
  - filters: all, active, ending soon, frozen, expired, trial;
  - a visual meter for every pass (the "punch strip").
- **New client:**
  - phone numbers are normalised to +7 format, and a duplicate phone is refused with a link to the existing client;
  - a "came for a trial" option adds a follow-up date.
- **Client profile:** current pass, all passes and the visit history.
- **Pass Builder (owner):**
  - fixed number of sessions, or unlimited for a period with an optional daily limit;
  - validity in days, starting on purchase or on the first visit;
  - number of freezes and the maximum freeze length;
  - which classes the pass covers, and whether it is on sale.
  - Editing a pass type does not change passes already sold, because each sold pass keeps its own copy of the rules.
- **Selling a pass:**
  - the payment method is recorded (cash, card or transfer); no money is processed;
  - a trial client who buys a pass is marked as converted.
- **Freezing a pass:**
  - date range validation, maximum days, freezes left and no overlaps;
  - the end date moves forward by the number of frozen days.
- **Pass status** (single pure function):

| Status | Meaning |
|---|---|
| Not started | The pass starts on the first visit and has not been used yet |
| Active | Usable today |
| Ending soon | ≤ 1 session left, or < 3 days left |
| Frozen | A freeze covers today |
| Expired | No sessions left, or past the end date |

### 4.3 Check-in (core flow)

The front desk follows three steps: search, choose today's class, confirm. The server then:

1. Refuses classes that are not today, full classes, duplicate check-ins, frozen or expired passes and daily-limit breaches.
2. Chooses the pass that covers the class and ends soonest.
3. In one **database transaction**, it deducts the session with a conditional update and creates the visit. This means two administrators clicking at the same time cannot overspend a pass. A unique key on (client, class) blocks double check-ins.
4. Starts the pass on its first visit if the pass's rule says so.

Other check-in features:

- Clients without any pass who came for a trial get a free **trial visit**.
- **Undo** works on the same day. It returns the session, and an untouched "first visit" pass goes back to "not started".
- If the client has no valid pass, the administrator can **sell one directly from the check-in screen** and continue.

### 4.4 Payroll

Pay rates are set per teacher and class type:

- **Per student:** rate × students who came, with an optional minimum per class.
- **Per class:** a fixed amount.

Calculation rules:

- Only past classes count. Classes with no students are not paid.
- Classes without a rate are flagged instead of being silently paid as zero.
- The monthly payroll shows totals per teacher and a class-by-class breakdown.
- After the month ends, the owner **confirms** it. A snapshot (PayrollRun and PayrollLine rows) is saved and cannot be confirmed twice.
- Teachers see their own breakdown under "My pay".

### 4.5 Supporting screens

- **Dashboards by role:**
  - Owner: visits today, active passes, income this month, trial-to-pass conversion and a "needs attention" list.
  - Administrator: today's classes, passes ending soon, trial lessons.
  - Teacher: today's classes, students and pay so far.
- **Schedule:**
  - week grid with a "now" line;
  - the owner adds classes, optionally repeating weekly;
  - hall and teacher conflicts are refused;
  - the class page lists the students who came.
- **Staff:** the owner adds administrators and teachers and sets pay rates.

### 4.6 Inbox (CRM chats)

- One list of chats from Telegram, WhatsApp and Instagram; filters (unread, open leads, mine), search, channel filter; unread badge in the menu.
- Lead status for each chat: New → In progress → Trial booked → Bought a pass / Lost. Replying to a new chat moves it to In progress and assigns it to the person who replied.
- Linking: automatic by phone number; otherwise "Create client" (source = messenger, optional trial) or "Link existing".
- The chat header shows the linked client's current pass (punch strip, days or sessions left).
- Templates: pass reminder built from the pass, price list from the pass types on sale, trial invite.
- **Channels.** Telegram is connected through the Bot API with long polling (`TELEGRAM_BOT_TOKEN`). WhatsApp Business API and Instagram messaging need a Meta business account, so they are adapters that save replies with the status "not connected". A clearly labelled demo action simulates an incoming message. Adding a real channel means writing one adapter (`status`, `send`) and calling `receiveIncoming` for incoming messages.

### 4.7 Tasks for administrators

- The owner creates tasks: title, assignee, due date, optional numeric target and notes; edits, deletes and filters by person.
- Administrators see only their own tasks, change progress and mark them done. Reaching the target closes the task. Overdue tasks are marked.
- "Who to contact today" reuses the dashboard's attention rules (pass ending soon, expired in the last 30 days, trial without a pass) and adds call and WhatsApp links.

### 4.8 Marketing analytics (owner only)

- Period: this month, last month, last 90 days.
- By source: new clients (cards created in the period), how many bought a pass, conversion, sales in the period, ad spend, cost per client and per paying client.
- Funnel: new clients → came for a trial → bought a pass after the trial.
- Chats by messenger: new chats, open, bought, lost.
- Sales by staff member and six months of pass sales split into first passes and renewals.
- Ad spend is entered per month and source. It is monthly, so a period that covers part of a month counts that whole month's spend.

### 4.9 Reports: retention and attendance (owner only)

- Renewals: passes that ended in the period and how many clients bought another pass within 14 days; by pass type.
- Cohorts: clients grouped by the month of their first paid pass and the share who visited in each later month.
- Attendance: classes held, visits, visits per class and places filled, by class type and by teacher; a weekday × hour grid shows busy and quiet times.

### 4.10 Automatic reminders

- The owner turns reminders on in Settings and chooses the hour (studio time). A background job checks every 5 minutes and runs once a day; the day is claimed in the database first, so it never runs twice.
- Rules: the client's current pass is "ending soon" (same rule as the dashboard), or it expired in the last 3 days. Each pass gets each kind of reminder once (table `Reminder`, unique on pass and kind).
- The message is written in Russian with the real balance and sent through the most recent chat in a connected messenger; it is also saved in the Inbox. Clients without such a chat are returned as a call list. The owner can also press "Send due reminders now" and see the log.

### 4.11 WhatsApp and Instagram (ready to connect)

- `services/meta.ts` sends through the Meta Graph API and reads Meta's webhook; `/api/webhooks/meta` checks Meta's signature. Both switch on when the tokens are in `.env` (docs/MESSENGERS.md). Without a Meta business account they stay off and the Inbox keeps the demo mode.

### 4.12 Kaspi QR, import, personal data

- **Kaspi QR:** payment method "Kaspi QR"; the studio's QR picture is stored in settings and shown in the sale dialog. Automatic payment confirmation is not possible without a Kaspi merchant agreement.
- **Import:** CSV from Excel (comma, semicolon or tab; UTF-8 or Windows-1251). Columns are found by name in English, Russian or Kazakh. Step 1 shows every row as "will be added", "already in SubTrack" or an error with the reason; step 2 saves the good rows in one transaction. Imported clients are marked and do not count as new clients in marketing; imported passes have price 0.
- **Personal data:** consent is required for new clients (form and inbox) and stored with its date; old clients can be marked as agreed. The owner can download a client's data as JSON and erase it on request: name, phone, birthday, notes and chats are removed, passes and visits stay without the name so payroll and reports remain correct. A daily job deletes chats silent for 12 months and tasks finished 12 months ago.

### 4.13 Security and languages

- Login limit: 10 wrong passwords per email and address, or 30 per address, in 15 minutes → 429 "Too many wrong passwords".
- CSRF: every POST/PUT/PATCH/DELETE must carry `X-Requested-With: subtrack` and, if the browser sends an Origin, it must be our client's address. The Meta webhook is excluded and checked by signature.
- Interface in Russian, Kazakh and English: texts are written in English and wrapped in `t()`; `client/src/i18n/ru.ts` and `kk.ts` hold the translations (about 600 texts, including server error messages). Dates and counted words (1 день / 2 дня / 5 дней) follow the language. The Kazakh texts should be checked by a native speaker.

## 5. Technologies

| Layer | Technology | Why |
|---|---|---|
| Language | TypeScript 6 on both sides | One language, shared types, errors caught at compile time |
| Frontend | React 19, Vite 8 | Component model, fast dev server |
| Routing / data | React Router 7, TanStack Query 5 | URL-based screens; caching and refetching of server data |
| Forms | React Hook Form + Zod 4 | Client-side validation with the same library as the server |
| Styling | Tailwind CSS 4, self-hosted fonts (Onest, Unbounded), lucide icons | Design tokens from the mockups; no external CDN |
| Backend | Node.js 24, Express 5 | Simple, widely taught REST framework; async error handling built in |
| Validation | Zod 4 | Every request body and query is validated; errors map to form fields |
| Database | PostgreSQL 17 in Docker | Relational data with transactions and constraints, which pass accounting needs |
| ORM / migrations | Prisma 7 (driver adapter `@prisma/adapter-pg`) | Typed queries; schema-first migrations (`prisma migrate dev`) |
| Auth | jsonwebtoken, bcryptjs, httpOnly cookie | Stateless sessions without exposing the token to scripts |
| Testing | Vitest, Supertest | Unit tests for business rules, HTTP tests for auth and validation |

### Data model (main tables)

- `User` with roles OWNER, ADMIN and TEACHER.
- `Client`.
- `PassType` (the template) and `Pass` (a sold copy with its own rules, dates and sessionsUsed).
- `Freeze`.
- `Hall`, `ClassType` and `ClassSession`.
- `Visit`, unique per client and class.
- `PayRate`, unique per teacher and class type.
- `PayrollRun` and `PayrollLine`.
- `Task` (assignee, creator, due date, target, progress, status).
- `Conversation` (channel + external id, unique; optional client; lead status; assignee; unread) and `Message` (direction, delivery status).
- `AdSpend`, unique per month and source.
- `Reminder` (pass, kind, result, channel), unique per pass and kind; `StudioSettings` (one row: reminders on/off, hour, Kaspi QR).
- `Client` also stores `consentAt`, `consentNote`, `importedAt` and `anonymizedAt`.

Dates that represent studio days are stored as `DATE`. "Today" is always computed in the studio's time zone (Asia/Almaty), not the server's.

## 6. Testing

- **Automated:** `npm test` runs 56 tests, all passing:
  - pass status rules, including boundaries such as 1 session left, 2 vs 3 days, frozen today and not yet started;
  - payroll calculation (per student, minimums, per class, zero students, missing rates);
  - studio-time-zone date helpers;
  - choosing the pass for a check-in;
  - API tests: 401 without a cookie, a forged token is rejected, login validation;
  - Telegram: parsing updates (text, /start, shared contact, groups ignored), sending through the Bot API, a rejected token;
  - WhatsApp and Instagram with a fake Meta API: sending, Meta's error, webhook signature, reading webhook messages;
  - security: CSRF header and origin checks, login limits per email and per address;
  - import file reading (Russian Excel CSV with semicolons, quotes and BOM) and the Russian reminder text.
- **Manual end-to-end:** every flow was run in a browser against PostgreSQL:
  - login for all three roles and access denied for other roles' pages;
  - check-in with session deduction, the duplicate block and undo;
  - an expired client sold a new pass and checked in;
  - a new trial client checked in for free;
  - freezing with date validation;
  - creating a pass type, adding a class with conflict detection, editing pay rates;
  - monthly payroll with confirmation.

## 7. Limitations and future improvements

**Out of the MVP on purpose**

| Missing | Notes |
|---|---|
| Settings | Reminders, messengers and Kaspi QR are in Settings; studio name, warning thresholds and time zone are still in `.env` / config |
| WhatsApp and Instagram | Code ready; need a Meta business account and a public HTTPS address to connect |
| WhatsApp reminders after 24 hours | Need message templates approved by Meta |
| Payments | No online payments; Kaspi QR is shown for scanning, the admin confirms the payment by hand |
| Client self-service | No client app or online booking; visits are recorded at the desk |
| Editing records | No editing or deleting of clients, sold passes or classes; no refunds or transfers |
| Staff accounts | No password reset or staff deactivation from the UI |

**Technical limitations**

- One studio per installation (no multi-tenancy).
- Check-in only for today's classes.
- Login limits are kept in memory: enough for one server, cleared by a restart.
- Data in the demo (class names, pass names, tasks) is in English; the studio enters its own.
- No production deployment configuration yet (HTTPS, process manager, backups) — planned after the interviews.

**Next steps**

1. Deployment with HTTPS and daily database backups (on hosting in Kazakhstan).
2. Connect WhatsApp Business and Instagram once a pilot studio has a Meta business account.
3. Automatic Kaspi payment confirmation, if Kaspi gives merchant API access.
4. A client mini-app to see the balance and book a class.
