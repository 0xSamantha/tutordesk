import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { NavLink, useNavigate } from "react-router";
import { apiFetch } from "../lib/api";
import { authClient } from "../lib/auth-client";
import type { MeResponse } from "../lib/types";

export function PortalShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
  });
  const workspace = me.data?.memberships[0]?.workspace;

  async function signOut() {
    await authClient.signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell portal-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="/portal">
          <span className="brand-mark" aria-hidden="true">
            TD
          </span>
          <span className="brand-word">
            Tutor<span>Desk</span>
          </span>
        </a>

        <span className="portal-badge">Parent portal</span>

        <nav className="topnav" aria-label="Parent portal">
          <NavLink
            className={({ isActive }) => (isActive ? "topnav-link is-current" : "topnav-link")}
            to="/portal"
            end
          >
            Overview
          </NavLink>
          <NavLink
            className={({ isActive }) => (isActive ? "topnav-link is-current" : "topnav-link")}
            to="/portal/invoices"
          >
            Invoices
          </NavLink>
        </nav>

        <button className="button button-quiet" type="button" onClick={signOut}>
          Sign out
        </button>
      </header>

      <main id="main-content" className="page-shell">
        {children}
      </main>

      {workspace ? (
        <footer className="portal-footer">
          <span>{workspace.name}</span>
          <span>{workspace.timezone}</span>
        </footer>
      ) : null}
    </div>
  );
}
