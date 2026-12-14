import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { AppShell } from "../components/AppShell";
import { CalendarFeedPanel } from "../components/CalendarFeedPanel";
import { apiFetch } from "../lib/api";
import type {
  AvailabilityException,
  AvailabilityResponse,
  AvailabilityRule,
  MeResponse,
} from "../lib/types";

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekOrder = [1, 2, 3, 4, 5, 6, 0];

function formatTime(value: string | null): string {
  return value ? value.slice(0, 5) : "";
}

function formatDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const availability = useQuery({
    queryKey: ["availability"],
    queryFn: () => apiFetch<AvailabilityResponse>("/api/v1/availability"),
  });
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
  });
  const workspaceSlug = me.data?.memberships[0]?.workspace.slug ?? "";

  const [weekday, setWeekday] = useState("1");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("12:00");
  const [exceptionDate, setExceptionDate] = useState("");
  const [exceptionStart, setExceptionStart] = useState("");
  const [exceptionEnd, setExceptionEnd] = useState("");
  const [exceptionKind, setExceptionKind] = useState<"unavailable" | "available">("unavailable");
  const [exceptionReason, setExceptionReason] = useState("");
  const [deleteSlug, setDeleteSlug] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const addRule = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/availability", {
        method: "POST",
        body: JSON.stringify({
          weekday: Number(weekday),
          startTime,
          endTime,
        }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      setEndTime("12:00");
    },
  });

  const deleteRule = useMutation({
    mutationFn: (ruleId: string) =>
      apiFetch(`/api/v1/availability/${ruleId}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["availability"] }),
  });

  const addException = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/availability/exceptions", {
        method: "POST",
        body: JSON.stringify({
          date: exceptionDate,
          startTime: exceptionStart || null,
          endTime: exceptionEnd || null,
          kind: exceptionKind,
          reason: exceptionReason.trim() || null,
        }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      setExceptionDate("");
      setExceptionStart("");
      setExceptionEnd("");
      setExceptionReason("");
      setExceptionKind("unavailable");
    },
  });

  const deleteException = useMutation({
    mutationFn: (exceptionId: string) =>
      apiFetch(`/api/v1/availability/exceptions/${exceptionId}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["availability"] }),
  });

  async function deleteWorkspace(event: React.FormEvent) {
    event.preventDefault();
    setDeleteError(null);

    if (!deleteConfirmed) {
      setDeleteError("Confirm that you understand this cannot be undone.");
      return;
    }
    if (deleteSlug !== workspaceSlug) {
      setDeleteError("Type the workspace slug exactly.");
      return;
    }

    setIsDeleting(true);
    try {
      await apiFetch("/api/v1/workspace/delete", {
        method: "POST",
        body: JSON.stringify({ confirmSlug: deleteSlug, password: deletePassword }),
      });
      window.location.assign("/login");
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "The workspace could not be deleted.",
      );
      setIsDeleting(false);
    }
  }

  const rulesByDay = new Map<number, AvailabilityRule[]>();
  for (const rule of availability.data?.rules ?? []) {
    const list = rulesByDay.get(rule.weekday) ?? [];
    list.push(rule);
    rulesByDay.set(rule.weekday, list);
  }

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>Availability</h1>
          <p className="page-subtitle">
            Set the weekly windows you can teach and block off exceptions.
            {availability.data ? ` Times are shown in ${availability.data.timezone}.` : ""}
          </p>
        </div>
      </section>

      {availability.isLoading ? (
        <div className="settings-grid" aria-busy="true">
          <div className="panel settings-panel-skeleton" />
          <div className="panel settings-panel-skeleton" />
        </div>
      ) : null}

      {availability.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not load availability</h2>
          <p>
            {availability.error instanceof Error
              ? availability.error.message
              : "The request failed."}
          </p>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => availability.refetch()}
          >
            Try again
          </button>
        </section>
      ) : null}

      {availability.data ? (
        <>
          <div className="settings-grid">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Weekly hours</p>
                  <h2>Teaching windows</h2>
                </div>
              </div>
              <div className="panel-body">
                <form
                  className="availability-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addRule.mutate();
                  }}
                >
                  <div className="field">
                    <label htmlFor="weekday">Day</label>
                    <select
                      id="weekday"
                      value={weekday}
                      onChange={(event) => setWeekday(event.target.value)}
                    >
                      {weekOrder.map((day) => (
                        <option key={day} value={day}>
                          {dayNames[day]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="startTime">Start</label>
                    <input
                      id="startTime"
                      type="time"
                      step={900}
                      value={startTime}
                      onChange={(event) => setStartTime(event.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="endTime">End</label>
                    <input
                      id="endTime"
                      type="time"
                      step={900}
                      value={endTime}
                      onChange={(event) => setEndTime(event.target.value)}
                      required
                    />
                  </div>
                  <button
                    className="button button-primary"
                    type="submit"
                    disabled={addRule.isPending}
                  >
                    {addRule.isPending ? "Adding…" : "Add window"}
                  </button>
                </form>

                {addRule.error ? (
                  <p className="form-error" role="alert">
                    {addRule.error instanceof Error ? addRule.error.message : "The window failed."}
                  </p>
                ) : null}

                <div className="week-list">
                  {weekOrder.map((day) => {
                    const rules = rulesByDay.get(day) ?? [];
                    return (
                      <div className="week-row" key={day}>
                        <span className="week-day">{dayNames[day]}</span>
                        <div className="week-slots">
                          {rules.length === 0 ? (
                            <span className="muted-copy">Unavailable</span>
                          ) : (
                            rules.map((rule) => (
                              <span className="time-chip" key={rule.id}>
                                {formatTime(rule.startTime)}–{formatTime(rule.endTime)}
                                <button
                                  className="chip-remove"
                                  type="button"
                                  aria-label={`Remove ${dayNames[day]} ${formatTime(rule.startTime)} to ${formatTime(rule.endTime)}`}
                                  disabled={deleteRule.isPending}
                                  onClick={() => deleteRule.mutate(rule.id)}
                                >
                                  ×
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {deleteRule.error ? (
                  <p className="form-error" role="alert">
                    {deleteRule.error instanceof Error
                      ? deleteRule.error.message
                      : "Delete failed."}
                  </p>
                ) : null}
              </div>
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Exceptions</p>
                  <h2>Days off and extra hours</h2>
                </div>
              </div>
              <div className="panel-body">
                <form
                  className="exception-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addException.mutate();
                  }}
                >
                  <div className="field">
                    <label htmlFor="exceptionDate">Date</label>
                    <input
                      id="exceptionDate"
                      type="date"
                      value={exceptionDate}
                      onChange={(event) => setExceptionDate(event.target.value)}
                      required
                    />
                  </div>
                  <div className="inline-fields">
                    <div className="field">
                      <label htmlFor="exceptionStart">Start (optional)</label>
                      <input
                        id="exceptionStart"
                        type="time"
                        step={900}
                        value={exceptionStart}
                        onChange={(event) => setExceptionStart(event.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="exceptionEnd">End (optional)</label>
                      <input
                        id="exceptionEnd"
                        type="time"
                        step={900}
                        value={exceptionEnd}
                        onChange={(event) => setExceptionEnd(event.target.value)}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="exceptionKind">Type</label>
                    <select
                      id="exceptionKind"
                      value={exceptionKind}
                      onChange={(event) =>
                        setExceptionKind(event.target.value as "unavailable" | "available")
                      }
                    >
                      <option value="unavailable">Unavailable</option>
                      <option value="available">Extra availability</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="exceptionReason">Reason (optional)</label>
                    <input
                      id="exceptionReason"
                      value={exceptionReason}
                      maxLength={200}
                      onChange={(event) => setExceptionReason(event.target.value)}
                      placeholder="Holiday, appointment, early close…"
                    />
                  </div>
                  <button
                    className="button button-secondary"
                    type="submit"
                    disabled={addException.isPending}
                  >
                    {addException.isPending ? "Adding…" : "Add exception"}
                  </button>
                </form>

                {addException.error ? (
                  <p className="form-error" role="alert">
                    {addException.error instanceof Error
                      ? addException.error.message
                      : "The exception failed."}
                  </p>
                ) : null}

                {availability.data.exceptions.length === 0 ? (
                  <p className="muted-copy">No exceptions scheduled.</p>
                ) : (
                  <ul className="exception-list">
                    {availability.data.exceptions.map((exception: AvailabilityException) => (
                      <li key={exception.id} className="exception-row">
                        <div>
                          <strong>{formatDate(exception.date)}</strong>
                          <p>
                            {exception.kind === "available" ? "Extra availability" : "Unavailable"}
                            {exception.startTime && exception.endTime
                              ? ` · ${formatTime(exception.startTime)}–${formatTime(exception.endTime)}`
                              : " · All day"}
                          </p>
                          {exception.reason ? <p>{exception.reason}</p> : null}
                        </div>
                        <button
                          className="button button-quiet button-small"
                          type="button"
                          disabled={deleteException.isPending}
                          onClick={() => deleteException.mutate(exception.id)}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {deleteException.error ? (
                  <p className="form-error" role="alert">
                    {deleteException.error instanceof Error
                      ? deleteException.error.message
                      : "Delete failed."}
                  </p>
                ) : null}
              </div>
            </section>
          </div>
          <CalendarFeedPanel />
          <section className="panel feed-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Security</p>
                <h2>Audit log</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Review append-only records of sensitive workspace actions.
              </p>
              <Link className="button button-secondary" to="/audit">
                Open audit log
              </Link>
            </div>
          </section>
          <section className="panel feed-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Your data</p>
                <h2>Export workspace</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Download a JSON copy of workspace records, lessons, invoices, payments, and audit
                events.
              </p>
              <a className="button button-secondary" href="/api/v1/workspace/export">
                Download workspace JSON
              </a>
            </div>
          </section>
          <section className="panel panel-danger feed-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Danger</p>
                <h2>Delete workspace</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Permanently deletes the workspace, tenant records, invoices, and member accounts.
                This cannot be undone.
              </p>
              <form className="compact-form" onSubmit={deleteWorkspace}>
                <div className="field">
                  <label htmlFor="deleteSlug">Type the workspace slug</label>
                  <input
                    id="deleteSlug"
                    value={deleteSlug}
                    onChange={(event) => setDeleteSlug(event.target.value)}
                    placeholder={workspaceSlug}
                    autoComplete="off"
                  />
                </div>
                <div className="field">
                  <label htmlFor="deletePassword">Password</label>
                  <input
                    id="deletePassword"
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
                  I understand this permanently deletes the workspace.
                </label>
                <button className="button button-danger" type="submit" disabled={isDeleting}>
                  {isDeleting ? "Deleting…" : "Delete workspace"}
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
    </AppShell>
  );
}
