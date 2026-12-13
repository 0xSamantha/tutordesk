import { createBrowserRouter } from "react-router";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";

export const router = createBrowserRouter([
  {
    path: "/login",
    element: <LoginPage />,
  },
  {
    path: "/",
    element: (
      <ProtectedRoute>
        <DashboardPage />
      </ProtectedRoute>
    ),
  },
  {
    path: "/calendar",
    element: (
      <ProtectedRoute>
        <PlaceholderPage
          title="Calendar"
          description="Weekly availability, lessons, recurring series, and conflict checks arrive in M2."
        />
      </ProtectedRoute>
    ),
  },
  {
    path: "/students",
    element: (
      <ProtectedRoute>
        <PlaceholderPage
          title="Students"
          description="Student records, guardian links, and invitations arrive in M1."
        />
      </ProtectedRoute>
    ),
  },
  {
    path: "/invoices",
    element: (
      <ProtectedRoute>
        <PlaceholderPage
          title="Invoices"
          description="Invoice generation, Stripe Checkout, and receipts arrive in M4."
        />
      </ProtectedRoute>
    ),
  },
  {
    path: "/settings",
    element: (
      <ProtectedRoute>
        <PlaceholderPage
          title="Settings"
          description="Workspace settings, availability rules, and profile controls arrive in M1 and M2."
        />
      </ProtectedRoute>
    ),
  },
  {
    path: "/forgot-password",
    element: (
      <PlaceholderPage
        title="Password help"
        description="Self-serve password reset arrives with the invite and email flow in M1."
      />
    ),
  },
  {
    path: "/reset-password",
    element: (
      <PlaceholderPage
        title="Reset password"
        description="Self-serve password reset arrives with the invite and email flow in M1."
      />
    ),
  },
  {
    path: "/accept-invite/:token",
    element: (
      <PlaceholderPage
        title="Accept invitation"
        description="Guardian invitations and account creation arrive in M1."
      />
    ),
  },
  {
    path: "*",
    element: (
      <PlaceholderPage
        title="Not found"
        description="That page does not exist yet. The dashboard is the best place to continue."
      />
    ),
  },
]);
