import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Badge, Spinner } from "@/components/ui";
import { formatDay, formatMoney } from "@/lib/format";

// Owner-only member lookup. The API refuses anyone not in ADMIN_EMAILS.
export default function AdminPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  const lookup = async (e) => {
    e.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      const res = await api.get(`/admin/lookup?q=${encodeURIComponent(q.trim())}`);
      setResult(res.data);
    } catch (err) {
      setError(err.message || "Lookup failed");
    } finally { setBusy(false); }
  };

  const m = result?.user;
  return (
    <AppShell title="Admin">
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Member lookup</h1>
        <form onSubmit={lookup} className="flex gap-2">
          <label htmlFor="admin-q" className="sr-only">Email or phone</label>
          <input id="admin-q" className="input flex-1" placeholder="Exact email or phone (+1…)" value={q} onChange={(e) => setQ(e.target.value)} required />
          <button className="btn-primary w-auto px-5" disabled={busy}>{busy ? <Spinner size={16} className="text-white" /> : "Find"}</button>
        </form>
        {error && <p className="text-sm text-red-600">{error}</p>}

        {m && (
          <>
            <div className="card p-4 space-y-1 text-sm">
              <p className="font-semibold text-gray-900">{m.fullName || m.username} <span className="text-gray-500 font-normal">· {m.email} · {m.phone}</span></p>
              <p className="text-gray-600">Joined {formatDay(m.joined)} · {m.isVerified ? "Phone verified" : "Phone not verified"}</p>
              <p className="text-gray-600">
                Payout account: {m.hasPayoutAccount ? m.stripeAccountId : "not connected"} · Payment method: {m.hasSavedPaymentMethod ? "saved" : "none"}
              </p>
            </div>

            <h2 className="font-semibold text-gray-900">Circles ({result.groups.length})</h2>
            {result.groups.map((g) => (
              <div key={g.id} className="card p-3 text-sm flex justify-between gap-3">
                <div>
                  <p className="font-medium text-gray-900">{g.name} {g.isAdmin && <Badge color="teal">Admin</Badge>}</p>
                  <p className="text-gray-500">{formatMoney(g.amount)} · {g.members} members · their payout {formatDay(g.theirPayoutDate)}</p>
                </div>
                <span className="shrink-0"><Badge color={g.payoutStarted ? "green" : "gray"}>{g.payoutStarted ? "Running" : "Not started"}</Badge></span>
              </div>
            ))}

            <h2 className="font-semibold text-gray-900">Payments ({result.payments.length})</h2>
            {result.payments.map((p) => (
              <div key={p.id} className="card p-3 text-sm flex justify-between gap-3">
                <div>
                  <p className="text-gray-900">{p.group || "Deleted circle"} · {formatDay(p.date)}</p>
                  <p className="text-xs text-gray-400">{p.paymentIntentId || "no Stripe payment"}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatMoney(p.amount)}</p>
                  <Badge color={p.paid ? "green" : "amber"}>{p.paid ? "Paid" : p.processing ? "Processing" : "Unpaid"}</Badge>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </AppShell>
  );
}
