# Talpa

Pregunto a los documentos de mi empresa y recibo la respuesta con la fuente al lado. Talpa es una base de conocimiento: subo manuales, políticas y contratos (PDF, DOCX, TXT, Markdown), los organizo en colecciones con permisos por rol y cada respuesta cita el pasaje exacto y la página en notas numeradas al margen. Sin fuente en mis documentos, Talpa se niega con claridad en vez de inventar.

![Landing de Talpa](docs/assets/landing-1440.png)
![Respuesta citada con notas al margen](docs/assets/pergunta-1440.png)
![Documentos](docs/assets/documentos-1440.png)

## Cómo funciona

- **Ingesta:** extracción real de texto de PDF, DOCX, TXT y Markdown; fragmentación con página y sección en cada pasaje.
- **Búsqueda híbrida:** BM25 local + coseno sobre embeddings en SQLite. Con clave de OpenRouter por variable de entorno, la respuesta nace solo de los pasajes recuperados y debe citar `[n]`; sin cita válida, se descarta.
- **Sin clave de IA:** la búsqueda léxica funciona, muestra los pasajes y avisa que la respuesta generativa no está disponible. Nada se inventa.
- **Sin fuente:** rechazo claro, cero citas, registrado en la auditoría.
- Colecciones con rol mínimo; quien tiene un rol menor no ve los documentos ni en la búsqueda.
- Logo/foto de la empresa y mi avatar en el registro; interfaz en pt-BR, inglés y español.

## Ejecutar y verificar

```bash
npm ci && npm run build && npm start   # http://localhost:4173
npm run check && npm test && npm run evals && npm run test:e2e
```

Configuración solo por variables de entorno (`.env.example`): OpenRouter, SMTP, Pix/Stripe/Mercado Pago (1–12 cuotas, pago parcial, webhooks firmados).

Stack: React + TypeScript (Vite), Hono en Node, `node:sqlite`. Los documentos de ejemplo son ficticios. Licencia MIT.
