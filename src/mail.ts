import nodemailer from "nodemailer";
import { HttpError } from "./util.js";

export interface Mailer {
  configured: boolean;
  send(to: string, subject: string, text: string): Promise<void>;
}

export function createMailer(env: NodeJS.ProcessEnv = process.env): Mailer {
  const host = env.SMTP_HOST ?? "";
  const from = env.SMTP_FROM ?? env.SMTP_USER ?? "";
  if (!host || !from) {
    return {
      configured: false,
      async send() {
        throw new HttpError(503, "Meu e-mail (SMTP) não está configurado. Configure SMTP_HOST e SMTP_FROM para eu enviar mensagens.");
      },
    };
  }
  const transport = nodemailer.createTransport({
    host,
    port: Number(env.SMTP_PORT ?? 587),
    secure: env.SMTP_SECURE === "true",
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? "" } : undefined,
  });
  return {
    configured: true,
    async send(to, subject, text) {
      await transport.sendMail({ from, to, subject, text });
    },
  };
}
