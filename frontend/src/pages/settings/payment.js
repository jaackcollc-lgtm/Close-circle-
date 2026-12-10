import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useStripe, useElements, CardElement } from "@stripe/react-stripe-js";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Spinner, Badge, Modal } from "@/components/ui";
import { CreditCard, Plus, Check, DollarSign } from "lucide-react";
import toast from "react-hot-toast";

const CARD_STYLE = {
  style: {
    base: {
      fontSize: "16px",
      color: "#111827",
      fontFamily: "Inter, sans-serif",
      "::placeholder": { color: "#9CA3AF" },
    },
    invalid: { color: "#EF4444" },
  },
};

function SavedCard({ pm, isDefault }) {
  const brand = pm.bank ? pm.bank.name || "Bank account" : pm.card?.brand?.toUpperCase() || "CARD";
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center">
        <CreditCard size={18} className="text-gray-600" />
      </div>
      <div className="flex-1">
        <p className="text-sm font-medium text-gray-900">{brand} •••• {pm.bank?.last4 || pm.card?.last4}</p>
        <p className="text-xs text-gray-500">
          {pm.bank ? "Bank account (ACH) · lower fees, clears in about 4 business days" : `Expires ${pm.card?.expMonth}/${pm.card?.expYear}`}
        </p>
      </div>
      {isDefault && <Badge color="teal">Default</Badge>}
    </div>
  );
}

export default function PaymentSettingsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const stripe = useStripe();
  const elements = useElements();

  const [methods, setMethods]   = useState([]);
  const [payments, setPayments] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [addOpen, setAddOpen]   = useState(false);
  const [saving, setSaving]     = useState(false);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      api.getSavedMethods().then(r => setMethods(r.data?.paymentMethods || [])),
      api.getPaymentsDue().then(r => setPayments(r.data?.paymentsDue || [])),
    ])
      .catch(console.error)
      .finally(() => setFetching(false));
  }, [user]);

  const addCard = async () => {
    if (!stripe || !elements) return;
    setSaving(true);
    try {
      // Get setup intent
      const res = await api.savePaymentMethod();
      const clientSecret = res.data?.clientSecret;
      if (!clientSecret) throw new Error("Couldn't start card setup. Please try again.");

      const cardEl = elements.getElement(CardElement);
      const { error, setupIntent } = await stripe.confirmCardSetup(clientSecret, {
        payment_method: { card: cardEl },
      });

      if (error) throw new Error(error.message);

      await api.confirmSavedMethod({ setupIntentId: setupIntent.id });
      toast.success("Card saved!");
      setAddOpen(false);

      // Refresh
      const r = await api.getSavedMethods();
      setMethods(r.data?.paymentMethods || []);
    } catch (err) {
      toast.error(err.message || "Failed to save card");
    } finally {
      setSaving(false);
    }
  };

  // Bank account via Stripe's instant bank login (Financial Connections)
  const addBank = async () => {
    if (!stripe) return;
    setSaving(true);
    try {
      const res = await api.savePaymentMethod({ type: "us_bank_account" });
      const clientSecret = res.data?.clientSecret;
      if (!clientSecret) throw new Error("Couldn't start bank setup. Please try again.");
      const { error, setupIntent } = await stripe.collectBankAccountForSetup({
        clientSecret,
        params: {
          payment_method_type: "us_bank_account",
          payment_method_data: { billing_details: { name: user?.fullName || user?.username, email: user?.email } },
        },
      });
      if (error) throw new Error(error.message);
      if (setupIntent.status === "requires_payment_method") return; // they closed the bank window
      const confirmed = await stripe.confirmUsBankAccountSetup(clientSecret);
      if (confirmed.error) throw new Error(confirmed.error.message);
      await api.confirmSavedMethod({ setupIntentId: confirmed.setupIntent.id });
      toast.success("Bank account saved!");
      setAddOpen(false);
      const r = await api.getSavedMethods();
      setMethods(r.data?.paymentMethods || []);
    } catch (err) {
      toast.error(err.message || "Failed to add bank account");
    } finally {
      setSaving(false);
    }
  };

  const [payingId, setPayingId] = useState(null);

  const payNow = async (paymentId) => {
    if (!methods.length) {
      toast.error("Add a card or bank account first.");
      setAddOpen(true);
      return;
    }
    setPayingId(paymentId);
    try {
      const res = await api.payDue({ paymentId });
      // Some banks require 3-D Secure — finish it in the browser, then
      // ask the backend to record the payment.
      if (res.data?.requiresAction) {
        if (!stripe) throw new Error("Payments are unavailable right now. Please try again.");
        const { error } = await stripe.handleNextAction({ clientSecret: res.data.clientSecret });
        if (error) throw new Error(error.message);
        await api.confirmGroupPayment({ paymentId });
      }
      toast.success(res.data?.processing ? "Bank payment started — it clears in about 4 business days." : "Payment complete!");
      const r = await api.getPaymentsDue();
      setPayments(r.data?.paymentsDue || []);
    } catch (err) {
      toast.error(err.message || "Payment failed");
    } finally {
      setPayingId(null);
    }
  };

  if (fetching) return (
    <AppShell title="Payments" back={() => router.push("/settings")}>
      <div className="flex justify-center py-20"><Spinner size={28} /></div>
    </AppShell>
  );

  return (
    <AppShell title="Payments" back={() => router.push("/settings")}>
      <div className="max-w-lg mx-auto px-4 py-6 space-y-6">

        {/* Payments due */}
        {payments.length > 0 && (
          <section>
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 px-1">
              Payments Due ({payments.length})
            </h2>
            <div className="card divide-y divide-gray-50">
              {payments.map(p => (
                <div key={p._id} className="flex items-center gap-3 px-4 py-3.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0">
                    <DollarSign size={16} className="text-amber-500" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-900">{p.group?.name}</p>
                    <p className="text-xs text-gray-500">${p.amount}</p>
                  </div>
                  <button
                    onClick={() => payNow(p._id)}
                    disabled={payingId === p._id}
                    className="px-3 py-1.5 bg-[#1BAEB6] text-white text-xs font-medium rounded-xl hover:bg-[#158e95] disabled:opacity-50"
                  >
                    {payingId === p._id ? "Paying..." : "Pay now"}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Saved cards */}
        <section>
          <div className="flex items-center justify-between mb-2 px-1">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Cards & Bank Accounts</h2>
            <button onClick={() => setAddOpen(true)}
              className="flex items-center gap-1 text-xs text-[#1BAEB6] font-medium hover:underline">
              <Plus size={14} /> Add
            </button>
          </div>

          <div className="card divide-y divide-gray-50">
            {methods.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <CreditCard size={28} className="text-gray-300 mx-auto mb-3" />
                <p className="text-sm text-gray-400 mb-4">No cards saved yet</p>
                <button onClick={() => setAddOpen(true)} className="btn-primary max-w-[200px] text-sm h-10">
                  Add a card
                </button>
              </div>
            ) : (
              methods.map(pm => (
                <SavedCard key={pm.id} pm={pm} isDefault={pm.isDefault} />
              ))
            )}
          </div>
        </section>
      </div>

      {/* Add card modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Payment Method">
        <p className="text-sm text-gray-500 mb-4">
          Your card or bank account is saved securely by Stripe. When a contribution is due we charge it
          automatically; you'll be asked to pay manually if the charge needs your approval.
        </p>
        <div className="p-3.5 border-2 border-gray-200 rounded-xl mb-4 focus-within:border-[#1BAEB6] transition-colors">
          <CardElement options={CARD_STYLE} />
        </div>
        <button onClick={addCard} className="btn-primary" disabled={saving || !stripe}>
          {saving ? <Spinner size={18} className="text-white" /> : <Check size={18} />}
          {saving ? "Saving..." : "Save Card"}
        </button>
        <div className="flex items-center gap-3 my-4 text-xs text-gray-400">
          <div className="flex-1 border-t border-gray-200" /> or <div className="flex-1 border-t border-gray-200" />
        </div>
        <button onClick={addBank} className="btn-secondary" disabled={saving || !stripe}>
          Link a bank account (lower fees)
        </button>
        <p className="text-xs text-gray-400 mt-2">
          Bank payments clear in about 4 business days. Your newest card or account is used for contributions.
        </p>
      </Modal>
    </AppShell>
  );
}
