import type { Db } from "./db.js";
import { HttpError, id, nowIso } from "./util.js";
import { PLANS, type PlanKey } from "./domain.js";
import type { FetchFn } from "./ai.js";

export interface PaymentEnv {
  pixKey: string; pixCity: string; stripeKey: string; mercadoPagoToken: string;
}
export function paymentEnvFrom(env: NodeJS.ProcessEnv = process.env): PaymentEnv {
  return {
    pixKey: env.PIX_KEY ?? "", pixCity: env.PIX_CITY ?? "SAO PAULO",
    stripeKey: env.STRIPE_SECRET_KEY ?? "", mercadoPagoToken: env.MERCADOPAGO_ACCESS_TOKEN ?? "",
  };
}

function emv(idField: string, value: string): string {
  return `${idField}${String(value.length).padStart(2, "0")}${value}`;
}
function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
/** Pix copia-e-cola (EMV) com CRC16 real. */
export function pixCode(key: string, name: string, city: string, amountCents: number, txid: string): string {
  const merchant = emv("00", "BR.GOV.BCB.PIX") + emv("01", key);
  const payload =
    emv("00", "01") + emv("26", merchant) + emv("52", "0000") + emv("53", "986") +
    emv("54", (amountCents / 100).toFixed(2)) + emv("58", "BR") +
    emv("59", name.normalize("NFD").replace(/[̀-ͯ]/g, "").slice(0, 25).toUpperCase()) +
    emv("60", city.normalize("NFD").replace(/[̀-ͯ]/g, "").slice(0, 15).toUpperCase()) +
    emv("62", emv("05", txid.replace(/[^A-Za-z0-9]/g, "").slice(0, 25))) + "6304";
  return payload + crc16(payload);
}

export interface SubscriptionRow {
  id: string; companyId: string; plan: string; provider: string; status: string;
  amountCents: number; paidCents: number; installments: number;
  checkoutUrl: string; pixCode: string; createdAt: string;
}
const COLS = `id, company_id AS companyId, plan, provider, status, amount_cents AS amountCents,
  paid_cents AS paidCents, installments, checkout_url AS checkoutUrl, pix_code AS pixCode, created_at AS createdAt`;

export async function createCheckout(
  db: Db, company: { id: string; name: string }, plan: PlanKey, provider: string,
  amountCents: number, installments: number, env: PaymentEnv, fetchFn: FetchFn,
): Promise<SubscriptionRow> {
  const price = PLANS[plan].priceCents;
  if (amountCents < 100 || amountCents > price) {
    throw new HttpError(400, `Eu aceito pagar uma parte agora entre R$ 1,00 e o valor do plano (${(price / 100).toFixed(2)}).`);
  }
  const subId = id("sub");
  let checkoutUrl = ""; let code = ""; let externalId = "";
  if (provider === "pix") {
    if (!env.pixKey) throw new HttpError(503, "Meu Pix não está configurado: falta PIX_KEY.");
    code = pixCode(env.pixKey, company.name, env.pixCity, amountCents, subId);
  } else if (provider === "stripe") {
    if (!env.stripeKey) throw new HttpError(503, "Minha Stripe não está configurada: falta STRIPE_SECRET_KEY.");
    const form = new URLSearchParams({
      mode: "payment",
      "line_items[0][price_data][currency]": "brl",
      "line_items[0][price_data][product_data][name]": `Talpa ${PLANS[plan].name}`,
      "line_items[0][price_data][unit_amount]": String(amountCents),
      "line_items[0][quantity]": "1",
      "metadata[subscription_id]": subId,
      "metadata[installments]": String(installments),
      success_url: `${process.env.APP_URL ?? "http://localhost:4173"}/?billing=ok`,
      cancel_url: `${process.env.APP_URL ?? "http://localhost:4173"}/?billing=cancel`,
    });
    const res = await fetchFn("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.stripeKey}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (!res.ok) throw new HttpError(502, `A Stripe respondeu ${res.status} ao criar o checkout.`);
    const data = (await res.json()) as { id?: string; url?: string };
    checkoutUrl = data.url ?? ""; externalId = data.id ?? "";
  } else if (provider === "mercadopago") {
    if (!env.mercadoPagoToken) throw new HttpError(503, "Meu Mercado Pago não está configurado: falta MERCADOPAGO_ACCESS_TOKEN.");
    const res = await fetchFn("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.mercadoPagoToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ title: `Talpa ${PLANS[plan].name}`, quantity: 1, unit_price: amountCents / 100, currency_id: "BRL" }],
        external_reference: subId,
        payment_methods: { installments },
      }),
    });
    if (!res.ok) throw new HttpError(502, `O Mercado Pago respondeu ${res.status} ao criar a preferência.`);
    const data = (await res.json()) as { id?: string; init_point?: string };
    checkoutUrl = data.init_point ?? ""; externalId = data.id ?? "";
  } else {
    throw new HttpError(400, "Escolha Pix, Stripe ou Mercado Pago.");
  }
  db.run(
    `INSERT INTO subscriptions (id, company_id, plan, provider, status, amount_cents, paid_cents,
     installments, checkout_url, pix_code, external_id, created_at) VALUES (?, ?, ?, ?, 'pending', ?, 0, ?, ?, ?, ?, ?)`,
    subId, company.id, plan, provider, amountCents, installments, checkoutUrl, code, externalId, nowIso());
  const row = db.get<SubscriptionRow>(`SELECT ${COLS} FROM subscriptions WHERE id = ?`, subId);
  if (!row) throw new HttpError(500, "Não consegui gravar a cobrança.");
  return row;
}

export function markSubscriptionPaid(db: Db, subscriptionId: string): void {
  const row = db.get<{ companyId: string; plan: string; amountCents: number }>(
    "SELECT company_id AS companyId, plan, amount_cents AS amountCents FROM subscriptions WHERE id = ?", subscriptionId);
  if (!row) return;
  db.tx(() => {
    db.run("UPDATE subscriptions SET status = 'paid', paid_cents = amount_cents WHERE id = ?", subscriptionId);
    db.run("UPDATE companies SET plan = ? WHERE id = ?", row.plan, row.companyId);
  });
}

export function recordWebhook(db: Db, provider: string, eventId: string): boolean {
  if (db.get("SELECT id FROM webhook_events WHERE provider = ? AND event_id = ?", provider, eventId)) return false;
  db.run("INSERT INTO webhook_events (id, provider, event_id, created_at) VALUES (?, ?, ?, ?)",
    id("whk"), provider, eventId, nowIso());
  return true;
}
