# CloseCircle — Rebuilt

A complete rebuild of the CloseCircle rotating savings app frontend. Clean architecture, every screen functional, built to production standards.

## What's included

Every page from the original, rebuilt from scratch:

| Page | Route | Status |
|------|-------|--------|
| Login | `/auth/login` | ✅ |
| Sign up | `/auth/signup` | ✅ |
| OTP verification | `/auth/otp` | ✅ 6-digit + paste |
| Forgot password | `/auth/forgot-password` | ✅ SMS code + new password |
| Stripe onboarding complete | `/onboarding/complete` | ✅ |
| Home / Dashboard | `/home` | ✅ |
| Groups list | `/groups` | ✅ |
| Group detail | `/groups/[id]` | ✅ payments + schedule + members |
| Discover groups | `/groups/discover` | ✅ |
| Create group | `/create-group` | ✅ full flow |
| Friends list | `/friends` | ✅ search + add + remove |
| Friend profile | `/friends/[id]` | ✅ |
| Group chat | `/chats` | ✅ real-time Socket.IO |
| Notifications | `/notifications` | ✅ all types + actions |
| Settings | `/settings` | ✅ profile + password + delete |
| Payment settings | `/settings/payment` | ✅ Stripe Elements |

## Stack

- **Next.js 14** (Pages Router)
- **Tailwind CSS** — no MUI dependency
- **Socket.IO** — real-time chat + notifications
- **Stripe.js** — payment methods + card payments
- **react-hot-toast** — notifications

## Setup

```bash
npm install
cp .env.example .env.local
# Fill in NEXT_PUBLIC_API_URL and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
npm run dev
```

## Architecture decisions

**Single API client** (`src/lib/api.js`) — every backend call goes through one place. No scattered fetch calls across pages.

**AuthContext** — handles token storage, user loading, OTP flow, and Stripe onboarding redirect chain cleanly.

**AppShell layout** — shared sidebar (desktop) and bottom nav (mobile) with active state highlighting. One component, all pages.

**No MUI dependency** — rebuilt with Tailwind + Lucide icons. Faster, lighter, and no hydration issues.

**Profile pictures** — utility handles base64 data URIs (new format) and legacy file paths automatically.

**Real-time** — Socket.IO joins group rooms on chat page load, listens for new messages and notification events.

## User flow

```
Signup → OTP email → verify → Stripe onboarding → /home
Login → /home
```


## Environment variables

| Variable | Purpose |
|----------|---------|
| NEXT_PUBLIC_API_URL | Backend base URL (e.g. https://closecircle.onrender.com) |
| NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY | Stripe publishable key - required for payment pages |

Set these in Vercel project settings (or `.env.local` for local dev). Without the Stripe key
the app still runs; payment pages show an error until it is set.

## Deploy (Vercel)

Import the repo, set **Root Directory** to `frontend`, and add the two environment
variables above. Then set the API's `FRONTEND_URL` to the Vercel URL.
