import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, Modal, Spinner } from "@/components/ui";
import { User, Lock, CreditCard, LogOut, Trash2, ChevronRight, Camera, Check } from "lucide-react";
import toast from "react-hot-toast";
import { parseTags } from "@/lib/format";

function Section({ title, children }) {
  return (
    <section>
      <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 px-1">{title}</h2>
      <div className="card divide-y divide-gray-50">{children}</div>
    </section>
  );
}

function SettingsRow({ icon: Icon, label, sublabel, onClick, color = "text-gray-600", danger }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition-colors text-left">
      <div className={`w-8 h-8 rounded-lg ${danger ? "bg-red-50" : "bg-gray-100"} flex items-center justify-center flex-shrink-0`}>
        <Icon size={16} className={danger ? "text-red-500" : color} />
      </div>
      <div className="flex-1">
        <p className={`text-sm font-medium ${danger ? "text-red-500" : "text-gray-900"}`}>{label}</p>
        {sublabel && <p className="text-xs text-gray-400">{sublabel}</p>}
      </div>
      <ChevronRight size={16} className="text-gray-300" />
    </button>
  );
}

export default function SettingsPage() {
  const { user, loading, logout, loadUser } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);
  const fileRef = useRef(null);

  const [editOpen, setEditOpen]   = useState(false);
  const [pwOpen, setPwOpen]       = useState(false);
  const [delOpen, setDelOpen]     = useState(false);
  const [saving, setSaving]       = useState(false);

  const [profile, setProfile] = useState({
    fullName: user?.fullName || "",
    phone:    user?.phone || "",
    country:  user?.country || "",
    homeCurrency: user?.homeCurrency || "",
    interests: (user?.interests || []).join(", "),
    payFrequency: user?.payday?.frequency || "",
    payAnchor: user?.payday?.anchor?.slice(0, 10) || "",
  });
  const [currencies, setCurrencies] = useState([]);
  useEffect(() => {
    if (user) api.getCurrencies().then((r) => setCurrencies(r.data || [])).catch(() => {});
  }, [user]);
  // user loads asynchronously — refresh the form once it arrives
  useEffect(() => {
    if (user) setProfile({ fullName: user.fullName || "", phone: user.phone || "", country: user.country || "", homeCurrency: user.homeCurrency || "", interests: (user.interests || []).join(", "),
      payFrequency: user.payday?.frequency || "", payAnchor: user.payday?.anchor?.slice(0, 10) || "" });
  }, [user]);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [delEmail, setDelEmail] = useState("");

  const handlePicture = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Please choose a JPEG, PNG or WebP image"); return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image must be under 2MB"); return;
    }
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        await api.setDetails({ profilePicture: reader.result });
        await loadUser();
        toast.success("Photo updated!");
      } catch (err) { toast.error(err.message || "Failed to update photo"); }
    };
    reader.readAsDataURL(file);
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const { payFrequency, payAnchor, ...rest } = profile;
      if (payFrequency && !payAnchor) { toast.error("Add a recent payday"); return; }
      await api.setDetails({
        ...rest,
        interests: parseTags(profile.interests),
        payday: payFrequency ? { frequency: payFrequency, anchor: payAnchor } : null,
      });
      await loadUser();
      toast.success("Profile updated!");
      setEditOpen(false);
    } catch (err) {
      toast.error(err.message || "Failed to update");
    } finally { setSaving(false); }
  };

  const savePassword = async () => {
    if (pw.next !== pw.confirm) { toast.error("Passwords don't match"); return; }
    if (pw.next.length < 8) { toast.error("Password must be at least 8 characters"); return; }
    setSaving(true);
    try {
      await api.updatePassword({ currentPassword: pw.current, newPassword: pw.next });
      toast.success("Password updated!");
      setPwOpen(false);
      setPw({ current: "", next: "", confirm: "" });
    } catch (err) {
      toast.error(err.message || "Failed to update password");
    } finally { setSaving(false); }
  };

  const deleteAccount = async () => {
    setSaving(true);
    try {
      await api.deleteAccount({ userEmail: delEmail });
      toast.success("Account deleted");
      logout();
    } catch (err) {
      toast.error(err.message || "Failed to delete account");
    } finally { setSaving(false); }
  };

  const stripeOnboarding = async () => {
    try {
      const res = await api.createOnboardingLink();
      const url = res.data?.url || res.url;
      if (url) window.location.href = url;
    } catch { toast.error("Failed to start bank setup"); }
  };

  return (
    <AppShell title="Settings">
      <div className="max-w-lg mx-auto px-4 py-6 space-y-6">
        {/* Profile header */}
        <div className="card p-5 flex items-center gap-4">
          <div className="relative">
            <Avatar src={user?.profilePicture} name={user?.username || user?.fullName} size={64} />
            <button
              onClick={() => fileRef.current?.click()}
              className="absolute -bottom-1 -right-1 w-7 h-7 bg-[#1BAEB6] rounded-full flex items-center justify-center border-2 border-white hover:bg-[#158e95]"
            >
              <Camera size={12} className="text-white" />
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handlePicture} />
          </div>
          <div>
            <p className="font-bold text-gray-900">{user?.fullName || user?.username}</p>
            <p className="text-sm text-gray-500">{user?.email}</p>
          </div>
        </div>

        {/* Account */}
        <Section title="Account">
          <SettingsRow icon={User} label="Edit Profile" sublabel="Name, phone, interests, home currency"
            onClick={() => setEditOpen(true)} />
          <SettingsRow icon={Lock} label="Change Password" sublabel="Update your password"
            onClick={() => setPwOpen(true)} />
        </Section>

        {/* Payments */}
        <Section title="Payments">
          <SettingsRow icon={CreditCard} label="Connect Bank Account"
            sublabel={user?.stripeAccountId ? "Stripe account connected" : "Set up to receive payouts"}
            onClick={stripeOnboarding} />
          <SettingsRow icon={CreditCard} label="Payment Methods" sublabel="Saved cards"
            onClick={() => router.push("/settings/payment")} />
        </Section>

        {/* Danger */}
        <Section title="Danger Zone">
          <SettingsRow icon={LogOut} label="Sign Out" onClick={logout} color="text-gray-600" />
          <SettingsRow icon={Trash2} label="Delete Account" sublabel="This cannot be undone"
            onClick={() => setDelOpen(true)} danger />
        </Section>
      </div>

      {/* Edit profile modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Profile">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Full Name</label>
            <input className="input" value={profile.fullName}
              onChange={e => setProfile(p => ({ ...p, fullName: e.target.value }))} placeholder="Your full name" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Phone</label>
            <input className="input" value={profile.phone}
              onChange={e => setProfile(p => ({ ...p, phone: e.target.value }))} placeholder="+1 555 000 0000" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Country</label>
            <input className="input" value={profile.country}
              onChange={e => setProfile(p => ({ ...p, country: e.target.value }))} placeholder="United States" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Interests</label>
            <input className="input" value={profile.interests}
              onChange={e => setProfile(p => ({ ...p, interests: e.target.value }))} placeholder="e.g. nurses, first car, atlanta" />
            <p className="text-xs text-gray-400 mt-1">Up to 5, comma separated. Discover shows circles that share them first.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">I get paid</label>
              <select className="input" value={profile.payFrequency}
                onChange={e => setProfile(p => ({ ...p, payFrequency: e.target.value }))}>
                <option value="">Not set</option>
                <option value="weekly">Weekly</option>
                <option value="biweekly">Every 2 weeks</option>
                <option value="semimonthly">1st &amp; 15th</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">A recent payday</label>
              <input type="date" className="input" value={profile.payAnchor} disabled={!profile.payFrequency}
                onChange={e => setProfile(p => ({ ...p, payAnchor: e.target.value }))} />
            </div>
          </div>
          <p className="text-xs text-gray-400 -mt-2">We'll flag contributions due right before payday.</p>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Home currency</label>
            <select className="input" value={profile.homeCurrency}
              onChange={e => setProfile(p => ({ ...p, homeCurrency: e.target.value }))}>
              <option value="">None — show US dollars only</option>
              {currencies.filter(c => c.code !== "USD").map(c => (
                <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
              ))}
            </select>
            <p className="text-xs text-gray-400 mt-1">Shows an estimate of your payout in this currency. Payments are always in USD.</p>
          </div>
          <button onClick={saveProfile} className="btn-primary" disabled={saving}>
            {saving ? <Spinner size={18} className="text-white" /> : <Check size={18} />}
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </Modal>

      {/* Change password modal */}
      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Change Password">
        <div className="space-y-4">
          {["current", "next", "confirm"].map((k, i) => (
            <div key={k}>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                {["Current password", "New password", "Confirm new password"][i]}
              </label>
              <input type="password" className="input" value={pw[k]}
                onChange={e => setPw(p => ({ ...p, [k]: e.target.value }))}
                placeholder={["Your current password", "Min. 8 characters", "Repeat new password"][i]} />
            </div>
          ))}
          <button onClick={savePassword} className="btn-primary" disabled={saving}>
            {saving ? <Spinner size={18} className="text-white" /> : <Check size={18} />}
            {saving ? "Updating..." : "Update Password"}
          </button>
        </div>
      </Modal>

      {/* Delete account modal */}
      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Delete Account">
        <div className="space-y-4">
          <div className="bg-red-50 rounded-xl p-4">
            <p className="text-sm text-red-700 font-medium">This action is permanent and cannot be undone.</p>
            <p className="text-xs text-red-500 mt-1">You cannot delete your account while in active groups.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm your email</label>
            <input className="input" type="email" value={delEmail}
              onChange={e => setDelEmail(e.target.value)} placeholder={user?.email} />
          </div>
          <button onClick={deleteAccount} disabled={delEmail !== user?.email || saving}
            className="w-full py-3 bg-red-500 text-white font-semibold rounded-xl hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2">
            {saving ? <Spinner size={18} className="text-white" /> : <Trash2 size={18} />}
            {saving ? "Deleting..." : "Delete my account"}
          </button>
        </div>
      </Modal>
    </AppShell>
  );
}
