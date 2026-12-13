export interface ChunkDraft { page: number; section: string; text: string }
export interface ChunkRow {
  id: string; documentId: string; collectionId: string | null; idx: number;
  page: number; section: string; text: string; embedding: string | null;
  documentTitle: string;
}
export interface Citation {
  n: number; chunkId: string; documentId: string; documentTitle: string;
  page: number; section: string; excerpt: string; score: number;
}

const STOP = new Set(("a o e de da do das dos em no na nos nas um uma uns umas para por com sem que se ao aos à às " +
  "the of and to in is are for on with as by an be this that it or at from " +
  "el la los las un una unos unas en y o del al es son para por con sin que se").split(" "));

function stem(term: string): string {
  if (term.length <= 4) return term;
  return term.replace(/(mente|ando|endo|indo|ados|adas|ado|ada|aram|eram|iram|amos|emos|amos|am|em|ou|ar|er|ir|os|as|es|o|a|e|s)$/, "");
}

export function tokenize(value: string): string[] {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t)).map(stem);
}

/** Chunking com página (\f) e seção (títulos Markdown), ~900 caracteres com sobreposição. */
export function chunkText(raw: string, size = 900, overlap = 120): ChunkDraft[] {
  const chunks: ChunkDraft[] = [];
  const pages = raw.split("\f");
  pages.forEach((pageText, pageIndex) => {
    let section = "";
    let buffer = "";
    const flush = (keepOverlap = true) => {
      const text = buffer.trim();
      if (text.length >= 40) chunks.push({ page: pageIndex + 1, section, text });
      else if (text && chunks.length && chunks[chunks.length - 1]?.page === pageIndex + 1 && keepOverlap) {
        const last = chunks[chunks.length - 1];
        if (last) last.text = `${last.text}\n${text}`;
      } else if (text) chunks.push({ page: pageIndex + 1, section, text });
      buffer = keepOverlap && overlap > 0 && text.length > overlap ? text.slice(-overlap) : "";
    };
    for (const block of pageText.replace(/^(#{1,6}\s+.*)$/gm, "\n\n$1\n\n").split(/\n{2,}/)) {
      const trimmed = block.trim();
      if (!trimmed) continue;
      const heading = /^#{1,6}\s+(.+)$/m.exec(trimmed);
      if (heading && trimmed.length < 160) {
        if (buffer.trim()) flush(false);
        section = (heading[1] ?? "").trim();
        buffer = trimmed.replace(/^#{1,6}\s+/, "");
        continue;
      }
      if (buffer.length + trimmed.length > size && buffer.trim()) flush();
      if (trimmed.length > size) {
        for (let i = 0; i < trimmed.length; i += size - overlap) {
          buffer = trimmed.slice(i, i + size);
          flush();
        }
        buffer = "";
      } else {
        buffer = buffer ? `${buffer}\n\n${trimmed}` : trimmed;
      }
    }
    if (buffer.trim()) {
      const text = buffer.trim();
      chunks.push({ page: pageIndex + 1, section, text });
      buffer = "";
    }
  });
  return chunks.filter((c) => c.text.trim().length > 0);
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0; const y = b[i] ?? 0;
    dot += x * y; na += x * x; nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** BM25 clássico sobre os trechos candidatos. */
export function bm25Scores(query: string, docs: string[]): number[] {
  const terms = [...new Set(tokenize(query))];
  const tokenized = docs.map(tokenize);
  const avgLen = tokenized.reduce((s, d) => s + d.length, 0) / Math.max(1, tokenized.length);
  const df = new Map<string, number>();
  for (const doc of tokenized) for (const term of new Set(doc)) df.set(term, (df.get(term) ?? 0) + 1);
  const k1 = 1.5; const b = 0.75; const n = docs.length;
  return tokenized.map((doc) => {
    const tf = new Map<string, number>();
    for (const term of doc) tf.set(term, (tf.get(term) ?? 0) + 1);
    let score = 0;
    for (const term of terms) {
      const freq = tf.get(term) ?? 0;
      if (!freq) continue;
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (n - docFreq + 0.5) / (docFreq + 0.5));
      score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * doc.length) / Math.max(1, avgLen))));
    }
    return score;
  });
}

export interface ScoredChunk { chunk: ChunkRow; score: number; lexical: number; semantic: number | null }

/**
 * Busca híbrida: BM25 normalizado + cosseno dos embeddings locais.
 * Sem embeddings, vale só o BM25. Trecho sem sinal nenhum não entra.
 */
export function hybridSearch(
  query: string, chunks: ChunkRow[], queryEmbedding: number[] | null, topK = 5,
): ScoredChunk[] {
  const lexical = bm25Scores(query, chunks.map((c) => `${c.section} ${c.text}`));
  const maxLexical = Math.max(0.0001, ...lexical);
  const scored = chunks.map((chunk, i) => {
    let semantic: number | null = null;
    if (queryEmbedding && chunk.embedding) {
      try {
        const vector = JSON.parse(chunk.embedding) as number[];
        if (Array.isArray(vector)) semantic = cosine(queryEmbedding, vector);
      } catch { semantic = null; }
    }
    const lexicalNorm = (lexical[i] ?? 0) / maxLexical;
    const score = semantic === null
      ? lexicalNorm
      : 0.55 * lexicalNorm + 0.45 * Math.max(0, semantic);
    return { chunk, score, lexical: lexical[i] ?? 0, semantic };
  });
  return scored
    .filter((s) => s.lexical > 0 || (s.semantic !== null && s.semantic >= 0.35))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function toCitations(scored: ScoredChunk[]): Citation[] {
  return scored.map((s, i) => ({
    n: i + 1,
    chunkId: s.chunk.id,
    documentId: s.chunk.documentId,
    documentTitle: s.chunk.documentTitle,
    page: s.chunk.page,
    section: s.chunk.section,
    excerpt: s.chunk.text,
    score: Number(s.score.toFixed(4)),
  }));
}

export const REFUSAL: Record<string, string> = {
  "pt-BR": "Não encontrei fonte nos meus documentos para responder isso. Eu só respondo com trecho citado; envie o documento certo ou reformule a pergunta.",
  en: "I found no source in my documents to answer that. I only answer with a cited passage; upload the right document or rephrase the question.",
  es: "No encontré una fuente en mis documentos para responder eso. Solo respondo con un pasaje citado; suba el documento correcto o reformule la pregunta.",
};

/** A resposta generativa só vale se citar [n] dentro das fontes entregues. */
export function validateAnswer(answer: string, citationCount: number): boolean {
  const refs = [...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  if (refs.length === 0) return false;
  return refs.every((n) => n >= 1 && n <= citationCount);
}

export const PLANS = {
  starter: { name: "Starter", priceCents: 4900, docs: 100, questions: 1000 },
  pro: { name: "Pro", priceCents: 14900, docs: 1000, questions: 10000 },
} as const;
export type PlanKey = keyof typeof PLANS;
