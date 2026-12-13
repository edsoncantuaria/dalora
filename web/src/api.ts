export interface Citation {
  n: number; chunkId: string; documentId: string; documentTitle: string;
  page: number; section: string; excerpt: string; score: number;
}
export interface AskResult {
  id: string; status: "answered" | "refused" | "lexical";
  answer: string | null; message: string; citations: Citation[];
}
export interface User { id: string; name: string; email: string; avatar: string; locale: string; verified: boolean }
export interface Company { id: string; name: string; slug: string; logo: string; photo: string; plan: string }
export interface Collection { id: string; name: string; description: string; minRole: string; documents: number }
export interface DocRow {
  id: string; title: string; filename: string; mime: string; sizeBytes: number; pages: number;
  status: string; collectionId: string | null; createdAt: string; chunks: number;
}
export interface Member { id: string; name: string; email: string; avatar: string; role: string }
export interface QuestionRow {
  id: string; question: string; answer: string | null; status: string;
  citations: string; rating: number | null; createdAt: string; userName: string;
}
export interface AuditRow { id: string; action: string; detail: string; createdAt: string; userName: string | null }
export interface Subscription {
  id: string; plan: string; provider: string; status: string; amountCents: number;
  paidCents: number; installments: number; checkoutUrl: string; pixCode: string; createdAt: string;
}

export function sanitizeUiError(message: string, fallback = "Operação indisponível no momento."): string {
  const cleaned = message
    .replace(/\s*\([^)]*\b[A-Z][A-Z0-9_]{2,}\b[^)]*\)/g, "")
    .replace(/:\s*falta\s+[A-Z][A-Z0-9_]{2,}\.?/gi, ".")
    .replace(/\b[A-Z]{2,}_[A-Z0-9_]{2,}\b/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
  return cleaned || fallback;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(sanitizeUiError(data.error ?? "Algo falhou. Tente de novo."));
  return data;
}
export function money(cents: number, locale: string): string {
  return (cents / 100).toLocaleString(locale, { style: "currency", currency: "BRL" });
}
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.readAsDataURL(file);
  });
}
export function imageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });
}
