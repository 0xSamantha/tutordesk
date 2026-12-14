import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parseDateTime, today } from "@internationalized/date";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AppShell } from "../components/AppShell";
import { apiFetch } from "../lib/api";
import type { Lesson, MeResponse, StudentListResponse } from "../lib/types";

function CreateLessonForm({
  timezone,
  dateDefault,
  students,
  canForce,
}: {
  timezone: string;
  dateDefault: string;
  students: StudentListResponse["students"];
  canForce: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [date, setDate] = useState(dateDefault);
  const [startTime, setStartTime] = useState("16:00");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [mode, setMode] = useState<"in_person" | "online">("in_person");
  const [location, setLocation] = useState("");
  const [repeatWeekly, setRepeatWeekly] = useState(false);
  const [repeatUntil, setRepeatUntil] = useState("");
  const [force, setForce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!studentId) {
      setError("Choose a student.");
      return;
    }

    setIsSubmitting(true);
    try {
      const startsAt = parseDateTime(`${date}T${startTime}`).toDate(timezone);
      const payload = {
        studentId,
        startsAt: startsAt.toISOString(),
        durationMinutes: Number(durationMinutes),
        mode,
        location: location.trim() || null,
        force,
      };

      if (repeatWeekly) {
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
        await apiFetch("/api/v1/lesson-series", {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            recurrence: {
              frequency: "weekly",
              interval: 1,
              weekdays: [weekday],
              until: repeatUntil || null,
            },
          }),
        });
        await queryClient.invalidateQueries({ queryKey: ["lesson-series"] });
        await queryClient.invalidateQueries({ queryKey: ["lessons"] });
        navigate("/calendar", { replace: true });
        return;
      }

      const response = await apiFetch<{ lesson: Lesson }>("/api/v1/lessons", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      await queryClient.invalidateQueries({ queryKey: ["lessons"] });
      navigate(`/lessons/${response.lesson.id}`, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The lesson could not be scheduled.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="lesson-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="studentId">Student</label>
        <select
          id="studentId"
          value={studentId}
          onChange={(event) => setStudentId(event.target.value)}
          required
        >
          {students.map((student) => (
            <option key={student.id} value={student.id}>
              {student.firstName} {student.lastInitial}.
              {student.gradeBand ? ` · ${student.gradeBand}` : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="inline-fields">
        <div className="field">
          <label htmlFor="lessonDate">Date</label>
          <input
            id="lessonDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>
        <div className="field field-small">
          <label htmlFor="lessonStart">Start</label>
          <input
            id="lessonStart"
            type="time"
            step={900}
            value={startTime}
            onChange={(event) => setStartTime(event.target.value)}
            required
          />
        </div>
      </div>

      <div className="inline-fields">
        <div className="field">
          <label htmlFor="durationMinutes">Duration</label>
          <select
            id="durationMinutes"
            value={durationMinutes}
            onChange={(event) => setDurationMinutes(event.target.value)}
          >
            <option value="30">30 minutes</option>
            <option value="45">45 minutes</option>
            <option value="60">60 minutes</option>
            <option value="90">90 minutes</option>
            <option value="120">2 hours</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="lessonMode">Mode</label>
          <select
            id="lessonMode"
            value={mode}
            onChange={(event) => setMode(event.target.value as "in_person" | "online")}
          >
            <option value="in_person">In person</option>
            <option value="online">Online</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="lessonLocation">Location or meeting link (optional)</label>
        <input
          id="lessonLocation"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          placeholder={mode === "online" ? "https://…" : "Library, kitchen table, etc."}
          maxLength={300}
        />
      </div>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={repeatWeekly}
          onChange={(event) => setRepeatWeekly(event.target.checked)}
        />
        Repeat weekly
      </label>

      {repeatWeekly ? (
        <div className="field">
          <label htmlFor="repeatUntil">Ends on (optional)</label>
          <input
            id="repeatUntil"
            type="date"
            value={repeatUntil}
            onChange={(event) => setRepeatUntil(event.target.value)}
          />
          <p className="field-hint">
            {new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(
              new Date(`${date}T12:00:00Z`),
            )}{" "}
            at {startTime}, every week.
          </p>
        </div>
      ) : null}

      {canForce ? (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={force}
            onChange={(event) => setForce(event.target.checked)}
          />
          Allow scheduling outside availability
        </label>
      ) : null}

      <p className="field-hint">Times use {timezone}.</p>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Scheduling…" : repeatWeekly ? "Schedule series" : "Schedule lesson"}
        </button>
      </div>
    </form>
  );
}

export function LessonNewPage() {
  const [searchParams] = useSearchParams();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
  });
  const students = useQuery({
    queryKey: ["students", "active", "picker"],
    queryFn: () => apiFetch<StudentListResponse>("/api/v1/students?status=active&limit=100"),
  });

  const timezone = me.data?.memberships[0]?.workspace.timezone;
  const canForce = me.data?.memberships[0]?.role === "owner";
  const dateDefault = searchParams.get("date") ?? (timezone ? today(timezone).toString() : "");

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/calendar">
            ← Back to calendar
          </Link>
          <p className="eyebrow">New lesson</p>
          <h1>Schedule a lesson</h1>
          <p className="page-subtitle">Book one student into an open time.</p>
        </div>
      </section>

      {me.isLoading || students.isLoading ? (
        <div className="panel panel-narrow" aria-busy="true">
          <div className="panel-body">
            <div className="calendar-skeleton-line" />
            <div className="calendar-skeleton-line" />
            <div className="calendar-skeleton-line" />
          </div>
        </div>
      ) : null}

      {me.error || students.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not prepare the form</h2>
          <p>
            {me.error instanceof Error
              ? me.error.message
              : students.error instanceof Error
                ? students.error.message
                : "The request failed."}
          </p>
        </section>
      ) : null}

      {timezone && students.data ? (
        students.data.students.length === 0 ? (
          <section className="empty-state">
            <p className="eyebrow">Students first</p>
            <h2>Add a student before scheduling.</h2>
            <p>Lessons are attached to a student record and snapshot that student’s rate.</p>
            <Link className="button button-primary" to="/students/new">
              Add student
            </Link>
          </section>
        ) : (
          <section className="panel panel-narrow">
            <div className="panel-body">
              <CreateLessonForm
                timezone={timezone}
                dateDefault={dateDefault || today(timezone).toString()}
                students={students.data.students}
                canForce={canForce}
              />
            </div>
          </section>
        )
      ) : null}
    </AppShell>
  );
}
