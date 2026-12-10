# CloseCircle

Rotating savings circles (susu / sol / tanda). `backend/` is Express + MongoDB + Stripe Connect
+ Socket.IO; `frontend/` is Next.js 14 (pages router, Tailwind). See README.md for the money flow.

## Commands
- Backend tests: `cd backend && npm test` (needs MongoDB at `TEST_MONGO_URI`, default `mongodb://127.0.0.1:27017`)
- Frontend: `cd frontend && npx next lint && npx next build`

## Rules
- Never change how, when, or how much money is charged or paid out without asking first.
  The charging path is `backend/utils/schedulePayments.js`, `controllers/paymentController.js`,
  `utils/markPaymentPaid.js` and `controllers/webhookController.js`.
- External data APIs (`backend/services/publicData/`) are display-only and must never throw into
  callers or be called from the charging path. If a source is down, the app behaves as before.
- Payout dates lock once `payoutStarted` is true. Nothing may recompute them after that.
- Every endpoint checks the caller's right to the resource (owner, member or admin). Never trust ids from the client for authorization.
- Secrets go in `.env`, documented in `.env.example`; never commit them.
- Add a test in `backend/tests/` for every bug fix or new endpoint.
- Goal categories exist twice: `backend/services/publicData/goals.js` and `GOALS` in
  `frontend/src/lib/format.js`. Change both together.
- Product focus: 9-to-5 people planning a near-term purchase, and people finding a circle that
  shares their interests. New features should serve one of those two.
