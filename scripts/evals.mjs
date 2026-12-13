import { readFileSync } from "node:fs";
import { chunkText, hybridSearch, validateAnswer } from "../dist/domain.js";

const corpus = readFileSync("evals/corpus.md", "utf8");
const chunks = chunkText(corpus).map((draft, i) => ({
  id: `chk_${i}`, documentId: "doc_eval", collectionId: null, idx: i,
  page: draft.page, section: draft.section, text: draft.text,
  embedding: null, documentTitle: "Corpus fictício de avaliação",
}));

const retrieval = readFileSync("evals/retrieval.jsonl", "utf8").trim().split("\n")
  .map((line) => JSON.parse(line));
let hits = 0;
for (const testCase of retrieval) {
  const top = hybridSearch(testCase.question, chunks, null, 3);
  const ok = top.some((s) => s.chunk.section === testCase.goldSection);
  if (ok) hits++;
  process.stdout.write(`${ok ? "ok" : "FALHA"} retrieval: ${testCase.question} -> ${top[0]?.chunk.section ?? "sem trecho"}\n`);
}
const faithfulness = readFileSync("evals/faithfulness.jsonl", "utf8").trim().split("\n")
  .map((line) => JSON.parse(line));
let faithful = 0;
for (const testCase of faithfulness) {
  const ok = validateAnswer(testCase.answer, testCase.citations) === testCase.valid;
  if (ok) faithful++;
  process.stdout.write(`${ok ? "ok" : "FALHA"} faithfulness: ${testCase.answer}\n`);
}
process.stdout.write(
  `Retrieval top-3: ${hits}/${retrieval.length} · Fidelidade: ${faithful}/${faithfulness.length}\n`);
if (hits !== retrieval.length || faithful !== faithfulness.length) process.exit(1);
