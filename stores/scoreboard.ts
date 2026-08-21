"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { DailyResponse, DailyUserCount } from "@/lib/types";
import type { UserId } from "@/lib/users";

type CachedDay = {
  data: DailyResponse;
  order: UserId[];
  cachedAt: number;
};

type ScoreboardState = {
  days: Record<string, CachedDay>;
  putDay: (data: DailyResponse, options?: { resetOrder?: boolean }) => void;
  updateUser: (
    date: string,
    userId: UserId,
    update: (count: DailyUserCount) => DailyUserCount,
  ) => void;
};

function rankedOrder(data: DailyResponse): UserId[] {
  return data.counts
    .map((count, index) => ({ count, index }))
    .sort((a, b) => b.count.count - a.count.count || a.index - b.index)
    .map(({ count }) => count.user_id);
}

export const useScoreboardStore = create<ScoreboardState>()(
  persist(
    (set) => ({
      days: {},
      putDay: (data, options) => set((state) => {
        const current = state.days[data.date];
        return {
          days: {
            ...state.days,
            [data.date]: {
              data,
              order: !current || options?.resetOrder ? rankedOrder(data) : current.order,
              cachedAt: Date.now(),
            },
          },
        };
      }),
      updateUser: (date, userId, update) => set((state) => {
        const current = state.days[date];
        if (!current) return state;
        return {
          days: {
            ...state.days,
            [date]: {
              ...current,
              data: {
                ...current.data,
                counts: current.data.counts.map((count) =>
                  count.user_id === userId ? update(count) : count,
                ),
              },
              cachedAt: Date.now(),
            },
          },
        };
      }),
    }),
    {
      name: "zip-it-scoreboard:v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ days: state.days }),
      skipHydration: true,
      version: 1,
    },
  ),
);
