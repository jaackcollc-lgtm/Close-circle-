const mongoose = require("mongoose");
const request = require("supertest");

jest.mock("../config/stripe", () => {
  const intents = new Map();
  let n = 0;
  return {
    stripe: {
      paymentIntents: {
        create: jest.fn(async (p) => { const id = `pi_pd_${++n}`; const pi = { id, client_secret: `${id}_s`, status: "requires_payment_method", ...p }; intents.set(id, pi); return pi; }),
        confirm: jest.fn(async (id) => ({ ...intents.get(id), status: "succeeded" })),
        retrieve: jest.fn(async (id) => intents.get(id)),
      },
    },
    checkStripeCapabilities: jest.fn(async () => true),
  };
});

const { app } = require("../app");
const User = require("../models/User");
const Group = require("../models/Group");
const Payment = require("../models/Payment");
const DataCache = require("../models/DataCache");
const generateToken = require("../utils/tokenGenerator");
const { _resetFailures } = require("../services/publicData/cache");
const { getHolidays, getRates, convert, getAnnualInflation, realValue } = require("../services/publicData");
const { nextBusinessDay, shiftSchedule, dayKey } = require("../utils/businessDays");
const { processPayoutsJob } = require("../utils/schedulePayments");

// ─── fake HTTP ────────────────────────────────────────────────────────────────
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const US_HOLIDAYS_2026 = [
  { date: "2026-01-01", name: "New Year's Day", global: true, types: ["Public"] },
  { date: "2026-05-25", name: "Memorial Day", global: true, types: ["Public"] },
  { date: "2026-12-25", name: "Christmas Day", global: true, types: ["Public"] },
  { date: "2026-03-17", name: "Regional Day", global: false, types: ["Public"] },
];
let routes;
global.fetch = jest.fn(async (url) => {
  for (const [match, handler] of routes) if (String(url).includes(match)) return handler(url);
  throw new Error(`no route for ${url}`);
});
const holidaysUp = () => routes.set("date.nager.at", (url) => json(url.includes("/2026/") ? US_HOLIDAYS_2026 : []));
const blsBody = {
  status: "REQUEST_SUCCEEDED",
  Results: { series: [{ data: [
    { year: "2026", period: "M08", periodName: "August", value: "330.0" },
    { year: "2026", period: "M13", periodName: "Annual", value: "999" },
    { year: "2025", period: "M08", periodName: "August", value: "320.0" },
  ] }] },
};

const utc = (s) => new Date(`${s}T00:00:00.000Z`);

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI.replace(/\/[^/]*$/, "/closecircle_test_pd"));
  await mongoose.connection.db.dropDatabase();
  await Promise.all(mongoose.modelNames().map((m) => mongoose.model(m).syncIndexes()));
});
afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});
beforeEach(async () => {
  routes = new Map();
  global.fetch.mockClear();
  _resetFailures();
  await DataCache.deleteMany({});
});

describe("business days", () => {
  const holidays = new Map(US_HOLIDAYS_2026.filter((h) => h.global).map((h) => [h.date, h.name]));

  test("Christmas on a Friday moves to Monday", () => {
    expect(dayKey(nextBusinessDay(utc("2026-12-25"), holidays))).toBe("2026-12-28");
  });

  test("a Saturday before a Monday holiday skips the whole long weekend", () => {
    expect(dayKey(nextBusinessDay(utc("2026-05-23"), holidays))).toBe("2026-05-26");
  });

  test("shifted payouts never land on the same day and keep their order", () => {
    // Dec 25 (holiday) would move to Dec 28, which is already the next payout
    const out = shiftSchedule([utc("2026-12-25"), utc("2026-12-28"), utc("2026-12-31")], holidays).map(dayKey);
    expect(out).toEqual(["2026-12-28", "2026-12-29", "2026-12-31"]);
    expect(new Set(out).size).toBe(3);
  });

  test("without holiday data, weekends are still avoided", () => {
    expect(dayKey(nextBusinessDay(utc("2026-12-26"), null))).toBe("2026-12-28");
  });
});

describe("data layer", () => {
  test("holidays: parses, drops regional days, and caches", async () => {
    holidaysUp();
    const list = await getHolidays("US", 2026);
    expect(list.map((h) => h.date)).toEqual(["2026-01-01", "2026-05-25", "2026-12-25"]);
    await getHolidays("US", 2026);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test("timeout: retries once, then returns null without throwing", async () => {
    routes.set("date.nager.at", () => { const e = new Error("The operation was aborted due to timeout"); e.name = "TimeoutError"; throw e; });
    await expect(getHolidays("US", 2026)).resolves.toBeNull();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test("bad data is rejected, and stale cache is served when the source fails", async () => {
    routes.set("date.nager.at", () => json({ not: "a list" }));
    await expect(getHolidays("US", 2027)).resolves.toBeNull();

    holidaysUp();
    await getHolidays("US", 2026);
    await DataCache.updateOne({ key: "holidays:US:2026" }, { fetchedAt: new Date(0) }); // expire it
    routes.set("date.nager.at", () => json({}, 503));
    const stale = await getHolidays("US", 2026);
    expect(stale).toHaveLength(3);
  });

  test("a failed source isn't retried for a while", async () => {
    routes.set("open.er-api.com", () => json({}, 500));
    await getRates("USD");
    await getRates("USD");
    expect(global.fetch).toHaveBeenCalledTimes(2); // first call + its one retry only
  });

  test("fx: default provider converts with attribution; FX_PROVIDER switches source", async () => {
    routes.set("open.er-api.com", () => json({ result: "success", rates: { USD: 1, GHS: 12.5 }, time_last_update_utc: "Mon, 05 Oct 2026" }));
    const c = await convert(1000, "USD", "GHS");
    expect(c).toMatchObject({ amount: 12500, currency: "GHS", rate: 12.5 });
    expect(c.attribution.url).toContain("exchangerate-api.com");

    process.env.FX_PROVIDER = "frankfurter";
    routes.set("frankfurter.app", () => json({ base: "USD", date: "2026-10-05", rates: { EUR: 0.9 } }));
    const e = await convert(100, "USD", "EUR");
    expect(e.amount).toBe(90);
    expect(e.attribution.url).toContain("frankfurter");
    expect(await convert(100, "USD", "GHS")).toBeNull(); // not covered by this source
    delete process.env.FX_PROVIDER;
  });

  test("inflation: trailing 12-month CPI from BLS, ignoring annual averages", async () => {
    routes.set("api.bls.gov", () => json(blsBody));
    const inf = await getAnnualInflation();
    expect(inf.annualRate).toBeCloseTo(0.0313, 4);
    expect(inf.period).toBe("August 2026");
    expect(realValue(1000, 0.03, 12)).toBeCloseTo(970.87, 2);
  });
});

describe("holiday-aware payouts", () => {
  let admin, member, seq = 0;
  const mkUser = (extra = {}) => User.create({
    username: `pd${++seq}`, password: "password123", email: `pd${seq}@ex.com`, phone: `+1777000${String(seq).padStart(4, "0")}`, isVerified: true, ...extra,
  });
  const auth = (u) => ({ Authorization: `Bearer ${generateToken(u)}` });

  beforeAll(async () => {
    admin = await mkUser();
    member = await mkUser({ homeCurrency: "GHS" });
  });

  const christmasGroup = () => Group.create({
    name: `xmas-${++seq}`, users: [admin._id, member._id], admin: admin._id,
    startDate: utc("2026-12-18"), monthlyExpense: 600, dueDate: 1, requiredMembers: 2, payoutIntervalDays: 7,
  });

  test("dates only move when the admin turns the setting on, and move back when off", async () => {
    holidaysUp();
    const group = await christmasGroup();
    expect(group.payoutSchedule.map((s) => dayKey(s.payoutDate))).toEqual(["2026-12-18", "2026-12-25"]);

    const on = await request(app).post("/groups/payout-settings").set(auth(admin))
      .send({ groupId: group._id.toString(), shiftPayoutsOffHolidays: true });
    expect(on.status).toBe(200);
    let g = await Group.findById(group._id);
    expect(g.payoutSchedule.map((s) => dayKey(s.payoutDate))).toEqual(["2026-12-18", "2026-12-28"]);
    expect(dayKey(g.payoutSchedule[1].baseDate)).toBe("2026-12-25");

    await request(app).post("/groups/payout-settings").set(auth(admin))
      .send({ groupId: group._id.toString(), shiftPayoutsOffHolidays: false });
    g = await Group.findById(group._id);
    expect(g.payoutSchedule.map((s) => dayKey(s.payoutDate))).toEqual(["2026-12-18", "2026-12-25"]);
  });

  test("only the admin, only before payouts start", async () => {
    const group = await christmasGroup();
    const notAdmin = await request(app).post("/groups/payout-settings").set(auth(member))
      .send({ groupId: group._id.toString(), shiftPayoutsOffHolidays: true });
    expect(notAdmin.status).toBe(403);
    await Group.updateOne({ _id: group._id }, { payoutStarted: true });
    const locked = await request(app).post("/groups/payout-settings").set(auth(admin))
      .send({ groupId: group._id.toString(), shiftPayoutsOffHolidays: true });
    expect(locked.status).toBe(400);
  });

  test("group page flags the holiday, converts the payout and adds inflation context", async () => {
    holidaysUp();
    routes.set("open.er-api.com", () => json({ result: "success", rates: { USD: 1, GHS: 12.5 } }));
    routes.set("api.bls.gov", () => json(blsBody));
    const group = await christmasGroup();
    const res = await request(app).get(`/groups/${group._id}`).set(auth(member));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.payoutAmount).toBe(570); // 600 from the other member, minus 5%
    const xmas = d.payoutSchedule.find((s) => dayKey(s.baseDate) === "2026-12-25");
    expect(xmas.dayInfo.holiday).toBe("Christmas Day");
    expect(dayKey(xmas.suggestedDate)).toBe("2026-12-28");
    expect(d.homeCurrencyEstimate).toMatchObject({ currency: "GHS", amount: 7125 });
    expect(d.inflation.source.text).toMatch(/Bureau of Labor Statistics/);
  });

  test("with every data source down the group page still works", async () => {
    routes.clear(); // every fetch throws
    const group = await christmasGroup();
    const res = await request(app).get(`/groups/${group._id}`).set(auth(member));
    expect(res.status).toBe(200);
    expect(res.body.data.payoutSchedule).toHaveLength(2);
    expect(res.body.data.homeCurrencyEstimate).toBeNull();
    expect(res.body.data.inflation).toBeNull();
    expect(res.body.data.holidayDataAvailable).toBe(false);
  });

  test("payout job follows the shifted date, never the original, and never double-charges", async () => {
    const recipient = await mkUser({ stripeAccountId: "acct_pd" });
    const payer = await mkUser();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);

    // A: originally yesterday (a holiday), shifted to today -> pays today
    const a = await Group.create({ name: `cronA-${++seq}`, users: [recipient._id, payer._id], admin: recipient._id,
      startDate: yesterday, monthlyExpense: 50, dueDate: 1, requiredMembers: 2, payoutIntervalDays: 30 });
    // B: originally today, shifted to tomorrow -> nothing today
    const b = await Group.create({ name: `cronB-${++seq}`, users: [recipient._id, payer._id], admin: recipient._id,
      startDate: today, monthlyExpense: 50, dueDate: 1, requiredMembers: 2, payoutIntervalDays: 30 });
    await Group.collection.updateOne({ _id: a._id }, { $set: {
      payoutStarted: true, "payoutSchedule.0.baseDate": yesterday, "payoutSchedule.0.payoutDate": today } });
    await Group.collection.updateOne({ _id: b._id }, { $set: {
      payoutStarted: true, "payoutSchedule.0.baseDate": today, "payoutSchedule.0.payoutDate": tomorrow } });

    routes.clear(); // public data down too: the payout job must not care
    await processPayoutsJob();
    await processPayoutsJob();

    expect(await Payment.countDocuments({ group: a._id })).toBe(1);
    expect(await Payment.countDocuments({ group: b._id })).toBe(0);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
