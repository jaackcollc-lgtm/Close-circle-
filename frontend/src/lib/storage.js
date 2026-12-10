// localStorage with an in-memory fallback: some environments (sandboxed
// iframes, Safari private mode) throw on storage access, and the app should
// keep working for the session instead of crashing.
const mem = {};

const store = () => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

export const storage = {
  get(key) {
    try {
      const value = store()?.getItem(key);
      if (value !== undefined && value !== null) return value;
    } catch {}
    return key in mem ? mem[key] : null;
  },
  set(key, value) {
    mem[key] = value;
    try { store()?.setItem(key, value); } catch {}
  },
  remove(key) {
    delete mem[key];
    try { store()?.removeItem(key); } catch {}
  },
};
