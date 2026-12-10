const DataCache = require("../../models/DataCache");

// Return fresh cached data, otherwise fetch + validate + store. If the fetch
// fails, fall back to stale cached data, else null. Never throws: public data
// is decoration and must never break a core flow.
// key -> time of last failed fetch. Avoids hammering (and waiting on) a
// source that is down; a stale cached copy is served meanwhile.
const recentFailures = new Map();
const FAILURE_BACKOFF_MS = 10 * 60 * 1000;

const getOrFetch = async (key, ttlMs, fetcher, validate = () => true) => {
  let cached = null;
  try {
    cached = await DataCache.findOne({ key }).lean();
    if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < cached.ttlMs) {
      return cached.payload;
    }
  } catch (err) {
    console.warn(`[publicData] cache read failed for ${key}: ${err.message}`);
  }

  const failedAt = recentFailures.get(key);
  if (failedAt && Date.now() - failedAt < FAILURE_BACKOFF_MS) {
    return cached ? cached.payload : null;
  }

  try {
    const payload = await fetcher();
    if (!validate(payload)) throw new Error("unexpected response shape");
    try {
      await DataCache.updateOne(
        { key },
        { $set: { payload, fetchedAt: new Date(), ttlMs } },
        { upsert: true }
      );
    } catch (err) {
      console.warn(`[publicData] cache write failed for ${key}: ${err.message}`);
    }
    recentFailures.delete(key);
    return payload;
  } catch (err) {
    recentFailures.set(key, Date.now());
    console.warn(`[publicData] ${key} unavailable: ${err.message}`);
    return cached ? cached.payload : null;
  }
};

const DAY = 24 * 60 * 60 * 1000;

module.exports = { getOrFetch, DAY, _resetFailures: () => recentFailures.clear() };
