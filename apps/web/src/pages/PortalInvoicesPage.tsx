import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { formatUsd } from "@tutordesk/shared";
import { PortalShell } from "../components/PortalShell";
import { apiFetch, ApiError } from "../lib/api";
import type { PortalInvoice } from "../lib/types";

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

export function PortalInvoicesPage() {
  const [searchParams] = useSearchParams();
  const [payingId, setPayingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const invoices = useQuery({
    queryKey: ["portalInvoices"],
    queryFn: () => apiFetch<{ invoices: PortalInvoice[] }>("/api/v1/portal/invoices"),
  });

  async function pay(invoiceId: string) {
    setError(null);
    setPayingId(invoiceId);
    try {
      const response = await apiFetch<{ url: string }>(
        `/api/v1/portal/invoices/${invoiceId}/checkout`,
        { method: "POST" },
      );
      window.location.assign(response.url);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === "STRIPE_NOT_CONFIGURED"
          ? "Online payment is not configured yet. Please contact your tutor."
          : caught instanceof Error
            ? caught.message
            : "The payment link could not be created.",
      );
      setPayingId(null);
    }
  }

  return (
    <PortalShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Billing</p>
          <h1>Invoices</h1>
          <p className="page-subtitle">View balances and pay securely online.</p>
        </div>
      </section>

      {searchParams.get("paid") === "1" ? (
        <p className="form-success" role="status">
          Payment received. Your receipt will arrive by email.
        </p>
      ) : null}
      {searchParams.get("canceled") === "1" ? (
        <p className="form-error" role="alert">
          Payment was canceled. You can try again when ready.
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      {invoices.isLoading ? (
        <div className="invoice-list" aria-busy="true">
          <div className="invoice-card invoice-card-skeleton" />
        </div>
      ) : null}

      {invoices.error ? (
        <section className="notice notice-error" role="alert">
          <h2>Could not load invoices</h2>
          <p>{invoices.error instanceof Error ? invoices.error.message : "The request failed."}</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => invoices.refetch()}
          >
            Try again
          </button>
        </section>
      ) : null}

      {!invoices.isLoading && !invoices.error && invoices.data?.invoices.length === 0 ? (
        <section className="empty-state">
          <p className="eyebrow">All clear</p>
          <h2>No invoices yet.</h2>
          <p>When your tutor sends an invoice, it will appear here with a secure payment link.</p>
        </section>
      ) : null}

      {invoices.data && invoices.data.invoices.length > 0 ? (
        <ul className="invoice-list">
          {invoices.data.invoices.map((invoice) => {
            const payable = invoice.status === "open" || invoice.status === "overdue";
            return (
              <li key={invoice.id}>
                <article className="invoice-card">
                  <div className="invoice-card-main">
                    <span className={`status-pill status-${invoice.status}`}>{invoice.status}</span>
                    <h2>{invoice.number}</h2>
                    <p>Due {dateLabel(invoice.dueDate)}</p>
                  </div>
                  <div className="invoice-card-side">
                    <strong>{formatUsd(invoice.totalCents)}</strong>
                    {payable ? (
                      <button
                        className="button button-primary button-small"
                        type="button"
                        disabled={payingId !== null}
                        onClick={() => pay(invoice.id)}
                      >
                        {payingId === invoice.id ? "Opening…" : "Pay invoice"}
                      </button>
                    ) : (
                      <p>{invoice.status === "paid" ? "Paid" : "No action needed"}</p>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      ) : null}
    </PortalShell>
  );
}
