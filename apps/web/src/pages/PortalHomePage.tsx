import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { CalendarFeedPanel } from "../components/CalendarFeedPanel";
import { PortalShell } from "../components/PortalShell";
import { apiFetch } from "../lib/api";
import type { MeResponse, PortalStudentsResponse, SharedStudent } from "../lib/types";

function PortalStudentCard({ student }: { student: SharedStudent }) {
  return (
    <Link className="portal-student-card" to={`/portal/students/${student.id}`}>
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
            {student.relationship}
            {student.isPrimary ? " · Primary" : ""}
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
          <span className="chip chip-quiet">Subjects coming soon</span>
        )}
      </div>

      <span className="portal-card-link">View shared updates →</span>
    </Link>
  );
}

export function PortalHomePage() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
  });
  const students = useQuery({
    queryKey: ["portalStudents"],
    queryFn: () => apiFetch<PortalStudentsResponse>("/api/v1/portal/students"),
  });
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const firstName = me.data?.user.name.split(" ")[0] ?? "there";

  async function deleteAccount(event: React.FormEvent) {
    event.preventDefault();
    setDeleteError(null);

    if (!deleteConfirmed) {
      setDeleteError("Confirm that you understand this cannot be undone.");
      return;
    }

    setIsDeleting(true);
    try {
      await apiFetch("/api/v1/portal/delete-account", {
        method: "POST",
        body: JSON.stringify({ confirm: "DELETE", password: deletePassword }),
      });
      window.location.assign("/login");
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "The account could not be deleted.");
      setIsDeleting(false);
    }
  }

  return (
    <PortalShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Parent portal</p>
          <h1>Welcome, {firstName}.</h1>
          <p className="page-subtitle">
            Shared lesson updates and invoices for your family, without the private teaching notes.
          </p>
        </div>
      </section>

      {students.isLoading ? (
        <div className="portal-grid" aria-busy="true">
          <div className="portal-student-card portal-card-skeleton" />
          <div className="portal-student-card portal-card-skeleton" />
        </div>
      ) : null}

      {students.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not load your students</h2>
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

      {!students.isLoading && !students.error && students.data?.students.length === 0 ? (
        <section className="empty-state">
          <p className="eyebrow">Almost there</p>
          <h2>No students linked yet.</h2>
          <p>
            Your tutor needs to link your account to a student record. Once that happens, their
            shared updates and invoices will appear here.
          </p>
        </section>
      ) : null}

      {students.data && students.data.students.length > 0 ? (
        <>
          <div className="portal-grid">
            {students.data.students.map((student) => (
              <PortalStudentCard key={student.id} student={student} />
            ))}
          </div>

          <section className="portal-note">
            <div>
              <p className="eyebrow">What to expect</p>
              <h2>Shared updates, not private notes.</h2>
            </div>
            <p>
              Lesson summaries, homework, and invoices will appear as your tutor adds them. Private
              teaching notes stay with your tutor.
            </p>
          </section>

          <CalendarFeedPanel />
          <section className="panel feed-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Your data</p>
                <h2>Export your data</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Download a JSON copy of your profile, linked students, shared lesson history, and
                invoices.
              </p>
              <a className="button button-secondary" href="/api/v1/portal/export">
                Download my data
              </a>
            </div>
          </section>
          <section className="panel panel-danger feed-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Danger</p>
                <h2>Delete account</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Your login will be disabled and your profile anonymized. Financial records may be
                retained for the tutor’s records.
              </p>
              <form className="compact-form" onSubmit={deleteAccount}>
                <div className="field">
                  <label htmlFor="deleteAccountPassword">Password</label>
                  <input
                    id="deleteAccountPassword"
                    type="password"
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    autoComplete="current-password"
                  />
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={deleteConfirmed}
                    onChange={(event) => setDeleteConfirmed(event.target.checked)}
                  />
                  I understand this permanently disables my account.
                </label>
                <button className="button button-danger" type="submit" disabled={isDeleting}>
                  {isDeleting ? "Deleting…" : "Delete my account"}
                </button>
              </form>
              {deleteError ? (
                <p className="form-error" role="alert">
                  {deleteError}
                </p>
              ) : null}
            </div>
          </section>
        </>
      ) : null}
    </PortalShell>
  );
}
