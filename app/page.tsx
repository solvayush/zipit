import { ChallengeDashboard } from "@/components/challenge-dashboard";
import { aggregateDay } from "@/lib/aggregate";
import { todayInTimeZone } from "@/lib/dates";
import { readEvents } from "@/lib/events";
import { USERS } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function Home() {
  const today = todayInTimeZone();
  let initialData = aggregateDay([], today);
  let initialNotice: string | null = null;

  try {
    initialData = aggregateDay(await readEvents(), today);
  } catch {
    initialNotice = "The scoreboard is not connected to Neon yet.";
  }

  return (
    <ChallengeDashboard
      users={USERS}
      today={today}
      initialData={initialData}
      initialNotice={initialNotice}
    />
  );
}
