import type { Context, Hono } from "hono";
import { z } from "zod";
import type { Company, Db, User } from "./db.js";
import type { FetchFn } from "./ai.js";
import { createCheckout, markSubscriptionPaid, recordWebhook, type PaymentEnv } from "./payments.js";
import { HttpError, verifyHmacHex, verifyMpSignature, verifyStripeSignature } from "./util.js";

export interface BillingDeps { db: Db; paymentEnv: PaymentEnv; fetchFn: FetchFn }
interface SessionLike { user: User; company: Company; role: string }
interface Helpers {
  session: (c: Context) => SessionLike;
  requireRole: (s: SessionLike, min: string) => void;
  audit: (companyId: string, userId: string | null, action: string, detail?: string) => void;
}

export function registerBilling(app: Hono, deps: BillingDeps, helpers: Helpers): void {
  const { db } = deps;
  const { session, requireRole, audit } = helpers;
  app.post("/api/billing/checkout", async (c) => {
    const s = session(c); requireRole(s, "admin");
    const body = z.object({
      plan: z.enum(["starter", "pro"]), provider: z.enum(["pix", "stripe", "mercadopago"]),
      amountCents: z.number().int().min(100), installments: z.number().int().min(1).max(12).default(1),
    }).parse(await c.req.json());
    const subscription = await createCheckout(db, s.company, body.plan, body.provider,
      body.amountCents, body.installments, deps.paymentEnv, deps.fetchFn);
    audit(s.company.id, s.user.id, "billing.checkout", `${body.plan} via ${body.provider}`);
    return c.json({ subscription }, 201);
  });
  app.post("/api/billing/:id/cancel", (c) => {
    const s = session(c); requireRole(s, "admin");
    const row = db.get<{ id: string; status: string; amountCents: number; paidCents: number }>(
      `SELECT id, status, amount_cents AS amountCents, paid_cents AS paidCents FROM subscriptions
       WHERE id = ? AND company_id = ?`, c.req.param("id"), s.company.id);
    if (!row) throw new HttpError(404, "Cobrança não encontrada.");
    if (row.status === "paid") {
      throw new HttpError(400, "Cobrança paga não se cancela: o valor pago segue registrado no recibo.");
    }
    if (row.status === "canceled") throw new HttpError(400, "Esta cobrança já está cancelada.");
    db.run("UPDATE subscriptions SET status = 'canceled' WHERE id = ?", row.id);
    audit(s.company.id, s.user.id, "billing.canceled", `${row.id} · pago R$ ${(row.paidCents / 100).toFixed(2)} preservado`);
    return c.json({ ok: true });
  });
  app.get("/api/billing", (c) => {
    const s = session(c);
    return c.json({
      subscriptions: db.all(
        `SELECT id, plan, provider, status, amount_cents AS amountCents, paid_cents AS paidCents,
         installments, checkout_url AS checkoutUrl, pix_code AS pixCode, created_at AS createdAt
         FROM subscriptions WHERE company_id = ? ORDER BY created_at DESC LIMIT 50`, s.company.id),
    });
  });

  app.post("/api/webhooks/stripe", async (c) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new HttpError(503, "Webhook da Stripe sem segredo configurado.");
    const payload = await c.req.text();
    if (!verifyStripeSignature(payload, c.req.header("stripe-signature") ?? "", secret)) {
      throw new HttpError(400, "Assinatura inválida.");
    }
    const event = JSON.parse(payload) as { id?: string; type?: string; data?: { object?: { metadata?: { subscription_id?: string } } } };
    if (!event.id || !recordWebhook(db, "stripe", event.id)) return c.json({ ok: true, duplicate: true });
    if (event.type === "checkout.session.completed" && event.data?.object?.metadata?.subscription_id) {
      markSubscriptionPaid(db, event.data.object.metadata.subscription_id);
    }
    return c.json({ ok: true });
  });
  app.post("/api/webhooks/mercadopago", async (c) => {
    const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
    if (!secret) throw new HttpError(503, "Webhook do Mercado Pago sem segredo configurado.");
    const body = (await c.req.json().catch(() => ({}))) as { id?: number | string; data?: { id?: string } };
    const dataId = c.req.query("data.id") ?? body.data?.id ?? "";
    if (!verifyMpSignature(c.req.header("x-signature") ?? "", secret, dataId, c.req.header("x-request-id") ?? "")) {
      throw new HttpError(400, "Assinatura inválida.");
    }
    if (!recordWebhook(db, "mercadopago", String(body.id ?? dataId))) return c.json({ ok: true, duplicate: true });
    if (deps.paymentEnv.mercadoPagoToken && dataId) {
      const res = await deps.fetchFn(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
        headers: { Authorization: `Bearer ${deps.paymentEnv.mercadoPagoToken}` },
      });
      if (res.ok) {
        const payment = (await res.json()) as { status?: string; external_reference?: string };
        if (payment.status === "approved" && payment.external_reference) markSubscriptionPaid(db, payment.external_reference);
      }
    }
    return c.json({ ok: true });
  });
  app.post("/api/webhooks/pix", async (c) => {
    const secret = process.env.PIX_WEBHOOK_SECRET;
    if (!secret) throw new HttpError(503, "Webhook do Pix sem segredo configurado.");
    const payload = await c.req.text();
    if (!verifyHmacHex(payload, c.req.header("x-pix-signature") ?? "", secret)) {
      throw new HttpError(400, "Assinatura inválida.");
    }
    const event = JSON.parse(payload) as { id?: string; subscriptionId?: string; status?: string };
    if (!event.id || !recordWebhook(db, "pix", event.id)) return c.json({ ok: true, duplicate: true });
    if (event.status === "paid" && event.subscriptionId) markSubscriptionPaid(db, event.subscriptionId);
    return c.json({ ok: true });
  });

}
