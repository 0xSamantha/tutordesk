import { Link } from "react-router";
import { AppShell } from "../components/AppShell";

export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Coming next</p>
          <h1>{title}</h1>
          <p className="page-subtitle">{description}</p>
        </div>
      </section>
      <section className="notice">
        <h2>This surface is intentionally empty in M0.</h2>
        <p>
          The foundation milestone ships authentication, workspace access, health checks, and the
          application shell. This route is wired now so later milestones have a stable home.
        </p>
        <Link className="button button-secondary" to="/">
          Back to dashboard
        </Link>
      </section>
    </AppShell>
  );
}
