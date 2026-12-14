import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { formatUsd } from "@tutordesk/shared";
import { AppShell } from "../components/AppShell";
import { apiFetch } from "../lib/api";
import type { InvoiceListItem } from "../lib/types";

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

export function InvoicesPage() {
  const invoices = useQuery({
    queryKey: ["invoices"],
    queryFn: () => apiFetch<{ invoices: InvoiceListItem[] }>("/api/v1/invoices"),
  });

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Billing</p>
          <h1>Invoices</h1>
          <p className="page-subtitle">
            Turn completed lessons into invoices, send them, and track payment.
          </p>
        </div>
        <div className="page-actions">
          <Link className="button button-primary" to="/invoices/new">
            Create invoice
          </Link>
        </div>
      </section>

      {invoices.isLoading ? (
        <div className="invoice-list" aria-busy="true">
          <div className="invoice-card invoice-card-skeleton" />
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
          <p className="eyebrow">Nothing billed yet</p>
          <h2>Create your first invoice.</h2>
          <p>
            Complete a lesson, then turn it into an invoice for the guardian who receives billing.
          </p>
          <Link className="button button-primary" to="/invoices/new">
            Create invoice
          </Link>
        </section>
      ) : null}

      {invoices.data && invoices.data.invoices.length > 0 ? (
        <ul className="invoice-list">
          {invoices.data.invoices.map((invoice) => (
            <li key={invoice.id}>
              <Link className="invoice-card" to={`/invoices/${invoice.id}`}>
                <div className="invoice-card-main">
                  <span className={`status-pill status-${invoice.status}`}>{invoice.status}</span>
                  <h2>{invoice.number}</h2>
                  <p>
                    {invoice.parentName} · {invoice.parentEmail}
                  </p>
                </div>
                <div className="invoice-card-side">
                  <strong>{formatUsd(invoice.totalCents)}</strong>
                  <p>Due {dateLabel(invoice.dueDate)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </AppShell>
  );
}
