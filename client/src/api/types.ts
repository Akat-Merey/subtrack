// Shapes of the data the API returns. They mirror the server responses.

export type Role = "OWNER" | "ADMIN" | "TEACHER";
export type PassStatus = "NOT_STARTED" | "ACTIVE" | "ENDING_SOON" | "FROZEN" | "EXPIRED";
export type PassKind = "SESSIONS" | "UNLIMITED";
export type PaymentMethod = "CASH" | "CARD" | "TRANSFER" | "KASPI";
export type PayRule = "PER_STUDENT" | "PER_CLASS";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface Pass {
  id: number;
  name: string;
  kind: PassKind;
  status: PassStatus;
  usable: boolean;
  sessionsTotal: number | null;
  sessionsUsed: number;
  sessionsLeft: number | null;
  daysLeft: number | null;
  startsOn: string | null;
  endsOn: string | null;
  soldAt: string;
  pricePaid: number;
  paymentMethod: PaymentMethod;
  freezesLeft: number;
  maxFreezeDays: number;
  freezes: { id: number; startsOn: string; endsOn: string; reason: string | null }[];
  classTypeIds: number[];
  /** allowed class names; empty = every class */
  classNames: string[];
}

export interface ClientRow {
  id: number;
  fullName: string;
  phone: string;
  isTrial: boolean;
  hasConsent: boolean;
  pass: Pass | null;
  lastVisit: string | null;
}

export interface ClientDetail {
  client: {
    id: number;
    fullName: string;
    phone: string;
    birthDate: string | null;
    source: string | null;
    notes: string | null;
    cameForTrial: boolean;
    convertedAt: string | null;
    createdAt: string;
    consentAt: string | null;
    consentNote: string | null;
    importedAt: string | null;
    anonymizedAt: string | null;
    isTrial: boolean;
    /** secret part of the client's link to the client app; null = no link yet */
    portalToken: string | null;
  };
  /** "I paid with Kaspi" requests from the client app waiting for the front desk */
  paymentRequests: { id: number; passTypeId: number; passType: string; amount: number; createdAt: string }[];
  currentPass: Pass | null;
  passes: Pass[];
  visits: { id: number; day: string; time: string; classType: string; teacher: string; pass: string }[];
}

export interface PassType {
  id: number;
  name: string;
  kind: PassKind;
  price: number;
  sessions: number | null;
  validDays: number;
  startRule: "ON_PURCHASE" | "ON_FIRST_VISIT";
  maxVisitsPerDay: number | null;
  freezesAllowed: number;
  maxFreezeDays: number;
  onSale: boolean;
  classTypes: { id: number; name: string }[];
  soldThisMonth?: number;
}

export interface Lookups {
  halls: { id: number; name: string }[];
  classTypes: { id: number; name: string }[];
  frontDesk: { id: number; name: string; role: Role }[];
}

export interface TodaySession {
  id: number;
  time: string;
  classTypeId: number;
  classType: string;
  teacher: string;
  hall: string;
  capacity: number;
  booked: number;
  /** places reserved from the client app */
  appBookings: number;
}

export interface CheckinClient {
  id: number;
  fullName: string;
  phone: string;
  pass: Pass | null;
  usablePass: Pass | null;
  /** every pass that can be used today, for any class */
  usablePasses: Pass[];
  trialAvailable: boolean;
}

export interface ScheduleSession {
  id: number;
  day: string;
  time: string;
  durationMin: number;
  classType: string;
  teacherId: number;
  teacher: string;
  hallId: number;
  hall: string;
  capacity: number;
  booked: number;
}

export interface DashboardSession {
  id: number;
  time: string;
  classType: string;
  teacher: string;
  hall: string;
  capacity: number;
  came: number;
  started: boolean;
}

export interface AttentionItem {
  kind: "ENDING_SOON" | "EXPIRED" | "TRIAL";
  clientId: number;
  client: string;
  detail: string;
  sessionsLeft: number | null;
  daysLeft: number | null;
}

export type Dashboard =
  | {
      role: "OWNER";
      today: string;
      figures: {
        visitsToday: number;
        activePasses: number;
        endingThisWeek: number;
        incomeThisMonth: number;
        trialConversion: number | null;
        trialsLast30: number;
      };
      sessions: DashboardSession[];
      attention: AttentionItem[];
    }
  | {
      role: "ADMIN";
      today: string;
      visitsToday: number;
      sessions: DashboardSession[];
      endingSoon: AttentionItem[];
      trialsToday: { time: string; client: string; clientId: number; classType: string }[];
    }
  | {
      role: "TEACHER";
      today: string;
      sessions: DashboardSession[];
      studentsThisMonth: number;
      paySoFar: number;
    };

export interface PayLine {
  sessionId: number;
  day: string;
  time: string;
  classTypeName: string;
  students: number;
  rule: PayRule | null;
  rate: number | null;
  minimumApplied: boolean;
  amount: number;
  missingRate: boolean;
}

export interface TeacherPay {
  teacherId: number;
  teacherName: string;
  classes: number;
  students: number;
  total: number;
  missingRates: number;
  lines: PayLine[];
}

export interface StaffMember {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  active: boolean;
  classTypes: string[];
  payRules: PayRule[];
  classesThisMonth: number;
}

// ---------------------------------------------------------------- tasks

export interface Task {
  id: number;
  title: string;
  notes: string | null;
  assignee: { id: number; name: string };
  createdBy: { id: number; name: string };
  dueOn: string;
  target: number | null;
  progress: number;
  status: "OPEN" | "DONE";
  overdue: boolean;
  completedAt: string | null;
  createdAt: string;
}

export interface CallListItem extends AttentionItem {
  phone: string;
  whatsappUrl: string;
  telUrl: string;
}

// ---------------------------------------------------------------- inbox

export type Channel = "TELEGRAM" | "WHATSAPP" | "INSTAGRAM";
export type LeadStatus = "NEW" | "IN_PROGRESS" | "TRIAL_BOOKED" | "WON" | "LOST";
export type DeliveryStatus = "RECEIVED" | "SENT" | "FAILED" | "NOT_CONNECTED";

export interface ConversationRow {
  id: number;
  channel: Channel;
  displayName: string;
  username: string | null;
  phone: string | null;
  status: LeadStatus;
  unread: number;
  lastMessageAt: string;
  client: { id: number; fullName: string } | null;
  assignee: { id: number; name: string } | null;
  lastMessage: { text: string; direction: "IN" | "OUT"; createdAt: string } | null;
}

export interface Message {
  id: number;
  direction: "IN" | "OUT";
  text: string;
  status: DeliveryStatus;
  error: string | null;
  createdAt: string;
  sentBy: { id: number; name: string } | null;
}

export interface ConversationDetail extends Omit<ConversationRow, "client" | "lastMessage"> {
  assigneeId: number | null;
  clientId: number | null;
  client: { id: number; fullName: string; phone: string; pass: Pass | null } | null;
  messages: Message[];
}

export interface ChannelStatus {
  channel: Channel;
  connected: boolean;
  account: string | null;
  note: string;
}

// ---------------------------------------------------------------- analytics

export type ClientSource = "INSTAGRAM" | "FRIEND" | "WALK_IN" | "WEBSITE" | "OTHER" | "TELEGRAM" | "WHATSAPP";

export interface Analytics {
  from: string;
  to: string;
  totals: { newClients: number; paying: number; revenue: number; passesSold: number; adSpend: number; costPerClient: number | null; costPerPaying: number | null };
  sources: {
    source: ClientSource | "UNKNOWN";
    newClients: number;
    paying: number;
    revenue: number;
    adSpend: number;
    conversion: number | null;
    costPerClient: number | null;
    costPerPaying: number | null;
    returnOnSpend: number | null;
  }[];
  funnel: { newClients: number; trial: number; trialToPass: number; paying: number };
  channels: { channel: Channel; chats: number; open: number; won: number; lost: number; winRate: number | null }[];
  sellers: { id: number; name: string; passes: number; revenue: number }[];
  months: { month: string; revenue: number; firstPurchases: number; renewals: number }[];
}

// ---------------------------------------------------------------- import, settings, reports

export interface ImportPreview {
  error: string | null;
  columns: string[];
  summary: { new: number; withPass: number; duplicate: number; error: number };
  rows: { line: number; status: "new" | "duplicate" | "error"; name: string; phone: string; message?: string; pass?: { name: string; sessionsLeft: number | null; endsOn: string } }[];
}

export interface StudioSettings {
  remindersEnabled: boolean;
  reminderHour: number;
  lastAutoRunOn: string | null;
  kaspiQr: string | null;
}

export interface ReminderRun {
  sent: number;
  failed: number;
  noChannel: { clientId: number; client: string; kind: "ENDING_SOON" | "EXPIRED" }[];
}

export interface ReminderLog {
  id: number;
  kind: "ENDING_SOON" | "EXPIRED";
  result: "SENT" | "FAILED";
  channel: Channel | null;
  conversationId: number | null;
  error: string | null;
  createdAt: string;
  client: { id: number; fullName: string };
  passName: string;
}

export interface Retention {
  from: string;
  to: string;
  renewals: { ended: number; renewed: number; rate: number | null; byPassType: { name: string; ended: number; renewed: number; rate: number | null }[] };
  cohorts: { month: string; clients: number; active: (number | null)[] }[];
}

export interface AttendanceRow {
  name: string;
  classes: number;
  visits: number;
  places: number;
  perClass: number;
  fill: number | null;
}

export interface Attendance {
  from: string;
  to: string;
  totals: { classes: number; visits: number; fill: number | null };
  byClassType: AttendanceRow[];
  byTeacher: AttendanceRow[];
  slots: { weekday: number; hour: number; classes: number; perClass: number; fill: number | null }[];
}
