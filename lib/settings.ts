import "server-only";

import { getDatabase } from "@/lib/db";
import { todayInTimeZone } from "@/lib/dates";
import { DEFAULT_CHALLENGE_WEEKDAY } from "@/lib/game";

export async function getChallengeWeekday(): Promise<number> {
  const rows = await getDatabase()<{ challenge_weekday: number }[]>`
    select challenge_weekday from public.challenge_settings where id = 'challenge'
  `;
  return rows[0]?.challenge_weekday ?? DEFAULT_CHALLENGE_WEEKDAY;
}

export async function saveChallengeWeekday(weekday: number, email: string): Promise<void> {
  await getDatabase().begin(async (sql) => {
    await sql`
      insert into public.challenge_settings (id, challenge_weekday, updated_by)
      values ('challenge', ${weekday}, ${email})
      on conflict (id) do update set challenge_weekday = excluded.challenge_weekday,
        updated_at = now(), updated_by = excluded.updated_by
    `;
    await sql`
      insert into public.challenge_schedule (effective_date, challenge_weekday)
      values (${todayInTimeZone()}, ${weekday})
      on conflict (effective_date) do update set challenge_weekday = excluded.challenge_weekday
    `;
  });
}
