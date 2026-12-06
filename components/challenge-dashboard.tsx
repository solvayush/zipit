"use client";

import Link from "next/link";
import { DatePicker } from "./date-picker";
import { Select } from "@base-ui/react/select";
import { Tabs } from "@base-ui/react/tabs";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { NotificationControl } from "@/components/notification-control";
import { getAuthClient } from "@/lib/auth-client";
import { addDays, mondayOf, todayInTimeZone } from "@/lib/dates";
import {
  canLogStrikeOnDate,
  fineForStrikes,
  isChallengeDay,
  nextChallengeDay,
  STRIKE_FINE_RUPEES,
  ZERO_STRIKE_FINE_RUPEES,
  WEEKDAYS,
} from "@/lib/game";
import type {
  AuditResponse,
  DailyResponse,
  StrikeEvent,
  SummaryResponse,
  WeekResponse,
} from "@/lib/types";
import type { ChallengeUser, UserId } from "@/lib/users";
import { useScoreboardStore } from "@/stores/scoreboard";

type View = "daily" | "weekly" | "all-time" | "audit";
type PendingAction = { userId: UserId; kind: "add" | "undo" } | null;
type SessionUser = { id: UserId; name: string };
type SessionResponse = {
  admin: boolean;
  authenticated: boolean;
  allowed: boolean;
  email: string | null;
  user: SessionUser | null;
};

const DAY_NAMES = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function initialDaily(users: readonly ChallengeUser[], date: string): DailyResponse {
  return {
    date,
    counts: users.map((user) => ({
      user_id: user.id,
      count: 0,
      latest_event_id: null,
    })),
  };
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new ApiRequestError(data.error || "The scoreboard did not respond.", response.status);
  }
  return data;
}

function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T12:00:00Z`));
}

function formatShortDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T12:00:00Z`));
}

function formatAuditTimestamp(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function potMood(strikes: number): string {
  if (strikes === 0) return "THE JAR IS STARVING.";
  if (strikes < 5) return "CHAI FUND WARMING UP.";
  if (strikes < 10) return "SNACK BUDGET UNLOCKED.";
  return "DINNER IS ON THE DICTIONARY.";
}

function personInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function NavIcon({ direction }: { direction: "left" | "right" }) {
  const path = direction === "left" ? "M19 12H5m6-6-6 6 6 6" : "M5 12h14m-6-6 6 6-6 6";

  return (
    <svg className="nav-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d={path} stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  );
}

function SignInModal({
  session,
  onSessionChanged,
  onClose,
}: {
  session: SessionResponse;
  onSessionChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function signIn() {
    setSubmitting(true);
    setError(null);
    try {
      const result = await getAuthClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (result.error) throw new Error(result.error.message || "Google sign-in failed.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not sign in.");
      setSubmitting(false);
    }
  }

  async function signOut() {
    setSubmitting(true);
    setError(null);
    try {
      const result = await getAuthClient().auth.signOut({ scope: "local" });
      if (result.error) throw new Error(result.error.message || "Sign-out failed.");
      await onSessionChanged();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not sign out.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="reporter-modal" role="dialog" aria-modal="true" aria-labelledby="who-title">
        <p className="kicker">VERIFIED GOOGLE REPORTER</p>
        <h2 id="who-title">{session.allowed ? "YOU’RE IN." : "WHO ARE YOU?"}</h2>
        <p className="modal-copy">
          {session.user
            ? `Signed in as ${session.user.name}. Every change is tied to ${session.email}.`
            : session.authenticated
              ? `${session.email} is signed in, but it is not on the eight-person reporter list.`
              : "Sign in with your approved Presolv360 Google account to add or undo strikes."}
        </p>
        {error ? <p className="login-error" role="alert">{error}</p> : null}
        {!session.allowed ? (
          <button className="login-button pressable" disabled={submitting || session.authenticated} onClick={() => void signIn()} type="button">
            {submitting ? "OPENING GOOGLE..." : "CONTINUE WITH GOOGLE"}
          </button>
        ) : null}
        <div className="modal-secondary-actions">
          <button className="skip-button" disabled={submitting} onClick={onClose} type="button">VIEW SCOREBOARD ONLY</button>
          {session.authenticated ? (
            <button className="skip-button" disabled={submitting} onClick={() => void signOut()} type="button">SIGN OUT</button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function LoadingBlock({ label }: { label: string }) {
  return <div className="loading-block" role="status">{label}<span aria-hidden="true">...</span></div>;
}

function AggregateReceipt({ label, strikes, automaticFine = 0, tone }: { label: string; strikes: number; automaticFine?: number; tone: "weekly" | "all-time" }) {
  return (
    <aside className={`aggregate-receipt ${tone}`} aria-label={`${label}: ${formatRupees(fineForStrikes(strikes) + automaticFine)}`}>
      <div className="receipt-copy">
        <span>THE GROUP RECEIPT</span>
        <h3>{label}</h3>
      </div>
      <div className="receipt-stat">
        <span>STRIKES</span>
        <strong>{strikes}</strong>
      </div>
      <div className="receipt-stat receipt-amount">
        <span>FINE TOTAL</span>
        <strong>{formatRupees(fineForStrikes(strikes) + automaticFine)}</strong>
        {automaticFine > 0 ? <small>Includes {formatRupees(automaticFine)} in end-of-day charges</small> : null}
      </div>
    </aside>
  );
}

export function ChallengeDashboard({
  users,
  today,
  initialData,
  initialNotice,
  initialWeekday,
  timeZone = "Asia/Kolkata",
}: {
  users: readonly ChallengeUser[];
  today: string;
  timeZone?: string;
  initialData: DailyResponse;
  initialNotice: string | null;
  initialWeekday: number | null;
}) {
  useEffect(() => {
    const checkDay = () => {
      if (todayInTimeZone(timeZone) !== today) window.location.reload();
    };
    const timer = window.setInterval(checkDay, 30_000);
    window.addEventListener("focus", checkDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", checkDay);
    };
  }, [today, timeZone]);

  const [view, setView] = useState<View>("daily");
  const [selectedDate, setSelectedDate] = useState(today);
  const [calendarDate, setCalendarDate] = useState(today);
  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [audit, setAudit] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<PendingAction>(null);
  const [session, setSession] = useState<SessionResponse>({
    admin: false,
    authenticated: false,
    allowed: false,
    email: null,
    user: null,
  });
  const [sessionLoading, setSessionLoading] = useState(true);
  const [showReporterModal, setShowReporterModal] = useState(false);
  const settingsRevision = useRef(0);
  const [challengeWeekday, setChallengeWeekday] = useState(initialWeekday);
  const [showAdmin, setShowAdmin] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [weekdayDraft, setWeekdayDraft] = useState(initialWeekday ?? 5);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const cachedDay = useScoreboardStore((state) => state.days[selectedDate]);
  const putDay = useScoreboardStore((state) => state.putDay);
  const updateUser = useScoreboardStore((state) => state.updateUser);
  const daily = cachedDay?.data
    ?? (selectedDate === initialData.date ? initialData : initialDaily(users, selectedDate));
  const reporter = session.user?.id ?? null;
  const dailyStrikeTotal = daily.counts.reduce((total, item) => total + item.count, 0);
  const dailyFineTotal = fineForStrikes(dailyStrikeTotal) + daily.counts.reduce((sum, row) => sum + (row.automatic_fine ?? 0), 0);
  const weeklyStrikeTotal = week?.users.reduce((total, item) => total + item.total, 0) ?? 0;
  const allTimeStrikeTotal = summary?.users.reduce((total, item) => total + item.total, 0) ?? 0;
  const challengeDayName = challengeWeekday === null ? "challenge day" : WEEKDAYS[challengeWeekday];
  const challengeActionsOpen = challengeWeekday !== null && canLogStrikeOnDate(selectedDate, today, challengeWeekday);
  const nextOpening = nextChallengeDay(today, challengeWeekday ?? 5);
  const challengeStatus = challengeWeekday === null
    ? "CHALLENGE SETTINGS ARE UNAVAILABLE. RELOAD TO TRY AGAIN."
    : challengeActionsOpen
      ? "THE JAR IS OPEN. EVERY SLIP COSTS ₹20 UNTIL MIDNIGHT."
      : isChallengeDay(today, challengeWeekday)
        ? "THE JAR IS OPEN TODAY — JUMP BACK TO TODAY TO LOG A STRIKE."
        : `JAR LOCKED. NEXT OPENING: ${formatLongDate(nextOpening).toUpperCase()}.`;

  useEffect(() => {
    const refreshSettings = () => {
      const revision = ++settingsRevision.current;
      void getJson<{ challengeWeekday: number }>("/api/settings")
        .then((data) => { if (revision === settingsRevision.current) setChallengeWeekday(data.challengeWeekday); })
        .catch(() => { if (revision === settingsRevision.current) setChallengeWeekday(null); });
    };
    refreshSettings();
    window.addEventListener("focus", refreshSettings);
    return () => window.removeEventListener("focus", refreshSettings);
  }, []);

  async function saveSettings() {
    setSavingSettings(true);
    try {
      const data = await getJson<{ challengeWeekday: number }>("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeWeekday: weekdayDraft }),
      });
      settingsRevision.current++;
      setChallengeWeekday(data.challengeWeekday);
      setNotice(`Challenge day saved. The jar now opens every ${WEEKDAYS[data.challengeWeekday]}.`);
      setShowAdmin(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the challenge day.");
    } finally {
      setSavingSettings(false);
    }
  }

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("auth_error")) {
      void Promise.resolve().then(() => setNotice("Google sign-in failed. Please try signing in again."));
    }
    const requestedView = new URLSearchParams(window.location.search).get("tab");
    if (requestedView !== "audit") return;
    void Promise.resolve().then(() => {
      setLoading(true);
      setView("audit");
    });
  }, []);

  const fetchDaily = useCallback(async (date: string, resetOrder = false) => {
    try {
      const data = await getJson<DailyResponse>(`/api/strikes?date=${date}`);
      putDay(data, { resetOrder });
      setNotice(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load this day.");
      if (!useScoreboardStore.getState().days[date]) {
        putDay(initialDaily(users, date), { resetOrder: true });
      }
    } finally {
      setLoading(false);
    }
  }, [putDay, users]);

  const refreshSession = useCallback(async (): Promise<SessionResponse> => {
    const data = await getJson<SessionResponse>("/api/session");
    setSession(data);
    return data;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getJson<SessionResponse>("/api/session")
      .then((data) => {
        if (cancelled) return;
        setSession(data);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setNotice(error instanceof Error ? error.message : "Could not check reporter access.");
        setShowReporterModal(true);
      })
      .finally(() => {
        if (!cancelled) setSessionLoading(false);
    });
    return () => { cancelled = true; };
  }, [refreshSession]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(useScoreboardStore.persist.rehydrate()).then(() => {
      if (cancelled) return;
      const state = useScoreboardStore.getState();
      if (!state.days[today]) state.putDay(initialData, { resetOrder: true });
      void fetchDaily(today, true);
    });
    return () => { cancelled = true; };
  }, [fetchDaily, initialData, today]);

  useEffect(() => {
    if (view !== "weekly") return;
    let cancelled = false;
    void getJson<WeekResponse>(`/api/strikes/week?start=${weekStart}`)
      .then((data) => {
        if (!cancelled) {
          setWeek(data);
          setNotice(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not load this week.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [view, weekStart]);

  useEffect(() => {
    if (view !== "all-time" || summary) return;
    let cancelled = false;
    void getJson<SummaryResponse>("/api/strikes/summary")
      .then((data) => {
        if (!cancelled) {
          setSummary(data);
          setNotice(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not load totals.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [summary, view]);

  useEffect(() => {
    if (view !== "audit" || audit) return;
    let cancelled = false;
    void getJson<AuditResponse>("/api/strikes/audit")
      .then((data) => {
        if (!cancelled) {
          setAudit(data);
          setNotice(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not load the audit trail.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [audit, view]);

  const reporterName = session.user?.name ?? null;

  const orderedDaily = useMemo(() => {
    const countMap = new Map(daily.counts.map((item) => [item.user_id, item]));
    const fallbackOrder = [...users]
      .map((user, index) => ({ userId: user.id, index, count: countMap.get(user.id)?.count ?? 0 }))
      .sort((a, b) => b.count - a.count || a.index - b.index)
      .map((item) => item.userId);
    const orderMap = new Map((cachedDay?.order ?? fallbackOrder).map((userId, index) => [userId, index]));
    return [...users]
      .map((user, index) => ({
        user,
        index,
        count: countMap.get(user.id)?.count ?? 0,
        automaticFine: countMap.get(user.id)?.automatic_fine ?? 0,
        latestEventId: countMap.get(user.id)?.latest_event_id ?? null,
      }))
      .sort((a, b) => (orderMap.get(a.user.id) ?? a.index) - (orderMap.get(b.user.id) ?? b.index));
  }, [cachedDay?.order, daily.counts, users]);

  function changeDate(date: string) {
    if (date > today) return;
    setLoading(true);
    setSelectedDate(date);
    setWeekStart(mondayOf(date));
    void fetchDaily(date, true);
  }

  function changeWeek(start: string) {
    setLoading(true);
    setWeek(null);
    setWeekStart(start);
  }

  function selectView(nextView: View) {
    if (nextView === view) return;
    if (nextView === "weekly" && !week) setLoading(true);
    if (nextView === "all-time" && !summary) setLoading(true);
    if (nextView === "audit" && !audit) setLoading(true);
    setView(nextView);
  }

  async function addStrike(userId: UserId) {
    if (pending) return;
    if (!challengeActionsOpen) {
      setNotice(challengeStatus);
      return;
    }
    if (!reporter) {
      setNotice("Sign in with your approved Google account before reporting a strike.");
      setShowReporterModal(true);
      return;
    }
    const actionDate = selectedDate;
    const previous = daily;
    const tempId = `pending-strike-${userId}`;
    setPending({ userId, kind: "add" });
    if (!useScoreboardStore.getState().days[actionDate]) putDay(previous, { resetOrder: true });
    updateUser(actionDate, userId, (item) => ({
      ...item,
      count: item.count + 1,
      latest_event_id: tempId,
    }));

    try {
      const result = await getJson<{ event: StrikeEvent }>("/api/strikes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, date: actionDate }),
      });
      updateUser(actionDate, userId, (item) =>
        item.latest_event_id === tempId
          ? { ...item, latest_event_id: result.event.id }
          : item,
      );
      setWeek(null);
      setSummary(null);
      setAudit(null);
      setNotice(`The jar heard that. ${formatRupees(STRIKE_FINE_RUPEES)} just joined the snack fund.`);
    } catch (error) {
      putDay(previous);
      if (error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) {
        void refreshSession();
        setShowReporterModal(true);
      }
      setNotice(error instanceof Error ? error.message : "Strike was not saved.");
    } finally {
      setPending(null);
    }
  }

  async function undoStrike(userId: UserId, eventId: string | null) {
    if (pending || !eventId || eventId.startsWith("pending-")) return;
    if (!challengeActionsOpen) {
      setNotice(challengeStatus);
      return;
    }
    if (!reporter) {
      setNotice("Sign in with your approved Google account before undoing a strike.");
      setShowReporterModal(true);
      return;
    }
    const actionDate = selectedDate;
    const previous = daily;
    setPending({ userId, kind: "undo" });
    if (!useScoreboardStore.getState().days[actionDate]) putDay(previous, { resetOrder: true });
    updateUser(actionDate, userId, (item) => ({
      ...item,
      count: Math.max(0, item.count - 1),
      latest_event_id: null,
    }));

    try {
      await getJson(`/api/strikes/${encodeURIComponent(eventId)}`, {
        method: "DELETE",
      });
      await fetchDaily(actionDate);
      setWeek(null);
      setSummary(null);
      setAudit(null);
      setNotice(`Plot twist: ${formatRupees(STRIKE_FINE_RUPEES)} escaped the jar. The record still remembers.`);
    } catch (error) {
      putDay(previous);
      if (error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) {
        void refreshSession();
        setShowReporterModal(true);
      }
      setNotice(error instanceof Error ? error.message : "Strike could not be undone.");
    } finally {
      setPending(null);
    }
  }

  const maxWeekStart = mondayOf(today);

  return (
    <main>
      <Tabs.Root value={view} onValueChange={(value) => selectView(value as View)}>
      <header className="site-header">
        <div className="header-copy">
          <p className="eyebrow"><span aria-hidden="true">●</span> EIGHT FRIENDS. ₹20 PER SLIP.</p>
          <h1>ZIP MY <span>MOUTH!</span></h1>
          <p className="lede">Every {challengeDayName}, foul language funds the chai.</p>
        </div>
        <div className="challenge-ticket">
          <span>THE WEEKLY CHALLENGE</span>
          <strong>{challengeDayName}</strong>
          <span>{formatRupees(STRIKE_FINE_RUPEES)} per slip</span>
        </div>
      </header>

      <section className="control-deck" aria-label="Scoreboard controls">
        <Tabs.List className="view-tabs" aria-label="Scoreboard views">
          {(["daily", "weekly", "all-time", "audit"] as View[]).map((tab) => (
            <Tabs.Tab
              value={tab}
              key={tab}
              className={view === tab ? "tab active" : "tab"}
            >
              {tab === "all-time" ? "ALL TIME" : tab === "audit" ? "HISTORY" : tab.toUpperCase()}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {process.env.NODE_ENV === "development" && (
          <Link href="/bets" className="tab bets-preview-link">BETS</Link>
        )}
        <div className="account-controls">
          {session.admin ? (
            <button className="identity-button pressable" onClick={() => {
              setWeekdayDraft(challengeWeekday ?? 5);
              setShowAdmin(!showAdmin);
            }} aria-expanded={showAdmin} type="button">ADMIN</button>
          ) : null}
          <NotificationControl
            onRequireSignIn={() => setShowReporterModal(true)}
            reporterAllowed={session.allowed}
          />
          <button className="identity-button pressable" disabled={sessionLoading} onClick={() => setShowReporterModal(true)}>
            {sessionLoading ? "CHECKING..." : reporterName ? <><strong>{reporterName}</strong> ↗</> : "SIGN IN ↗"}
          </button>
        </div>
      </section>

      {session.admin && showAdmin ? (
        <section className="admin-panel" aria-labelledby="admin-title">
          <h2 id="admin-title">CHALLENGE SETTINGS</h2>
          <p>Choose the weekly challenge day. Changes take effect immediately.</p>
          <form onSubmit={(event) => { event.preventDefault(); void saveSettings(); }}>
            <label htmlFor="challenge-weekday">Challenge day</label>
            <Select.Root value={weekdayDraft} disabled={savingSettings} onValueChange={(value) => {
              if (value !== null) setWeekdayDraft(value);
            }}>
              <Select.Trigger id="challenge-weekday" className="identity-button pressable weekday-trigger">
                <Select.Value>{WEEKDAYS[weekdayDraft]}</Select.Value>
                <Select.Icon aria-hidden="true">▾</Select.Icon>
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner sideOffset={6} alignItemWithTrigger={false} className="date-picker-position">
                  <Select.Popup className="weekday-popup">
                    <Select.List>
                      {WEEKDAYS.map((day, index) => (
                        <Select.Item key={day} value={index} className="weekday-item">
                          <Select.ItemText>{day}</Select.ItemText>
                          <Select.ItemIndicator aria-hidden="true">✓</Select.ItemIndicator>
                        </Select.Item>
                      ))}
                    </Select.List>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button className="identity-button pressable" type="submit" disabled={savingSettings}>{savingSettings ? "SAVING..." : "SAVE DAY"}</button>
          </form>
        </section>
      ) : null}

      {notice ? (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss message">×</button>
        </div>
      ) : null}

      {view === "daily" ? (
        <Tabs.Panel value="daily" className="view-section" aria-labelledby="daily-title">
          <div className="section-heading date-heading">
            <button className="square-button pressable" onClick={() => changeDate(addDays(selectedDate, -1))} aria-label="Previous day">
              <NavIcon direction="left" />
            </button>
            <div>
              <p className="kicker">DAILY SCOREBOARD</p>
              <h2 id="daily-title">{selectedDate === today ? "TODAY" : formatLongDate(selectedDate).toUpperCase()}</h2>
              <DatePicker date={selectedDate} today={today} onSelect={changeDate} />
              {selectedDate !== today ? <button className="today-button" onClick={() => changeDate(today)}>Back to today</button> : null}
            </div>
            <button
              className="square-button pressable"
              onClick={() => changeDate(addDays(selectedDate, 1))}
              disabled={selectedDate >= today}
              aria-label="Next day"
            >
              <NavIcon direction="right" />
            </button>
          </div>

          <div className={challengeActionsOpen ? "friday-pot open" : "friday-pot locked"}>
            <div className="pot-copy">
              <p className="kicker">{challengeDayName.toUpperCase()} FINE · {formatRupees(STRIKE_FINE_RUPEES)} PER STRIKE</p>
              <span className={challengeActionsOpen ? "jar-status live" : "jar-status"}>{challengeActionsOpen ? "Open for strikes" : selectedDate < today ? "Day closed" : "Jar closed"}</span>
              <h3>{potMood(dailyStrikeTotal)}</h3>
              <p className="pot-rule">{challengeStatus}</p>
            </div>
            <div className="chai-jar" aria-hidden="true"><span className="jar-lid" /><div className="jar-glass"><span className="jar-tea" /><span className="jar-label">CHAI<br />FUND<strong>₹</strong></span></div><span className="jar-coin">₹</span></div>
            <div className="pot-total">
              <span>DAY&apos;S POT</span>
              <strong key={`${selectedDate}-${dailyFineTotal}`}>{formatRupees(dailyFineTotal)}</strong>
              <small>{dailyStrikeTotal} {dailyStrikeTotal === 1 ? "STRIKE" : "STRIKES"}</small>
              <p className="fine-rule">₹20 per strike · ₹20 for a zero-strike challenge day after midnight</p>
            </div>
          </div>

          <div className="score-grid" aria-busy={loading}>
            {orderedDaily.map(({ user, count, latestEventId, automaticFine }) => {
              const isPending = pending?.userId === user.id;
              return (
                <article
                  className={count === 0 ? "score-card clean" : "score-card"}
                  key={user.id}
                  style={{ "--user-color": user.color } as React.CSSProperties}
                >
                  <div className="card-person">
                    <div className="avatar" aria-hidden="true">{personInitials(user.name)}</div>
                    <div>
                      <h3>{user.name}</h3>
                      <p>{count === 0 ? "Clean sheet" : "Into the chai fund"}</p>
                    </div>
                  </div>
                  <div className="count-zone">
                    <span className="strike-count" key={`${user.id}-${count}`}>{count}</span>
                    <span className="strike-label">STRIKES</span>
                    {automaticFine > 0 ? <small>{formatRupees(ZERO_STRIKE_FINE_RUPEES)} end-of-day charge</small> : null}
                    <strong className="person-fine">{formatRupees(fineForStrikes(count) + automaticFine)} DUE</strong>
                  </div>
                  {challengeActionsOpen ? <div className="card-actions">
                    <button
                      className="strike-button pressable"
                      onClick={() => void addStrike(user.id)}
                      disabled={Boolean(pending)}
                    >
                      {isPending && pending?.kind === "add"
                        ? "LOGGING..."
                        : reporter ? `+ STRIKE · ${formatRupees(STRIKE_FINE_RUPEES)}` : "SIGN IN TO ADD"}
                    </button>
                    <button
                      className="undo-button"
                      onClick={() => void undoStrike(user.id, latestEventId)}
                      disabled={Boolean(pending) || count === 0 || !latestEventId}
                    >
                      {isPending && pending?.kind === "undo"
                        ? "UNDOING..."
                        : reporter ? "UNDO LAST" : "SIGN IN TO UNDO"}
                    </button>
                  </div> : null}
                </article>
              );
            })}
          </div>
        </Tabs.Panel>
      ) : null}

      {view === "weekly" ? (
        <Tabs.Panel value="weekly" className="view-section" aria-labelledby="weekly-title">
          <div className="section-heading week-heading">
            <div>
              <p className="kicker">THE SEVEN-DAY RECEIPT</p>
              <h2 id="weekly-title">WEEK OF {formatShortDate(weekStart).toUpperCase()}</h2>
            </div>
            <div className="week-controls">
              <button className="square-button pressable" onClick={() => changeWeek(addDays(weekStart, -7))} aria-label="Previous week">
                <NavIcon direction="left" />
              </button>
              <button className="square-button pressable" onClick={() => changeWeek(addDays(weekStart, 7))} disabled={weekStart >= maxWeekStart} aria-label="Next week">
                <NavIcon direction="right" />
              </button>
            </div>
          </div>
          {loading && !week ? <LoadingBlock label="COUNTING THE DAMAGE" /> : null}
          {week ? (
            <>
              <AggregateReceipt label="THIS WEEK'S GROUP POT" strikes={weeklyStrikeTotal} automaticFine={week.users.reduce((sum, row) => sum + Object.values(row.automatic_fines ?? {}).reduce((a, b) => a + b, 0), 0)} tone="weekly" />
              <div className="challenge-calendar" aria-label="Weekly challenge calendar">
                {week.dates.map((date, index) => {
                  const strikes = week.users.reduce((sum, row) => sum + row.days[date], 0);
                  const fine = fineForStrikes(strikes) + week.users.reduce((sum, row) => sum + (row.automatic_fines?.[date] ?? 0), 0);
                  const activeDate = week.dates.includes(calendarDate) ? calendarDate : week.dates[0];
                  return (
                    <button className={"calendar-day" + (date === activeDate ? " selected" : "") + (date === today ? " is-today" : "")}
                      key={date} onClick={() => setCalendarDate(date)} aria-pressed={date === activeDate}>
                      <span>{DAY_NAMES[index]}</span><strong>{date.slice(8)}</strong>
                      <small>{date === today ? "Today" : date > today ? "Upcoming" : "Closed"}</small>
                      <b>{formatRupees(fine)}</b><span>{strikes} strikes</span>
                    </button>
                  );
                })}
              </div>
              <section className="calendar-detail" aria-label="Selected day contributions">
                <div className="calendar-detail-heading">
                  <div><p className="kicker">DAY BREAKDOWN</p><h3>{formatLongDate(week.dates.includes(calendarDate) ? calendarDate : week.dates[0])}</h3></div>
                  <button className="identity-button pressable" disabled={(week.dates.includes(calendarDate) ? calendarDate : week.dates[0]) > today} onClick={() => {
                    changeDate(week.dates.includes(calendarDate) ? calendarDate : week.dates[0]); selectView("daily");
                  }}>Open day ↗</button>
                </div>
                <div className="calendar-people">
                  {week.users.map(row => {
                    const user = users.find(person => person.id === row.user_id)!;
                    const date = week.dates.includes(calendarDate) ? calendarDate : week.dates[0];
                    const charge = row.automatic_fines?.[date] ?? 0;
                    return <div className="calendar-person" key={row.user_id} style={{ "--user-color": user.color } as React.CSSProperties}>
                      <span className="calendar-avatar">{personInitials(user.name)}</span><div><strong>{user.name}</strong><small>{charge ? "End-of-day charge" : row.days[date] + " strikes"}</small></div><b>{formatRupees(fineForStrikes(row.days[date]) + charge)}</b>
                    </div>;
                  })}
                </div>
              </section>
              <details className="weekly-comparison"><summary>Compare the full week</summary>
              <div className="week-table-wrap">
                <table className="week-table">
                <thead>
                  <tr>
                    <th>NAME</th>
                    {week.dates.map((date, index) => (
                      <th className={date === today ? "today-cell" : ""} key={date}>
                        {DAY_NAMES[index]}<small>{date.slice(8)}</small>
                      </th>
                    ))}
                    <th>TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {week.users.map((row) => {
                    const user = users.find((person) => person.id === row.user_id);
                    if (!user) return null;
                    return (
                      <tr key={row.user_id} style={{ "--user-color": user.color } as React.CSSProperties}>
                        <th><span className="table-dot" />{user.name}</th>
                        {week.dates.map((date) => (
                          <td className={date === today ? "today-cell" : ""} key={date}>
                            <span className={row.days[date] === 0 ? "zero-count" : ""}>{row.days[date]}</span>
                            <small className={row.days[date] === 0 && !(row.automatic_fines?.[date]) ? "cell-fine zero-count" : "cell-fine"}>
                              {formatRupees(fineForStrikes(row.days[date]) + (row.automatic_fines?.[date] ?? 0))}
                            </small>
                          </td>
                        ))}
                        <td className="week-total">{row.total}<small>{formatRupees(fineForStrikes(row.total) + Object.values(row.automatic_fines ?? {}).reduce((a, b) => a + b, 0))}</small></td>
                      </tr>
                    );
                  })}
                </tbody>
                </table>
              </div>
              </details>
            </>
          ) : null}
        </Tabs.Panel>
      ) : null}

      {view === "all-time" ? (
        <Tabs.Panel value="all-time" className="view-section" aria-labelledby="all-time-title">
          <div className="section-heading">
            <div>
              <p className="kicker">THE PERMANENT RECORD</p>
              <h2 id="all-time-title">ALL-TIME TALLY</h2>
            </div>
          </div>
          {loading && !summary ? <LoadingBlock label="OPENING THE ARCHIVES" /> : null}
          {summary ? (
            <>
              <AggregateReceipt label="ALL-TIME GROUP POT" strikes={allTimeStrikeTotal} automaticFine={summary.users.reduce((sum, row) => sum + (row.automatic_fine ?? 0), 0)} tone="all-time" />
              <p className="summary-note">
                CLEANEST STREAK = longest run of strike-free days
                {summary.challenge_start ? ` since ${formatShortDate(summary.challenge_start)}` : ". The clock starts with the first strike"}.
              </p>
              <div className="summary-grid">
                {summary.users
                  .map((row) => ({ row, user: users.find((person) => person.id === row.user_id)! }))
                  .sort((a, b) => b.row.total - a.row.total)
                  .map(({ row, user }) => (
                    <article className="summary-card" key={user.id} style={{ "--user-color": user.color } as React.CSSProperties}>
                      <div className="summary-person"><span>{personInitials(user.name)}</span><h3>{user.name}</h3></div>
                      <dl>
                        <div><dt>TOTAL STRIKES</dt><dd>{row.total}</dd></div>
                        <div><dt>TOTAL FINE</dt><dd>{formatRupees(fineForStrikes(row.total) + (row.automatic_fine ?? 0))}</dd></div>
                        <div><dt>CLEANEST STREAK</dt><dd>{row.cleanest_streak}<small>DAYS</small></dd></div>
                      </dl>
                    </article>
                  ))}
              </div>
            </>
          ) : null}
        </Tabs.Panel>
      ) : null}

      {view === "audit" ? (
        <Tabs.Panel value="audit" className="view-section" aria-labelledby="audit-title">
          <div className="section-heading">
            <div>
              <p className="kicker">WHO SAID WHAT, AND WHO CALLED IT</p>
              <h2 id="audit-title">AUDIT TRAIL</h2>
            </div>
          </div>
          {loading && !audit ? <LoadingBlock label="PULLING THE RECEIPTS" /> : null}
          {audit?.events.length === 0 ? (
            <div className="audit-empty">
              <strong>NO RECEIPTS YET.</strong>
              <p>The first strike will leave a permanent entry here.</p>
            </div>
          ) : null}
          {audit?.events.length ? (
            <ol className="audit-list">
              {audit.events.map((event) => {
                const target = users.find((user) => user.id === event.user_id);
                if (!target) return null;
                const reporterName = users.find((user) => user.id === event.reported_by)?.name
                  ?? event.reported_by
                  ?? "Unknown reporter";
                const isUndo = Boolean(event.reversal_of || event.id.startsWith("undo:"));
                return (
                  <li
                    className={isUndo ? "audit-row undo" : "audit-row strike"}
                    key={event.id}
                    style={{ "--user-color": target.color } as React.CSSProperties}
                  >
                    <span className="audit-stamp">{isUndo ? "UNDO · −₹20" : "STRIKE · +₹20"}</span>
                    <div className="audit-copy">
                      <h3>{target.name}</h3>
                      <p>{isUndo ? "Reversed" : "Reported"} by <strong>{reporterName}</strong></p>
                    </div>
                    <dl>
                      <div><dt>CHALLENGE DAY</dt><dd>{formatShortDate(event.date)}</dd></div>
                      <div><dt>LOGGED AT</dt><dd>{formatAuditTimestamp(event.created_at)}</dd></div>
                    </dl>
                  </li>
                );
              })}
            </ol>
          ) : null}
        </Tabs.Panel>
      ) : null}

      <footer>
        <p>KEEP IT CLEAN. KEEP IT HONEST.</p>
        <span>PUBLIC SCOREBOARD / VERIFIED REPORTERS</span>
      </footer>

      {showReporterModal ? (
        <SignInModal
          onClose={() => setShowReporterModal(false)}
          onSessionChanged={async () => {
            const nextSession = await refreshSession();
            setShowReporterModal(false);
            setNotice(nextSession.user
              ? `Signed in as ${nextSession.user.name}. Reports are now audited.`
              : "Signed out. The scoreboard is still available in read-only mode.");
          }}
          session={session}
        />
      ) : null}
      </Tabs.Root>
    </main>
  );
}
