import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import * as Sentry from "@sentry/react";
import { router } from "./router";
import { initWebSentry } from "./lib/sentry";
import "./styles/tokens.css";
import "./styles/global.css";

initWebSentry();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element not found.");
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Sentry.ErrorBoundary
        fallback={
          <main className="center-state">
            <p className="eyebrow">TutorDesk</p>
            <h1>Something went wrong.</h1>
            <p>Refresh the page to try again.</p>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          </main>
        }
      >
        <RouterProvider router={router} />
      </Sentry.ErrorBoundary>
    </QueryClientProvider>
  </StrictMode>,
);
