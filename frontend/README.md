This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Marketplace API configuration

- Local development defaults to `http://localhost:8000/api/v1` when `NEXT_PUBLIC_API_URL` is not set.
- Production defaults to the same-origin path `/api/v1`. Configure `MARKETPLACE_API_PROXY_ORIGIN` to the backend origin (for example, the Render service origin) to enable Next.js rewrites for both `/api/v1/*` and `/sanctum/*`.
- Set `NEXT_PUBLIC_API_URL` to an absolute API base URL such as `https://backend.example.com/api/v1` only when calling public endpoints directly. Direct calls across separate Vercel and Render domains are not compatible with our current cookie-based Sanctum SPA authentication; the same-origin proxy is required for the complete authenticated marketplace workflow.

For Server Components, the client uses an absolute backend URL from the server-only `MARKETPLACE_API_PROXY_ORIGIN`; this avoids passing relative paths to Node fetch. Browser requests continue to use the same-origin rewrite.

### Vercel Preview and Sanctum

- Set `NEXT_PUBLIC_API_URL=/api/v1` and `MARKETPLACE_API_PROXY_ORIGIN=https://craigslist-upgrade-api.onrender.com` in the Vercel Preview environment. Use the bare backend origin with no path, query, or fragment. Set values through the deployment dashboard.
- Keep the approved frontend hostname in the deployment record. Add that exact hostname, without a scheme or path, to the comma-separated `SANCTUM_STATEFUL_DOMAINS` setting on Render. Recheck the entry when the approved host changes. Keep rotating URLs and environment files out of source control.
- On the approved frontend host, verify that the same-origin `/sanctum/csrf-cookie` request sets a readable `XSRF-TOKEN` and a session cookie usable on that host. Sign in, reload, perform an authenticated seller action, and sign out. Verify the seller page requires sign-in afterward.

### BiliBuddy integration

[Backend PR #13](https://github.com/dvlDweller/craigslist-upgrade/pull/13) provides `POST /api/v1/assistant/chat`. Merge it before [frontend PR #12](https://github.com/dvlDweller/craigslist-upgrade/pull/12) and verify that the intended Render deployment serves the route.

On the intended Vercel deployment, open Browse Listings and ask BiliBuddy for a known active listing's category, municipality, and a budget that includes it. Confirm that the same-origin chat request returns HTTP 200, the reply and results match the request, and a result opens the correct listing. In a new chat, omit a detail, then supply it when prompted and verify that the earlier criteria still apply. Record the frontend and Render deployment revisions with the result.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
