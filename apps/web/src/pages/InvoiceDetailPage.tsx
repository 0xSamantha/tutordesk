import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { formatUsd } from "@tutordesk/shared";
import { AppShell } from "../components/AppShell";
import { apiFetch, ApiError } from "../lib/api";
import type { InvoiceDetailResponse } from "../lib/types";

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

export function InvoiceDetailPage() {
  const { invoiceId } = useParams();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualNote, setManualNote] = useState("");
  const [voidOpen, setVoidOpen] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["invoice", invoiceId],
    queryFn: () => apiFetch<InvoiceDetailResponse>(`/api/v1/invoices/${invoiceId}`),
    enabled: Boolean(invoiceId),
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    await queryClient.invalidateQueries({ queryKey: ["invoices"] });
  }

  async function sendInvoice() {
    setBusy("send");
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/api/v1/invoices/${invoiceId}/send`, { method: "POST" });
      setMessage("Invoice email sent.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The invoice could not be sent.");
    } finally {
      setBusy(null);
    }
  }

  async function markPaid() {
    setBusy("paid");
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/api/v1/invoices/${invoiceId}/mark-paid`, {
        method: "POST",
        body: JSON.stringify({ note: manualNote.trim() || null }),
      });
      setManualOpen(false);
      setManualNote("");
      setMessage("Invoice marked paid.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The invoice could not be marked paid.");
    } finally {
      setBusy(null);
    }
  }

  async function voidInvoice() {
    setBusy("void");
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/api/v1/invoices/${invoiceId}/void`, { method: "POST" });
      setVoidOpen(false);
      setMessage("Invoice voided. Its lessons are available to re-invoice.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The invoice could not be voided.");
    } finally {
      setBusy(null);
    }
  }

  async function createPaymentLink() {
    setBusy("checkout");
    setError(null);
    setMessage(null);
    try {
      const response = await apiFetch<{ url: string }>(`/api/v1/invoices/${invoiceId}/checkout`, {
        method: "POST",
      });
      setCheckoutUrl(response.url);
      await refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === "STRIPE_NOT_CONFIGURED"
          ? "Stripe is not configured in this environment."
          : caught instanceof Error
            ? caught.message
            : "The payment link could not be created.",
      );
    } finally {
      setBusy(null);
    }
  }

  if (!invoiceId) {
    return (
      <AppShell>
        <section className="notice notice-error">
          <h2>Invoice not found</h2>
          <Link className="button button-secondary" to="/invoices">
            Back to invoices
          </Link>
        </section>
      </AppShell>
    );
  }

  if (detail.isLoading) {
    return (
      <AppShell>
        <div className="center-state center-state-page" aria-busy="true">
          <p className="eyebrow">Invoice</p>
          <p>Loading the invoice…</p>
        </div>
      </AppShell>
    );
  }

  if (detail.error || !detail.data) {
    return (
      <AppShell>
        <section className="notice notice-error" role="alert">
          <h2>Could not open this invoice</h2>
          <p>
            {detail.error instanceof Error ? detail.error.message : "The invoice could not load."}
          </p>
          <Link className="button button-secondary" to="/invoices">
            Back to invoices
          </Link>
        </section>
      </AppShell>
    );
  }

  const { invoice, parentName, parentEmail, items } = detail.data;
  const payable = invoice.status === "open" || invoice.status === "overdue";
  const voidable = invoice.status !== "paid" && invoice.status !== "void";

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/invoices">
            ← Back to invoices
          </Link>
          <p className="eyebrow">Invoice</p>
          <h1>{invoice.number}</h1>
          <p className="page-subtitle">
            {parentName} · {parentEmail} · Due {dateLabel(invoice.dueDate)}
          </p>
        </div>
        <span className={`status-pill status-${invoice.status}`}>{invoice.status}</span>
      </section>

      <div className="detail-layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Line items</p>
              <h2>Lessons billed</h2>
            </div>
          </div>
          <div className="panel-body">
            <table className="invoice-table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.description}</td>
                    <td>{formatUsd(item.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="invoice-summary">
              <span>Total</span>
              <strong>{formatUsd(invoice.totalCents)}</strong>
            </div>
            {invoice.paidAt ? (
              <p className="form-success" role="status">
                Paid {new Date(invoice.paidAt).toLocaleDateString("en-US")}.
              </p>
            ) : null}
            {message ? (
              <p className="form-success" role="status">
                {message}
              </p>
            ) : null}
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </section>

        <div className="detail-rail">
          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Actions</p>
                <h2>Send and collect</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Send the invoice email, create a Stripe payment link, or record a manual payment.
              </p>
              <div className="action-stack">
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={!payable || busy !== null}
                  onClick={sendInvoice}
                >
                  {busy === "send" ? "Sending…" : "Send invoice email"}
                </button>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={!payable || busy !== null}
                  onClick={createPaymentLink}
                >
                  {busy === "checkout" ? "Creating…" : "Create payment link"}
                </button>
                {checkoutUrl ? <code className="feed-url">{checkoutUrl}</code> : null}
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={!payable || busy !== null}
                  onClick={() => setManualOpen((open) => !open)}
                >
                  Mark paid manually
                </button>
              </div>

              {manualOpen ? (
                <div className="compact-form">
                  <div className="field">
                    <label htmlFor="manualNote">Payment note</label>
                    <input
                      id="manualNote"
                      value={manualNote}
                      onChange={(event) => setManualNote(event.target.value)}
                      placeholder="Zelle, cash, check number…"
                    />
                  </div>
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={busy !== null}
                    onClick={markPaid}
                  >
                    {busy === "paid" ? "Recording…" : "Confirm manual payment"}
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          <section className="panel panel-danger">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Void</p>
                <h2>Release these lessons</h2>
              </div>
            </div>
            <div className="panel-body">
              <p className="muted-copy">
                Voiding makes the lessons available to invoice again. Paid invoices cannot be
                voided.
              </p>
              {voidOpen ? (
                <div className="confirm-row">
                  <button
                    className="button button-danger"
                    type="button"
                    disabled={busy !== null}
                    onClick={voidInvoice}
                  >
                    {busy === "void" ? "Voiding…" : "Yes, void invoice"}
                  </button>
                  <button
                    className="button button-quiet"
                    type="button"
                    onClick={() => setVoidOpen(false)}
                  >
                    Keep invoice
                  </button>
                </div>
              ) : (
                <button
                  className="button button-quiet"
                  type="button"
                  disabled={!voidable}
                  onClick={() => setVoidOpen(true)}
                >
                  Void invoice
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
