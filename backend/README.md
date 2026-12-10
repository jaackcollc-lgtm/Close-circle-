# CloseCircle Backend

A Node.js/Express API for a rotating savings group app (susu/tanda). Groups of friends pool money monthly, and each cycle one member receives the full pot.

## Stack

- **Runtime**: Node.js + Express
- **Database**: MongoDB (Mongoose)
- **Auth**: JWT (30-day expiry), bcrypt password hashing
- **Payments**: Stripe Connect (Express accounts, 5% platform fee)
- **Real-time**: Socket.IO (JWT-authenticated connections)
- **SMS**: Twilio (OTP / password reset codes — only when verification is enabled)
- **Scheduled jobs**: node-cron

> Phone verification (SMS code) is on whenever `TWILIO_ACCOUNT_SID` is set, and off
> (accounts auto-verified) when it isn't, e.g. on a dev machine.

## Getting Started

```bash
npm install
cp .env.example .env   # fill in every value (the server refuses to start without the required ones)
npm run dev            # development (nodemon)
npm start              # production
npm test               # Jest + supertest; needs MongoDB at TEST_MONGO_URI (default mongodb://127.0.0.1:27017)
```

`app.js` builds the Express app; `index.js` connects to MongoDB, attaches Socket.IO and starts the cron job.

## API Endpoints

All routes except `/auth/*` and the Stripe webhook require `Authorization: Bearer <jwt>`.
`/auth/*` is limited to 30 requests per 15 minutes per IP; everything else to 300 per minute.

| Method | Route | Description |
|--------|-------|-------------|
| POST | /auth/signup | Create account (returns a token while verification is disabled) |
| POST | /auth/verify-otp | Verify phone with the SMS code |
| POST | /auth/resend-otp | Resend verification code |
| POST | /auth/login | Log in with email or phone |
| POST | /auth/forgot-password | Text a 6-digit reset code |
| POST | /auth/reset-password-code | Reset password with that code (5 attempts per code) |
| DELETE | /auth/delete-account | Delete own account (not while in active groups) |
| GET | /user/getDetails | Current user's profile |
| PUT | /user/setDetails | Update profile / picture |
| PUT | /user/updatePassword | Change password |
| GET | /user/search | Search users (username, or exact email) |
| GET | /user/friends | List friends |
| POST | /user/remove-friend | Remove a friend |
| POST | /user/create-onboarding-link | Start Stripe Connect onboarding |
| POST | /user/complete-onboarding | Sync profile after onboarding |
| POST | /user/invite | Get a sign-up invite link |
| POST | /friend/send-request | Send a friend request |
| POST | /friend/respond-request | Accept / deny a friend request |
| GET | /friend/search | Search users |
| POST | /friend/get-friend-details | Public profile + shared groups |
| POST | /groups/create | Create a group |
| GET | /groups/my-groups | Groups I'm in |
| GET | /groups/available | Groups open to join |
| GET | /groups/:groupId | Details (public summary for non-members) |
| GET | /groups/:groupId/invite-code | Invite code (members only) |
| POST | /groups/join, /groups/join-by-code | Request to join |
| POST | /groups/invite-user | Admin invites a user |
| POST | /groups/respond-join-request | Accept / deny a request or invitation |
| POST | /groups/start-payouts | Admin locks the group and starts the rotation |
| POST | /groups/swap-months, /groups/handle-swap-request | Swap two upcoming payout dates (both members must agree) |
| POST | /groups/update-description | Admin only |
| POST | /groups/leave, /groups/delete | Only before payouts start |
| GET | /payments/payments-due | My unpaid contributions |
| POST | /payments/pay | Pay a contribution with my saved card |
| POST | /payments/confirm-group-payment | Record a payment after 3-D Secure |
| POST | /payments/save-payment-method | SetupIntent for saving a card |
| POST | /payments/confirm-saved-payment-method | Make the saved card my default |
| GET | /payments/saved-payment-methods | My saved cards |
| GET | /payments/timeline | A group's payments (members only) |
| POST | /payments/webhook | Stripe webhook (signature-verified, raw body) |
| GET | /chats/group/:groupId | Last 200 group messages (members only) |
| POST | /chats/group/:groupId/sendMessage | Send a group message |
| GET | /notifications | My notifications |
| POST | /notifications/mark-as-read | Mark one as read |
| GET | /transactions/history | My payment history |

## Cron Jobs

| Schedule | Job |
|----------|-----|
| Daily 08:00 UTC, and once at startup | For started, full groups with a payout today or in the last 3 days that wasn't collected: create each member's contribution, auto-charge saved cards or bank accounts, notify the rest |

## Key Architecture Notes

- **5% platform fee** is taken automatically via Stripe's `application_fee_amount`
- **Payouts** go directly to recipients' Stripe Connect Express accounts
- **Profile pictures** are stored as base64 in MongoDB (swap for S3/Cloudinary in production)
- **Group names** must be unique globally
- **Phone verification** is required before login whenever Twilio is configured
- **Bank (ACH) payments** clear in about 4 business days; they are marked `processing` until Stripe's webhook says they succeeded or failed
- **Admin lookup**: `GET /admin/lookup?q=<email or phone>`, only for emails in `ADMIN_EMAILS` (web page: `/admin`)
