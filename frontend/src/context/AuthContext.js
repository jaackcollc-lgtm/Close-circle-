import { createContext, useState, useEffect, useCallback, useContext } from "react";
import { storage } from "@/lib/storage";
import { useRouter } from "next/router";
import { api } from "@/lib/api";

export const AuthContext = createContext({});

export function AuthProvider({ children }) {
  const [user, setUser]               = useState(null);
  const [loading, setLoading]         = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const router = useRouter();

  const loadUser = useCallback(async () => {
    try {
      const token = storage.get("token");
      if (!token) { setLoading(false); return; }
      const res = await api.getMe();
      setUser(res.data);
      setIsAuthenticated(true);
    } catch (err) {
      if (err.status === 401) {
        storage.remove("token");
        setUser(null);
        setIsAuthenticated(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadUser(); }, [loadUser]);

  const signup = async (username, email, password, phone) => {
    const res = await api.signup({ username, email, password, phone });
    const data = res.data;

    // If backend returns a token directly (verification disabled) — log straight in
    if (data?.token) {
      storage.set("token", data.token);
      await loadUser();
      return { requiresVerification: false };
    }

    // Verification enabled — store userId and phone for OTP step
    if (data?.userId) {
      storage.set("pendingUserId", data.userId);
      storage.set("pendingPhone", phone);
      return { requiresVerification: true };
    }

    throw new Error("Unexpected response from server");
  };

  const verifyOtp = async (otp) => {
    const userId = storage.get("pendingUserId");
    if (!userId) throw new Error("Session expired. Please sign up again.");
    const res = await api.verifyOtp({ userId, otp });
    const token = res.data?.token;
    if (!token) throw new Error("Verification failed. Please try again.");
    storage.set("token", token);
    storage.remove("pendingUserId");
    storage.remove("pendingPhone");
    return token;
  };

  const login = async (emailOrPhone, password) => {
    const isPhone = emailOrPhone.startsWith("+") || /^\+?\d[\d\s\-()]{7,}$/.test(emailOrPhone);
    const body = isPhone
      ? { phone: emailOrPhone, password }
      : { email: emailOrPhone, password };

    const res = await api.login(body);
    const token = res.data?.token;
    if (!token) throw new Error("Login failed.");
    storage.set("token", token);
    await loadUser();
    router.push("/home");
  };

  const logout = () => {
    storage.remove("token");
    storage.remove("pendingUserId");
    storage.remove("pendingPhone");
    setUser(null);
    setIsAuthenticated(false);
    router.push("/auth/login");
  };

  const completeOnboarding = async () => {
    await api.completeOnboarding();
    await loadUser();
    router.push("/home");
  };

  return (
    <AuthContext.Provider value={{
      user, loading, isAuthenticated,
      signup, verifyOtp, login, logout,
      completeOnboarding, loadUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
