import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { Company, Db, User } from "./db.js";
import {
  PLANS, REFUSAL, chunkText, hybridSearch, toCitations, validateAnswer, type ChunkRow,
} from "./domain.js";
import { extractDocument } from "./extract.js";
import type { AiProvider, FetchFn } from "./ai.js";
import type { Mailer } from "./mail.js";
import type { PaymentEnv } from "./payments.js";
import { registerBilling } from "./billing.js";
import {
  HttpError, RateLimiter, canAccess, hashPassword, id, nowIso, sha256, slugify,
  token, verifyPassword,
} from "./util.js";

export interface AppDeps {
  db: Db; mailer: Mailer; ai: AiProvider; paymentEnv: PaymentEnv;
  fetchFn: FetchFn; staticDir?: string;
}
interface Session { user: User; company: Company; role: string }

const USER_COLS = "id, name, email, password_hash AS passwordHash, avatar, locale, verified, created_at AS createdAt";
const COMPANY_COLS = "id, owner_id AS ownerId, name, slug, logo, photo, plan, created_at AS createdAt";
const photoField = z.string().max(2_500_000).refine(
  (v) => v === "" || /^data:image\/(png|jpeg|webp);base64,/.test(v), "Foto inválida.");
const roleField = z.enum(["viewer", "editor", "admin", "owner"]);

export function createApp(deps: AppDeps): Hono {
  const { db } = deps;
  const app = new Hono();
  const authLimit = new RateLimiter(30, 15 * 60_000);
  const askLimit = new RateLimiter(120, 60_000);

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400);
    if (err instanceof z.ZodError) return c.json({ error: err.issues[0]?.message ?? "Dados inválidos." }, 400);
    return c.json({ error: "Algo falhou aqui dentro. Tente de novo." }, 500);
  });

  function audit(companyId: string, userId: string | null, action: string, detail = ""): void {
    db.run("INSERT INTO audit (id, company_id, user_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      id("aud"), companyId, userId, action, detail.slice(0, 300), nowIso());
  }
  function session(c: Context): Session {
    const cookie = c.req.header("cookie") ?? "";
    const match = /(?:^|;\s*)talpa_session=([^;]+)/.exec(cookie);
    if (!match?.[1]) throw new HttpError(401, "Entre na sua conta para continuar.");
    const row = db.get<{ userId: string; companyId: string; expiresAt: string }>(
      "SELECT user_id AS userId, company_id AS companyId, expires_at AS expiresAt FROM sessions WHERE token_hash = ?",
      sha256(match[1]));
    if (!row || row.expiresAt < nowIso()) throw new HttpError(401, "Sua sessão expirou. Entre de novo.");
    const user = db.get<User>(`SELECT ${USER_COLS} FROM users WHERE id = ?`, row.userId);
    const company = db.get<Company>(`SELECT ${COMPANY_COLS} FROM companies WHERE id = ?`, row.companyId);
    const member = db.get<{ role: string }>(
      "SELECT role FROM members WHERE company_id = ? AND user_id = ?", row.companyId, row.userId);
    if (!user || !company || !member) throw new HttpError(401, "Entre na sua conta para continuar.");
    return { user, company, role: member.role };
  }
  function startSession(c: Context, userId: string, companyId: string): void {
    const plain = token("ses");
    db.run("INSERT INTO sessions (id, user_id, company_id, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)",
      id("ssn"), userId, companyId, sha256(plain), new Date(Date.now() + 30 * 24 * 3600_000).toISOString());
    const secure = process.env.COOKIE_SECURE === "true" ? "; Secure" : "";
    c.header("Set-Cookie", `talpa_session=${plain}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 3600}${secure}`);
  }
  function limitAuth(c: Context): void {
    if (!authLimit.check(c.req.header("x-forwarded-for") ?? "local")) {
      throw new HttpError(429, "Muitas tentativas. Espere alguns minutos e tente de novo.");
    }
  }
  function requireRole(s: Session, min: string): void {
    if (!canAccess(s.role, min)) throw new HttpError(403, "Seu papel nesta empresa não permite fazer isso.");
  }
  function publicUser(u: User) {
    return { id: u.id, name: u.name, email: u.email, avatar: u.avatar, locale: u.locale, verified: u.verified === 1 };
  }
  async function sendAuthMail(user: User, kind: "verify" | "reset"): Promise<void> {
    const plain = token(kind === "verify" ? "vrf" : "rst");
    db.run("INSERT INTO auth_tokens (id, user_id, kind, token_hash, expires_at, used_at) VALUES (?, ?, ?, ?, ?, NULL)",
      id("atk"), user.id, kind, sha256(plain), new Date(Date.now() + 3600_000).toISOString());
    const base = process.env.APP_URL ?? "http://localhost:4173";
    const subject = kind === "verify" ? "Confirme o seu e-mail na Dalora" : "Recuperar senha na Dalora";
    const link = `${base}/?${kind}=${plain}`;
    await deps.mailer.send(user.email, subject,
      `Olá, ${user.name}. Abra ${link} em até 1 hora. Se não foi você, ignore este e-mail.`);
  }

  app.get("/api/health", (c) => c.json({ ok: true, service: "dalora", aiConfigured: deps.ai.configured }));

  app.post("/api/auth/register", async (c) => {
    limitAuth(c);
    const body = z.object({
      name: z.string().min(2, "Me diga o seu nome."), email: z.string().email("E-mail inválido."),
      password: z.string().min(8, "Sua senha precisa de pelo menos 8 caracteres."),
      companyName: z.string().min(2, "Me diga o nome da sua empresa."),
      locale: z.enum(["pt-BR", "en", "es"]).default("pt-BR"),
    }).parse(await c.req.json());
    const email = body.email.toLowerCase();
    if (db.get("SELECT id FROM users WHERE email = ?", email)) {
      throw new HttpError(409, "Já existe uma conta com este e-mail. Entre nela.");
    }
    const user: User = {
      id: id("usr"), name: body.name.trim(), email, passwordHash: hashPassword(body.password),
      avatar: "", locale: body.locale, verified: deps.mailer.configured ? 0 : 1, createdAt: nowIso(),
    };
    let slug = slugify(body.companyName);
    if (db.get("SELECT id FROM companies WHERE slug = ?", slug)) slug = `${slug}-${user.id.slice(4, 8)}`;
    const company: Company = {
      id: id("cmp"), ownerId: user.id, name: body.companyName.trim(), slug,
      logo: "", photo: "", plan: "starter", createdAt: nowIso(),
    };
    db.tx(() => {
      db.run("INSERT INTO users (id, name, email, password_hash, avatar, locale, verified, created_at) VALUES (?, ?, ?, ?, '', ?, ?, ?)",
        user.id, user.name, user.email, user.passwordHash, user.locale, user.verified, user.createdAt);
      db.run("INSERT INTO companies (id, owner_id, name, slug, logo, photo, plan, created_at) VALUES (?, ?, ?, ?, '', '', 'starter', ?)",
        company.id, company.ownerId, company.name, company.slug, company.createdAt);
      db.run("INSERT INTO members (company_id, user_id, role) VALUES (?, ?, 'owner')", company.id, user.id);
      db.run("INSERT INTO collections (id, company_id, name, description, min_role, created_at) VALUES (?, ?, ?, ?, 'viewer', ?)",
        id("col"), company.id, "Geral", "Documentos que toda a equipe pode consultar.", nowIso());
    });
    audit(company.id, user.id, "company.created", company.name);
    if (deps.mailer.configured) await sendAuthMail(user, "verify");
    startSession(c, user.id, company.id);
    return c.json({ user: publicUser(user), company, role: "owner",
      memberships: [{ companyId: company.id, name: company.name, role: "owner" }] }, 201);
  });

  app.post("/api/auth/login", async (c) => {
    limitAuth(c);
    const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(await c.req.json());
    const user = db.get<User>(`SELECT ${USER_COLS} FROM users WHERE email = ?`, body.email.toLowerCase());
    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      throw new HttpError(401, "E-mail ou senha não conferem.");
    }
    const member = db.get<{ companyId: string; role: string }>(
      "SELECT company_id AS companyId, role FROM members WHERE user_id = ? ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END LIMIT 1", user.id);
    if (!member) throw new HttpError(401, "Sua conta não está em nenhuma empresa.");
    const company = db.get<Company>(`SELECT ${COMPANY_COLS} FROM companies WHERE id = ?`, member.companyId);
    startSession(c, user.id, member.companyId);
    const memberships = db.all<{ companyId: string; name: string; role: string }>(
      "SELECT m.company_id AS companyId, co.name, m.role FROM members m JOIN companies co ON co.id = m.company_id WHERE m.user_id = ? ORDER BY co.name",
      user.id);
    return c.json({ user: publicUser(user), company, role: member.role, memberships });
  });

  app.post("/api/auth/logout", (c) => {
    const match = /(?:^|;\s*)talpa_session=([^;]+)/.exec(c.req.header("cookie") ?? "");
    if (match?.[1]) db.run("DELETE FROM sessions WHERE token_hash = ?", sha256(match[1]));
    c.header("Set-Cookie", "talpa_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
    return c.json({ ok: true });
  });

  app.get("/api/me", (c) => {
    const s = session(c);
    const memberships = db.all<{ companyId: string; name: string; role: string }>(
      "SELECT m.company_id AS companyId, co.name, m.role FROM members m JOIN companies co ON co.id = m.company_id WHERE m.user_id = ? ORDER BY co.name",
      s.user.id);
    return c.json({ user: publicUser(s.user), company: s.company, role: s.role, aiConfigured: deps.ai.configured, memberships });
  });

  app.post("/api/auth/company", async (c) => {
    const match = /(?:^|;\s*)talpa_session=([^;]+)/.exec(c.req.header("cookie") ?? "");
    if (!match?.[1]) throw new HttpError(401, "Entre na sua conta para continuar.");
    const row = db.get<{ userId: string }>("SELECT user_id AS userId FROM sessions WHERE token_hash = ? AND expires_at >= ?",
      sha256(match[1]), nowIso());
    const body = z.object({ companyId: z.string().min(4) }).parse(await c.req.json());
    if (!row) throw new HttpError(401, "Sua sessão expirou. Entre de novo.");
    const member = db.get<{ role: string }>("SELECT role FROM members WHERE company_id = ? AND user_id = ?",
      body.companyId, row.userId);
    if (!member) throw new HttpError(403, "Esta conta não pertence a essa empresa.");
    startSession(c, row.userId, body.companyId);
    return c.json({ ok: true, role: member.role });
  });

  app.post("/api/auth/forgot", async (c) => {
    limitAuth(c);
    const body = z.object({ email: z.string().email() }).parse(await c.req.json());
    const user = db.get<User>(`SELECT ${USER_COLS} FROM users WHERE email = ?`, body.email.toLowerCase());
    if (user) await sendAuthMail(user, "reset");
    else if (!deps.mailer.configured) await deps.mailer.send(body.email, "", "");
    return c.json({ ok: true, message: "Se este e-mail tiver conta, o link de recuperação será enviado." });
  });

  app.post("/api/auth/token", async (c) => {
    limitAuth(c);
    const body = z.object({
      kind: z.enum(["verify", "reset"]), token: z.string().min(8),
      password: z.string().min(8).optional(),
    }).parse(await c.req.json());
    const row = db.get<{ id: string; userId: string; expiresAt: string; usedAt: string | null }>(
      "SELECT id, user_id AS userId, expires_at AS expiresAt, used_at AS usedAt FROM auth_tokens WHERE token_hash = ? AND kind = ?",
      sha256(body.token), body.kind);
    if (!row || row.usedAt || row.expiresAt < nowIso()) throw new HttpError(400, "Este link não vale mais. Peça outro.");
    db.tx(() => {
      if (body.kind === "verify") db.run("UPDATE users SET verified = 1 WHERE id = ?", row.userId);
      else {
        if (!body.password) throw new HttpError(400, "Me diga a nova senha.");
        db.run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(body.password), row.userId);
        db.run("DELETE FROM sessions WHERE user_id = ?", row.userId);
      }
      db.run("UPDATE auth_tokens SET used_at = ? WHERE id = ?", nowIso(), row.id);
    });
    return c.json({ ok: true });
  });

  app.put("/api/profile", async (c) => {
    const s = session(c);
    const body = z.object({
      name: z.string().min(2), avatar: photoField, locale: z.enum(["pt-BR", "en", "es"]),
    }).parse(await c.req.json());
    db.run("UPDATE users SET name = ?, avatar = ?, locale = ? WHERE id = ?",
      body.name.trim(), body.avatar, body.locale, s.user.id);
    const user = db.get<User>(`SELECT ${USER_COLS} FROM users WHERE id = ?`, s.user.id);
    return c.json({ user: user ? publicUser(user) : null });
  });

  app.post("/api/profile/password", async (c) => {
    const s = session(c);
    const body = z.object({ current: z.string().min(1), next: z.string().min(8) }).parse(await c.req.json());
    if (!verifyPassword(body.current, s.user.passwordHash)) throw new HttpError(401, "Sua senha atual não confere.");
    db.run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(body.next), s.user.id);
    return c.json({ ok: true });
  });

  app.delete("/api/profile", (c) => {
    const s = session(c);
    if (s.role === "owner") throw new HttpError(400, "Você é dono da empresa: transfira a posse antes de apagar a sua conta.");
    db.tx(() => {
      db.run("DELETE FROM members WHERE user_id = ?", s.user.id);
      db.run("DELETE FROM sessions WHERE user_id = ?", s.user.id);
      db.run("DELETE FROM users WHERE id = ?", s.user.id);
    });
    return c.json({ ok: true });
  });

  app.put("/api/company", async (c) => {
    const s = session(c); requireRole(s, "admin");
    const body = z.object({ name: z.string().min(2), logo: photoField, photo: photoField }).parse(await c.req.json());
    db.run("UPDATE companies SET name = ?, logo = ?, photo = ? WHERE id = ?",
      body.name.trim(), body.logo, body.photo, s.company.id);
    audit(s.company.id, s.user.id, "company.updated", body.name.trim());
    return c.json({ company: db.get<Company>(`SELECT ${COMPANY_COLS} FROM companies WHERE id = ?`, s.company.id) });
  });

  app.get("/api/members", (c) => {
    const s = session(c);
    return c.json({
      members: db.all(
        `SELECT u.id, u.name, u.email, u.avatar, m.role FROM members m JOIN users u ON u.id = m.user_id
         WHERE m.company_id = ? ORDER BY u.name`, s.company.id),
    });
  });
  app.post("/api/members", async (c) => {
    const s = session(c); requireRole(s, "admin");
    const body = z.object({ email: z.string().email(), role: roleField }).parse(await c.req.json());
    if (body.role === "owner" && s.role !== "owner") throw new HttpError(403, "Só o dono promove outro dono.");
    const user = db.get<User>(`SELECT ${USER_COLS} FROM users WHERE email = ?`, body.email.toLowerCase());
    if (!user) throw new HttpError(404, "Não achei uma conta com este e-mail. Peça para a pessoa criar a conta primeiro.");
    db.run("INSERT INTO members (company_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT(company_id, user_id) DO UPDATE SET role = excluded.role",
      s.company.id, user.id, body.role);
    audit(s.company.id, s.user.id, "member.added", `${user.email} como ${body.role}`);
    return c.json({ ok: true }, 201);
  });
  app.delete("/api/members/:userId", (c) => {
    const s = session(c); requireRole(s, "admin");
    const target = db.get<{ role: string }>("SELECT role FROM members WHERE company_id = ? AND user_id = ?",
      s.company.id, c.req.param("userId"));
    if (target?.role === "owner") throw new HttpError(400, "Não removo o dono da empresa.");
    db.run("DELETE FROM members WHERE company_id = ? AND user_id = ?", s.company.id, c.req.param("userId"));
    audit(s.company.id, s.user.id, "member.removed", c.req.param("userId"));
    return c.json({ ok: true });
  });

  app.get("/api/collections", (c) => {
    const s = session(c);
    const rows = db.all<{ id: string; name: string; description: string; minRole: string; documents: number }>(
      `SELECT col.id, col.name, col.description, col.min_role AS minRole,
       (SELECT COUNT(*) FROM documents d WHERE d.collection_id = col.id) AS documents
       FROM collections col WHERE col.company_id = ? ORDER BY col.name`, s.company.id);
    return c.json({ collections: rows.filter((r) => canAccess(s.role, r.minRole)) });
  });
  app.post("/api/collections", async (c) => {
    const s = session(c); requireRole(s, "editor");
    const body = z.object({
      name: z.string().min(2), description: z.string().max(300).default(""), minRole: roleField.default("viewer"),
    }).parse(await c.req.json());
    const collection = { id: id("col"), name: body.name.trim(), description: body.description.trim(), minRole: body.minRole, documents: 0 };
    db.run("INSERT INTO collections (id, company_id, name, description, min_role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      collection.id, s.company.id, collection.name, collection.description, collection.minRole, nowIso());
    audit(s.company.id, s.user.id, "collection.created", collection.name);
    return c.json({ collection }, 201);
  });
  app.put("/api/collections/:id", async (c) => {
    const s = session(c); requireRole(s, "editor");
    const body = z.object({
      name: z.string().min(2), description: z.string().max(300).default(""),
      minRole: roleField.optional(),
    }).parse(await c.req.json());
    const existing = db.get<{ id: string }>("SELECT id FROM collections WHERE id = ? AND company_id = ?",
      c.req.param("id"), s.company.id);
    if (!existing) throw new HttpError(404, "Coleção não encontrada.");
    db.run("UPDATE collections SET name = ?, description = ?, min_role = COALESCE(?, min_role) WHERE id = ? AND company_id = ?",
      body.name.trim(), body.description.trim(), body.minRole ?? null, existing.id, s.company.id);
    audit(s.company.id, s.user.id, "collection.updated", body.name.trim());
    return c.json({ ok: true });
  });
  app.delete("/api/collections/:id", (c) => {
    const s = session(c); requireRole(s, "admin");
    db.tx(() => {
      db.run("UPDATE documents SET collection_id = NULL WHERE company_id = ? AND collection_id = ?", s.company.id, c.req.param("id"));
      db.run("UPDATE chunks SET collection_id = NULL WHERE company_id = ? AND collection_id = ?", s.company.id, c.req.param("id"));
      db.run("DELETE FROM collections WHERE company_id = ? AND id = ?", s.company.id, c.req.param("id"));
    });
    return c.json({ ok: true });
  });

  async function indexDocument(documentId: string, companyId: string, collectionId: string | null, rawText: string): Promise<number> {
    const drafts = chunkText(rawText);
    if (drafts.length === 0) throw new HttpError(400, "Sem trechos aproveitáveis neste documento.");
    let embeddings: number[][] = drafts.map(() => []);
    try { embeddings = await deps.ai.embed(drafts.map((d) => d.text)); } catch { embeddings = drafts.map(() => []); }
    db.tx(() => {
      db.run("DELETE FROM chunks WHERE document_id = ?", documentId);
      drafts.forEach((draft, i) => {
        const vector = embeddings[i] ?? [];
        db.run("INSERT INTO chunks (id, document_id, company_id, collection_id, idx, page, section, text, embedding) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          id("chk"), documentId, companyId, collectionId, i, draft.page, draft.section, draft.text,
          vector.length ? JSON.stringify(vector) : null);
      });
    });
    return drafts.length;
  }

  app.get("/api/documents", (c) => {
    const s = session(c);
    const rows = db.all<Record<string, unknown>>(
      `SELECT d.id, d.title, d.filename, d.mime, d.size_bytes AS sizeBytes, d.pages, d.status,
       d.collection_id AS collectionId, d.created_at AS createdAt,
       (SELECT COUNT(*) FROM chunks ch WHERE ch.document_id = d.id) AS chunks,
       COALESCE(col.min_role, 'viewer') AS minRole
       FROM documents d LEFT JOIN collections col ON col.id = d.collection_id
       WHERE d.company_id = ? ORDER BY d.created_at DESC`, s.company.id);
    return c.json({ documents: rows.filter((r) => canAccess(s.role, String(r.minRole))) });
  });

  app.post("/api/documents", async (c) => {
    const s = session(c); requireRole(s, "editor");
    const body = z.object({
      title: z.string().min(2).max(160), filename: z.string().min(3).max(200),
      collectionId: z.string().nullable().default(null),
      contentBase64: z.string().min(4).max(12_000_000),
    }).parse(await c.req.json());
    if (body.collectionId) {
      const col = db.get<{ minRole: string }>("SELECT min_role AS minRole FROM collections WHERE id = ? AND company_id = ?",
        body.collectionId, s.company.id);
      if (!col || !canAccess(s.role, col.minRole)) throw new HttpError(403, "Você não tem acesso a esta coleção.");
    }
    const buffer = Buffer.from(body.contentBase64, "base64");
    if (buffer.length > 8_000_000) throw new HttpError(413, "Limite de 8 MB por documento.");
    const extracted = extractDocument(body.filename, buffer);
    const docId = id("doc");
    db.run(`INSERT INTO documents (id, company_id, collection_id, title, filename, mime, size_bytes, pages, raw_text, status, uploaded_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'indexed', ?, ?)`,
      docId, s.company.id, body.collectionId, body.title.trim(), body.filename, extracted.kind,
      buffer.length, extracted.pages, extracted.text, s.user.id, nowIso());
    const chunks = await indexDocument(docId, s.company.id, body.collectionId, extracted.text);
    audit(s.company.id, s.user.id, "document.uploaded", `${body.title.trim()} (${chunks} trechos)`);
    return c.json({ document: { id: docId, title: body.title.trim(), pages: extracted.pages, chunks } }, 201);
  });

  app.post("/api/documents/:id/reindex", async (c) => {
    const s = session(c); requireRole(s, "editor");
    const doc = db.get<{ id: string; title: string; collectionId: string | null; rawText: string }>(
      "SELECT id, title, collection_id AS collectionId, raw_text AS rawText FROM documents WHERE id = ? AND company_id = ?",
      c.req.param("id"), s.company.id);
    if (!doc) throw new HttpError(404, "Documento não encontrado.");
    const chunks = await indexDocument(doc.id, s.company.id, doc.collectionId, doc.rawText);
    audit(s.company.id, s.user.id, "document.reindexed", `${doc.title} (${chunks} trechos)`);
    return c.json({ ok: true, chunks });
  });

  app.put("/api/documents/:id", async (c) => {
    const s = session(c); requireRole(s, "editor");
    const doc = db.get<{ id: string; collectionId: string | null }>(
      "SELECT id, collection_id AS collectionId FROM documents WHERE id = ? AND company_id = ?",
      c.req.param("id"), s.company.id);
    if (!doc) throw new HttpError(404, "Documento não encontrado.");
    const body = z.object({
      title: z.string().min(2).max(160).optional(),
      filename: z.string().min(3).max(200).optional(),
      contentBase64: z.string().min(4).max(12_000_000).optional(),
    }).parse(await c.req.json());
    if ((body.contentBase64 && !body.filename) || (!body.contentBase64 && body.filename)) {
      throw new HttpError(400, "Trocar o conteúdo exige o arquivo novo junto.");
    }
    let pages: number | null = null; let rawText: string | null = null; let mime: string | null = null; let size: number | null = null;
    if (body.contentBase64) {
      const buffer = Buffer.from(body.contentBase64, "base64");
      if (buffer.length > 8_000_000) throw new HttpError(413, "Limite de 8 MB por documento.");
      const extracted = extractDocument(body.filename ?? "", buffer);
      pages = extracted.pages; rawText = extracted.text; mime = extracted.kind; size = buffer.length;
    }
    db.run(
      `UPDATE documents SET title = COALESCE(?, title), raw_text = COALESCE(?, raw_text), pages = COALESCE(?, pages),
       mime = COALESCE(?, mime), size_bytes = COALESCE(?, size_bytes) WHERE id = ? AND company_id = ?`,
      body.title?.trim() ?? null, rawText, pages, mime, size, doc.id, s.company.id);
    const fresh = db.get<{ title: string; rawText: string }>(
      "SELECT title, raw_text AS rawText FROM documents WHERE id = ?", doc.id);
    const chunks = await indexDocument(doc.id, s.company.id, doc.collectionId, fresh?.rawText ?? "");
    audit(s.company.id, s.user.id, "document.edited", `${fresh?.title ?? doc.id} (${chunks} trechos)`);
    return c.json({ ok: true, chunks });
  });

  app.post("/api/documents/:id/archive", (c) => {
    const s = session(c); requireRole(s, "editor");
    const doc = db.get<{ id: string; title: string }>(
      "SELECT id, title FROM documents WHERE id = ? AND company_id = ?", c.req.param("id"), s.company.id);
    if (!doc) throw new HttpError(404, "Documento não encontrado.");
    db.run("UPDATE documents SET status = 'archived' WHERE id = ? AND company_id = ?", doc.id, s.company.id);
    audit(s.company.id, s.user.id, "document.archived", doc.title);
    return c.json({ ok: true });
  });
  app.post("/api/documents/:id/restore", (c) => {
    const s = session(c); requireRole(s, "editor");
    const doc = db.get<{ id: string; title: string }>(
      "SELECT id, title FROM documents WHERE id = ? AND company_id = ?", c.req.param("id"), s.company.id);
    if (!doc) throw new HttpError(404, "Documento não encontrado.");
    db.run("UPDATE documents SET status = 'indexed' WHERE id = ? AND company_id = ?", doc.id, s.company.id);
    audit(s.company.id, s.user.id, "document.restored", doc.title);
    return c.json({ ok: true });
  });

  app.delete("/api/documents/:id", (c) => {
    const s = session(c); requireRole(s, "editor");
    db.tx(() => {
      db.run("DELETE FROM chunks WHERE document_id = ? AND company_id = ?", c.req.param("id"), s.company.id);
      db.run("DELETE FROM documents WHERE id = ? AND company_id = ?", c.req.param("id"), s.company.id);
    });
    audit(s.company.id, s.user.id, "document.deleted", c.req.param("id"));
    return c.json({ ok: true });
  });

  app.get("/api/chunks/:id", (c) => {
    const s = session(c);
    const chunk = db.get<ChunkRow & { minRole: string }>(
      `SELECT ch.id, ch.document_id AS documentId, ch.collection_id AS collectionId, ch.idx, ch.page,
       ch.section, ch.text, ch.embedding, d.title AS documentTitle, COALESCE(col.min_role, 'viewer') AS minRole
       FROM chunks ch JOIN documents d ON d.id = ch.document_id
       LEFT JOIN collections col ON col.id = ch.collection_id
       WHERE ch.id = ? AND ch.company_id = ?`, c.req.param("id"), s.company.id);
    if (!chunk || !canAccess(s.role, chunk.minRole)) throw new HttpError(404, "Trecho não encontrado.");
    return c.json({ chunk: { ...chunk, embedding: undefined, minRole: undefined } });
  });

  app.post("/api/ask", async (c) => {
    const s = session(c);
    if (!askLimit.check(s.user.id)) throw new HttpError(429, "Muitas perguntas seguidas. Espere um minuto.");
    const body = z.object({
      question: z.string().min(3, "Me faça uma pergunta completa.").max(1000),
      collectionId: z.string().nullable().default(null),
      locale: z.enum(["pt-BR", "en", "es"]).default("pt-BR"),
    }).parse(await c.req.json());
    const rows = db.all<ChunkRow & { minRole: string }>(
      `SELECT ch.id, ch.document_id AS documentId, ch.collection_id AS collectionId, ch.idx, ch.page,
       ch.section, ch.text, ch.embedding, d.title AS documentTitle, COALESCE(col.min_role, 'viewer') AS minRole
       FROM chunks ch JOIN documents d ON d.id = ch.document_id
       LEFT JOIN collections col ON col.id = ch.collection_id
       WHERE ch.company_id = ? AND d.status = 'indexed' ${body.collectionId ? "AND ch.collection_id = ?" : ""}`,
      ...(body.collectionId ? [s.company.id, body.collectionId] : [s.company.id]));
    const visible = rows.filter((r) => canAccess(s.role, r.minRole));
    let queryEmbedding: number[] | null = null;
    if (deps.ai.configured) {
      try {
        const [vector] = await deps.ai.embed([body.question]);
        queryEmbedding = vector && vector.length ? vector : null;
      } catch { queryEmbedding = null; }
    }
    const scored = hybridSearch(body.question, visible, queryEmbedding, 5);
    const citations = toCitations(scored);
    const questionId = id("qst");
    let status = "refused"; let answer: string | null = REFUSAL[body.locale] ?? REFUSAL["pt-BR"] ?? "";
    let message = "";
    if (citations.length > 0) {
      if (!deps.ai.configured) {
        status = "lexical"; answer = null;
        message = "Resposta generativa indisponível: falta configurar a chave de IA (OPENROUTER_API_KEY e OPENROUTER_CHAT_MODEL). Trechos encontrados nos documentos — sem resposta inventada.";
      } else {
        try {
          const generated = await deps.ai.answer(body.question, citations, body.locale);
          if (validateAnswer(generated, citations.length)) { status = "answered"; answer = generated; }
          else {
            status = "lexical"; answer = null;
            message = "A resposta gerada veio sem citação válida e foi descartada. Veja os trechos encontrados.";
          }
        } catch (err) {
          status = "lexical"; answer = null;
          message = err instanceof HttpError ? err.message : "Resposta generativa falhou agora. Ver os trechos encontrados.";
        }
      }
    }
    db.run(`INSERT INTO questions (id, company_id, user_id, collection_id, question, answer, status, citations, rating, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      questionId, s.company.id, s.user.id, body.collectionId, body.question.trim(), answer, status,
      JSON.stringify(status === "refused" ? [] : citations), nowIso());
    audit(s.company.id, s.user.id, "question.asked", `${status}: ${body.question.trim().slice(0, 120)}`);
    return c.json({
      id: questionId, status, answer, message,
      citations: status === "refused" ? [] : citations,
    });
  });

  app.post("/api/questions/:id/rating", async (c) => {
    const s = session(c);
    const body = z.object({ rating: z.union([z.literal(1), z.literal(-1)]) }).parse(await c.req.json());
    const row = db.get<{ id: string }>("SELECT id FROM questions WHERE id = ? AND company_id = ?",
      c.req.param("id"), s.company.id);
    if (!row) throw new HttpError(404, "Pergunta não encontrada.");
    db.run("UPDATE questions SET rating = ? WHERE id = ?", body.rating, row.id);
    audit(s.company.id, s.user.id, "question.rated", body.rating === 1 ? "útil" : "não útil");
    return c.json({ ok: true });
  });

  app.get("/api/questions", (c) => {
    const s = session(c);
    return c.json({
      questions: db.all(
        `SELECT q.id, q.question, q.answer, q.status, q.citations, q.rating, q.created_at AS createdAt, u.name AS userName
         FROM questions q JOIN users u ON u.id = q.user_id WHERE q.company_id = ? ORDER BY q.created_at DESC LIMIT 100`,
        s.company.id),
    });
  });

  app.get("/api/audit", (c) => {
    const s = session(c); requireRole(s, "admin");
    return c.json({
      audit: db.all(
        `SELECT a.id, a.action, a.detail, a.created_at AS createdAt, u.name AS userName
         FROM audit a LEFT JOIN users u ON u.id = a.user_id WHERE a.company_id = ? ORDER BY a.created_at DESC LIMIT 200`,
        s.company.id),
    });
  });

  app.get("/api/summary", (c) => {
    const s = session(c);
    const count = (sql: string) => db.get<{ n: number }>(sql, s.company.id)?.n ?? 0;
    return c.json({
      documents: count("SELECT COUNT(*) AS n FROM documents WHERE company_id = ?"),
      chunks: count("SELECT COUNT(*) AS n FROM chunks WHERE company_id = ?"),
      questions: count("SELECT COUNT(*) AS n FROM questions WHERE company_id = ?"),
      refused: count("SELECT COUNT(*) AS n FROM questions WHERE company_id = ? AND status = 'refused'"),
      useful: count("SELECT COUNT(*) AS n FROM questions WHERE company_id = ? AND rating = 1"),
      plan: s.company.plan, aiConfigured: deps.ai.configured,
      plans: Object.entries(PLANS).map(([key, p]) => ({ key, ...p })),
    });
  });

  function toCsv(rows: Record<string, unknown>[]): string {
    if (rows.length === 0) return "";
    const headers = Object.keys(rows[0] ?? {});
    const cell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
    return [headers.join(","), ...rows.map((r) => headers.map((h) => cell(r[h])).join(","))].join("\n");
  }
  app.get("/api/export/:kind", (c) => {
    const s = session(c);
    const kind = c.req.param("kind");
    const format = c.req.query("format") === "json" ? "json" : "csv";
    let rows: Record<string, unknown>[];
    if (kind === "questions") {
      rows = db.all(
        `SELECT q.id, q.question, q.status, q.rating, u.name AS userName, q.created_at AS createdAt
         FROM questions q JOIN users u ON u.id = q.user_id WHERE q.company_id = ? ORDER BY q.created_at DESC`,
        s.company.id);
    } else if (kind === "documents") {
      const all = db.all<Record<string, unknown>>(
        `SELECT d.title, d.filename, d.mime, d.pages, d.status, d.created_at AS createdAt,
         (SELECT COUNT(*) FROM chunks ch WHERE ch.document_id = d.id) AS chunks,
         COALESCE(col.min_role, 'viewer') AS minRole
         FROM documents d LEFT JOIN collections col ON col.id = d.collection_id
         WHERE d.company_id = ? ORDER BY d.created_at DESC`, s.company.id);
      rows = all.filter((r) => canAccess(s.role, String(r.minRole)));
    } else if (kind === "audit") {
      if (!canAccess(s.role, "admin")) throw new HttpError(403, "Auditoria fica para admin e dono.");
      rows = db.all(
        `SELECT a.action, a.detail, a.created_at AS createdAt, u.name AS userName
         FROM audit a LEFT JOIN users u ON u.id = a.user_id WHERE a.company_id = ? ORDER BY a.created_at DESC`,
        s.company.id);
    } else {
      throw new HttpError(404, "Exportação inexistente.");
    }
    audit(s.company.id, s.user.id, `export.${kind}`, format);
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "json") {
      c.header("Content-Disposition", `attachment; filename="dalora-${kind}-${stamp}.json"`);
      return c.json({ [kind]: rows });
    }
    c.header("Content-Disposition", `attachment; filename="dalora-${kind}-${stamp}.csv"`);
    return c.body(toCsv(rows), 200, { "Content-Type": "text/csv; charset=utf-8" });
  });

  registerBilling(app, deps, { session, requireRole, audit });

  if (deps.staticDir) {
    const mime: Record<string, string> = {
      ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
      ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
    };
    app.get("*", (c) => {
      const path = normalize(c.req.path).replace(/^(\.\.[/\\])+/, "");
      const file = join(deps.staticDir ?? "", path === "/" ? "index.html" : path);
      const target = existsSync(file) && statSync(file).isFile() ? file : join(deps.staticDir ?? "", "index.html");
      if (!existsSync(target)) return c.text("Dalora: rode npm run build para gerar a interface.", 503);
      return new Response(readFileSync(target), { headers: { "Content-Type": mime[extname(target)] ?? "application/octet-stream" } });
    });
  }
  return app;
}
