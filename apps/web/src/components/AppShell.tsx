import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { authClient } from "../lib/auth-client";

const navItems = ["Calendar", "Students", "Invoices", "Settings"];

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();

  async function signOut() {
    await authClient.signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="TutorDesk home">
          <span className="brand-mark" aria-hidden="true">
            TD
          </span>
          <span className="brand-word">
            Tutor<span>Desk</span>
          </span>
        </a>

        <nav className="topnav" aria-label="Main">
          <a className="topnav-link is-current" href="/" aria-current="page">
            Dashboard
          </a>
          {navItems.map((item) => (
            <span className="topnav-link is-pending" key={item} aria-disabled="true">
              {item}
              <span className="soon-tag">soon</span>
            </span>
          ))}
        </nav>

        <button className="button button-quiet" type="button" onClick={signOut}>
          Sign out
        </button>
      </header>

      <main className="page-shell">{children}</main>
    </div>
  );
}
