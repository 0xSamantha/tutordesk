import { useQuery } from "@tanstack/react-query";
import { AppShell } from "../components/AppShell";
import { apiFetch, ApiError } from "../lib/api";
import type { MeResponse } from "../lib/types";

export function DashboardPage() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 1,
  });

  const workspace = me.data?.memberships[0]?.workspace;
  const role = me.data?.memberships[0]?.role;

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1>{workspace?.name ?? "Your desk"}</h1>
          <p className="page-subtitle">
            {workspace
              ? `${workspace.timezone} · ${workspace.currency} · ${role}`
              : "Set up your workspace to get started."}
          </p>
        </div>
        <span className="stage-badge">M0 foundation</span>
      </section>

      {me.isLoading ? (
        <div className="card-grid" aria-busy="true">
          <div className="card card-skeleton" />
          <div className="card card-skeleton" />
          <div className="card card-skeleton" />
        </div>
      ) : null}

      {me.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not load your desk</h2>
          <p>{me.error instanceof Error ? me.error.message : "The request failed."}</p>
          <button className="button button-secondary" type="button" onClick={() => me.refetch()}>
            Try again
          </button>
        </section>
      ) : null}

      {me.data ? (
        <>
          <section className="card-grid" aria-label="Workspace summary">
            <article className="card card-feature">
              <p className="card-kicker">Signed in as</p>
              <h2>{me.data.user.name}</h2>
              <p>{me.data.user.email}</p>
              <dl className="detail-list">
                <div>
                  <dt>Role</dt>
                  <dd>{role ?? "No role"}</dd>
                </div>
                <div>
                  <dt>Time zone</dt>
                  <dd>{workspace?.timezone ?? me.data.user.timezone}</dd>
                </div>
              </dl>
            </article>

            <article className="card">
              <p className="card-kicker">Next milestone</p>
              <h2>People and access</h2>
              <p>
                M1 adds students, guardians, invitations, role checks, and the parent portal shell.
              </p>
              <p className="card-note">
                The foundation is live: monorepo, Postgres, migrations, Better Auth, health checks,
                and this shell.
              </p>
            </article>

            <article className="card card-accent">
              <p className="card-kicker">Operating principle</p>
              <h2>Keep private notes private.</h2>
              <p>
                Parent-facing views will be built from shared summaries only. Tutor notes never
                leave the owner’s side of the desk.
              </p>
            </article>
          </section>

          <section className="next-steps" aria-labelledby="next-steps-title">
            <div>
              <p className="eyebrow">What is ready</p>
              <h2 id="next-steps-title">A verified foundation</h2>
            </div>
            <ul className="check-list">
              <li>Owner login with secure sessions</li>
              <li>Postgres schema and migrations</li>
              <li>Tenant-aware workspace membership</li>
              <li>Health and readiness endpoints</li>
              <li>CI, formatting, linting, and type checks</li>
            </ul>
          </section>
        </>
      ) : null}
    </AppShell>
  );
}
