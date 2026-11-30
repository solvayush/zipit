import "server-only";

import { getDatabase } from "@/lib/db";
import { DEFAULT_CHALLENGE_WEEKDAY } from "@/lib/game";

export async function getChallengeWeekday(): Promise<number> {
  const rows = await getDatabase()<{ challenge_weekday: number }[]>`
    select challenge_weekday from public.challenge_settings where id = 'challenge'
  `;
  return rows[0]?.challenge_weekday ?? DEFAULT_CHALLENGE_WEEKDAY;
}

export async function saveChallengeWeekday(weekday: number, email: string): Promise<void> {
  await getDatabase()`
    insert into public.challenge_settings (id, challenge_weekday, updated_by)
    values ('challenge', ${weekday}, ${email})
    on conflict (id) do update set challenge_weekday = excluded.challenge_weekday,
      updated_at = now(), updated_by = excluded.updated_by
  `;
}
