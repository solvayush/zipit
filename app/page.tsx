import { ChallengeDashboard } from "@/components/challenge-dashboard";
import { aggregateDay } from "@/lib/aggregate";
import { todayInTimeZone } from "@/lib/dates";
import { readDay } from "@/lib/scoreboard-reads";
import { getChallengeWeekday } from "@/lib/settings";
import { USERS } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function Home() {
  const today = todayInTimeZone();
  let initialData = aggregateDay([], today);
  let initialWeekday: number | null = null;
  let initialNotice: string | null = null;

  try {
    const [day, weekday] = await Promise.all([readDay(today), getChallengeWeekday()]);
    initialData = day;
    initialWeekday = weekday;
  } catch {
    initialNotice = "The scoreboard could not connect to its database.";
  }

  return (
    <ChallengeDashboard
      users={USERS}
      today={today}
      timeZone={process.env.CHALLENGE_TIME_ZONE || "Asia/Kolkata"}
      initialData={initialData}
      initialNotice={initialNotice}
      initialWeekday={initialWeekday}
    />
  );
}
