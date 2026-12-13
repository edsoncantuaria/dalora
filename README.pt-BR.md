# Talpa

Pergunto aos documentos da minha empresa e recebo a resposta com a fonte ao lado. A Talpa é uma base de conhecimento: envio manuais, políticas e contratos (PDF, DOCX, TXT, Markdown), organizo em coleções com permissão por papel e cada resposta cita o trecho exato e a página em notas numeradas na margem. Sem fonte nos meus documentos, a Talpa recusa com clareza em vez de inventar.

![Landing da Talpa](docs/assets/landing-1440.png)
![Resposta citada com notas na margem](docs/assets/pergunta-1440.png)
![Documentos](docs/assets/documentos-1440.png)

## Como funciona

- **Ingestão:** extração real de texto de PDF, DOCX, TXT e Markdown; chunking com página e seção em cada trecho.
- **Busca híbrida:** BM25 local + cosseno sobre embeddings no SQLite. Com chave OpenRouter por variável de ambiente, a resposta nasce só dos trechos recuperados e precisa citar `[n]`; sem citação válida, é descartada.
- **Sem chave de IA:** a busca lexical funciona, mostra os trechos e avisa que a resposta generativa está indisponível. Nada é inventado.
- **Sem fonte:** recusa clara, zero citação, registrada na auditoria.
- Clicar numa citação abre o trecho exato. Avalio cada resposta como útil ou não.
- Coleções com papel mínimo (leitor/editor/admin/dono); quem tem papel menor não vê os documentos nem na busca.
- Logo/foto da empresa e meu avatar no cadastro; interface em pt-BR, inglês e espanhol.

## Rodar e conferir

```bash
npm ci && npm run build && npm start   # http://localhost:4173
npm run check && npm test && npm run evals && npm run test:e2e
```

Configuração só por variável de ambiente (`.env.example`): OpenRouter, SMTP, Pix/Stripe/Mercado Pago (1–12 parcelas, pagamento parcial, webhooks assinados).

Stack: React + TypeScript (Vite), Hono em Node, `node:sqlite`. Documentos de exemplo são fictícios. Licença MIT.
