export type InviteEmailProps = {
  workspaceName: string;
  inviterName: string;
  inviteUrl: string;
  expiresAt: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderInviteEmail({
  workspaceName,
  inviterName,
  inviteUrl,
  expiresAt,
}: InviteEmailProps): { html: string; text: string } {
  const safeWorkspace = escapeHtml(workspaceName);
  const safeInviter = escapeHtml(inviterName);
  const safeUrl = escapeHtml(inviteUrl);
  const safeExpires = escapeHtml(expiresAt);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>You are invited to ${safeWorkspace} on TutorDesk</title>
  </head>
  <body style="margin:0;padding:32px 0;background:#f6f1e7;color:#152b3a;font-family:Inter,Avenir Next,Segoe UI,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
      <tr>
        <td align="center" style="padding:0 16px;">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;border:1px solid #d9cfbf;border-radius:10px;background:#fffdf8;border-collapse:separate;">
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 16px;color:#2f5d50;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;">TutorDesk</p>
                <h1 style="margin:0 0 20px;color:#152b3a;font-family:Georgia,serif;font-size:30px;font-weight:600;line-height:1.15;">A parent portal invitation</h1>
                <p style="margin:0 0 24px;color:#334a58;font-size:16px;line-height:1.6;">
                  ${safeInviter} invited you to ${safeWorkspace} on TutorDesk. Use the link below to create your account and see your student’s lessons, shared summaries, and invoices.
                </p>
                <p style="margin:0 0 24px;">
                  <a href="${safeUrl}" style="display:inline-block;padding:12px 18px;border-radius:4px;background:#2f5d50;color:#fffdf8;font-size:14px;font-weight:700;text-decoration:none;">Accept invitation</a>
                </p>
                <p style="margin:0;color:#6b7774;font-size:13px;line-height:1.5;">This invitation expires on ${safeExpires}.</p>
                <hr style="margin:24px 0;border:0;border-top:1px solid #d9cfbf;" />
                <p style="margin:0;color:#6b7774;font-size:12px;line-height:1.6;word-break:break-all;">
                  If the button does not work, copy and paste this link into your browser:<br />
                  ${safeUrl}
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${inviterName} invited you to ${workspaceName} on TutorDesk.`,
    "",
    "Create your parent account and see your student’s lessons, shared summaries, and invoices:",
    inviteUrl,
    "",
    `This invitation expires on ${expiresAt}.`,
  ].join("\n");

  return { html, text };
}

export type LessonReminderEmailProps = {
  workspaceName: string;
  studentName: string;
  startsAtLabel: string;
  modeLabel: string;
  location: string | null;
};

export function renderLessonReminderEmail({
  workspaceName,
  studentName,
  startsAtLabel,
  modeLabel,
  location,
}: LessonReminderEmailProps): { html: string; text: string } {
  const safeWorkspace = escapeHtml(workspaceName);
  const safeStudent = escapeHtml(studentName);
  const safeTime = escapeHtml(startsAtLabel);
  const safeMode = escapeHtml(modeLabel);
  const safeLocation = location ? escapeHtml(location) : "";

  const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Lesson reminder</title></head>
  <body style="margin:0;padding:32px 0;background:#f6f1e7;color:#152b3a;font-family:Inter,Avenir Next,Segoe UI,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
      <tr>
        <td align="center" style="padding:0 16px;">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;border:1px solid #d9cfbf;border-radius:10px;background:#fffdf8;border-collapse:separate;">
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 16px;color:#2f5d50;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;">TutorDesk reminder</p>
                <h1 style="margin:0 0 20px;color:#152b3a;font-family:Georgia,serif;font-size:30px;font-weight:600;line-height:1.15;">Lesson coming up</h1>
                <p style="margin:0 0 16px;color:#334a58;font-size:16px;line-height:1.6;">
                  ${safeStudent} has a tutoring lesson with ${safeWorkspace}.
                </p>
                <p style="margin:0 0 8px;color:#152b3a;font-size:16px;font-weight:700;">${safeTime}</p>
                <p style="margin:0 0 24px;color:#334a58;font-size:15px;line-height:1.6;">
                  ${safeMode}${safeLocation ? ` · ${safeLocation}` : ""}
                </p>
                <p style="margin:0;color:#6b7774;font-size:13px;line-height:1.5;">
                  Private teaching notes are never included in reminder emails.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `Lesson reminder for ${studentName} with ${workspaceName}.`,
    "",
    startsAtLabel,
    `${modeLabel}${location ? ` · ${location}` : ""}`,
    "",
    "Private teaching notes are never included in reminder emails.",
  ].join("\n");

  return { html, text };
}

export type InvoiceEmailProps = {
  workspaceName: string;
  parentName: string;
  invoiceNumber: string;
  totalLabel: string;
  dueDateLabel: string;
  payUrl: string;
};

function emailShell(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${escapeHtml(title)}</title></head>
  <body style="margin:0;padding:32px 0;background:#f6f1e7;color:#152b3a;font-family:Inter,Avenir Next,Segoe UI,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
      <tr>
        <td align="center" style="padding:0 16px;">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;border:1px solid #d9cfbf;border-radius:10px;background:#fffdf8;border-collapse:separate;">
            <tr><td style="padding:32px;">
              <p style="margin:0 0 16px;color:#2f5d50;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;">TutorDesk</p>
              ${body}
            </td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderInvoiceEmail({
  workspaceName,
  parentName,
  invoiceNumber,
  totalLabel,
  dueDateLabel,
  payUrl,
}: InvoiceEmailProps): { html: string; text: string } {
  const safeWorkspace = escapeHtml(workspaceName);
  const safeParent = escapeHtml(parentName);
  const safeNumber = escapeHtml(invoiceNumber);
  const safeTotal = escapeHtml(totalLabel);
  const safeDue = escapeHtml(dueDateLabel);
  const safeUrl = escapeHtml(payUrl);

  const html = emailShell(
    `Invoice ${invoiceNumber} from ${workspaceName}`,
    `<h1 style="margin:0 0 20px;color:#152b3a;font-family:Georgia,serif;font-size:30px;font-weight:600;line-height:1.15;">Invoice ${safeNumber}</h1>
     <p style="margin:0 0 16px;color:#334a58;font-size:16px;line-height:1.6;">Hi ${safeParent}, ${safeWorkspace} sent an invoice for tutoring lessons.</p>
     <p style="margin:0 0 8px;color:#152b3a;font-size:20px;font-weight:700;">${safeTotal}</p>
     <p style="margin:0 0 24px;color:#6b7774;font-size:13px;">Due ${safeDue}.</p>
     <p style="margin:0 0 24px;"><a href="${safeUrl}" style="display:inline-block;padding:12px 18px;border-radius:4px;background:#2f5d50;color:#fffdf8;font-size:14px;font-weight:700;text-decoration:none;">View and pay invoice</a></p>
     <p style="margin:0;color:#6b7774;font-size:12px;line-height:1.6;word-break:break-all;">If the button does not work, copy this link:<br />${safeUrl}</p>`,
  );

  const text = [
    `${workspaceName} sent invoice ${invoiceNumber} for ${totalLabel}.`,
    `Hi ${parentName},`,
    "",
    `Amount: ${totalLabel}`,
    `Due: ${dueDateLabel}`,
    "",
    "View and pay:",
    payUrl,
  ].join("\n");

  return { html, text };
}

export type ReceiptEmailProps = {
  workspaceName: string;
  parentName: string;
  invoiceNumber: string;
  totalLabel: string;
  paidDateLabel: string;
};

export function renderReceiptEmail({
  workspaceName,
  parentName,
  invoiceNumber,
  totalLabel,
  paidDateLabel,
}: ReceiptEmailProps): { html: string; text: string } {
  const safeWorkspace = escapeHtml(workspaceName);
  const safeParent = escapeHtml(parentName);
  const safeNumber = escapeHtml(invoiceNumber);
  const safeTotal = escapeHtml(totalLabel);
  const safePaid = escapeHtml(paidDateLabel);

  const html = emailShell(
    `Receipt for invoice ${invoiceNumber}`,
    `<h1 style="margin:0 0 20px;color:#152b3a;font-family:Georgia,serif;font-size:30px;font-weight:600;line-height:1.15;">Payment received</h1>
     <p style="margin:0 0 16px;color:#334a58;font-size:16px;line-height:1.6;">Hi ${safeParent}, thank you. ${safeWorkspace} received payment for invoice ${safeNumber}.</p>
     <p style="margin:0 0 8px;color:#152b3a;font-size:20px;font-weight:700;">${safeTotal}</p>
     <p style="margin:0;color:#6b7774;font-size:13px;">Paid ${safePaid}.</p>`,
  );

  const text = [
    `Payment received for invoice ${invoiceNumber}.`,
    `Hi ${parentName},`,
    "",
    `Amount: ${totalLabel}`,
    `Paid: ${paidDateLabel}`,
    `Workspace: ${workspaceName}`,
  ].join("\n");

  return { html, text };
}
