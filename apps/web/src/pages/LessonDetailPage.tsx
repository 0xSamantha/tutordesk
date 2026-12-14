import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fromDate, parseDateTime } from "@internationalized/date";
import { Link, useParams } from "react-router";
import { formatUsd } from "@tutordesk/shared";
import { AppShell } from "../components/AppShell";
import { apiFetch, ApiError } from "../lib/api";
import type { Lesson, LessonDetailResponse, MeResponse } from "../lib/types";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function zonedDateParts(lesson: Lesson) {
  const zoned = fromDate(new Date(lesson.startsAt), lesson.timezone);
  return {
    date: `${zoned.year}-${pad(zoned.month)}-${pad(zoned.day)}`,
    time: `${pad(zoned.hour)}:${pad(zoned.minute)}`,
    durationMinutes: Math.round(
      (new Date(lesson.endsAt).getTime() - new Date(lesson.startsAt).getTime()) / 60_000,
    ),
  };
}

function formatLessonTime(lesson: Lesson) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: lesson.timezone,
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(lesson.startsAt));
}

function LessonEditor({
  lesson,
  canForce,
  onSaved,
}: {
  lesson: Lesson;
  canForce: boolean;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const parts = zonedDateParts(lesson);
  const [date, setDate] = useState(parts.date);
  const [startTime, setStartTime] = useState(parts.time);
  const [durationMinutes, setDurationMinutes] = useState(String(parts.durationMinutes));
  const [mode, setMode] = useState(lesson.mode);
  const [location, setLocation] = useState(lesson.location ?? "");
  const [force, setForce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const startsAt = parseDateTime(`${date}T${startTime}`).toDate(lesson.timezone);
      await apiFetch(`/api/v1/lessons/${lesson.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          version: lesson.version,
          startsAt: startsAt.toISOString(),
          durationMinutes: Number(durationMinutes),
          mode,
          location: location.trim() || null,
          force,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ["lesson", lesson.id] });
      await queryClient.invalidateQueries({ queryKey: ["lessons"] });
      onSaved("Lesson updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The lesson could not be updated.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="lesson-form" onSubmit={save} noValidate>
      <div className="inline-fields">
        <div className="field">
          <label htmlFor="editDate">Date</label>
          <input
            id="editDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>
        <div className="field field-small">
          <label htmlFor="editStart">Start</label>
          <input
            id="editStart"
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
          <label htmlFor="editDuration">Duration</label>
          <select
            id="editDuration"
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
          <label htmlFor="editMode">Mode</label>
          <select
            id="editMode"
            value={mode}
            onChange={(event) => setMode(event.target.value as Lesson["mode"])}
          >
            <option value="in_person">In person</option>
            <option value="online">Online</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="editLocation">Location or meeting link (optional)</label>
        <input
          id="editLocation"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          maxLength={300}
        />
      </div>

      {canForce ? (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={force}
            onChange={(event) => setForce(event.target.checked)}
          />
          Allow moving outside availability
        </label>
      ) : null}

      <p className="field-hint">
        Times use {lesson.timezone}. Current rate {formatUsd(lesson.rateCents)}/hr.
      </p>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}

function LessonNotesForm({
  lesson,
  mode,
  onSaved,
}: {
  lesson: Lesson;
  mode: "complete" | "edit";
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [privateNotes, setPrivateNotes] = useState(lesson.privateNotes ?? "");
  const [sharedSummary, setSharedSummary] = useState(lesson.sharedSummary ?? "");
  const [homework, setHomework] = useState(lesson.homework ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (mode === "complete") {
        await apiFetch(`/api/v1/lessons/${lesson.id}/complete`, {
          method: "POST",
          body: JSON.stringify({
            version: lesson.version,
            privateNotes: privateNotes.trim() || null,
            sharedSummary: sharedSummary.trim() || null,
            homework: homework.trim() || null,
          }),
        });
      } else {
        await apiFetch(`/api/v1/lessons/${lesson.id}/notes`, {
          method: "PATCH",
          body: JSON.stringify({
            version: lesson.version,
            privateNotes: privateNotes.trim() || null,
            sharedSummary: sharedSummary.trim() || null,
            homework: homework.trim() || null,
          }),
        });
      }

      await queryClient.invalidateQueries({ queryKey: ["lesson", lesson.id] });
      await queryClient.invalidateQueries({ queryKey: ["lessons"] });
      await queryClient.invalidateQueries({ queryKey: ["portalLessons"] });
      onSaved(mode === "complete" ? "Lesson completed." : "Notes saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The notes could not be saved.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="lesson-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="privateNotes">Private notes</label>
        <textarea
          id="privateNotes"
          rows={4}
          value={privateNotes}
          onChange={(event) => setPrivateNotes(event.target.value)}
          placeholder="What you noticed, what to revisit, parent context…"
        />
        <p className="field-hint">Only you see these notes.</p>
      </div>

      <div className="field">
        <label htmlFor="sharedSummary">Shared summary</label>
        <textarea
          id="sharedSummary"
          rows={4}
          value={sharedSummary}
          onChange={(event) => setSharedSummary(event.target.value)}
          placeholder="A short update the parent will see."
        />
        <p className="field-hint">Shown in the parent portal after completion.</p>
      </div>

      <div className="field">
        <label htmlFor="homework">Homework</label>
        <textarea
          id="homework"
          rows={3}
          value={homework}
          onChange={(event) => setHomework(event.target.value)}
          placeholder="What should the student work on before next time?"
        />
        <p className="field-hint">Shown in the parent portal.</p>
      </div>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : mode === "complete" ? "Complete lesson" : "Save notes"}
        </button>
      </div>
    </form>
  );
}

function CancelPanel({ lesson }: { lesson: Lesson }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function cancel() {
    setError(null);
    setIsSubmitting(true);

    try {
      await apiFetch(`/api/v1/lessons/${lesson.id}/cancel`, {
        method: "POST",
        body: JSON.stringify({
          version: lesson.version,
          reason: reason.trim() || null,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ["lesson", lesson.id] });
      await queryClient.invalidateQueries({ queryKey: ["lessons"] });
      setConfirming(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The lesson could not be canceled.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (lesson.status !== "scheduled") {
    return null;
  }

  return (
    <div className="compact-form">
      {confirming ? (
        <>
          <div className="field">
            <label htmlFor="cancelReason">Cancellation note (optional)</label>
            <input
              id="cancelReason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
            />
          </div>
          <div className="confirm-row">
            <button
              className="button button-danger"
              type="button"
              disabled={isSubmitting}
              onClick={cancel}
            >
              {isSubmitting ? "Canceling…" : "Yes, cancel lesson"}
            </button>
            <button
              className="button button-quiet"
              type="button"
              onClick={() => setConfirming(false)}
            >
              Keep lesson
            </button>
          </div>
        </>
      ) : (
        <button className="button button-quiet" type="button" onClick={() => setConfirming(true)}>
          Cancel lesson
        </button>
      )}

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function LessonDetailPage() {
  const { lessonId } = useParams();
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["lesson", lessonId],
    queryFn: () => apiFetch<LessonDetailResponse>(`/api/v1/lessons/${lessonId}`),
    enabled: Boolean(lessonId),
  });
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
  });
  const canForce = me.data?.memberships[0]?.role === "owner";

  if (!lessonId) {
    return (
      <AppShell>
        <section className="notice notice-error">
          <h2>Lesson not found</h2>
          <Link className="button button-secondary" to="/calendar">
            Back to calendar
          </Link>
        </section>
      </AppShell>
    );
  }

  if (detail.isLoading) {
    return (
      <AppShell>
        <div className="center-state center-state-page" aria-busy="true">
          <p className="eyebrow">Lesson</p>
          <p>Loading the lesson…</p>
        </div>
      </AppShell>
    );
  }

  if (detail.error || !detail.data) {
    const message =
      detail.error instanceof ApiError && detail.error.status === 404
        ? "This lesson does not exist in your workspace."
        : detail.error instanceof Error
          ? detail.error.message
          : "The lesson could not be loaded.";

    return (
      <AppShell>
        <section className="notice notice-error" role="alert">
          <h2>Could not open this lesson</h2>
          <p>{message}</p>
          <Link className="button button-secondary" to="/calendar">
            Back to calendar
          </Link>
        </section>
      </AppShell>
    );
  }

  const { lesson, student } = detail.data;

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/calendar">
            ← Back to calendar
          </Link>
          <p className="eyebrow">Lesson</p>
          <h1>
            {student.firstName} {student.lastInitial}.
          </h1>
          <p className="page-subtitle">
            {formatLessonTime(lesson)} · {lesson.mode === "online" ? "Online" : "In person"}
            {lesson.location ? ` · ${lesson.location}` : ""}
          </p>
        </div>
        <span className={`status-pill status-${lesson.status}`}>
          {lesson.status.replace("_", " ")}
        </span>
      </section>

      <div className="detail-layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Schedule</p>
              <h2>Lesson details</h2>
            </div>
          </div>
          <div className="panel-body">
            {lesson.status === "scheduled" ? (
              <>
                <LessonEditor
                  key={`schedule-${lesson.version}`}
                  lesson={lesson}
                  canForce={canForce}
                  onSaved={(message) => setSavedMessage(message)}
                />
                <div className="panel-subsection">
                  <div className="panel-subsection-header">
                    <p className="eyebrow">After the lesson</p>
                    <h3>Complete and share</h3>
                  </div>
                  <LessonNotesForm
                    key={`complete-${lesson.version}`}
                    lesson={lesson}
                    mode="complete"
                    onSaved={(message) => setSavedMessage(message)}
                  />
                </div>
              </>
            ) : lesson.status === "completed" || lesson.status === "no_show" ? (
              <LessonNotesForm
                key={`notes-${lesson.version}`}
                lesson={lesson}
                mode="edit"
                onSaved={(message) => setSavedMessage(message)}
              />
            ) : (
              <div className="muted-copy">
                <p>This lesson is {lesson.status.replace("_", " ")} and can no longer be edited.</p>
                {lesson.cancelReason ? <p>Note: {lesson.cancelReason}</p> : null}
              </div>
            )}
            {savedMessage && lesson.status !== "canceled" ? (
              <p className="form-success" role="status">
                {savedMessage}
              </p>
            ) : null}
          </div>
        </section>

        <div className="detail-rail">
          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Student</p>
                <h2>
                  {student.firstName} {student.lastInitial}.
                </h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                {student.gradeBand ? `${student.gradeBand} · ` : ""}
                {student.subjects.length > 0 ? student.subjects.join(", ") : "No subjects yet"}
              </p>
              <p className="muted-copy">Rate: {formatUsd(lesson.rateCents)}/hr</p>
              <Link className="button button-secondary" to={`/students/${student.id}`}>
                Open student record
              </Link>
            </div>
          </section>

          <section className="panel panel-danger">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Cancel</p>
                <h2>Release this time</h2>
              </div>
            </div>
            <div className="panel-body">
              <CancelPanel lesson={lesson} />
              {lesson.status === "canceled" ? (
                <p className="muted-copy">This lesson has already been canceled.</p>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
