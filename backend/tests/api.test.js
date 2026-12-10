const mongoose = require("mongoose");
const request = require("supertest");

// Public data APIs are offline in these tests; they must never matter here.
global.fetch = jest.fn(async () => { throw new Error("offline"); });

// ─── Stripe mock ──────────────────────────────────────────────────────────────
const intents = new Map();
let intentSeq = 0;
const mockStripe = {
  paymentIntents: {
    create: jest.fn(async (params) => {
      const id = `pi_${++intentSeq}`;
      const pi = { id, client_secret: `${id}_secret`, status: "requires_payment_method", ...params };
      intents.set(id, pi);
      return pi;
    }),
    retrieve: jest.fn(async (id) => intents.get(id)),
    update: jest.fn(async (id, params) => Object.assign(intents.get(id), params)),
    confirm: jest.fn(async (id, params = {}) => {
      const pi = Object.assign(intents.get(id), params);
      pi.status = "succeeded";
      return pi;
    }),
  },
  setupIntents: { retrieve: jest.fn() },
  paymentMethods: { retrieve: jest.fn(async (id) => ({ id, type: id.startsWith("pm_bank") ? "us_bank_account" : "card" })) },
  accounts: { retrieve: jest.fn(async () => ({ capabilities: { transfers: "active" } })) },
  customers: { retrieve: jest.fn(), update: jest.fn() },
  webhooks: { constructEvent: jest.fn() },
};
jest.mock("../utils/sendSMS", () => jest.fn(async () => ({ sid: "SM_test" })));
jest.mock("../config/stripe", () => ({
  stripe: mockStripe,
  checkStripeCapabilities: jest.fn(async () => true),
  createConnectedAccount: jest.fn(),
  createAccountLink: jest.fn(),
  getAccountStatus: jest.fn(),
  setDefaultPaymentMethod: jest.fn(async () => true),
  createOrRetrieveCustomer: jest.fn(),
  createSetupIntent: jest.fn(),
  listPaymentMethods: jest.fn(async () => []),
}));

const { app } = require("../app");
const User = require("../models/User");
const Group = require("../models/Group");
const Payment = require("../models/Payment");
const Transaction = require("../models/Transaction");
const Notification = require("../models/Notification");
const SwapMonthsRequest = require("../models/SwapMonthsRequest");
const generateToken = require("../utils/tokenGenerator");
const { processPayoutsJob } = require("../utils/schedulePayments");

let seq = 0;
const makeUser = async (extra = {}) => {
  seq += 1;
  const user = await User.create({
    username: `user${seq}`,
    password: "password123",
    email: `user${seq}@example.com`,
    phone: `+1555000${String(seq).padStart(4, "0")}`,
    isVerified: true,
    ...extra,
  });
  return { user, token: generateToken(user), auth: { Authorization: `Bearer ${generateToken(user)}` } };
};

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d;
};

// Group with every member already in it (admin first)
const makeGroup = async (admin, others = [], extra = {}) => {
  const group = await Group.create({
    name: `group-${++seq}`,
    users: [admin.user._id, ...others.map((o) => o.user._id)],
    admin: admin.user._id,
    startDate: tomorrow(),
    monthlyExpense: 100,
    dueDate: 1,
    requiredMembers: others.length + 1,
    payoutIntervalDays: 30,
    ...extra,
  });
  await User.updateMany(
    { _id: { $in: group.users } },
    { $push: { groups: group._id } }
  );
  return group;
};

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.db.dropDatabase();
  await Promise.all(mongoose.modelNames().map((m) => mongoose.model(m).syncIndexes()));
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});

describe("auth", () => {
  test("verify-otp never issues a token for an already-verified account", async () => {
    const victim = await makeUser();
    const res = await request(app)
      .post("/auth/verify-otp")
      .send({ userId: victim.user._id.toString(), otp: "000000" });
    expect(res.status).toBe(400);
    expect(res.body.data?.token).toBeUndefined();
  });

  test("reset code is burned after 5 wrong guesses", async () => {
    const { user } = await makeUser();
    await User.updateOne(
      { _id: user._id },
      { otp: "123456", otpExpires: Date.now() + 600000, otpAttempts: 0 }
    );
    for (let i = 0; i < 5; i++) {
      const r = await request(app)
        .post("/auth/reset-password-code")
        .send({ email: user.email, code: "000000", newPassword: "newpassword1" });
      expect(r.status).toBe(400);
    }
    const res = await request(app)
      .post("/auth/reset-password-code")
      .send({ email: user.email, code: "123456", newPassword: "newpassword1" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Too many/);
  });

  test("reset with the right code works and missing identifier is a 400, not a crash", async () => {
    const { user } = await makeUser();
    await User.updateOne({ _id: user._id }, { otp: "654321", otpExpires: Date.now() + 600000 });
    const ok = await request(app)
      .post("/auth/reset-password-code")
      .send({ email: user.email, code: "654321", newPassword: "brandnewpass" });
    expect(ok.status).toBe(200);
    const login = await request(app).post("/auth/login").send({ email: user.email, password: "brandnewpass" });
    expect(login.status).toBe(200);

    const bad = await request(app).post("/auth/reset-password-code").send({ code: "1", newPassword: "whatever123" });
    expect(bad.status).toBe(400);
  });
});

describe("privacy", () => {
  test("friend details never expose phone, address, DOB or government ID", async () => {
    const victim = await makeUser({
      address: "1 Secret St",
      dateOfBirth: new Date("1990-01-01"),
      governmentId: "123-45-6789",
    });
    const stranger = await makeUser();
    const res = await request(app)
      .post("/friend/get-friend-details")
      .set(stranger.auth)
      .send({ friendId: victim.user._id.toString() });
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain("123-45-6789");
    expect(body).not.toContain("Secret St");
    expect(body).not.toContain(victim.user.phone);
    expect(body).not.toContain(victim.user.email);
    expect(res.body.data.dateOfBirth).toBeUndefined();
  });

  test("user search treats input literally and masks emails", async () => {
    const searcher = await makeUser();
    await makeUser();
    const all = await request(app).get("/friend/search").query({ query: ".*" }).set(searcher.auth);
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(0);

    const res = await request(app).get("/user/search").query({ query: "user" }).set(searcher.auth);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const u of res.body.data) expect(u.email).toMatch(/^\w\*\*\*@/);
  });

  test("non-members get only a public summary of a group", async () => {
    const admin = await makeUser();
    const member = await makeUser();
    const outsider = await makeUser();
    const group = await makeGroup(admin, [member]);
    const res = await request(app).get(`/groups/${group._id}`).set(outsider.auth);
    expect(res.status).toBe(200);
    expect(res.body.data.users).toEqual([]);
    expect(JSON.stringify(res.body)).not.toContain(member.user.email);

    const recv = await request(app).get(`/groups/${group._id}/recievers`).set(outsider.auth);
    expect(recv.status).toBe(403);
  });

  test("users can only mark their own notifications as read", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    const n = await Notification.create({ user: owner.user._id, type: "General", title: "t", message: "m" });
    const res = await request(app)
      .post("/notifications/mark-as-read")
      .set(other.auth)
      .send({ notificationId: n._id.toString() });
    expect(res.status).toBe(404);
    expect((await Notification.findById(n._id)).isRead).toBe(false);
  });
});

describe("groups", () => {
  test("only the admin can edit the description", async () => {
    const admin = await makeUser();
    const outsider = await makeUser();
    const group = await makeGroup(admin);
    const res = await request(app)
      .post("/groups/update-description")
      .set(outsider.auth)
      .send({ groupId: group._id.toString(), newDescription: "pwned" });
    expect(res.status).toBe(403);
  });

  test("self-service payout dates are gone", async () => {
    const { auth } = await makeUser();
    const res = await request(app).post("/groups/set-payout-date").set(auth).send({});
    expect(res.status).toBe(404);
  });

  test("create-group validates amounts and member counts", async () => {
    const { auth } = await makeUser();
    const base = {
      name: "Valid", monthlyExpense: 50, requiredMembers: 3,
      payoutIntervalDays: 30, startDate: tomorrow().toISOString(),
    };
    expect((await request(app).post("/groups/create").set(auth).send({ ...base, monthlyExpense: -5 })).status).toBe(400);
    expect((await request(app).post("/groups/create").set(auth).send({ ...base, requiredMembers: 1 })).status).toBe(400);
    expect((await request(app).post("/groups/create").set(auth).send({ ...base, startDate: "2000-01-01" })).status).toBe(400);
    expect((await request(app).post("/groups/create").set(auth).send(base)).status).toBe(201);
  });

  test("after start: no leaving, joining or deleting; start can't run twice", async () => {
    const admin = await makeUser();
    const member = await makeUser();
    const outsider = await makeUser();
    const group = await makeGroup(admin, [member], { requiredMembers: 2 });

    const start = await request(app).post("/groups/start-payouts").set(admin.auth).send({ groupId: group._id.toString() });
    expect(start.status).toBe(200);
    expect((await Group.findById(group._id)).payoutStarted).toBe(true);

    const again = await request(app).post("/groups/start-payouts").set(admin.auth).send({ groupId: group._id.toString() });
    expect(again.status).toBe(400);

    const leave = await request(app).post("/groups/leave").set(member.auth).send({ groupId: group._id.toString() });
    expect(leave.status).toBe(400);
    expect((await Group.findById(group._id)).users).toHaveLength(2);

    const join = await request(app).post("/groups/join").set(outsider.auth).send({ groupId: group._id.toString() });
    expect(join.status).toBe(400);

    const del = await request(app).post("/groups/delete").set(admin.auth).send({ groupId: group._id.toString() });
    expect(del.status).toBe(400);
  });

  test("starting late moves the rotation to today so nobody's date is in the past", async () => {
    const admin = await makeUser();
    const member = await makeUser();
    const group = await makeGroup(admin, [member]);
    await Group.collection.updateOne({ _id: group._id }, { $set: { startDate: new Date("2020-01-01") } });
    await request(app).post("/groups/start-payouts").set(admin.auth).send({ groupId: group._id.toString() });
    const g = await Group.findById(group._id);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (const s of g.payoutSchedule) expect(s.payoutDate.getTime()).toBeGreaterThanOrEqual(today.getTime());
  });

  test("a resolved swap can't be replayed to swap again", async () => {
    const admin = await makeUser();
    const a = await makeUser();
    const b = await makeUser();
    const group = await makeGroup(admin, [a, b]);
    const before = await Group.findById(group._id);
    const dateA = before.payoutSchedule.find((s) => s.user.equals(a.user._id)).payoutDate;

    const swap = await SwapMonthsRequest.create({ group: group._id, oldUser: a.user._id, newUser: b.user._id });
    const na = await Notification.create({ user: a.user._id, type: "Request", title: "Swap", message: "m", swapMonthsRequest: swap._id });
    const nb = await Notification.create({ user: b.user._id, type: "Request", title: "Swap", message: "m", swapMonthsRequest: swap._id });

    await request(app).post("/groups/handle-swap-request").set(a.auth).send({ notificationId: na._id.toString(), response: "accepted" });
    const done = await request(app).post("/groups/handle-swap-request").set(b.auth).send({ notificationId: nb._id.toString(), response: "accepted" });
    expect(done.body.message).toMatch(/swapped/);

    const replay = await request(app).post("/groups/handle-swap-request").set(a.auth).send({ notificationId: na._id.toString(), response: "accepted" });
    expect(replay.status).toBe(400);
    const after = await Group.findById(group._id);
    expect(after.payoutSchedule.find((s) => s.user.equals(b.user._id)).payoutDate.getTime()).toBe(dateA.getTime());
  });
});

describe("payments", () => {
  test("removed endpoints that let users move money arbitrarily", async () => {
    const { auth } = await makeUser();
    for (const path of ["/payments/charge-saved-payment-method", "/payments/withdraw-funds", "/payments/create-deposit-intent", "/payments/confirm-deposit", "/user/addFriends"]) {
      const res = await request(app).post(path).set(auth).send({});
      expect(res.status).toBe(404);
    }
  });

  test("can't attach someone else's setup intent", async () => {
    const { user, auth } = await makeUser({ stripeCustomerId: "cus_mine" });
    mockStripe.setupIntents.retrieve.mockResolvedValueOnce({ id: "seti_x", customer: "cus_theirs", status: "succeeded", payment_method: "pm_theirs" });
    const res = await request(app).post("/payments/confirm-saved-payment-method").set(auth).send({ setupIntentId: "seti_x" });
    expect(res.status).toBe(403);
    expect((await User.findById(user._id)).defaultPaymentMethodId).toBeUndefined();
  });

  test("pay with saved card marks the payment paid exactly once", async () => {
    const payer = await makeUser({ stripeCustomerId: "cus_1", defaultPaymentMethodId: "pm_1" });
    const admin = await makeUser();
    const group = await makeGroup(admin, [payer]);
    const pi = await mockStripe.paymentIntents.create({ amount: 10000 });
    const payment = await Payment.create({
      user: payer.user._id, group: group._id, month: new Date(), amount: 100, paymentIntentId: pi.id,
    });

    const other = await makeUser();
    const forbidden = await request(app).post("/payments/pay").set(other.auth).send({ paymentId: payment._id.toString() });
    expect(forbidden.status).toBe(403);

    const res = await request(app).post("/payments/pay").set(payer.auth).send({ paymentId: payment._id.toString() });
    expect(res.status).toBe(200);
    expect(intents.get(pi.id).customer).toBe("cus_1");
    expect((await Payment.findById(payment._id)).paid).toBe(true);

    await request(app).post("/payments/confirm-group-payment").set(payer.auth).send({ paymentId: payment._id.toString() });
    expect(await Transaction.countDocuments({ stripeIntentId: pi.id })).toBe(1);
  });

  test("payout cron only charges started, full groups, and is idempotent", async () => {
    const recipient = await makeUser({ stripeAccountId: "acct_r" });
    const payer = await makeUser({ stripeCustomerId: "cus_p", defaultPaymentMethodId: "pm_p" });
    const noCard = await makeUser();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const notStarted = await makeGroup(recipient, [payer, noCard], { startDate: today });
    const started = await makeGroup(recipient, [payer, noCard], { startDate: today });
    await Group.updateOne({ _id: started._id }, { payoutStarted: true });

    await processPayoutsJob();
    await processPayoutsJob();

    expect(await Payment.countDocuments({ group: notStarted._id })).toBe(0);
    const payments = await Payment.find({ group: started._id });
    expect(payments).toHaveLength(2);
    const byUser = Object.fromEntries(payments.map((p) => [p.user.toString(), p]));
    expect(byUser[payer.user._id.toString()].paid).toBe(true);
    expect(byUser[noCard.user._id.toString()].paid).toBe(false);
    expect(await Notification.countDocuments({ user: noCard.user._id, title: "Payment due" })).toBe(1);
  });
});

describe("launch gaps", () => {
  const dayOffset = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
  const startedGroup = async (recipient, payer, payoutDate) => {
    const g = await makeGroup(recipient, [payer]);
    await Group.collection.updateOne({ _id: g._id }, { $set: {
      payoutStarted: true, "payoutSchedule.0.payoutDate": payoutDate, "payoutSchedule.0.baseDate": payoutDate,
      "payoutSchedule.1.payoutDate": dayOffset(40), "payoutSchedule.1.baseDate": dayOffset(40) } });
    return g;
  };

  test("a payout missed in the last 3 days is collected once; older ones are left alone", async () => {
    const recipient = await makeUser({ stripeAccountId: "acct_catchup" });
    const payer = await makeUser();
    const missed = await startedGroup(recipient, payer, dayOffset(-2));
    const tooOld = await startedGroup(recipient, payer, dayOffset(-5));

    await processPayoutsJob();
    await processPayoutsJob();

    const payments = await Payment.find({ group: missed._id });
    expect(payments).toHaveLength(1);
    expect(payments[0].month.getTime()).toBe(dayOffset(-2).getTime());
    expect(await Payment.countDocuments({ group: tooOld._id })).toBe(0);
  });

  test("a bank (ACH) payment stays processing without a payment-due nag; a later failure notifies", async () => {
    const recipient = await makeUser({ stripeAccountId: "acct_ach" });
    const payer = await makeUser({ stripeCustomerId: "cus_ach", defaultPaymentMethodId: "pm_bank_1" });
    const g = await startedGroup(recipient, payer, dayOffset(0));
    mockStripe.paymentIntents.confirm.mockImplementationOnce(async (id, params = {}) =>
      Object.assign(intents.get(id), params, { status: "processing" }));

    await processPayoutsJob();
    const payment = await Payment.findOne({ group: g._id });
    expect(payment.paid).toBe(false);
    expect(payment.processing).toBe(true);
    expect(await Notification.countDocuments({ user: payer.user._id, title: "Payment due" })).toBe(0);

    mockStripe.webhooks.constructEvent.mockReturnValueOnce({
      type: "payment_intent.payment_failed", data: { object: { id: payment.paymentIntentId } },
    });
    const hook = await request(app).post("/payments/webhook").set("stripe-signature", "t=1").set("Content-Type", "application/json").send("{}");
    expect(hook.status).toBe(200);
    expect(await Notification.countDocuments({ user: payer.user._id, title: "Payment due" })).toBe(1);
    expect((await Payment.findById(payment._id)).processing).toBe(false);
  });

  test("pay-now with a saved bank account reports processing instead of failing", async () => {
    const payer = await makeUser({ stripeCustomerId: "cus_b2", defaultPaymentMethodId: "pm_bank_2" });
    const admin = await makeUser();
    const g = await makeGroup(admin, [payer]);
    const pi = await mockStripe.paymentIntents.create({ amount: 10000 });
    const payment = await Payment.create({ user: payer.user._id, group: g._id, month: new Date(), amount: 100, paymentIntentId: pi.id });
    mockStripe.paymentIntents.confirm.mockImplementationOnce(async (id, params = {}) =>
      Object.assign(intents.get(id), params, { status: "processing" }));

    const res = await request(app).post("/payments/pay").set(payer.auth).send({ paymentId: payment._id.toString() });
    expect(res.status).toBe(200);
    expect(res.body.data.processing).toBe(true);
    expect(mockStripe.paymentIntents.confirm).toHaveBeenLastCalledWith(pi.id, { off_session: true });
    expect((await Payment.findById(payment._id)).paid).toBe(false);
    const due = await request(app).get("/payments/payments-due").set(payer.auth);
    expect(due.body.data.paymentsDue.map((p) => p._id)).not.toContain(payment._id.toString());
  });

  test("phone verification turns on when Twilio is configured", async () => {
    process.env.TWILIO_ACCOUNT_SID = "AC_test";
    try {
      const res = await request(app).post("/auth/signup").send({
        username: "Vera", email: `vera${Date.now()}@ex.com`, phone: "+15550009999", password: "password123",
      });
      expect(res.status).toBe(201);
      expect(res.body.data.requiresVerification).toBe(true);
      expect(res.body.data.token).toBeUndefined();
    } finally {
      delete process.env.TWILIO_ACCOUNT_SID;
    }
  });

  test("admin lookup is owner-only and shows a member's circles and payments", async () => {
    const owner = await makeUser();
    const member = await makeUser();
    const g = await makeGroup(owner, [member]);
    await Payment.create({ user: member.user._id, group: g._id, month: new Date(), amount: 100, paid: false });
    process.env.ADMIN_EMAILS = `someone@else.com, ${owner.user.email.toUpperCase()}`;
    try {
      const denied = await request(app).get("/admin/lookup").query({ q: owner.user.email }).set(member.auth);
      expect(denied.status).toBe(403);

      const res = await request(app).get("/admin/lookup").query({ q: member.user.phone }).set(owner.auth);
      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe(member.user.email);
      expect(res.body.data.groups[0].name).toBe(g.name);
      expect(res.body.data.payments).toHaveLength(1);
      expect(JSON.stringify(res.body)).not.toContain("password");
    } finally {
      delete process.env.ADMIN_EMAILS;
    }
  });
});
