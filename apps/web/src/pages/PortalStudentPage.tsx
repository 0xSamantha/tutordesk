import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { PortalShell } from "../components/PortalShell";
import { apiFetch, ApiError } from "../lib/api";
import type { PortalLessonsResponse, PortalStudentResponse } from "../lib/types";

export function PortalStudentPage() {
  const { studentId } = useParams();

  const detail = useQuery({
    queryKey: ["portalStudent", studentId],
    queryFn: () => apiFetch<PortalStudentResponse>(`/api/v1/portal/students/${studentId}`),
    enabled: Boolean(studentId),
  });
  const lessonList = useQuery({
    queryKey: ["portalLessons", studentId],
    queryFn: () => apiFetch<PortalLessonsResponse>(`/api/v1/portal/lessons?studentId=${studentId}`),
    enabled: Boolean(studentId),
  });

  if (!studentId) {
    return (
      <PortalShell>
        <section className="notice notice-error">
          <h2>Student not found</h2>
          <Link className="button button-secondary" to="/portal">
            Back to overview
          </Link>
        </section>
      </PortalShell>
    );
  }

  if (detail.isLoading) {
    return (
      <PortalShell>
        <div className="center-state center-state-page" aria-busy="true">
          <p className="eyebrow">Student</p>
          <p>Loading shared updates…</p>
        </div>
      </PortalShell>
    );
  }

  if (detail.error || !detail.data) {
    const message =
      detail.error instanceof ApiError && detail.error.status === 404
        ? "This student is not linked to your account."
        : detail.error instanceof Error
          ? detail.error.message
          : "The student could not be loaded.";

    return (
      <PortalShell>
        <section className="notice notice-error" role="alert">
          <h2>Could not open this student</h2>
          <p>{message}</p>
          <Link className="button button-secondary" to="/portal">
            Back to overview
          </Link>
        </section>
      </PortalShell>
    );
  }

  const { student } = detail.data;
  const lessons = lessonList.data?.lessons ?? [];
  const now = new Date();
  const upcoming = lessons
    .filter((lesson) => lesson.status === "scheduled" && new Date(lesson.startsAt) >= now)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const history = lessons.filter((lesson) => lesson.status !== "scheduled");

  return (
    <PortalShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/portal">
            ← Back to overview
          </Link>
          <p className="eyebrow">Student</p>
          <h1>
            {student.firstName} {student.lastInitial}.
          </h1>
          <p className="page-subtitle">
            {student.gradeBand ? `${student.gradeBand} · ` : ""}
            {student.relationship}
            {student.subjects.length > 0 ? ` · ${student.subjects.join(", ")}` : ""}
          </p>
        </div>
      </section>

      <div className="portal-detail-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Upcoming</p>
              <h2>Next lessons</h2>
            </div>
          </div>
          <div className="panel-body">
            {lessonList.isLoading ? (
              <p className="muted-copy">Loading lessons…</p>
            ) : upcoming.length === 0 ? (
              <p className="muted-copy">No upcoming lessons.</p>
            ) : (
              <ul className="portal-lesson-list">
                {upcoming.map((lesson) => (
                  <li className="portal-lesson-row" key={lesson.id}>
                    <strong>
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: lesson.timezone,
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(new Date(lesson.startsAt))}
                    </strong>
                    <p>
                      {lesson.mode === "online" ? "Online" : "In person"}
                      {lesson.location ? ` · ${lesson.location}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Lessons</p>
              <h2>Shared summaries</h2>
            </div>
          </div>
          <div className="panel-body">
            {lessonList.isLoading ? (
              <p className="muted-copy">Loading shared updates…</p>
            ) : history.length === 0 ? (
              <p className="muted-copy">No shared summaries yet.</p>
            ) : (
              <ul className="portal-lesson-list">
                {history.map((lesson) => (
                  <li className="portal-lesson-row" key={lesson.id}>
                    <strong>
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: lesson.timezone,
                        month: "short",
                        day: "numeric",
                      }).format(new Date(lesson.startsAt))}
                      {lesson.status === "canceled"
                        ? " · Canceled"
                        : lesson.status === "no_show"
                          ? " · No-show"
                          : ""}
                    </strong>
                    {lesson.sharedSummary ? <p>{lesson.sharedSummary}</p> : null}
                    {lesson.homework ? (
                      <p>
                        <span className="portal-label">Homework:</span> {lesson.homework}
                      </p>
                    ) : null}
                    {!lesson.sharedSummary && !lesson.homework ? (
                      <p className="muted-copy">No shared update for this lesson.</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="muted-copy">Private teaching notes never appear in this portal.</p>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Billing</p>
              <h2>Invoices</h2>
            </div>
          </div>
          <div className="panel-body">
            <p className="muted-copy">No invoices yet.</p>
            <p className="muted-copy">
              Invoices and payment links will appear here when billing is added.
            </p>
          </div>
        </section>

        <section className="panel panel-accent-soft">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Privacy</p>
              <h2>What stays private</h2>
            </div>
          </div>
          <div className="panel-body">
            <p className="muted-copy">
              Private teaching notes stay with your tutor. This portal only shows information meant
              to be shared with your family.
            </p>
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
