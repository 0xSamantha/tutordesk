export function isValidIanaTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function formatInTimeZone(
  instant: Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const hasExplicitFields = Object.keys(options).some((key) =>
    [
      "dateStyle",
      "timeStyle",
      "weekday",
      "era",
      "year",
      "month",
      "day",
      "hour",
      "minute",
      "second",
      "timeZoneName",
    ].includes(key),
  );

  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    ...(hasExplicitFields ? {} : { dateStyle: "medium", timeStyle: "short" }),
    ...options,
  }).format(instant);
}
