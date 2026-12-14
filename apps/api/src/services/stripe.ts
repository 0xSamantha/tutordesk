import Stripe from "stripe";
import { env } from "../env";
import { AppError } from "../lib/errors";

export const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null;

export async function createInvoiceCheckoutSession(input: {
  invoiceId: string;
  workspaceId: string;
  invoiceNumber: string;
  totalCents: number;
  parentEmail: string;
}) {
  if (!stripe) {
    throw new AppError(503, "STRIPE_NOT_CONFIGURED", "Stripe is not configured.");
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: input.parentEmail,
    client_reference_id: input.invoiceId,
    metadata: {
      invoice_id: input.invoiceId,
      workspace_id: input.workspaceId,
      invoice_number: input.invoiceNumber,
    },
    payment_intent_data: {
      metadata: {
        invoice_id: input.invoiceId,
        workspace_id: input.workspaceId,
      },
      receipt_email: input.parentEmail,
    },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: input.totalCents,
          product_data: {
            name: `TutorDesk invoice ${input.invoiceNumber}`,
          },
        },
      },
    ],
    success_url: `${env.APP_BASE_URL}/portal/invoices?paid=1`,
    cancel_url: `${env.APP_BASE_URL}/portal/invoices?canceled=1`,
  });

  if (!session.url) {
    throw new AppError(502, "STRIPE_CHECKOUT_FAILED", "Stripe did not return a checkout URL.");
  }

  return { id: session.id, url: session.url };
}

export function constructStripeEvent(payload: Buffer, signature: string) {
  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
    throw new AppError(503, "STRIPE_NOT_CONFIGURED", "Stripe webhooks are not configured.");
  }

  return stripe.webhooks.constructEvent(payload, signature, env.STRIPE_WEBHOOK_SECRET);
}
