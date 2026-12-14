import { CalendarDateTime, fromDate } from "@internationalized/date";
import * as rrulePkg from "rrule";

const rruleModule = (rrulePkg as unknown as { default?: typeof rrulePkg }).default ?? rrulePkg;
const { RRule } = rruleModule;

export type RecurrenceInput = {
  frequency: "daily" | "weekly";
  interval: number;
  weekdays?: number[];
  until?: string | null;
  count?: number;
};

const dayCodes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function buildRule(input: { startsAt: Date; timezone: string; recurrence: RecurrenceInput }) {
  const localStart = fromDate(input.startsAt, input.timezone);
  const floatingStart = new Date(
    Date.UTC(
      localStart.year,
      localStart.month - 1,
      localStart.day,
      localStart.hour,
      localStart.minute,
      0,
      0,
    ),
  );

  const parts = [
    `FREQ=${input.recurrence.frequency.toUpperCase()}`,
    `INTERVAL=${input.recurrence.interval}`,
  ];

  if (input.recurrence.frequency === "weekly") {
    const weekdays =
      input.recurrence.weekdays && input.recurrence.weekdays.length > 0
        ? input.recurrence.weekdays
        : [floatingStart.getUTCDay()];
    parts.push(`BYDAY=${weekdays.map((day) => dayCodes[day]).join(",")}`);
  }

  if (input.recurrence.until) {
    parts.push(`UNTIL=${input.recurrence.until.replaceAll("-", "")}T235959Z`);
  } else if (input.recurrence.count) {
    parts.push(`COUNT=${input.recurrence.count}`);
  }

  const rrule = parts.join(";");
  const rule = new RRule({
    ...RRule.parseString(rrule),
    dtstart: floatingStart,
  });

  return { rrule, rule, localStart, floatingStart };
}

export function generateSeriesOccurrences(input: {
  startsAt: Date;
  timezone: string;
  durationMinutes: number;
  recurrence: RecurrenceInput;
  maxOccurrences?: number;
}) {
  const { rrule, rule, floatingStart } = buildRule(input);
  const horizonBase = new Date(
    Math.max(Date.now(), input.startsAt.getTime()) + 90 * 24 * 60 * 60 * 1000,
  );
  const localHorizon = fromDate(horizonBase, input.timezone);
  const floatingHorizon = new Date(
    Date.UTC(localHorizon.year, localHorizon.month - 1, localHorizon.day, 23, 59, 59, 999),
  );

  const maxOccurrences = input.maxOccurrences ?? 200;
  const occurrences = rule
    .between(floatingStart, floatingHorizon, true)
    .slice(0, maxOccurrences)
    .map((occurrence) => {
      const local = new CalendarDateTime(
        occurrence.getUTCFullYear(),
        occurrence.getUTCMonth() + 1,
        occurrence.getUTCDate(),
        occurrence.getUTCHours(),
        occurrence.getUTCMinutes(),
        0,
      ).toDate(input.timezone);
      return {
        startsAt: local,
        endsAt: new Date(local.getTime() + input.durationMinutes * 60_000),
      };
    });

  return {
    rrule,
    summary: rule.toText(),
    occurrences,
  };
}

export function describeRRule(rrule: string): string {
  try {
    return RRule.fromString(rrule).toText();
  } catch {
    return rrule;
  }
}
