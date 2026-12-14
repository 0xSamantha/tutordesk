import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { formatUsd } from "@tutordesk/shared";
import { AppShell } from "../components/AppShell";
import { StudentForm, type StudentPayload } from "../components/StudentForm";
import { apiFetch, ApiError } from "../lib/api";
import type { MembersResponse, StudentDetailResponse } from "../lib/types";

export function StudentDetailPage() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const detail = useQuery({
    queryKey: ["student", studentId],
    queryFn: () => apiFetch<StudentDetailResponse>(`/api/v1/students/${studentId}`),
    enabled: Boolean(studentId),
  });

  const parents = useQuery({
    queryKey: ["members", "parent"],
    queryFn: () => apiFetch<MembersResponse>("/api/v1/members?role=parent"),
  });

  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [guardianError, setGuardianError] = useState<string | null>(null);
  const [removingGuardianId, setRemovingGuardianId] = useState<string | null>(null);
  const [guardianUserId, setGuardianUserId] = useState("");
  const [relationship, setRelationship] = useState("Parent");
  const [isPrimary, setIsPrimary] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [isInviting, setIsInviting] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  if (!studentId) {
    return (
      <AppShell>
        <section className="notice notice-error">
          <h2>Student not found</h2>
          <Link className="button button-secondary" to="/students">
            Back to students
          </Link>
        </section>
      </AppShell>
    );
  }

  if (detail.isLoading) {
    return (
      <AppShell>
        <div className="center-state center-state-page" aria-busy="true">
          <p className="eyebrow">Student</p>
          <p>Loading the record…</p>
        </div>
      </AppShell>
    );
  }

  if (detail.error || !detail.data) {
    const message =
      detail.error instanceof ApiError && detail.error.status === 404
        ? "This student does not exist in your workspace."
        : detail.error instanceof Error
          ? detail.error.message
          : "The student could not be loaded.";

    return (
      <AppShell>
        <section className="notice notice-error" role="alert">
          <h2>Could not open this student</h2>
          <p>{message}</p>
          <Link className="button button-secondary" to="/students">
            Back to students
          </Link>
        </section>
      </AppShell>
    );
  }

  const { student, guardians } = detail.data;
  const linkedGuardianIds = new Set(guardians.map((guardian) => guardian.userId));
  const unlinkedParents =
    parents.data?.members.filter((parent) => !linkedGuardianIds.has(parent.userId)) ?? [];

  async function saveStudent(payload: StudentPayload) {
    await apiFetch(`/api/v1/students/${student.id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await queryClient.invalidateQueries({ queryKey: ["student", student.id] });
    await queryClient.invalidateQueries({ queryKey: ["students"] });
    setSaveMessage("Student details saved.");
  }

  async function linkGuardian(event: React.FormEvent) {
    event.preventDefault();
    setGuardianError(null);

    if (!guardianUserId) {
      setGuardianError("Choose a parent account.");
      return;
    }

    setIsLinking(true);
    try {
      await apiFetch(`/api/v1/students/${student.id}/guardians`, {
        method: "POST",
        body: JSON.stringify({
          userId: guardianUserId,
          relationship: relationship.trim() || "Parent",
          isPrimary,
          receivesInvoices: true,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ["student", student.id] });
      setGuardianUserId("");
      setRelationship("Parent");
      setIsPrimary(false);
    } catch (error) {
      setGuardianError(
        error instanceof Error ? error.message : "The guardian could not be linked.",
      );
    } finally {
      setIsLinking(false);
    }
  }

  async function removeGuardian(userId: string) {
    setGuardianError(null);
    setRemovingGuardianId(userId);
    try {
      await apiFetch(`/api/v1/students/${student.id}/guardians/${userId}`, {
        method: "DELETE",
      });
      await queryClient.invalidateQueries({ queryKey: ["student", student.id] });
    } catch (error) {
      setGuardianError(
        error instanceof Error ? error.message : "The guardian could not be removed.",
      );
    } finally {
      setRemovingGuardianId(null);
    }
  }

  async function inviteParent(event: React.FormEvent) {
    event.preventDefault();
    setInviteError(null);
    setInviteMessage(null);
    setIsInviting(true);

    try {
      await apiFetch("/api/v1/invites", {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail.trim() }),
      });
      setInviteMessage(`Invitation sent to ${inviteEmail.trim()}.`);
      setInviteEmail("");
      await queryClient.invalidateQueries({ queryKey: ["members"] });
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : "The invitation could not be sent.");
    } finally {
      setIsInviting(false);
    }
  }

  async function archiveStudent() {
    setArchiveError(null);
    setIsArchiving(true);
    try {
      await apiFetch(`/api/v1/students/${student.id}`, { method: "DELETE" });
      await queryClient.invalidateQueries({ queryKey: ["students"] });
      navigate("/students", { replace: true });
    } catch (error) {
      setArchiveError(
        error instanceof Error ? error.message : "The student could not be archived.",
      );
    } finally {
      setIsArchiving(false);
    }
  }

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/students">
            ← Back to students
          </Link>
          <p className="eyebrow">Student record</p>
          <h1>
            {student.firstName} {student.lastInitial}.
          </h1>
          <p className="page-subtitle">
            {student.gradeBand ? `${student.gradeBand} · ` : ""}
            {formatUsd(student.defaultRateCents)}/hr
            {student.subjects.length > 0 ? ` · ${student.subjects.join(", ")}` : ""}
          </p>
        </div>
        <div className="page-actions">
          {student.status === "archived" ? <span className="status-pill">Archived</span> : null}
        </div>
      </section>

      <div className="detail-layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Details</p>
              <h2>Student information</h2>
            </div>
          </div>
          <div className="panel-body">
            <StudentForm
              key={student.updatedAt}
              student={student}
              submitLabel="Save changes"
              onSubmit={saveStudent}
            />
            {saveMessage ? (
              <p className="form-success" role="status">
                {saveMessage}
              </p>
            ) : null}
          </div>
        </section>

        <div className="detail-rail">
          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Family</p>
                <h2>Guardians</h2>
              </div>
            </div>
            <div className="panel-body">
              {guardians.length === 0 ? (
                <p className="muted-copy">No guardians linked yet.</p>
              ) : (
                <ul className="guardian-list">
                  {guardians.map((guardian) => (
                    <li key={guardian.userId} className="guardian-row">
                      <div>
                        <strong>{guardian.name}</strong>
                        <p>{guardian.email}</p>
                        <div className="chip-row">
                          <span className="chip chip-quiet">{guardian.relationship}</span>
                          {guardian.isPrimary ? <span className="chip">Primary</span> : null}
                          {guardian.receivesInvoices ? (
                            <span className="chip chip-quiet">Invoices</span>
                          ) : null}
                        </div>
                      </div>
                      <button
                        className="button button-quiet button-small"
                        type="button"
                        disabled={removingGuardianId === guardian.userId}
                        onClick={() => removeGuardian(guardian.userId)}
                      >
                        {removingGuardianId === guardian.userId ? "Removing…" : "Remove"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {parents.error ? (
                <p className="form-error" role="alert">
                  Parent accounts could not be loaded.
                </p>
              ) : null}

              {unlinkedParents.length > 0 ? (
                <form className="compact-form" onSubmit={linkGuardian}>
                  <div className="field">
                    <label htmlFor="guardianUserId">Link a parent account</label>
                    <select
                      id="guardianUserId"
                      value={guardianUserId}
                      onChange={(event) => setGuardianUserId(event.target.value)}
                    >
                      <option value="">Choose a parent…</option>
                      {unlinkedParents.map((parent) => (
                        <option key={parent.userId} value={parent.userId}>
                          {parent.name} · {parent.email}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="relationship">Relationship</label>
                    <input
                      id="relationship"
                      value={relationship}
                      onChange={(event) => setRelationship(event.target.value)}
                    />
                  </div>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={isPrimary}
                      onChange={(event) => setIsPrimary(event.target.checked)}
                    />
                    Primary guardian
                  </label>
                  <button className="button button-secondary" type="submit" disabled={isLinking}>
                    {isLinking ? "Linking…" : "Link guardian"}
                  </button>
                </form>
              ) : (
                <p className="muted-copy">
                  {guardians.length > 0
                    ? "Every parent account is already linked."
                    : "Invite a parent first, then link them here after they accept."}
                </p>
              )}

              {guardianError ? (
                <p className="form-error" role="alert">
                  {guardianError}
                </p>
              ) : null}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Invite</p>
                <h2>Add a parent</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Send an invitation, then link the new parent account to this student.
              </p>
              <form className="compact-form" onSubmit={inviteParent}>
                <div className="field">
                  <label htmlFor="inviteEmail">Parent email</label>
                  <input
                    id="inviteEmail"
                    type="email"
                    autoComplete="email"
                    value={inviteEmail}
                    onChange={(event) => setInviteEmail(event.target.value)}
                    required
                  />
                </div>
                <button className="button button-secondary" type="submit" disabled={isInviting}>
                  {isInviting ? "Sending…" : "Send invitation"}
                </button>
              </form>
              {inviteMessage ? (
                <p className="form-success" role="status">
                  {inviteMessage}
                </p>
              ) : null}
              {inviteError ? (
                <p className="form-error" role="alert">
                  {inviteError}
                </p>
              ) : null}
            </div>
          </section>

          <section className="panel panel-danger">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Archive</p>
                <h2>Remove from active roster</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Archiving hides the student from the active list. Their record stays in the
                database.
              </p>
              {archiveOpen ? (
                <div className="confirm-row">
                  <button
                    className="button button-danger"
                    type="button"
                    disabled={isArchiving}
                    onClick={archiveStudent}
                  >
                    {isArchiving ? "Archiving…" : "Yes, archive student"}
                  </button>
                  <button
                    className="button button-quiet"
                    type="button"
                    onClick={() => setArchiveOpen(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  className="button button-quiet"
                  type="button"
                  onClick={() => setArchiveOpen(true)}
                >
                  Archive student
                </button>
              )}
              {archiveError ? (
                <p className="form-error" role="alert">
                  {archiveError}
                </p>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
