import { HttpError } from "./util.js";
import type { Citation } from "./domain.js";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface AiProvider {
  configured: boolean;
  embed(texts: string[]): Promise<number[][]>;
  answer(question: string, citations: Citation[], locale: string): Promise<string>;
}

export interface AiEnv { apiKey: string; chatModel: string; embeddingModel: string }

export function aiEnvFrom(env: NodeJS.ProcessEnv = process.env): AiEnv {
  return {
    apiKey: env.OPENROUTER_API_KEY ?? "",
    chatModel: env.OPENROUTER_CHAT_MODEL ?? "",
    embeddingModel: env.OPENROUTER_EMBEDDING_MODEL ?? "",
  };
}

const BASE = "https://openrouter.ai/api/v1";

export function createAi(env: AiEnv, fetchFn: FetchFn = fetch): AiProvider {
  const configured = Boolean(env.apiKey && env.chatModel);
  async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
    const res = await fetchFn(`${BASE}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new HttpError(502, `O provedor de IA respondeu ${res.status}. Tente de novo em instantes.`);
    return (await res.json()) as Record<string, unknown>;
  }
  return {
    configured,
    async embed(texts) {
      if (!env.apiKey || !env.embeddingModel) return texts.map(() => []);
      const data = await post("/embeddings", { model: env.embeddingModel, input: texts });
      const rows = (data.data as { embedding: number[] }[] | undefined) ?? [];
      return texts.map((_, i) => rows[i]?.embedding ?? []);
    },
    async answer(question, citations, locale) {
      if (!configured) {
        throw new HttpError(503, "Minha resposta generativa está indisponível: falta configurar OPENROUTER_API_KEY e OPENROUTER_CHAT_MODEL. A busca nos documentos continua funcionando abaixo.");
      }
      const sources = citations.map((c) =>
        `[${c.n}] ${c.documentTitle}, página ${c.page}${c.section ? `, seção ${c.section}` : ""}:\n${c.excerpt}`).join("\n\n");
      const language = locale === "en" ? "English" : locale === "es" ? "Spanish" : "Brazilian Portuguese";
      const data = await post("/chat/completions", {
        model: env.chatModel,
        temperature: 0,
        messages: [
          {
            role: "system",
            content: `You answer only from the numbered sources below. Every factual sentence must end with a citation like [1]. If the sources do not contain the answer, say exactly that you found no source. Never invent prices, dates or rules. Answer in ${language}, first person.`,
          },
          { role: "user", content: `Sources:\n\n${sources}\n\nQuestion: ${question}` },
        ],
      });
      const choices = data.choices as { message?: { content?: string } }[] | undefined;
      const text = choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) throw new HttpError(502, "O provedor de IA devolveu uma resposta vazia.");
      return text;
    },
  };
}
