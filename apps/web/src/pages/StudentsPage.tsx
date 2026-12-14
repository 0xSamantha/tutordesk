import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { formatUsd } from "@tutordesk/shared";
import { AppShell } from "../components/AppShell";
import { apiFetch } from "../lib/api";
import type { Student, StudentListResponse } from "../lib/types";

type StatusFilter = "active" | "archived";

function StudentCard({ student }: { student: Student }) {
  return (
    <Link className="student-card" to={`/students/${student.id}`}>
      <div className="student-card-top">
        <span className="student-avatar" aria-hidden="true">
          {student.firstName.slice(0, 1)}
          {student.lastInitial}
        </span>
        <div>
          <h2>
            {student.firstName} {student.lastInitial}.
          </h2>
          <p className="student-meta">
            {student.gradeBand ? `${student.gradeBand} · ` : ""}
            {formatUsd(student.defaultRateCents)}/hr
          </p>
        </div>
      </div>

      <div className="chip-row">
        {student.subjects.length > 0 ? (
          student.subjects.map((subject) => (
            <span className="chip" key={subject}>
              {subject}
            </span>
          ))
        ) : (
          <span className="chip chip-quiet">No subjects yet</span>
        )}
      </div>

      {student.status === "archived" ? <span className="status-pill">Archived</span> : null}
    </Link>
  );
}

export function StudentsPage() {
  const [status, setStatus] = useState<StatusFilter>("active");

  const students = useInfiniteQuery({
    queryKey: ["students", status],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ status, limit: "50" });
      if (pageParam) params.set("cursor", pageParam);
      return apiFetch<StudentListResponse>(`/api/v1/students?${params.toString()}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const rows = students.data?.pages.flatMap((page) => page.students) ?? [];

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">People</p>
          <h1>Students</h1>
          <p className="page-subtitle">
            Keep the roster, rates, subjects, and guardian links in one place.
          </p>
        </div>
        <div className="page-actions">
          <Link className="button button-primary" to="/students/new">
            Add student
          </Link>
        </div>
      </section>

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Student status">
          <button
            className={status === "active" ? "segment is-active" : "segment"}
            type="button"
            aria-pressed={status === "active"}
            onClick={() => setStatus("active")}
          >
            Active
          </button>
          <button
            className={status === "archived" ? "segment is-active" : "segment"}
            type="button"
            aria-pressed={status === "archived"}
            onClick={() => setStatus("archived")}
          >
            Archived
          </button>
        </div>
        <p className="toolbar-note">
          {students.data ? `${rows.length} ${status} student${rows.length === 1 ? "" : "s"}` : ""}
        </p>
      </div>

      {students.isLoading ? (
        <div className="student-grid" aria-busy="true">
          <div className="student-card student-card-skeleton" />
          <div className="student-card student-card-skeleton" />
          <div className="student-card student-card-skeleton" />
        </div>
      ) : null}

      {students.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not load students</h2>
          <p>{students.error instanceof Error ? students.error.message : "The request failed."}</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => students.refetch()}
          >
            Try again
          </button>
        </section>
      ) : null}

      {!students.isLoading && !students.error && rows.length === 0 ? (
        <section className="empty-state">
          <p className="eyebrow">{status === "active" ? "Fresh start" : "Nothing archived"}</p>
          <h2>{status === "active" ? "Add your first student." : "No archived students."}</h2>
          <p>
            {status === "active"
              ? "Create a student record, set the rate, and link a guardian when they accept an invitation."
              : "Archived students stay here for reference without cluttering the active roster."}
          </p>
          {status === "active" ? (
            <Link className="button button-primary" to="/students/new">
              Add student
            </Link>
          ) : null}
        </section>
      ) : null}

      {rows.length > 0 ? (
        <>
          <ul className="student-grid">
            {rows.map((student) => (
              <li key={student.id}>
                <StudentCard student={student} />
              </li>
            ))}
          </ul>

          {students.hasNextPage ? (
            <div className="load-more">
              <button
                className="button button-secondary"
                type="button"
                disabled={students.isFetchingNextPage}
                onClick={() => students.fetchNextPage()}
              >
                {students.isFetchingNextPage ? "Loading…" : "Load more"}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </AppShell>
  );
}
