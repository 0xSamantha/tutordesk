import type { ReactNode } from "react";
import { createBrowserRouter } from "react-router";
import { RoleRoute } from "./components/RoleRoute";
import { AcceptInvitePage } from "./pages/AcceptInvitePage";
import { AuditPage } from "./pages/AuditPage";
import { CalendarPage } from "./pages/CalendarPage";
import { DashboardPage } from "./pages/DashboardPage";
import { InvoiceDetailPage } from "./pages/InvoiceDetailPage";
import { InvoiceNewPage } from "./pages/InvoiceNewPage";
import { InvoicesPage } from "./pages/InvoicesPage";
import { LessonDetailPage } from "./pages/LessonDetailPage";
import { LessonNewPage } from "./pages/LessonNewPage";
import { LoginPage } from "./pages/LoginPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { SettingsPage } from "./pages/SettingsPage";
import { PortalHomePage } from "./pages/PortalHomePage";
import { PortalInvoicesPage } from "./pages/PortalInvoicesPage";
import { PortalStudentPage } from "./pages/PortalStudentPage";
import { StudentDetailPage } from "./pages/StudentDetailPage";
import { StudentNewPage } from "./pages/StudentNewPage";
import { StudentsPage } from "./pages/StudentsPage";

function tutorRoute(children: ReactNode) {
  return (
    <RoleRoute allow={["owner", "tutor"]} redirectTo="/portal">
      {children}
    </RoleRoute>
  );
}

function ownerRoute(children: ReactNode) {
  return (
    <RoleRoute allow={["owner"]} redirectTo="/">
      {children}
    </RoleRoute>
  );
}

function parentRoute(children: ReactNode) {
  return (
    <RoleRoute allow={["parent"]} redirectTo="/">
      {children}
    </RoleRoute>
  );
}

export const router = createBrowserRouter([
  {
    path: "/login",
    element: <LoginPage />,
  },
  {
    path: "/",
    element: tutorRoute(<DashboardPage />),
  },
  {
    path: "/calendar",
    element: tutorRoute(<CalendarPage />),
  },
  {
    path: "/lessons/new",
    element: tutorRoute(<LessonNewPage />),
  },
  {
    path: "/lessons/:lessonId",
    element: tutorRoute(<LessonDetailPage />),
  },
  {
    path: "/students",
    element: tutorRoute(<StudentsPage />),
  },
  {
    path: "/students/new",
    element: tutorRoute(<StudentNewPage />),
  },
  {
    path: "/students/:studentId",
    element: tutorRoute(<StudentDetailPage />),
  },
  {
    path: "/invoices",
    element: tutorRoute(<InvoicesPage />),
  },
  {
    path: "/invoices/new",
    element: tutorRoute(<InvoiceNewPage />),
  },
  {
    path: "/invoices/:invoiceId",
    element: tutorRoute(<InvoiceDetailPage />),
  },
  {
    path: "/settings",
    element: tutorRoute(<SettingsPage />),
  },
  {
    path: "/audit",
    element: ownerRoute(<AuditPage />),
  },
  {
    path: "/portal",
    element: parentRoute(<PortalHomePage />),
  },
  {
    path: "/portal/students/:studentId",
    element: parentRoute(<PortalStudentPage />),
  },
  {
    path: "/portal/invoices",
    element: parentRoute(<PortalInvoicesPage />),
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
    element: <AcceptInvitePage />,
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
