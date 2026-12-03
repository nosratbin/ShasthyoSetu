# ShasthyoSetu (স্বাস্থ্য সেতু): Track. Care. Connect.

Integrated health platform for Bangladesh. Plan, ER diagram and roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Stack
Next.js 16 (web + REST API) · Neon (Postgres, Auth, Object Storage, Functions, Realtime, AI Gateway) · Drizzle · shadcn/ui · Tailwind v4.

## Run locally
```bash
npm install
neon login                      # once
neon deploy --env .env.local    # provisions neon.ts services, writes env vars to .env.local
# add NEON_AUTH_COOKIE_SECRET (32+ chars) to .env.local if it is not there
npm run db:migrate
npm run db:seed                 # fictional Mirpur-10 demo data, safe to re-run
npm run dev                     # http://localhost:3000
```

## Checks
```bash
npm test         # unit tests
npm run build    # production build
npm run start &  # then:
npm run smoke    # end-to-end: Postgres, Auth, Object Storage, Functions, Realtime, AI Gateway
```

All env vars live in `.env.local` (gitignored). Demo organisations, phone numbers (+880 10…, an unallocated prefix) and capacity figures are invented and flagged `is_demo`.
