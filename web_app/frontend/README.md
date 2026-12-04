# Sahsah frontend

Independent Next.js application. Use Node 24 LTS and pnpm 10.34.3.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000. Copy `.env.example` to `.env.local` to configure the backend URL. `pnpm build` fails unless `NEXT_PUBLIC_API_URL` is set; on Vercel set it to the deployed API, including `/api`. Run `pnpm check` and `pnpm build`, then `pnpm start` to serve the production build.

This directory owns its dependencies, lockfile and build configuration. It can be installed and built outside the repository without any sibling application. Deploy to a separate Vercel project with this directory as the Root Directory and the Next.js preset.

## Phone sign-in

When `GET /api/v1/site` reports phone mode, build with the Firebase Web app's public
`NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`,
`NEXT_PUBLIC_FIREBASE_PROJECT_ID` and `NEXT_PUBLIC_FIREBASE_APP_ID` values from the
same Firebase project as the API. WhatsApp delivery and custom-token issuance are
handled by the API. Preview mode uses the existing passcode flow.

## Deployment

Production runs on Cloudflare Workers and deploys from `main` through GitHub Actions. See [docs/deployment](../../docs/deployment/README.md).
