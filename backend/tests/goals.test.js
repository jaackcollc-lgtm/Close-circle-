const mongoose = require("mongoose");
const request = require("supertest");

jest.mock("../config/stripe", () => ({ stripe: {}, checkStripeCapabilities: jest.fn() }));

const { app } = require("../app");
const User = require("../models/User");
const Group = require("../models/Group");
const DataCache = require("../models/DataCache");
const generateToken = require("../utils/tokenGenerator");
const { _resetFailures } = require("../services/publicData/cache");
const { monthlyEquivalent, normalizeInterests } = require("../utils/budget");

const json = (body) => ({ ok: true, status: 200, json: async () => body });
let blsUp = true;
const requestedSeries = [];
global.fetch = jest.fn(async (url, init) => {
  if (!String(url).includes("api.bls.gov") || !blsUp) throw new Error("offline");
  const series = JSON.parse(init.body).seriesid[0];
  requestedSeries.push(series);
  return json({ status: "REQUEST_SUCCEEDED", Results: { series: [{ data: [
    { year: "2026", period: "M09", periodName: "September", value: "95" },
    { year: "2025", period: "M09", periodName: "September", value: "100" },
  ] }] } });
});

let seq = 0;
const mkUser = (extra = {}) => User.create({
  username: `g${++seq}`, password: "password123", email: `g${seq}@ex.com`,
  phone: `+1888000${String(seq).padStart(4, "0")}`, isVerified: true, ...extra,
});
const auth = (u) => ({ Authorization: `Bearer ${generateToken(u)}` });
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString(); };

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI.replace(/\/[^/]*$/, "/closecircle_test_goals"));
  await mongoose.connection.db.dropDatabase();
  await Promise.all(mongoose.modelNames().map((m) => mongoose.model(m).syncIndexes()));
});
afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});
beforeEach(async () => {
  _resetFailures();
  await DataCache.deleteMany({});
  blsUp = true;
});

test("budget helpers", () => {
  expect(monthlyEquivalent(100, 7)).toBeCloseTo(434.52, 2); // weekly
  expect(monthlyEquivalent(300, 14)).toBeCloseTo(651.79, 2); // biweekly
  expect(normalizeInterests(["  Nurses ", "nurses", "First Car", "<script>", 5, "a"])).toEqual(["nurses", "first car"]);
  expect(normalizeInterests("nurses")).toBeNull();
});

test("create validates goal category and amount, and stores clean tags", async () => {
  const admin = await mkUser();
  const base = { name: `G${++seq}`, monthlyExpense: 200, requiredMembers: 4, payoutIntervalDays: 14, startDate: inDays(5) };
  expect((await request(app).post("/groups/create").set(auth(admin)).send({ ...base, goalCategory: "yacht" })).status).toBe(400);
  expect((await request(app).post("/groups/create").set(auth(admin)).send({ ...base, goalCategory: "car_used", goalAmount: -1 })).status).toBe(400);
  const ok = await request(app).post("/groups/create").set(auth(admin))
    .send({ ...base, goalCategory: "car_used", goalAmount: 9000, interests: ["Nurses", "First Car"] });
  expect(ok.status).toBe(201);
  const g = await Group.findById(ok.body.data.groupId);
  expect(g.goalCategory).toBe("car_used");
  expect(g.interests).toEqual(["nurses", "first car"]);
});

test("discover ranks interest matches first and filters by budget and category", async () => {
  const admin = await mkUser();
  const me = await mkUser({ interests: ["nurses", "first car"] });
  const mk = (name, extra) => Group.create({
    name: `${name}-${++seq}`, users: [admin._id], admin: admin._id, startDate: inDays(10),
    monthlyExpense: 100, dueDate: 1, requiredMembers: 4, payoutIntervalDays: 30, ...extra,
  });
  const plain = await mk("plain", { goalCategory: "travel" });
  const match = await mk("match", { goalCategory: "car_used", interests: ["nurses", "first car"] });
  const pricey = await mk("pricey", { goalCategory: "car_used", interests: ["nurses"], monthlyExpense: 200, payoutIntervalDays: 7 });

  const all = await request(app).get("/groups/available").set(auth(me));
  const ids = all.body.data.map((g) => g._id);
  expect(ids.indexOf(match._id.toString())).toBeLessThan(ids.indexOf(plain._id.toString()));
  const m = all.body.data.find((g) => g._id === match._id.toString());
  expect(m.matchedInterests).toEqual(["nurses", "first car"]);
  expect(m.monthlyEquivalent).toBeCloseTo(101.39, 2);

  const cheap = await request(app).get("/groups/available").query({ maxMonthly: 500 }).set(auth(me));
  expect(cheap.body.data.map((g) => g._id)).not.toContain(pricey._id.toString()); // ~$869/month

  const cars = await request(app).get("/groups/available").query({ category: "car_used" }).set(auth(me));
  expect(cars.body.data.every((g) => g.goalCategory === "car_used")).toBe(true);

  const tag = await request(app).get("/groups/available").query({ q: "Nurses" }).set(auth(me));
  expect(tag.body.data.map((g) => g._id)).toEqual(expect.arrayContaining([match._id.toString(), pricey._id.toString()]));
  expect(tag.body.data.map((g) => g._id)).not.toContain(plain._id.toString());
});

test("group page shows the goal's price trend from its own CPI series, and survives BLS being down", async () => {
  const admin = await mkUser();
  const g = await Group.create({
    name: `car-${++seq}`, users: [admin._id], admin: admin._id, startDate: inDays(10),
    monthlyExpense: 500, dueDate: 1, requiredMembers: 3, payoutIntervalDays: 30, goalCategory: "car_used", goalAmount: 12000,
  });
  const res = await request(app).get(`/groups/${g._id}`).set(auth(admin));
  expect(res.body.data.goalTrend).toMatchObject({ item: "Used car and truck prices", annualRate: -0.05 });
  expect(requestedSeries).toContain("CUUR0000SETA02");
  expect(res.body.data.goalAmount).toBe(12000);

  await DataCache.deleteMany({});
  _resetFailures();
  blsUp = false;
  const down = await request(app).get(`/groups/${g._id}`).set(auth(admin));
  expect(down.status).toBe(200);
  expect(down.body.data.goalTrend).toBeNull();
});

test("users can save interest tags", async () => {
  const u = await mkUser();
  const res = await request(app).put("/user/setDetails").set(auth(u)).send({ interests: ["Teachers", "Atlanta"] });
  expect(res.status).toBe(200);
  expect((await User.findById(u._id)).interests).toEqual(["teachers", "atlanta"]);
});

describe("payday alignment", () => {
  const { daysBeforePayday } = require("../utils/budget");
  const D = (s) => new Date(`${s}T00:00:00Z`);

  test("biweekly, semimonthly and monthly pay schedules", () => {
    const biweekly = { frequency: "biweekly", anchor: D("2026-12-04") }; // Fridays
    expect(daysBeforePayday(D("2026-12-16"), biweekly)).toBe(2);  // next payday Dec 18
    expect(daysBeforePayday(D("2026-12-18"), biweekly)).toBe(0);
    expect(daysBeforePayday(D("2026-11-30"), biweekly)).toBe(4);  // anchor after the date still works
    const semi = { frequency: "semimonthly", anchor: D("2026-12-01") };
    expect(daysBeforePayday(D("2026-12-29"), semi)).toBe(3);      // next payday Jan 1
    const monthly = { frequency: "monthly", anchor: D("2026-10-31") };
    expect(daysBeforePayday(D("2027-02-27"), monthly)).toBe(1);   // Feb has no 31st: pays Feb 28
    expect(daysBeforePayday(D("2026-12-01"), null)).toBeNull();
  });

  test("saving a pay schedule validates it, and the group page flags tight dates for the viewer only", async () => {
    const admin = await mkUser();
    const me = await mkUser();
    expect((await request(app).put("/user/setDetails").set(auth(me)).send({ payday: { frequency: "daily", anchor: "2026-12-04" } })).status).toBe(400);
    const ok = await request(app).put("/user/setDetails").set(auth(me))
      .send({ payday: { frequency: "biweekly", anchor: "2026-12-04" } });
    expect(ok.status).toBe(200);

    // Admin's payout Dec 16 (2 days before my Dec 18 payday) — I pay that day; my own payout row is not flagged
    const g = await Group.create({
      name: `pay-${++seq}`, users: [admin._id, me._id], admin: admin._id, startDate: D("2026-12-16"),
      monthlyExpense: 100, dueDate: 1, requiredMembers: 2, payoutIntervalDays: 14,
    });
    const res = await request(app).get(`/groups/${g._id}`).set(auth(me));
    const rows = Object.fromEntries(res.body.data.payoutSchedule.map((r) => [r.userId, r]));
    expect(rows[admin._id.toString()].daysBeforePayday).toBe(2);
    expect(rows[me._id.toString()].daysBeforePayday).toBeNull();
  });
});
