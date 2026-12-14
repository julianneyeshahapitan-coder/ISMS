import "dotenv/config";
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let transporter: Transporter | null = null;

function getTransporter(user: string, pass: string): Transporter {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST ?? "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }
  return transporter;
}

export async function sendMail(mail: Mail): Promise<void> {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!user || !pass) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP_USER and SMTP_PASS are missing in .env.");
    }
    console.log(`\n[Email NOT sent: SMTP is not set up in .env]\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
    return;
  }

  try {
    await getTransporter(user, pass).sendMail({
      from: process.env.MAIL_FROM ?? user,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    console.log(`? Email sent successfully to ${mail.to}`);
  } catch (error) {
    console.error("? FAILED TO SEND EMAIL. Google rejected the login.", error); throw error;
  }
}
