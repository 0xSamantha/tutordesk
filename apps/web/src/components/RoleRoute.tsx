import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router";
import { apiFetch } from "../lib/api";
import { authClient } from "../lib/auth-client";
import type { MeResponse } from "../lib/types";

type Role = "owner" | "tutor" | "parent";

export function RoleRoute({
  allow,
  redirectTo,
  children,
}: {
  allow: readonly Role[];
  redirectTo: string;
  children: ReactNode;
}) {
  const session = authClient.useSession();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
    enabled: Boolean(session.data),
    retry: false,
  });

  if (session.isPending || (session.data && me.isLoading)) {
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

  if (me.error || !me.data) {
    return (
      <main className="center-state">
        <p className="eyebrow">Workspace</p>
        <p>Your workspace could not be loaded.</p>
        <button className="button button-secondary" type="button" onClick={() => me.refetch()}>
          Try again
        </button>
      </main>
    );
  }

  const role = me.data.memberships[0]?.role;

  if (!role) {
    return (
      <main className="center-state">
        <p className="eyebrow">Workspace</p>
        <p>No active workspace membership was found.</p>
      </main>
    );
  }

  if (!allow.includes(role)) {
    return <Navigate to={redirectTo} replace />;
  }

  return children;
}
