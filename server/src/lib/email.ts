import type { Mail } from "../mailer.js"; 

type Template = Omit<Mail, "to">;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || "there";
}

function layout(inner: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#fcfaf6;font-family:Arial,Helvetica,sans-serif;color:#183d36;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fcfaf6;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #d9d9d3;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="background:#183d36;padding:20px 28px;color:#ffffff;">
                <div style="font-size:24px;font-weight:700;">ISMS</div>
                <div style="font-size:13px;opacity:0.85;">Isulan Student Marketplace &amp; Second-Hand Hub</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">${inner}</td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background:#fcfaf6;border-top:1px solid #d9d9d3;font-size:12px;color:#5b6b66;">
                This is an automatic message from ISMS. Please do not reply to this email.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function resetCodeEmail(fullName: string, code: string, minutes: number): Template {
  const name = firstName(fullName);

  const text = `Hi ${name},

We received a request to reset the password for your ISMS account (Isulan Student Marketplace & Second-Hand Hub).

Your verification code is: ${code}

This code expires in ${minutes} minutes and can be used only once.

Did not ask for this? You can safely ignore this email. Your password will not change, and no one can reset it without this code.

Stay safe:
- ISMS will never ask you for this code or your password in a chat, a call, or a message.
- Never share this code with anyone, even someone who says they are from ISMS.

Thank you,
The ISMS Team`;

  const html = layout(`
    <p style="margin:0 0 14px;font-size:16px;">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.6;">We received a request to reset the password for your ISMS account. Use this code to continue:</p>
    <div style="margin:0 0 18px;padding:16px;text-align:center;background:#d8ee6c;border-radius:10px;font-size:34px;font-weight:700;letter-spacing:10px;color:#183d36;">${code}</div>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">This code expires in <strong>${minutes} minutes</strong> and can be used only once.</p>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.6;">Did not ask for this? You can safely ignore this email. Your password will not change, and no one can reset it without this code.</p>
    <div style="margin:0 0 18px;padding:14px 16px;background:#fcfaf6;border:1px solid #d9d9d3;border-radius:10px;font-size:14px;line-height:1.6;">
      <strong>Stay safe</strong><br>
      ISMS will never ask you for this code or your password in a chat, a call, or a message. Never share it with anyone, even someone who says they are from ISMS.
    </div>
    <p style="margin:0;font-size:15px;line-height:1.6;">Thank you,<br>The ISMS Team</p>
  `);

  return { subject: "Your ISMS password reset code", text, html };
}

export function passwordChangedEmail(fullName: string): Template {
  const name = firstName(fullName);

  const text = `Hi ${name},

The password for your ISMS account was just changed.

If this was you, no further action is needed. You can log in with your new password.

If this was NOT you, reset your password again right away using "Forgot password?" on the login page, then message an admin from Account > Message an admin.

Thank you,
The ISMS Team`;

  const html = layout(`
    <p style="margin:0 0 14px;font-size:16px;">Hi ${escapeHtml(name)},</p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">The password for your ISMS account was just changed.</p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">If this was you, no further action is needed. You can log in with your new password.</p>
    <div style="margin:0 0 18px;padding:14px 16px;background:#fdecea;border-radius:10px;font-size:14px;line-height:1.6;color:#b3261e;">
      <strong>Was this not you?</strong><br>
      Reset your password again right away using "Forgot password?" on the login page, then message an admin from Account &gt; Message an admin.
    </div>
    <p style="margin:0;font-size:15px;line-height:1.6;">Thank you,<br>The ISMS Team</p>
  `);

  return { subject: "Your ISMS password was changed", text, html };
}
