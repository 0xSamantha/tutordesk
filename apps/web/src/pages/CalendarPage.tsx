import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type CalendarDate,
  fromDate,
  startOfWeek,
  toCalendarDate,
  today,
} from "@internationalized/date";
import { Link } from "react-router";
import { AppShell } from "../components/AppShell";
import { apiFetch } from "../lib/api";
import type {
  LessonListItem,
  LessonsResponse,
  LessonSeries,
  LessonSeriesResponse,
  MeResponse,
} from "../lib/types";

const dayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short" });

function formatTime(hour: number, minute: number): string {
  const date = new Date(2020, 0, 1, hour, minute);
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function lessonTime(lesson: LessonListItem, timezone: string) {
  const start = fromDate(new Date(lesson.startsAt), timezone);
  const end = fromDate(new Date(lesson.endsAt), timezone);
  return `${formatTime(start.hour, start.minute)}–${formatTime(end.hour, end.minute)}`;
}

function lessonDayKey(lesson: LessonListItem, timezone: string): string {
  return toCalendarDate(fromDate(new Date(lesson.startsAt), timezone)).toString();
}

function formatSeriesStart(series: LessonSeries, timezone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(series.dtstart));
}

function SeriesPanel({ timezone }: { timezone: string }) {
  const queryClient = useQueryClient();
  const [endingId, setEndingId] = useState<string | null>(null);
  const series = useQuery({
    queryKey: ["lesson-series"],
    queryFn: () => apiFetch<LessonSeriesResponse>("/api/v1/lesson-series"),
  });

  const endSeries = useMutation({
    mutationFn: (seriesId: string) =>
      apiFetch(`/api/v1/lesson-series/${seriesId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["lesson-series"] });
      await queryClient.invalidateQueries({ queryKey: ["lessons"] });
      setEndingId(null);
    },
  });

  const active = series.data?.series.filter((item) => item.status === "active") ?? [];

  if (series.isLoading || active.length === 0) {
    return null;
  }

  return (
    <section className="panel series-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Recurring</p>
          <h2>Active series</h2>
        </div>
      </div>
      <div className="panel-body">
        <ul className="series-list">
          {active.map((item) => (
            <li className="series-row" key={item.id}>
              <div>
                <strong>
                  {item.studentFirstName} {item.studentLastInitial}.
                </strong>
                <p>
                  {item.summary} · starts {formatSeriesStart(item, timezone)}
                </p>
                <p>
                  {item.durationMinutes} minutes ·{" "}
                  {item.mode === "online" ? "Online" : item.location || "In person"}
                </p>
              </div>
              {endingId === item.id ? (
                <div className="confirm-row">
                  <button
                    className="button button-danger button-small"
                    type="button"
                    disabled={endSeries.isPending}
                    onClick={() => endSeries.mutate(item.id)}
                  >
                    {endSeries.isPending ? "Ending…" : "End series"}
                  </button>
                  <button
                    className="button button-quiet button-small"
                    type="button"
                    onClick={() => setEndingId(null)}
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  className="button button-quiet button-small"
                  type="button"
                  onClick={() => setEndingId(item.id)}
                >
                  End series
                </button>
              )}
            </li>
          ))}
        </ul>
        {endSeries.error ? (
          <p className="form-error" role="alert">
            {endSeries.error instanceof Error
              ? endSeries.error.message
              : "The series could not be ended."}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function CalendarBoard({ timezone }: { timezone: string }) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today(timezone), "en-US", "mon"));

  const from = weekStart.toDate(timezone).toISOString();
  const to = weekStart.add({ days: 7 }).toDate(timezone).toISOString();
  const lessons = useQuery({
    queryKey: ["lessons", from, to],
    queryFn: () =>
      apiFetch<LessonsResponse>(
        `/api/v1/lessons?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
  });

  const days: CalendarDate[] = Array.from({ length: 7 }, (_, index) =>
    weekStart.add({ days: index }),
  );
  const todayKey = today(timezone).toString();
  const lessonsByDay = new Map<string, LessonListItem[]>();

  for (const lesson of lessons.data?.lessons ?? []) {
    const key = lessonDayKey(lesson, timezone);
    const list = lessonsByDay.get(key) ?? [];
    list.push(lesson);
    lessonsByDay.set(key, list);
  }

  const weekLabel = `${new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    month: "short",
    day: "numeric",
  }).format(weekStart.toDate(timezone))} – ${new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(weekStart.add({ days: 6 }).toDate(timezone))}`;

  return (
    <>
      <div className="calendar-toolbar">
        <div className="segmented">
          <button
            className="segment"
            type="button"
            aria-label="Previous week"
            onClick={() => setWeekStart(weekStart.add({ days: -7 }))}
          >
            ←
          </button>
          <button
            className="segment"
            type="button"
            onClick={() => setWeekStart(startOfWeek(today(timezone), "en-US", "mon"))}
          >
            This week
          </button>
          <button
            className="segment"
            type="button"
            aria-label="Next week"
            onClick={() => setWeekStart(weekStart.add({ days: 7 }))}
          >
            →
          </button>
        </div>
        <p className="calendar-week-label">{weekLabel}</p>
        <p className="calendar-timezone">{timezone.replace("_", " ")}</p>
      </div>

      {lessons.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not load lessons</h2>
          <p>{lessons.error instanceof Error ? lessons.error.message : "The request failed."}</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => lessons.refetch()}
          >
            Try again
          </button>
        </section>
      ) : null}

      <div className="week-calendar" aria-busy={lessons.isLoading}>
        {days.map((day) => {
          const key = day.toString();
          const dayLessons = lessonsByDay.get(key) ?? [];
          const isToday = key === todayKey;
          const date = day.toDate(timezone);

          return (
            <section
              className={isToday ? "calendar-day is-today" : "calendar-day"}
              key={key}
              aria-label={new Intl.DateTimeFormat("en-US", {
                timeZone: timezone,
                weekday: "long",
                month: "long",
                day: "numeric",
              }).format(date)}
            >
              <header className="calendar-day-header">
                <div>
                  <p>{dayFormatter.format(date)}</p>
                  <h2>{day.day}</h2>
                </div>
                <Link
                  className="calendar-day-add"
                  to={`/lessons/new?date=${key}`}
                  aria-label={`Schedule a lesson on ${key}`}
                >
                  +
                </Link>
              </header>

              <div className="calendar-day-body">
                {dayLessons.length === 0 ? (
                  <p className="calendar-empty">No lessons</p>
                ) : (
                  dayLessons.map((lesson) => (
                    <Link
                      className={`calendar-lesson lesson-${lesson.status}`}
                      key={lesson.id}
                      to={`/lessons/${lesson.id}`}
                    >
                      <span className="calendar-lesson-time">{lessonTime(lesson, timezone)}</span>
                      <strong>
                        {lesson.studentFirstName} {lesson.studentLastInitial}.
                      </strong>
                      <span className="calendar-lesson-meta">
                        {lesson.status === "canceled"
                          ? "Canceled"
                          : lesson.mode === "online"
                            ? "Online"
                            : lesson.location || "In person"}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      {lessons.data && lessons.data.lessons.length === 0 ? (
        <p className="calendar-hint">
          No lessons this week. Use the + on a day or the button above to schedule one.
        </p>
      ) : null}

      <SeriesPanel timezone={timezone} />
    </>
  );
}

export function CalendarPage() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
  });
  const timezone = me.data?.memberships[0]?.workspace.timezone;

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Schedule</p>
          <h1>Calendar</h1>
          <p className="page-subtitle">
            See the week at a glance, schedule a lesson, and catch conflicts before they happen.
          </p>
        </div>
        <div className="page-actions">
          <Link className="button button-primary" to="/lessons/new">
            Schedule lesson
          </Link>
        </div>
      </section>

      {me.isLoading || !timezone ? (
        <div className="week-calendar week-calendar-skeleton" aria-busy="true">
          {Array.from({ length: 7 }, (_, index) => (
            <div className="calendar-day" key={index}>
              <div className="calendar-day-header" />
              <div className="calendar-day-body">
                <div className="calendar-skeleton-line" />
                <div className="calendar-skeleton-line" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <CalendarBoard timezone={timezone} />
      )}
    </AppShell>
  );
}
