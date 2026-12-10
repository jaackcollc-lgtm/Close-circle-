# Putting CloseCircle live

About 2 hours, mostly waiting on account sign-ups. Do the steps in order: each one gives you
a value the next one needs. Keep a private note of every key; never paste them into chat or commit them.

## 1. Database: MongoDB Atlas (free to start)

1. Sign up at mongodb.com/atlas → **Create** a cluster. Use **M10 or larger** before real money
   moves: it has daily backups (**Backup** → on). The free M0 has none and is only for rehearsal.
2. **Database Access** → add a user with a strong password.
3. **Network Access** → **Allow access from anywhere** (`0.0.0.0/0`) for now; Render's IPs change.
4. **Connect → Drivers** → copy the connection string, put your password in it and add the
   database name: `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/closecircle?retryWrites=true&w=majority`
   → this is **MONGO_URI**.

## 2. Payments: Stripe (start in test mode)

1. Sign up at stripe.com. Stay in **Test mode** (toggle top right) until step 7.
2. **Connect** → **Get started** → choose **Platform**, Express accounts, and complete the platform profile.
3. **Settings → Payment methods** → turn on **ACH Direct Debit** (bank payments, lower fees) and
   allow **Financial Connections** when Stripe asks; members link banks through it.
4. **Developers → API keys** → copy the **Secret key** (`sk_test_…`) → **STRIPE_SECRET_KEY**,
   and the **Publishable key** (`pk_test_…`) → **NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY**.
5. The webhook comes after the API has a URL (step 4).

## 3. Text messages: Twilio (needed for password reset)

1. Sign up at twilio.com, buy a phone number that can send SMS.
2. Copy **Account SID**, **Auth Token** and the number → **TWILIO_ACCOUNT_SID**, **TWILIO_AUTH_TOKEN**, **TWILIO_PHONE_NUMBER**.

## 4. The API: Render

1. Sign up at render.com with GitHub and give it access to this repository.
2. **New → Blueprint** → pick this repo and branch. Render reads `render.yaml` and creates `closecircle-api`.
3. Fill in the values it asks for:
   - **MONGO_URI**, **STRIPE_SECRET_KEY**, the three **TWILIO_** values (steps 1–3)
   - **ENCRYPTION_IV**: 32 hex characters. Make one: `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`
   - **FRONTEND_URL**: leave as `http://localhost:3000` for now; you set it in step 6
   - **ADMIN_EMAILS**: your own login email (comma-separate several). Those accounts can open
     `/admin` on the website to look up any member.
   - **BLS_API_KEY** (optional): free at data.bls.gov/registrationEngine
   - JWT_SECRET and ENCRYPTION_KEY are generated for you.
4. Deploy. When it's live, open `https://closecircle-api.onrender.com/` (your URL may differ):
   it should show `{"status":"ok","service":"CloseCircle API"}`.
5. Back in Stripe: **Developers → Webhooks → Add endpoint**:
   URL `https://<your-api>.onrender.com/payments/webhook`, events `payment_intent.succeeded` and
   `payment_intent.payment_failed`. Copy the **Signing secret** (`whsec_…`) → set **STRIPE_WEBHOOK_SECRET**
   in Render → **Save** (Render redeploys).

## 5. The web app: Vercel

1. Sign up at vercel.com with GitHub → **Add New → Project** → this repo.
2. **Root Directory**: `frontend`. Framework: Next.js (detected).
3. Environment variables:
   - **NEXT_PUBLIC_API_URL** = your Render URL, no trailing slash
   - **NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY** = `pk_test_…`
4. Deploy. You get a URL like `https://closecircle-xxxx.vercel.app`.

## 6. Connect the two

In Render, set **FRONTEND_URL** to the Vercel URL (no trailing slash) and save. This allows the web
app to call the API and sends Stripe onboarding back to the right page.
Using your own domain? Add it in Vercel → Domains, then use it as FRONTEND_URL.

## 7. Rehearse, then go live

1. With three test accounts, run a whole circle: create a group (2–3 members, start today), join,
   connect Stripe (test mode accepts fake details), save card `4242 4242 4242 4242`, start payouts.
   The payout job runs daily at 08:00 UTC; check **Payments** on the group page the next morning.
2. Also try the 3-D Secure card `4000 0027 6000 3184` and the password reset.
3. When it all works: activate your Stripe account, switch the dashboard to **Live mode**, repeat
   steps 2.4 and 4.5 with the live keys and a live webhook, and update both values in Render and Vercel.
4. Phone verification is automatic: it is on whenever the TWILIO_ values are set in Render. A Twilio
   trial account can only text numbers you've verified in Twilio, so upgrade it before inviting members.

Before real money: terms of service, a privacy policy, and a lawyer's read on money-transmission rules
in your launch states (see README "Before real money").
