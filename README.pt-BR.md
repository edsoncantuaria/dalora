# Dalora

Base de conhecimento da empresa que responde só dos documentos. Manuais, políticas e contratos (PDF, DOCX, TXT, Markdown) ficam em coleções com papel mínimo de acesso, e cada resposta cita o trecho exato e a página no rodapé de citações da página de leitura. Sem fonte nos documentos, a Dalora recusa com clareza em vez de inventar — zero citação, registro na auditoria.

![Landing da Dalora](docs/assets/landing-1440.png)
![Resposta citada com gaveta de fontes](docs/assets/pergunta-1440.png)
![Documentos](docs/assets/documentos-1440.png)
![Cobrança com recibo e saldo](docs/assets/cobranca-1440.png)

## Como funciona

- **Ingestão:** extração real de texto de PDF (streams FlateDecode), DOCX (`word/document.xml`), TXT e Markdown. O chunking guarda página e seção em cada trecho (~900 caracteres com sobreposição).
- **Busca híbrida:** BM25 local + cosseno sobre embeddings no SQLite. Com chave OpenRouter (`OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL`), a resposta nasce só dos trechos recuperados e precisa citar `[n]`; sem citação válida, é descartada e os trechos aparecem no lugar.
- **Sem chave de IA:** a busca lexical funciona e mostra os trechos, com aviso honesto de resposta generativa indisponível. Nada é inventado nem simulado.
- **Sem fonte:** recusa clara, zero citação, registrada na auditoria.
- **Ciclo de vida:** criar, editar, reindexar, arquivar (sai da busca e das respostas), restaurar, excluir com confirmação. Coleções são criadas, editadas e removidas; membros recebem papéis.
- **Papéis:** cada coleção tem papel mínimo (leitor/editor/admin/dono); papel menor nunca vê os documentos da coleção, nem na busca nem nas respostas citadas.
- **Auditoria e exportação:** perguntas, recusas, avaliações, envios, edições, reindexação, arquivamento e cobrança ficam registrados com autor e data, exportáveis em CSV ou JSON.
- **Cobrança:** Pix (código copia-e-cola EMV), Stripe e Mercado Pago, pagamento parcial (de R$ 1 ao valor do plano), 1–12 parcelas, recibo com valor pago e saldo do plano, cancelamento de cobrança pendente preservando o registro do pago. Webhooks assinados e idempotentes.
- **Conta:** foto do usuário, logo e foto da empresa, confirmação de e-mail e recuperação de senha por SMTP, interface em pt-BR, inglês e espanhol.

A landing mostra a prova real do ciclo de resposta (pergunta → resposta citada → trecho aberto → recusa sem fonte); os documentos de exemplo são fictícios.

## Rodar

```bash
npm ci
npm run build
npm start          # http://localhost:4173
```

Configuração só por variável de ambiente — ver `.env.example`:

| Variável | Uso |
|---|---|
| `PORT`, `TALPA_DB`, `APP_URL`, `COOKIE_SECURE` | servidor, arquivo SQLite, links, cookie Secure em https |
| `OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL` | respostas generativas e embeddings; sem chave, só busca lexical |
| `SMTP_*` | e-mail de confirmação e recuperação; sem SMTP, a falha é visível e honesta |
| `PIX_KEY`, `PIX_CITY`, `PIX_WEBHOOK_SECRET` | código Pix e webhook assinado |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | checkout e webhook assinado da Stripe |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` | preferência e webhook assinado do Mercado Pago |

Produção: `COOKIE_SECURE=true` atrás de https, segredos só no ambiente (nunca exibidos, logados ou commitados), arquivo SQLite em armazenamento persistente com backup, `npm run seed-demo` só para bases de demonstração (nunca padrão em produção).

## Verificar

```bash
npm run check      # typecheck + lint
npm test           # testes unitários: barreira de citação, recusa, extração, papéis, cobrança, ciclo de vida, exportação
npm run evals      # retrieval top-3 e fidelidade de citação em corpus fictício
npm run test:e2e   # Playwright: jornada completa com dado criado em 390/768/1366/1440
npm run screenshots
node scripts/brand.mjs   # og.png e ícones a partir da identidade
```

Stack: React + TypeScript (Vite), Hono em Node, `node:sqlite`, fontes Noto Serif/Noto Sans/Noto Sans Mono embutidas via @fontsource, ícones Lucide. Sem CDN em runtime. Documentos de exemplo são fictícios.

Licença: MIT.
