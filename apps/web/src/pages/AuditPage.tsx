import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { AppShell } from "../components/AppShell";
import { apiFetch } from "../lib/api";
import type { AuditEventsResponse } from "../lib/types";

function toIsoStart(value: string): string | undefined {
  return value ? new Date(`${value}T00:00:00.000Z`).toISOString() : undefined;
}

function toIsoEnd(value: string): string | undefined {
  return value ? new Date(`${value}T23:59:59.999Z`).toISOString() : undefined;
}

export function AuditPage() {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const events = useInfiniteQuery({
    queryKey: ["audit-events", action, entityType, from, to],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: "50" });
      if (action.trim()) params.set("action", action.trim());
      if (entityType.trim()) params.set("entityType", entityType.trim());
      const fromIso = toIsoStart(from);
      const toIso = toIsoEnd(to);
      if (fromIso) params.set("from", fromIso);
      if (toIso) params.set("to", toIso);
      if (pageParam) params.set("cursor", pageParam);
      return apiFetch<AuditEventsResponse>(`/api/v1/audit-events?${params.toString()}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const rows = events.data?.pages.flatMap((page) => page.events) ?? [];

  function clearFilters() {
    setAction("");
    setEntityType("");
    setFrom("");
    setTo("");
  }

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/settings">
            ← Back to settings
          </Link>
          <p className="eyebrow">Security</p>
          <h1>Audit log</h1>
          <p className="page-subtitle">Append-only records of sensitive workspace actions.</p>
        </div>
      </section>

      <section className="panel audit-filters">
        <div className="panel-body">
          <div className="audit-filter-grid">
            <div className="field">
              <label htmlFor="auditAction">Action</label>
              <input
                id="auditAction"
                value={action}
                onChange={(event) => setAction(event.target.value)}
                placeholder="student.created"
              />
            </div>
            <div className="field">
              <label htmlFor="auditEntity">Entity type</label>
              <input
                id="auditEntity"
                value={entityType}
                onChange={(event) => setEntityType(event.target.value)}
                placeholder="student"
              />
            </div>
            <div className="field">
              <label htmlFor="auditFrom">From</label>
              <input
                id="auditFrom"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="auditTo">To</label>
              <input
                id="auditTo"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </div>
          </div>
          <button className="button button-quiet button-small" type="button" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      </section>

      {events.isLoading ? (
        <p className="muted-copy" aria-busy="true">
          Loading audit events…
        </p>
      ) : null}

      {events.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not load the audit log</h2>
          <p>{events.error instanceof Error ? events.error.message : "The request failed."}</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => events.refetch()}
          >
            Try again
          </button>
        </section>
      ) : null}

      {!events.isLoading && !events.error && rows.length === 0 ? (
        <section className="empty-state">
          <p className="eyebrow">No matches</p>
          <h2>No audit events found.</h2>
          <p>Try a wider date range or clear the filters.</p>
        </section>
      ) : null}

      {rows.length > 0 ? (
        <>
          <ul className="audit-list">
            {rows.map((event) => (
              <li className="audit-row" key={event.id}>
                <div className="audit-row-main">
                  <div>
                    <p className="audit-action">{event.action}</p>
                    <p className="muted-copy">
                      {event.actorName ?? "Unknown actor"}
                      {event.actorEmail ? ` · ${event.actorEmail}` : ""}
                    </p>
                  </div>
                  <time dateTime={event.createdAt}>
                    {new Date(event.createdAt).toLocaleString("en-US")}
                  </time>
                </div>
                <p className="muted-copy">
                  {event.entityType} · {event.entityId}
                  {event.ip ? ` · ${event.ip}` : ""}
                </p>
                {Object.keys(event.metadata).length > 0 ? (
                  <details className="audit-details">
                    <summary>Metadata</summary>
                    <pre>{JSON.stringify(event.metadata, null, 2)}</pre>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>

          {events.hasNextPage ? (
            <div className="load-more">
              <button
                className="button button-secondary"
                type="button"
                disabled={events.isFetchingNextPage}
                onClick={() => events.fetchNextPage()}
              >
                {events.isFetchingNextPage ? "Loading…" : "Load more"}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </AppShell>
  );
}
