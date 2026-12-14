import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { formatUsd } from "@tutordesk/shared";
import { AppShell } from "../components/AppShell";
import { apiFetch } from "../lib/api";
import type {
  EligibleLesson,
  EligibleLessonsResponse,
  Invoice,
  MembersResponse,
} from "../lib/types";

function lessonDate(lesson: EligibleLesson): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: lesson.timezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(lesson.startsAt));
}

export function InvoiceNewPage() {
  const navigate = useNavigate();
  const [parentUserId, setParentUserId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parents = useQuery({
    queryKey: ["members", "parent"],
    queryFn: () => apiFetch<MembersResponse>("/api/v1/members?role=parent"),
  });

  const eligible = useQuery({
    queryKey: ["eligible-lessons", parentUserId],
    queryFn: () =>
      apiFetch<EligibleLessonsResponse>(
        `/api/v1/invoices/eligible?parentUserId=${encodeURIComponent(parentUserId)}`,
      ),
    enabled: Boolean(parentUserId),
  });

  const lessons = eligible.data?.lessons ?? [];
  const selectedLessons = lessons.filter((lesson) => selected.has(lesson.id));
  const totalCents = selectedLessons.reduce((total, lesson) => total + lesson.rateCents, 0);

  function chooseParent(value: string) {
    setParentUserId(value);
    setSelected(new Set());
    setError(null);
  }

  function toggle(lessonId: string) {
    const next = new Set(selected);
    if (next.has(lessonId)) next.delete(lessonId);
    else next.add(lessonId);
    setSelected(next);
  }

  async function createInvoice(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!parentUserId) {
      setError("Choose a guardian.");
      return;
    }
    if (selected.size === 0) {
      setError("Select at least one lesson.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await apiFetch<{ invoice: Invoice }>("/api/v1/invoices", {
        method: "POST",
        body: JSON.stringify({
          parentUserId,
          lessonIds: [...selected],
        }),
      });
      navigate(`/invoices/${response.invoice.id}`, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The invoice could not be created.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/invoices">
            ← Back to invoices
          </Link>
          <p className="eyebrow">New invoice</p>
          <h1>Create an invoice</h1>
          <p className="page-subtitle">
            Pick the guardian, then select completed or billable no-show lessons.
          </p>
        </div>
      </section>

      <form className="invoice-create" onSubmit={createInvoice}>
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Guardian</p>
              <h2>Who is being billed?</h2>
            </div>
          </div>
          <div className="panel-body">
            {parents.isLoading ? <p className="muted-copy">Loading guardians…</p> : null}
            {parents.data && parents.data.members.length === 0 ? (
              <p className="muted-copy">
                No linked parent accounts yet. Invite a parent from a student record first.
              </p>
            ) : null}
            {parents.data && parents.data.members.length > 0 ? (
              <div className="field">
                <label htmlFor="parentUserId">Guardian</label>
                <select
                  id="parentUserId"
                  value={parentUserId}
                  onChange={(event) => chooseParent(event.target.value)}
                  required
                >
                  <option value="">Choose a guardian…</option>
                  {parents.data.members.map((parent) => (
                    <option key={parent.userId} value={parent.userId}>
                      {parent.name} · {parent.email}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Lessons</p>
              <h2>Eligible lessons</h2>
            </div>
            {lessons.length > 0 ? (
              <button
                className="button button-quiet button-small"
                type="button"
                onClick={() =>
                  setSelected(
                    selected.size === lessons.length
                      ? new Set()
                      : new Set(lessons.map((lesson) => lesson.id)),
                  )
                }
              >
                {selected.size === lessons.length ? "Clear all" : "Select all"}
              </button>
            ) : null}
          </div>
          <div className="panel-body">
            {!parentUserId ? (
              <p className="muted-copy">Choose a guardian to see eligible lessons.</p>
            ) : eligible.isLoading ? (
              <p className="muted-copy">Loading lessons…</p>
            ) : lessons.length === 0 ? (
              <p className="muted-copy">No completed, uninvoiced lessons for this guardian.</p>
            ) : (
              <ul className="eligible-list">
                {lessons.map((lesson) => (
                  <li key={lesson.id}>
                    <label className="eligible-row">
                      <input
                        type="checkbox"
                        checked={selected.has(lesson.id)}
                        onChange={() => toggle(lesson.id)}
                      />
                      <span>
                        <strong>
                          {lesson.studentFirstName} {lesson.studentLastInitial}.
                        </strong>
                        <span>{lessonDate(lesson)}</span>
                      </span>
                      <span className="eligible-rate">{formatUsd(lesson.rateCents)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="invoice-total-bar">
          <div>
            <p className="eyebrow">Invoice total</p>
            <strong>{formatUsd(totalCents)}</strong>
            <p className="muted-copy">
              {selected.size} lesson{selected.size === 1 ? "" : "s"} selected
            </p>
          </div>
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Creating…" : "Create invoice"}
          </button>
        </div>

        {eligible.error ? (
          <p className="form-error" role="alert">
            {eligible.error instanceof Error ? eligible.error.message : "Lessons could not load."}
          </p>
        ) : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </AppShell>
  );
}
