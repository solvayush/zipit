import type { UserId } from "@/lib/users";

export interface StrikeEvent {
  id: string;
  user_id: UserId;
  date: string;
  reported_by: string;
  reported_by_email?: string | null;
  created_at: string;
  reversal_of?: string | null;
}

export interface DailyUserCount {
  user_id: UserId;
  count: number;
  latest_event_id: string | null;
}

export interface DailyResponse {
  date: string;
  counts: DailyUserCount[];
}

export interface WeekUserCount {
  user_id: UserId;
  days: Record<string, number>;
  total: number;
}

export interface WeekResponse {
  start: string;
  dates: string[];
  users: WeekUserCount[];
}

export interface SummaryUserCount {
  user_id: UserId;
  total: number;
  cleanest_streak: number;
}

export interface SummaryResponse {
  challenge_start: string | null;
  through: string;
  users: SummaryUserCount[];
}

export interface AuditResponse {
  events: StrikeEvent[];
}
