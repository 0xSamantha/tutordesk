import type { Request, Response } from "express";
import type Stripe from "stripe";
import { db, stripeEvents } from "@tutordesk/db";
import { formatUsd } from "@tutordesk/shared";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import { sendReceiptEmail } from "../lib/email";
import {
  getInvoice,
  markInvoicePaidFromStripe,
  markInvoiceRefundedByPaymentIntent,
} from "../repositories/invoices";
import { constructStripeEvent } from "../services/stripe";

async function sendReceipt(workspaceId: string, invoiceId: string) {
  const detail = await getInvoice(workspaceId, invoiceId);
  if (!detail) return;

  try {
    await sendReceiptEmail({
      to: detail.parentEmail,
      subject: `Receipt for invoice ${detail.invoice.number}`,
      workspaceName: detail.workspaceName,
      parentName: detail.parentName,
      invoiceNumber: detail.invoice.number,
      totalLabel: formatUsd(detail.invoice.totalCents),
      paidDateLabel: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    });
  } catch (error) {
    logger.warn({ err: error, invoiceId }, "Could not send Stripe receipt email");
  }
}

export async function stripeWebhookHandler(request: Request, response: Response) {
  const signature = request.headers["stripe-signature"];

  if (typeof signature !== "string" || !Buffer.isBuffer(request.body)) {
    response.status(400).json({ error: "Missing Stripe signature or raw body." });
    return;
  }

  let event: Stripe.Event;

  try {
    event = constructStripeEvent(request.body, signature);
  } catch (error) {
    if (error instanceof AppError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    response.status(400).json({ error: "Invalid Stripe signature." });
    return;
  }

  const [recorded] = await db
    .insert(stripeEvents)
    .values({ eventId: event.id, type: event.type })
    .onConflictDoNothing()
    .returning();

  if (!recorded) {
    response.json({ received: true, duplicate: true });
    return;
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const invoiceId = session.metadata?.invoice_id;
      const workspaceId = session.metadata?.workspace_id;
      const paymentIntent =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id;

      if (!invoiceId || !workspaceId || !paymentIntent || session.amount_total === null) {
        logger.warn({ eventId: event.id }, "Stripe checkout event missing invoice metadata");
        response.json({ received: true });
        return;
      }

      const result = await markInvoicePaidFromStripe({
        workspaceId,
        invoiceId,
        amountCents: session.amount_total,
        paymentIntentId: paymentIntent,
      });

      if (result && !result.alreadyPaid) {
        await sendReceipt(workspaceId, invoiceId);
      }
    } else if (event.type === "payment_intent.succeeded") {
      const intent = event.data.object as Stripe.PaymentIntent;
      const invoiceId = intent.metadata?.invoice_id;
      const workspaceId = intent.metadata?.workspace_id;

      if (!invoiceId || !workspaceId) {
        logger.warn({ eventId: event.id }, "Stripe payment event missing invoice metadata");
        response.json({ received: true });
        return;
      }

      const result = await markInvoicePaidFromStripe({
        workspaceId,
        invoiceId,
        amountCents: intent.amount_received || intent.amount,
        paymentIntentId: intent.id,
      });

      if (result && !result.alreadyPaid) {
        await sendReceipt(workspaceId, invoiceId);
      }
    } else if (event.type === "charge.refunded") {
      const charge = event.data.object as Stripe.Charge;
      const paymentIntent =
        typeof charge.payment_intent === "string"
          ? charge.payment_intent
          : charge.payment_intent?.id;

      if (paymentIntent) {
        await markInvoiceRefundedByPaymentIntent(paymentIntent);
      }
    }

    response.json({ received: true });
  } catch (error) {
    logger.error({ err: error, eventId: event.id }, "Stripe webhook processing failed");
    response.status(500).json({ error: "Webhook processing failed." });
  }
}
