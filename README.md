# CloseCircle

Rotating savings groups (susu / tanda / ROSCA). Members contribute a fixed amount each
interval and one member receives the pot each time, until everyone has had a turn.

| Folder | What | Deploy to |
|---|---|---|
| `backend/` | Express + MongoDB API, Stripe Connect, Socket.IO chat, daily payout cron | Render (`render.yaml` at repo root) |
| `frontend/` | Next.js 14 web app (Tailwind) | Vercel (root directory `frontend`) |

## How money moves

1. A member saves a card (Stripe SetupIntent) and connects a bank account (Stripe Connect Express).
2. The admin starts payouts once the group is full. Membership and the payout order are then locked.
3. Every day at 08:00 UTC the API finds groups with a payout today. For each other member it creates
   a PaymentIntent that pays the recipient's connected account directly (`transfer_data`), minus a
   5% platform fee (`application_fee_amount`). Saved cards are charged automatically; anyone whose
   charge fails or needs 3-D Secure gets a "Payment due" notification and pays from the app.
4. Stripe's `payment_intent.succeeded` webhook (plus the in-app confirm) marks the payment paid.

The platform never holds member funds: charges settle straight into the recipient's Stripe account.

## Who it's for

- **The 9-to-5 planner** saving for a near-term purchase (a car, a move, tuition, a trip): they need
  to know a circle fits their monthly budget and that the payout covers the thing they're buying.
- **People looking for their circle**: others with the same interest, job or goal.

## Public data features

Free public datasets make circles easier to plan. They are display-only and fail-safe:
if a source is down, the feature disappears and everything else works as before.
The payout job never calls an external data API.

| Feature | Source | Where |
|---|---|---|
| Holiday-aware payouts: flags payout dates on weekends or bank holidays; the admin can opt in to moving them to the next business day (locked once payouts start) | [Nager.Date](https://date.nager.at) | Group → Schedule, Group settings |
| Payout in your home currency (estimate, with attribution) | [ExchangeRate-API](https://www.exchangerate-api.com) (swap with `FX_PROVIDER`) | Group header; pick currency in Settings → Edit Profile |
| "Worth about $X in today's dollars" per payout | [BLS CPI-U](https://www.bls.gov/cpi/) | Group → Schedule |
| Savings goal: what the circle is for, how much of the goal price a payout covers, and the item's 12-month price trend | BLS CPI category series (`services/publicData/goals.js`) | Create group, Group page |
| Interest matching: circles and people carry interest tags; Discover ranks matches first and filters by goal and monthly budget | (in-app data) | Discover, Settings → Edit Profile |
| Paycheck view: every contribution also shown per month | (math) | Create group, Discover, Group page |

Code lives in `backend/services/publicData/` (one file per source, Mongo-cached:
holidays 30 days, FX 24 hours, CPI 7 days; a failed source isn't retried for 10 minutes).
To add a source, copy `holidays.js`: a fetcher, a validator and a TTL passed to `getOrFetch`.

## Run locally

```bash
# API: needs a MongoDB (Atlas free tier or local) and Stripe test keys
cd backend && cp .env.example .env   # fill it in
npm install && npm run dev           # http://localhost:3000 by default; set PORT=4000 to run beside the web app
npm test                             # needs MongoDB at TEST_MONGO_URI (default mongodb://127.0.0.1:27017)

# Web app
cd frontend && cp .env.example .env.local
npm install && npm run dev           # http://localhost:3000
```

## Launch checklist

Step-by-step version: [DEPLOY.md](DEPLOY.md).

**Accounts / services**
- [ ] MongoDB Atlas cluster → `MONGO_URI` (enable backups; restrict network access to Render's IPs)
- [ ] Stripe: activate the account, enable **Connect** (Express) with the platform profile completed,
      and add a webhook to `https://<api>/payments/webhook` for `payment_intent.succeeded` and
      `payment_intent.payment_failed` → `STRIPE_WEBHOOK_SECRET`
- [ ] Twilio (password-reset codes; phone verification turns on automatically once it's configured)
- [ ] Render web service from `render.yaml` (paid instance so the cron job never sleeps)
- [ ] Vercel project: root `frontend`, env `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
- [ ] Set the API's `FRONTEND_URL` to the Vercel / custom domain (used for CORS and Stripe redirects)

**Before real money**
- [ ] Run a full rotation in Stripe **test mode** with 3 test users (cards `4242…`, 3-D Secure `4000 0027 6000 3184`)
- [ ] Atlas on M10 or larger with backups on
- [ ] Terms of service + privacy policy, and a plan for members who stop paying (see below)
- [ ] Talk to a lawyer about money-transmission / lending rules in your launch states. Because Stripe
      Connect moves the funds the platform doesn't hold them, but group savings products still draw scrutiny.

## Known gaps (product decisions, not bugs)

- **Defaults:** if a member doesn't pay, the recipient simply receives less. There's no reminder
  escalation, late fee, or collateral. This is the biggest business risk for a ROSCA app.
- **Swap requests** can be created through the API (`/groups/swap-months`) but the web app has no button for them yet.
- **Profile pictures** are stored as base64 in MongoDB. That works at small scale; move them to S3 or Cloudinary later.
- **Payout timing** uses the server's clock (UTC on Render).
