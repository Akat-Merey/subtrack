// Shapes of the data the API returns. They mirror the server responses.

export type Role = "OWNER" | "ADMIN" | "TEACHER";
export type PassStatus = "NOT_STARTED" | "ACTIVE" | "ENDING_SOON" | "FROZEN" | "EXPIRED";
export type PassKind = "SESSIONS" | "UNLIMITED";
export type PaymentMethod = "CASH" | "CARD" | "TRANSFER";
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
}

export interface ClientRow {
  id: number;
  fullName: string;
  phone: string;
  isTrial: boolean;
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
    isTrial: boolean;
  };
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
}

export interface CheckinClient {
  id: number;
  fullName: string;
  phone: string;
  pass: Pass | null;
  usablePass: Pass | null;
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
