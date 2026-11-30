"use client";

import { Popover } from "@base-ui/react/popover";
import { useState } from "react";
import { addDays, mondayOf } from "@/lib/dates";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const dateName = new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone: "UTC" });

function shiftMonth(month: string, offset: number) {
  const first = new Date(month + "T00:00:00Z");
  first.setUTCMonth(first.getUTCMonth() + offset);
  return first.toISOString().slice(0, 10);
}

export function DatePicker({ date, today, onSelect }: { date: string; today: string; onSelect: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(date.slice(0, 7) + "-01");
  const start = mondayOf(month);
  const nextMonth = shiftMonth(month, 1);

  return (
    <Popover.Root open={open} onOpenChange={(next) => {
      if (next) setMonth(date.slice(0, 7) + "-01");
      setOpen(next);
    }}>
      <Popover.Trigger className="identity-button pressable">Choose date</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} className="date-picker-position">
          <Popover.Popup className="date-picker">
            <div className="date-picker-head">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
              <Popover.Title aria-live="polite">{monthName.format(new Date(month))}</Popover.Title>
              <button type="button" aria-label="Next month" disabled={nextMonth > today} onClick={() => setMonth(nextMonth)}>›</button>
            </div>
            <div className="date-picker-days">
              {days.map((day) => <span key={day}>{day}</span>)}
              {Array.from({ length: 42 }, (_, index) => {
                const day = addDays(start, index);
                return day < month || day >= nextMonth ? <span key={day} /> : (
                  <button key={day} type="button" aria-label={dateName.format(new Date(day))}
                    aria-pressed={day === date} aria-current={day === today ? "date" : undefined}
                    disabled={day > today} onClick={() => { onSelect(day); setOpen(false); }}>
                    {Number(day.slice(-2))}
                  </button>
                );
              })}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
