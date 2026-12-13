import { inflateRawSync, inflateSync } from "node:zlib";
import { HttpError } from "./util.js";

export interface Extracted { text: string; pages: number; kind: string }

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** Leitor mínimo de ZIP (DOCX): diretório central + inflate. */
function unzipEntry(buffer: Buffer, wanted: string): Buffer | null {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) return null;
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    if (name === wanted) {
      const localNameLen = buffer.readUInt16LE(localOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      const data = buffer.subarray(start, start + compressedSize);
      return method === 8 ? inflateRawSync(data) : Buffer.from(data);
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

export function extractDocx(buffer: Buffer): Extracted {
  const xmlBuffer = unzipEntry(buffer, "word/document.xml");
  if (!xmlBuffer) throw new HttpError(400, "Não consegui ler este DOCX: falta o documento interno word/document.xml.");
  const xml = xmlBuffer.toString("utf8");
  const paragraphs: string[] = [];
  for (const match of xml.matchAll(/<w:p[\s>][\s\S]*?<\/w:p>/g)) {
    const block = match[0];
    const style = /<w:pStyle w:val="([^"]+)"/.exec(block)?.[1] ?? "";
    const texts = [...block.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => decodeEntities(m[1] ?? ""));
    const line = texts.join("").trim();
    if (!line) continue;
    const heading = /Heading([1-6])|T[ií]tulo([1-6])/i.exec(style);
    paragraphs.push(heading ? `${"#".repeat(Number(heading[1] ?? heading[2] ?? 1))} ${line}` : line);
  }
  const text = paragraphs.join("\n\n");
  if (!text.trim()) throw new HttpError(400, "Não encontrei texto neste DOCX.");
  return { text, pages: 1, kind: "docx" };
}

function pdfLiteral(raw: string): string {
  return raw.replace(/\\([nrtbf()\\])/g, (_, c: string) =>
    ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" } as Record<string, string>)[c] ?? c)
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

function pdfStreamText(content: string): string {
  const pieces: string[] = [];
  for (const match of content.matchAll(/\((?:\\.|[^()\\])*\)\s*Tj|\[(?:[^\]])*\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj|T\*|Td|TD/g)) {
    const token = match[0];
    if (token === "T*" || token.endsWith("Td") || token.endsWith("TD")) { pieces.push("\n"); continue; }
    if (match[1]) {
      const hex = match[1].replace(/\s+/g, "");
      let decoded = "";
      for (let i = 0; i + 1 < hex.length; i += 2) decoded += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      pieces.push(decoded);
      continue;
    }
    for (const literal of token.matchAll(/\((?:\\.|[^()\\])*\)/g)) {
      pieces.push(pdfLiteral(literal[0].slice(1, -1)));
    }
    pieces.push(" ");
  }
  return pieces.join("").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** Extração de texto de PDF com streams FlateDecode (Tj/TJ), página por stream de conteúdo. */
export function extractPdf(buffer: Buffer): Extracted {
  const raw = buffer.toString("latin1");
  if (!raw.startsWith("%PDF")) throw new HttpError(400, "Este arquivo não é um PDF válido.");
  const pages: string[] = [];
  let cursor = 0;
  for (;;) {
    const start = raw.indexOf("stream", cursor);
    if (start < 0) break;
    const dataStart = raw.indexOf("\n", start) + 1;
    const end = raw.indexOf("endstream", dataStart);
    if (end < 0) break;
    cursor = end + 9;
    const dict = raw.slice(Math.max(0, start - 400), start);
    if (/\/Type\s*\/(ObjStm|XRef)/.test(dict)) continue;
    let content: string;
    const bytes = buffer.subarray(dataStart, end);
    try {
      content = /FlateDecode/.test(dict) ? inflateSync(bytes).toString("latin1") : bytes.toString("latin1");
    } catch { continue; }
    if (!content.includes("BT")) continue;
    const text = pdfStreamText(content);
    if (text) pages.push(text);
  }
  if (pages.length === 0) {
    throw new HttpError(400, "Não encontrei texto extraível neste PDF. Se ele for escaneado (imagem), passe um OCR antes de me enviar.");
  }
  return { text: pages.join("\n\f\n"), pages: pages.length, kind: "pdf" };
}

export function extractDocument(filename: string, buffer: Buffer): Extracted {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return extractPdf(buffer);
  if (lower.endsWith(".docx")) return extractDocx(buffer);
  if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown")) {
    const text = buffer.toString("utf8").replace(/\r\n/g, "\n");
    if (!text.trim()) throw new HttpError(400, "Este arquivo está vazio.");
    const pages = text.split("\f").length;
    return { text, pages, kind: lower.endsWith(".txt") ? "txt" : "md" };
  }
  throw new HttpError(400, "Eu leio PDF, DOCX, TXT e Markdown (.md). Converta o arquivo e me envie de novo.");
}
