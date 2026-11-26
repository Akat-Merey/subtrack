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

Dates that represent studio days are stored as `DATE`. "Today" is always computed in the studio's time zone (Asia/Almaty), not the server's.

## 6. Testing

- **Automated:** `npm test` runs 41 tests, all passing:
  - pass status rules, including boundaries such as 1 session left, 2 vs 3 days, frozen today and not yet started;
  - payroll calculation (per student, minimums, per class, zero students, missing rates);
  - studio-time-zone date helpers;
  - choosing the pass for a check-in;
  - API tests: 401 without a cookie, a forged token is rejected, login validation;
  - Telegram: parsing updates (text, /start, shared contact, groups ignored), sending through the Bot API, a rejected token.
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
| Retention and attendance analytics | Marketing analytics covers sources, funnel and sales; retention by cohort and attendance by class are not built |
| Settings page | Studio name, warning thresholds and time zone are in `.env` / config |
| Automatic alerts | Reminders are sent by hand from the Inbox with a template; there is no scheduled sending |
| WhatsApp and Instagram | Need a Meta business account and API approval; only Telegram is live |
| Payments | No online or card payments; the method is only recorded |
| Client self-service | No client app or online booking; visits are recorded at the desk |
| Editing records | No editing or deleting of clients, sold passes or classes; no refunds or transfers |
| Staff accounts | No password reset or staff deactivation from the UI |

**Technical limitations**

- One studio per installation (no multi-tenancy).
- Check-in only for today's classes.
- English interface only; Kazakh and Russian are planned. The display font lacks Kazakh letters, so names always use Onest.
- Login has no rate limiting and no CSRF token (it relies on a SameSite=Lax cookie). Both are needed before public deployment.
- No production deployment configuration (HTTPS, process manager, backups).

**Next steps**

1. Connect WhatsApp Business API and Instagram messaging; scheduled reminders for passes ending soon.
2. Kazakh and Russian localisation.
3. Retention and attendance analytics.
4. Kaspi QR payment integration.
5. A client mini-app to see the balance and book a class.
6. Deployment with HTTPS and daily database backups.
