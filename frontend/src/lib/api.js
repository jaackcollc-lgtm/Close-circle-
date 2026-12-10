import { storage } from "@/lib/storage";

const BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

const getToken = () => (typeof window !== "undefined" ? storage.get("token") : null);

async function request(method, path, body, opts = {}) {
  const token = getToken();
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (opts.headers) Object.assign(headers, opts.headers);

  const config = { method, headers };
  if (body) config.body = JSON.stringify(body);

  const res = await fetch(`${BASE}${path}`, config);
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.message || `Request failed: ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get:    (path)        => request("GET",    path),
  post:   (path, body)  => request("POST",   path, body),
  put:    (path, body)  => request("PUT",    path, body),
  delete: (path, body)  => request("DELETE", path, body),

  // Auth
  signup:        (body) => api.post("/auth/signup", body),
  verifyOtp:     (body) => api.post("/auth/verify-otp", body),
  login:         (body) => api.post("/auth/login", body),
  resendOtp:     (body) => api.post("/auth/resend-otp", body),
  forgotPassword:(body) => api.post("/auth/forgot-password", body),
  resetPasswordWithCode: (body) => api.post("/auth/reset-password-code", body),
  deleteAccount: (body) => api.delete("/auth/delete-account", body),

  // User
  getMe:              ()     => api.get("/user/getDetails"),
  setDetails:         (body) => api.put("/user/setDetails", body),
  updatePassword:     (body) => api.put("/user/updatePassword", body),
  searchUsers:        (q)    => api.get(`/user/search?query=${encodeURIComponent(q)}`),
  getFriends:         ()     => api.get("/user/friends"),
  removeFriend:       (body) => api.post("/user/remove-friend", body),
  createOnboardingLink: ()   => api.post("/user/create-onboarding-link"),
  completeOnboarding: ()     => api.post("/user/complete-onboarding"),
  getStripeDetails:   ()     => api.post("/user/get-stripe-details"),
  getCurrencies:      ()     => api.get("/user/currencies"),
  inviteUser:         ()     => api.post("/user/invite"),

  // Groups
  createGroup:          (body) => api.post("/groups/create", body),
  myGroups:             ()     => api.get("/groups/my-groups"),
  availableGroups:      (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null)).toString();
    return api.get(`/groups/available${qs ? `?${qs}` : ""}`);
  },
  getGroup:             (id)   => api.get(`/groups/${id}`),
  joinGroup:            (body) => api.post("/groups/join", body),
  joinByCode:           (body) => api.post("/groups/join-by-code", body),
  inviteToGroup:        (body) => api.post("/groups/invite-user", body),
  respondJoinRequest:   (body) => api.post("/groups/respond-join-request", body),
  startPayouts:         (body) => api.post("/groups/start-payouts", body),
  getReceivers:         (id)   => api.get(`/groups/${id}/recievers`),
  getInviteCode:        (id)   => api.get(`/groups/${id}/invite-code`),
  swapMonths:           (body) => api.post("/groups/swap-months", body),
  handleSwapRequest:    (body) => api.post("/groups/handle-swap-request", body),
  updateDescription:    (body) => api.post("/groups/update-description", body),
  leaveGroup:           (body) => api.post("/groups/leave", body),
  updatePayoutSettings: (body) => api.post("/groups/payout-settings", body),
  deleteGroup:          (body) => api.post("/groups/delete", body),

  // Friends
  sendFriendRequest:    (body) => api.post("/friend/send-request", body),
  respondFriendRequest: (body) => api.post("/friend/respond-request", body),
  searchFriends:        (q)    => api.get(`/friend/search?query=${encodeURIComponent(q)}`),
  getFriendDetails:     (body) => api.post("/friend/get-friend-details", body),

  // Payments
  getPaymentsDue:       ()     => api.get("/payments/payments-due"),
  payDue:               (body) => api.post("/payments/pay", body),
  confirmGroupPayment:  (body) => api.post("/payments/confirm-group-payment", body),
  savePaymentMethod:    (body) => api.post("/payments/save-payment-method", body),
  confirmSavedMethod:   (body) => api.post("/payments/confirm-saved-payment-method", body),
  getSavedMethods:      ()     => api.get("/payments/saved-payment-methods"),
  getGroupPayments:     (id)   => api.get(`/payments/timeline?groupId=${encodeURIComponent(id)}`),

  // Chats
  getGroupChat:    (id) => api.get(`/chats/group/${id}`),
  sendGroupMessage:(id, body) => api.post(`/chats/group/${id}/sendMessage`, body),

  // Notifications
  getNotifications:     ()     => api.get("/notifications"),
  markAsRead:           (body) => api.post("/notifications/mark-as-read", body),

  // Transactions
  getTransactions: () => api.get("/transactions/history"),
};
