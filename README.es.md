# Dalora

Base de conocimiento de la empresa que responde solo de los documentos. Manuales, políticas y contratos (PDF, DOCX, TXT, Markdown) quedan en colecciones con rol mínimo de acceso, y cada respuesta cita el pasaje exacto y la página en las notas al pie de la página de lectura. Sin fuente en los documentos, Dalora se niega con claridad en vez de inventar: cero citas, registro en la auditoría.

![Landing de Dalora](docs/assets/landing-1440.png)
![Respuesta citada con bandeja de fuentes](docs/assets/pergunta-1440.png)
![Documentos](docs/assets/documentos-1440.png)
![Cobros con recibo y saldo](docs/assets/cobranca-1440.png)

## Cómo funciona

- **Ingesta:** extracción real de texto de PDF (streams FlateDecode), DOCX (`word/document.xml`), TXT y Markdown. La fragmentación guarda página y sección en cada pasaje (~900 caracteres con solapamiento).
- **Búsqueda híbrida:** BM25 local + coseno sobre embeddings en SQLite. Con clave de OpenRouter (`OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL`), la respuesta nace solo de los pasajes recuperados y debe citar `[n]`; sin cita válida, se descarta y los pasajes aparecen en su lugar.
- **Sin clave de IA:** la búsqueda léxica funciona y muestra los pasajes, con aviso honesto de respuesta generativa no disponible. Nada se inventa ni se simula.
- **Sin fuente:** rechazo claro, cero citas, registrado en la auditoría.
- **Ciclo de vida:** crear, editar, reindexar, archivar (sale de la búsqueda y de las respuestas), restaurar, eliminar con confirmación. Las colecciones se crean, editan y eliminan; los miembros reciben roles.
- **Roles:** cada colección tiene rol mínimo (lector/editor/admin/dueño); un rol menor nunca ve los documentos de la colección, ni en la búsqueda ni en las respuestas citadas.
- **Auditoría y exportación:** preguntas, rechazos, evaluaciones, subidas, ediciones, reindexación, archivado y cobros quedan registrados con autor y fecha, exportables en CSV o JSON.
- **Cobros:** Pix (código copiar y pegar EMV), Stripe y Mercado Pago, pago parcial (desde R$ 1 hasta el valor del plan), 1–12 cuotas, recibo con importe pagado y saldo del plan, cancelación del cobro pendiente conservando el registro de lo pagado. Webhooks firmados e idempotentes.
- **Cuenta:** foto del usuario, logo y foto de la empresa, confirmación de correo y recuperación de contraseña por SMTP, interfaz en portugués, inglés y español.

La landing muestra la prueba real del ciclo de respuesta (pregunta → respuesta citada → pasaje abierto → rechazo sin fuente); los documentos de ejemplo son ficticios.

## Ejecutar

```bash
npm ci
npm run build
npm start          # http://localhost:4173
```

Configuración solo por variables de entorno — ver `.env.example`:

| Variable | Uso |
|---|---|
| `PORT`, `TALPA_DB`, `APP_URL`, `COOKIE_SECURE` | servidor, archivo SQLite, enlaces, cookie Secure en https |
| `OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL` | respuestas generativas y embeddings; sin clave, solo búsqueda léxica |
| `SMTP_*` | correo de confirmación y recuperación; sin SMTP, la falla es visible y honesta |
| `PIX_KEY`, `PIX_CITY`, `PIX_WEBHOOK_SECRET` | código Pix y webhook firmado |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | checkout y webhook firmado de Stripe |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` | preferencia y webhook firmado de Mercado Pago |

Producción: `COOKIE_SECURE=true` detrás de https, secretos solo en el entorno (nunca mostrados, registrados ni commitados), archivo SQLite en almacenamiento persistente con backup, `npm run seed-demo` solo para bases de demostración (nunca estándar en producción).

## Verificar

```bash
npm run check      # typecheck + lint
npm test           # pruebas unitarias: barrera de cita, rechazo, extracción, roles, cobros, ciclo de vida, exportación
npm run evals      # retrieval top-3 y fidelidad de cita en corpus ficticio
npm run test:e2e   # Playwright: jornada completa con dato creado en 390/768/1366/1440
npm run screenshots
node scripts/brand.mjs   # og.png e ícones desde la identidad
```

Stack: React + TypeScript (Vite), Hono en Node, `node:sqlite`, tipografías Noto Serif/Noto Sans/Noto Sans Mono embebidas via @fontsource, ícones Lucide. Sin CDN en runtime. Los documentos de ejemplo son ficticios.

Licencia: MIT.
