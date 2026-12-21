import { useCallback, useEffect, useMemo, useState } from "react";
import { api, money, sanitizeUiError, type Subscription } from "./api.js";
import type { Strings } from "./i18n.js";
import { Info, Modal, UiSelect, type ToastData } from "./components.js";

interface PlanInfo { key: string; name: string; priceCents: number }

export function BillingPanel({
  t, locale, role, refreshKey, onToast,
}: {
  t: Strings; locale: string; role: string; refreshKey: number;
  onToast: (toast: Omit<ToastData, "id">) => void;
}) {
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [plan, setPlan] = useState("pro");
  const [provider, setProvider] = useState("pix");
  const [amount, setAmount] = useState("149.00");
  const [installments, setInstallments] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Subscription | null>(null);
  const [cancelSub, setCancelSub] = useState<Subscription | null>(null);

  const load = useCallback(async () => {
    const [sum, bill] = await Promise.all([
      api<{ plans: PlanInfo[] }>("/api/summary"),
      api<{ subscriptions: Subscription[] }>("/api/billing"),
    ]);
    setPlans(sum.plans);
    setSubs(bill.subscriptions);
    setAmount((v) => {
      const selected = sum.plans.find((p) => p.key === plan);
      return selected && (v === "" || Number(v) > selected.priceCents / 100)
        ? (selected.priceCents / 100).toFixed(2) : v;
    });
  }, [plan]);
  useEffect(() => { void load().catch(() => undefined); }, [load, refreshKey]);

  const paidByPlan = useMemo(() => {
    const totals = new Map<string, number>();
    for (const s of subs) {
      if (s.status === "paid" || (s.status === "canceled" && s.paidCents > 0)) {
        totals.set(s.plan, (totals.get(s.plan) ?? 0) + s.paidCents);
      }
    }
    return totals;
  }, [subs]);
  const isAdmin = role === "admin" || role === "owner";

  async function pay() {
    setError(""); setBusy(true);
    try {
      const data = await api<{ subscription: Subscription }>("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          plan, provider,
          amountCents: Math.round(Number(amount.replace(",", ".")) * 100),
          installments: Number(installments),
        }),
      });
      await load();
      onToast({
        message: provider === "pix" ? t.pixCopy : t.openCheckout,
        tone: "ok",
        actionLabel: t.receipt,
        onAction: () => setReceipt(data.subscription),
      });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
    finally { setBusy(false); }
  }
  async function cancel() {
    if (!cancelSub) return;
    setError("");
    try {
      await api(`/api/billing/${cancelSub.id}/cancel`, { method: "POST", body: "{}" });
      await load();
      onToast({ message: t.chargeCanceledToast, tone: "ok", actionLabel: t.receipt, onAction: () => setReceipt(cancelSub) });
    } catch (err) { setError(err instanceof Error ? sanitizeUiError(err.message) : t.somethingFailed); }
    finally { setCancelSub(null); }
  }

  const selectedPlan = plans.find((p) => p.key === plan);

  return (
    <section>
      <div className="page-head">
        <h1>{t.billingTitle} <Info text={t.infoBilling} label={t.billing} /></h1>
      </div>
      {error && !receipt && !cancelSub && <p className="alert alert-error" role="alert">{error}</p>}
      <div className="sheet">
        <h2>{t.pay}</h2>
        <p className="muted">
          {plans.map((p) => `${p.name} · ${money(p.priceCents, locale)}`).join(" · ")}
        </p>
        <span className="field-label">{t.plan}</span>
        <UiSelect label={t.plan} value={plan} onChange={(v) => {
          setPlan(v);
          const p = plans.find((x) => x.key === v);
          if (p) setAmount((p.priceCents / 100).toFixed(2));
        }} options={plans.map((p) => ({ value: p.key, label: p.name }))} />
        <span className="field-label">{t.provider}</span>
        <UiSelect label={t.provider} value={provider} onChange={setProvider}
          options={[
            { value: "pix", label: t.pix }, { value: "stripe", label: t.stripe },
            { value: "mercadopago", label: t.mercadopago },
          ]} />
        <label className="field-label" htmlFor="amount">{t.amountNow}</label>
        <input id="amount" className="text-input num" inputMode="decimal" value={amount}
          onChange={(e) => setAmount(e.target.value)} />
        <span className="field-label">{t.installments}</span>
        <UiSelect label={t.installments} value={installments} onChange={setInstallments}
          options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}x` }))} />
        <p className="muted">{t.partialHint}</p>
        {isAdmin && (
          <button type="button" className="primary-btn" disabled={busy} onClick={() => void pay()}>{t.pay}</button>
        )}
        {selectedPlan && (
          <p className="saldo-line mono">
            {t.saldoOfPlan} {selectedPlan.name}: {money(Math.max(0, selectedPlan.priceCents - (paidByPlan.get(selectedPlan.key) ?? 0)), locale)}
          </p>
        )}
      </div>
      {subs.length === 0 ? (
        <div className="empty-state"><p>{t.emptyBilling}</p></div>
      ) : (
        <ul className="charge-list">
          {subs.map((s) => {
            return (
              <li key={s.id} className="charge-row">
                <span className="charge-main">
                  <strong>{s.plan}</strong>
                  <span className="muted mono">{s.provider} · {s.installments}x · {new Date(s.createdAt).toLocaleDateString(locale)}</span>
                </span>
                <span className="charge-amount num">{money(s.amountCents, locale)}</span>
                <span className={`badge badge-${s.status}`}>
                  {s.status === "paid" ? t.chargePaid : s.status === "canceled" ? t.chargeCanceled : t.chargePending}
                </span>
                <span className="charge-actions">
                  <button type="button" className="secondary-btn" onClick={() => setReceipt(s)}>{t.receipt}</button>
                  {isAdmin && s.status === "pending" && (
                    <button type="button" className="ghost-btn danger" onClick={() => setCancelSub(s)}>{t.cancelCharge}</button>
                  )}
                  {s.status === "pending" && s.checkoutUrl && (
                    <a className="secondary-btn" href={s.checkoutUrl}>{t.openCheckout}</a>
                  )}
                </span>
                {s.pixCode && <span className="pix-code mono">{t.pixCopy}: <code>{s.pixCode}</code></span>}
              </li>
            );
          })}
        </ul>
      )}
      {receipt && (
        <Modal title={t.receiptTitle} closeLabel={t.close} onClose={() => setReceipt(null)}>
          <div className="receipt">
            <p className="receipt-line"><span>{t.plan}</span><strong>{receipt.plan}</strong></p>
            <p className="receipt-line"><span>{t.status}</span><span className={`badge badge-${receipt.status}`}>
              {receipt.status === "paid" ? t.chargePaid : receipt.status === "canceled" ? t.chargeCanceled : t.chargePending}
            </span></p>
            <p className="receipt-line"><span>{t.paidAmount}</span><strong className="num">{money(receipt.paidCents, locale)}</strong></p>
            <p className="receipt-line"><span>{t.installments}</span><span className="num">{receipt.installments}x</span></p>
            <p className="receipt-line"><span>{t.date}</span><span className="num">{new Date(receipt.createdAt).toLocaleString(locale)}</span></p>
            <p className="receipt-line total">
              <span>{t.planSaldo}</span>
              <strong className="num">{money(Math.max(0, (plans.find((p) => p.key === receipt.plan)?.priceCents ?? 0) - receipt.paidCents), locale)}</strong>
            </p>
            {receipt.pixCode && <span className="pix-code mono">{t.pixCopy}: <code>{receipt.pixCode}</code></span>}
            {receipt.checkoutUrl && <a className="secondary-btn" href={receipt.checkoutUrl}>{t.openCheckout}</a>}
          </div>
        </Modal>
      )}
      {cancelSub && (
        <Modal title={t.confirmCancelCharge} closeLabel={t.close} onClose={() => setCancelSub(null)}>
          <p>{t.confirmCancelChargeBody}</p>
          <div className="modal-actions">
            <button type="button" className="primary-btn danger-btn" onClick={() => void cancel()}>{t.cancelCharge}</button>
            <button type="button" className="secondary-btn" onClick={() => setCancelSub(null)}>{t.close}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
