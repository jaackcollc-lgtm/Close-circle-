# Changelog

## Unreleased: launch gaps closed
- Payout job collects any payout from the last 3 days that wasn't collected (server down at 08:00 UTC),
  and runs once at startup. No double charges: one payment per member per day, Stripe idempotency keys.
- Phone verification is on whenever Twilio is configured.
- Owner-only member lookup at `/admin` (`ADMIN_EMAILS`): profile, circles, payments.
- Bank (ACH) payments: members can link a bank instead of a card; payments show as processing
  until they clear, and a failed bank payment sends a "Payment due" notice.
- Docs: Atlas M10 with backups before real money; enable ACH in Stripe.
- Removed six unused Stripe helper functions.

## Unreleased: payday alignment
- `User.payday` (weekly, every 2 weeks, 1st & 15th, monthly + a recent payday), set in
  Settings → Edit Profile. The group schedule warns when you pay in 1–3 days before your next payday.

## Unreleased: goals and interest matching
- Savings goals: `Group.goalCategory` and optional `Group.goalAmount`; the group page shows how
  much of the goal a payout covers and the goal item's 12-month price trend (BLS CPI category
  series, e.g. used cars `CUUR0000SETA02`), with a buy-sooner / no-rush hint.
- Interest matching: `Group.interests`, `User.interests` (up to 5 tags); Discover ranks circles that
  share your interests first and takes `?q=`, `?category=` and `?maxMonthly=` filters.
- Paycheck view: contributions also shown as a per-month amount.
- Create-group "Total pot" showed members × amount; it now shows the real payout.

## Unreleased: public data features
- Holiday-aware payouts (Nager.Date): schedule flags weekend and bank-holiday payout dates;
  new admin setting "Shift payouts off holidays" (off by default, editable only before payouts
  start) moves them to the next free business day. New: `Group.country`,
  `Group.shiftPayoutsOffHolidays`, `payoutSchedule[].baseDate`, `POST /groups/payout-settings`.
- Home currency (ExchangeRate-API, switchable via `FX_PROVIDER`): `User.homeCurrency`,
  `GET /user/currencies`; group page shows a converted payout estimate with attribution.
- Inflation context (BLS CPI-U): each payout shows its approximate value in today's dollars.
- Group page now shows what each recipient actually receives (other members' contributions minus
  the 5% fee); it previously showed members × amount.
- Payout dates are formatted in UTC, so they no longer show a day early in U.S. time zones.
- New env vars (optional): `FX_PROVIDER`, `FX_API_KEY`, `BLS_API_KEY`.
