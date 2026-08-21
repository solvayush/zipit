"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { authClient } from "@/lib/auth-client";
import { addDays, mondayOf } from "@/lib/dates";
import type {
  DailyResponse,
  StrikeEvent,
  SummaryResponse,
  WeekResponse,
} from "@/lib/types";
import type { ChallengeUser, UserId } from "@/lib/users";
import { useScoreboardStore } from "@/stores/scoreboard";

type View = "daily" | "weekly" | "all-time";
type PendingAction = { userId: UserId; kind: "add" | "undo" } | null;
type SessionUser = { id: UserId; name: string };
type SessionResponse = {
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

function personInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function NavIcon({ direction }: { direction: "left" | "right" }) {
  return <span aria-hidden="true">{direction === "left" ? "←" : "→"}</span>;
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
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/",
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
      const result = await authClient.signOut();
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

export function ChallengeDashboard({
  users,
  today,
  initialData,
  initialNotice,
}: {
  users: readonly ChallengeUser[];
  today: string;
  initialData: DailyResponse;
  initialNotice: string | null;
}) {
  const [view, setView] = useState<View>("daily");
  const [selectedDate, setSelectedDate] = useState(today);
  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<PendingAction>(null);
  const [session, setSession] = useState<SessionResponse>({
    authenticated: false,
    allowed: false,
    email: null,
    user: null,
  });
  const [sessionLoading, setSessionLoading] = useState(true);
  const [showReporterModal, setShowReporterModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const cachedDay = useScoreboardStore((state) => state.days[selectedDate]);
  const putDay = useScoreboardStore((state) => state.putDay);
  const updateUser = useScoreboardStore((state) => state.updateUser);
  const daily = cachedDay?.data
    ?? (selectedDate === initialData.date ? initialData : initialDaily(users, selectedDate));
  const reporter = session.user?.id ?? null;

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
    const authResult = await authClient.getSession();
    if (authResult.error) {
      throw new Error(authResult.error.message || "Google session could not be verified.");
    }
    const data = await getJson<SessionResponse>("/api/session");
    setSession(data);
    return data;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void authClient.getSession()
      .then((authResult) => {
        if (authResult.error) {
          throw new Error(authResult.error.message || "Google session could not be verified.");
        }
        return getJson<SessionResponse>("/api/session");
      })
      .then((data) => {
        if (cancelled) return;
        setSession(data);
        setShowReporterModal(!data.allowed);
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
    setView(nextView);
  }

  async function addStrike(userId: UserId) {
    if (pending) return;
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
      setNotice("Strike logged. The swear jar heard that one.");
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
      setNotice("Strike undone. The record stays in the history.");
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
      <header className="site-header">
        <div className="header-copy">
          <p className="eyebrow"><span aria-hidden="true">●</span> EIGHT FRIENDS. ZERO EXCUSES.</p>
          <h1>ZIP<br />IT!</h1>
          <p className="lede">A very public scoreboard for keeping the language clean.</p>
        </div>
        <div className="hero-stamp" aria-label="No abuse day challenge">
          <span>NO</span>
          <strong>ABUSE</strong>
          <span>DAY</span>
        </div>
      </header>

      <section className="control-deck" aria-label="Scoreboard controls">
        <nav className="view-tabs" aria-label="Scoreboard views">
          {(["daily", "weekly", "all-time"] as View[]).map((tab) => (
            <button
              key={tab}
              className={view === tab ? "tab active" : "tab"}
              onClick={() => selectView(tab)}
              aria-pressed={view === tab}
            >
              {tab === "all-time" ? "ALL TIME" : tab.toUpperCase()}
            </button>
          ))}
        </nav>
        <button className="identity-button pressable" disabled={sessionLoading} onClick={() => setShowReporterModal(true)}>
          {sessionLoading ? "CHECKING REPORTER..." : reporterName ? <>REPORTING AS <strong>{reporterName}</strong> ↗</> : "SIGN IN TO REPORT ↗"}
        </button>
      </section>

      {notice ? (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss message">×</button>
        </div>
      ) : null}

      {view === "daily" ? (
        <section className="view-section" aria-labelledby="daily-title">
          <div className="section-heading date-heading">
            <button className="square-button pressable" onClick={() => changeDate(addDays(selectedDate, -1))} aria-label="Previous day">
              <NavIcon direction="left" />
            </button>
            <div>
              <p className="kicker">DAILY DAMAGE</p>
              <h2 id="daily-title">{selectedDate === today ? "TODAY" : formatLongDate(selectedDate).toUpperCase()}</h2>
              <label className="date-jump">
                JUMP TO
                <input
                  type="date"
                  value={selectedDate}
                  max={today}
                  onChange={(event) => changeDate(event.target.value)}
                />
              </label>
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

          <div className="score-grid" aria-busy={loading}>
            {orderedDaily.map(({ user, count, latestEventId }, rank) => {
              const isPending = pending?.userId === user.id;
              return (
                <article
                  className={count === 0 ? "score-card clean" : "score-card"}
                  key={user.id}
                  style={{ "--user-color": user.color } as React.CSSProperties}
                >
                  <div className="rank-tag">#{rank + 1}</div>
                  <div className="card-person">
                    <div className="avatar" aria-hidden="true">{personInitials(user.name)}</div>
                    <div>
                      <h3>{user.name}</h3>
                      <p>{count === 0 ? "CLEAN SHEET" : count === 1 ? "ONE SLIP-UP" : "MOUTH ON FIRE"}</p>
                    </div>
                  </div>
                  <div className="count-zone">
                    <span className="strike-count" key={`${user.id}-${count}`}>{count}</span>
                    <span className="strike-label">STRIKES</span>
                  </div>
                  <div className="card-actions">
                    <button
                      className="strike-button pressable"
                      onClick={() => void addStrike(user.id)}
                      disabled={Boolean(pending)}
                    >
                      {isPending && pending?.kind === "add" ? "LOGGING..." : reporter ? "+ ADD STRIKE" : "SIGN IN TO ADD"}
                    </button>
                    <button
                      className="undo-button"
                      onClick={() => void undoStrike(user.id, latestEventId)}
                      disabled={Boolean(pending) || count === 0 || !latestEventId}
                    >
                      {isPending && pending?.kind === "undo" ? "UNDOING..." : reporter ? "UNDO LAST" : "SIGN IN TO UNDO"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {view === "weekly" ? (
        <section className="view-section" aria-labelledby="weekly-title">
          <div className="section-heading week-heading">
            <div>
              <p className="kicker">THE SEVEN-DAY RECEIPT</p>
              <h2 id="weekly-title">WEEK OF {formatShortDate(weekStart).toUpperCase()}</h2>
            </div>
            <div className="week-controls">
              <button className="square-button pressable" onClick={() => changeWeek(addDays(weekStart, -7))} aria-label="Previous week">←</button>
              <button className="square-button pressable" onClick={() => changeWeek(addDays(weekStart, 7))} disabled={weekStart >= maxWeekStart} aria-label="Next week">→</button>
            </div>
          </div>
          {loading && !week ? <LoadingBlock label="COUNTING THE DAMAGE" /> : null}
          {week ? (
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
                          </td>
                        ))}
                        <td className="week-total">{row.total}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {view === "all-time" ? (
        <section className="view-section" aria-labelledby="all-time-title">
          <div className="section-heading">
            <div>
              <p className="kicker">THE PERMANENT RECORD</p>
              <h2 id="all-time-title">ALL-TIME TALLY</h2>
            </div>
          </div>
          {loading && !summary ? <LoadingBlock label="OPENING THE ARCHIVES" /> : null}
          {summary ? (
            <>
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
                        <div><dt>CLEANEST STREAK</dt><dd>{row.cleanest_streak}<small>DAYS</small></dd></div>
                      </dl>
                    </article>
                  ))}
              </div>
            </>
          ) : null}
        </section>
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
    </main>
  );
}
