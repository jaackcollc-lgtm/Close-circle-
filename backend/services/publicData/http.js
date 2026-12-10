// fetch with a timeout and one retry. Resolves to parsed JSON or throws;
// callers go through cache.getOrFetch, which never throws.
const fetchJson = async (url, { timeoutMs = 5000, retries = 1, ...init } = {}) => {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
};

module.exports = { fetchJson };
