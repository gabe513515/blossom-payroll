import type { ScheduleSegment } from "./clock-format";

export type ClockMessage = {
  id: string;
  title: string;
  detail: string;
  href: string;
};

export type ClockShiftSummary = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  overnight?: boolean;
  notes: string;
  role: string;
  departmentName: string;
};

export type ClockHomePayload = {
  linked: boolean;
  today: string;
  timezone: string;
  employee: { id: number; name: string; role: string; departmentName: string } | null;
  state: {
    lastPunch: string | null;
    lastPunchAt: string | null;
    clockedIn: boolean;
    onMeal: boolean;
    onBreak: boolean;
  } | null;
  punches: Array<{ type: string; at: string }>;
  mealCopy: string;
  geofenceRequired: boolean;
  gpsNoticeAcknowledged: boolean;
  holidayLabel: string | null;
  dayLabel: string | null;
  ptoToday: { status: string; hours: number } | null;
  shifts: ClockShiftSummary[];
  segments: ScheduleSegment[];
  messages: ClockMessage[];
};
