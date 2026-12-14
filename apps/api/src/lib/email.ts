import { Resend } from "resend";
import {
  renderInviteEmail,
  renderInvoiceEmail,
  renderLessonReminderEmail,
  renderReceiptEmail,
  type InvoiceEmailProps,
  type LessonReminderEmailProps,
  type ReceiptEmailProps,
} from "@tutordesk/emails";
import { env } from "../env";
import { AppError } from "./errors";
import { logger } from "./logger";

type OutboxEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: "invite" | "lesson_reminder" | "invoice" | "receipt";
};

const outbox: OutboxEmail[] = [];
const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

function redactEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${local?.slice(0, 1) ?? ""}***@${domain ?? ""}`;
}

export function getEmailOutbox(): readonly OutboxEmail[] {
  return outbox;
}

export function clearEmailOutbox(): void {
  outbox.length = 0;
}

async function sendMessage(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: OutboxEmail["template"];
  devLog?: Record<string, unknown>;
}) {
  if (env.NODE_ENV === "test") {
    outbox.push({
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
      template: input.template,
    });
    return { id: "test-outbox" };
  }

  if (resend && env.EMAIL_FROM) {
    const result = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });

    if (result.error) {
      throw new AppError(502, "EMAIL_DELIVERY_FAILED", "The email could not be sent.");
    }

    return { id: result.data?.id ?? "resend" };
  }

  if (env.NODE_ENV === "production") {
    throw new AppError(503, "EMAIL_NOT_CONFIGURED", "Email delivery is not configured.");
  }

  logger.info(
    {
      template: input.template,
      to: redactEmail(input.to),
      ...input.devLog,
    },
    "Email transport not configured; printed locally",
  );

  return { id: "console" };
}

export async function sendInviteEmail(input: {
  to: string;
  workspaceName: string;
  inviterName: string;
  inviteUrl: string;
  expiresAt: string;
}) {
  const subject = `You're invited to ${input.workspaceName} on TutorDesk`;
  const { html, text } = renderInviteEmail({
    workspaceName: input.workspaceName,
    inviterName: input.inviterName,
    inviteUrl: input.inviteUrl,
    expiresAt: input.expiresAt,
  });

  return sendMessage({
    to: input.to,
    subject,
    html,
    text,
    template: "invite",
    devLog: { inviteUrl: input.inviteUrl },
  });
}

export async function sendLessonReminderEmail(
  input: LessonReminderEmailProps & { to: string; subject: string },
) {
  const { html, text } = renderLessonReminderEmail(input);

  return sendMessage({
    to: input.to,
    subject: input.subject,
    html,
    text,
    template: "lesson_reminder",
  });
}

export async function sendInvoiceEmail(input: InvoiceEmailProps & { to: string; subject: string }) {
  const { html, text } = renderInvoiceEmail(input);

  return sendMessage({
    to: input.to,
    subject: input.subject,
    html,
    text,
    template: "invoice",
    devLog: { invoiceNumber: input.invoiceNumber },
  });
}

export async function sendReceiptEmail(input: ReceiptEmailProps & { to: string; subject: string }) {
  const { html, text } = renderReceiptEmail(input);

  return sendMessage({
    to: input.to,
    subject: input.subject,
    html,
    text,
    template: "receipt",
    devLog: { invoiceNumber: input.invoiceNumber },
  });
}
