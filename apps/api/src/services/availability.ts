import { fromDate, getDayOfWeek, toCalendarDate } from "@internationalized/date";
import { listAvailability } from "../repositories/availability";

function timeToMinutes(value: string): number {
  const [hours = "0", minutes = "0"] = value.split(":");
  return Number(hours) * 60 + Number(minutes);
}

type AvailabilityData = Awaited<ReturnType<typeof listAvailability>>;

export function checkAvailabilityAgainst(
  input: {
    startsAt: Date;
    endsAt: Date;
    timezone: string;
  },
  { rules, exceptions }: AvailabilityData,
): { allowed: boolean; reason?: string } {
  const start = fromDate(input.startsAt, input.timezone);
  const end = fromDate(input.endsAt, input.timezone);

  if (start.year !== end.year || start.month !== end.month || start.day !== end.day) {
    return { allowed: false, reason: "Lessons must start and end on the same local day." };
  }

  const dateKey = toCalendarDate(start).toString();
  const startMinutes = start.hour * 60 + start.minute;
  const endMinutes = end.hour * 60 + end.minute;
  const weekday = getDayOfWeek(toCalendarDate(start), "en-US");
  const dateExceptions = exceptions.filter((exception) => exception.date === dateKey);

  for (const exception of dateExceptions) {
    const hasWindow = Boolean(exception.startTime && exception.endTime);
    const exceptionStart = exception.startTime ? timeToMinutes(exception.startTime) : null;
    const exceptionEnd = exception.endTime ? timeToMinutes(exception.endTime) : null;
    const overlaps =
      exceptionStart !== null &&
      exceptionEnd !== null &&
      startMinutes < exceptionEnd &&
      endMinutes > exceptionStart;
    const contained =
      exceptionStart !== null &&
      exceptionEnd !== null &&
      startMinutes >= exceptionStart &&
      endMinutes <= exceptionEnd;

    if (exception.kind === "unavailable") {
      if (!hasWindow || overlaps) {
        return { allowed: false, reason: "That date is marked unavailable." };
      }
    } else if (!hasWindow || contained) {
      return { allowed: true };
    }
  }

  if (rules.length === 0) {
    return { allowed: true };
  }

  const matchingRule = rules.find((rule) => {
    if (rule.weekday !== weekday) return false;
    if (rule.effectiveFrom && dateKey < rule.effectiveFrom) return false;
    if (rule.effectiveTo && dateKey > rule.effectiveTo) return false;

    const ruleStart = timeToMinutes(rule.startTime);
    const ruleEnd = timeToMinutes(rule.endTime);
    return startMinutes >= ruleStart && endMinutes <= ruleEnd;
  });

  if (!matchingRule) {
    return {
      allowed: false,
      reason: "That time is outside the tutor’s weekly availability.",
    };
  }

  return { allowed: true };
}

export async function checkAvailability(input: {
  workspaceId: string;
  tutorUserId: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
}): Promise<{ allowed: boolean; reason?: string }> {
  const data = await listAvailability(input.workspaceId, input.tutorUserId);
  return checkAvailabilityAgainst(input, data);
}
