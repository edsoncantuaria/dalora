# Security

Secrets live only in environment variables (see `.env.example`); never commit a real key. Webhooks (Stripe, Mercado Pago, Pix) verify signatures and are idempotent. Sessions are HttpOnly cookies with hashed tokens; passwords use scrypt. Report vulnerabilities privately to the repository owner instead of opening a public issue.
