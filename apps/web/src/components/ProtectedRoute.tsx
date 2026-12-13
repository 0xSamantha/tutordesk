import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { authClient } from "../lib/auth-client";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const session = authClient.useSession();

  if (session.isPending) {
    return (
      <main className="center-state" aria-busy="true">
        <p className="eyebrow">TutorDesk</p>
        <p>Opening your desk…</p>
      </main>
    );
  }

  if (!session.data) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
