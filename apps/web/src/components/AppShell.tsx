import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router";
import { authClient } from "../lib/auth-client";

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();

  async function signOut() {
    await authClient.signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            TD
          </span>
          <span className="brand-word">
            Tutor<span>Desk</span>
          </span>
        </a>

        <nav className="topnav" aria-label="Main">
          <NavLink
            className={({ isActive }) => (isActive ? "topnav-link is-current" : "topnav-link")}
            to="/"
            end
          >
            Dashboard
          </NavLink>
          <NavLink
            className={({ isActive }) => (isActive ? "topnav-link is-current" : "topnav-link")}
            to="/students"
          >
            Students
          </NavLink>
          <NavLink
            className={({ isActive }) => (isActive ? "topnav-link is-current" : "topnav-link")}
            to="/calendar"
          >
            Calendar
          </NavLink>
          <NavLink
            className={({ isActive }) => (isActive ? "topnav-link is-current" : "topnav-link")}
            to="/invoices"
          >
            Invoices
          </NavLink>
          <NavLink
            className={({ isActive }) => (isActive ? "topnav-link is-current" : "topnav-link")}
            to="/settings"
          >
            Settings
          </NavLink>
        </nav>

        <button className="button button-quiet" type="button" onClick={signOut}>
          Sign out
        </button>
      </header>

      <main id="main-content" className="page-shell">
        {children}
      </main>
    </div>
  );
}
