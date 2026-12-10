import { useState, useEffect } from "react";
import { useRouter } from "next/router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, Spinner } from "@/components/ui";
import { Search, X, Plus, Users, DollarSign, Calendar } from "lucide-react";
import toast from "react-hot-toast";
import { GOALS, formatMoney, perMonth, parseTags } from "@/lib/format";

const INTERVALS = [
  { label: "Weekly",  days: 7 },
  { label: "Biweekly", days: 14 },
  { label: "Monthly", days: 30 },
];

export default function CreateGroupPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);
  const [form, setForm] = useState({
    name: "", description: "", monthlyExpense: "", requiredMembers: "",
    dueDate: 1, payoutIntervalDays: 30, startDate: "",
    goalCategory: "other", goalAmount: "", interests: "",
  });
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [searchQ, setSearchQ]       = useState("");
  const [searchRes, setSearchRes]   = useState([]);
  const [searching, setSearching]   = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const searchUsers = async (q) => {
    if (q.trim().length < 2) { setSearchRes([]); return; }
    setSearching(true);
    try {
      const res = await api.searchUsers(q);
      const users = res.data || res.users || [];
      setSearchRes(users.filter(u => u._id !== user?.userId && !selectedMembers.find(m => m._id === u._id)));
    } catch { setSearchRes([]); }
    finally { setSearching(false); }
  };

  const addMember = (u) => {
    setSelectedMembers(m => [...m, u]);
    setSearchRes(r => r.filter(x => x._id !== u._id));
    setSearchQ("");
  };

  const removeMember = (id) => setSelectedMembers(m => m.filter(x => x._id !== id));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name || !form.monthlyExpense || !form.requiredMembers || !form.startDate) {
      toast.error("Please fill in all required fields");
      return;
    }
    setSubmitting(true);
    try {
      await api.createGroup({
        name: form.name,
        description: form.description,
        monthlyExpense: Number(form.monthlyExpense),
        requiredMembers: Number(form.requiredMembers),
        dueDate: Number(form.dueDate),
        payoutIntervalDays: Number(form.payoutIntervalDays),
        startDate: form.startDate,
        members: selectedMembers.map(m => m._id),
        goalCategory: form.goalCategory,
        goalAmount: form.goalAmount ? Number(form.goalAmount) : undefined,
        interests: parseTags(form.interests),
      });
      toast.success("Group created!");
      router.push("/groups");
    } catch (err) {
      toast.error(err.message || "Failed to create group");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title="New Group" back={() => router.push("/groups")}>
      <div className="max-w-lg mx-auto px-4 py-6">
        <form onSubmit={handleSubmit} className="space-y-6">

          {/* Group info */}
          <section className="space-y-4">
            <h2 className="font-semibold text-gray-900">Group details</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Name *</label>
              <input className="input" placeholder="e.g. Family Savings Circle"
                value={form.name} onChange={set("name")} required />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Description</label>
              <textarea className="input resize-none" rows={2} placeholder="What is this group for?"
                value={form.description} onChange={set("description")} />
            </div>
          </section>

          {/* Goal + interests */}
          <section className="space-y-4">
            <h2 className="font-semibold text-gray-900">What are you saving for?</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Goal</label>
                <select className="input" value={form.goalCategory} onChange={set("goalCategory")}>
                  {GOALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Goal price (optional)</label>
                <input type="number" className="input" placeholder="8000" min="1"
                  value={form.goalAmount} onChange={set("goalAmount")} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Interests (optional)</label>
              <input className="input" placeholder="e.g. nurses, first car, atlanta"
                value={form.interests} onChange={set("interests")} />
              <p className="text-xs text-gray-400 mt-1">Up to 5, separated by commas. People with the same interests see your circle first.</p>
            </div>
          </section>

          {/* Financial setup */}
          <section className="space-y-4">
            <h2 className="font-semibold text-gray-900">Financial setup</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  <DollarSign size={14} className="inline mr-1" />Contribution per payout *
                </label>
                <input type="number" className="input" placeholder="500" min="1" max="10000"
                  value={form.monthlyExpense} onChange={set("monthlyExpense")} required />
                {Number(form.monthlyExpense) > 0 && (
                  <p className="text-xs text-gray-500 mt-1">
                    ≈ {formatMoney(perMonth(form.monthlyExpense, form.payoutIntervalDays))} per month from your paycheck
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  <Users size={14} className="inline mr-1" />Members needed *
                </label>
                <input type="number" className="input" placeholder="6" min="2" max="50"
                  value={form.requiredMembers} onChange={set("requiredMembers")} required />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Payout interval</label>
              <div className="flex gap-2">
                {INTERVALS.map(({ label, days }) => (
                  <button key={days} type="button"
                    onClick={() => setForm(f => ({ ...f, payoutIntervalDays: days }))}
                    className={`flex-1 py-2 px-3 rounded-xl text-sm font-medium border transition-colors ${
                      form.payoutIntervalDays === days
                        ? "bg-[#1BAEB6] text-white border-[#1BAEB6]"
                        : "bg-white text-gray-600 border-gray-200 hover:border-[#1BAEB6]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                <Calendar size={14} className="inline mr-1" />Start date *
              </label>
              <input type="date" className="input"
                value={form.startDate} onChange={set("startDate")} required
                min={new Date().toISOString().split("T")[0]} />
            </div>

            {Number(form.monthlyExpense) > 0 && Number(form.requiredMembers) > 1 && (() => {
              const payout = Number(form.monthlyExpense) * (Number(form.requiredMembers) - 1) * 0.95;
              const goal = Number(form.goalAmount);
              return (
                <div className="bg-[#e6f7f8] rounded-xl p-4">
                  <p className="text-sm text-gray-600">Each payout</p>
                  <p className="text-2xl font-bold text-[#1BAEB6]">{formatMoney(payout)}</p>
                  <p className="text-xs text-gray-500 mt-1">
                    What each member receives on their turn: everyone else's contribution, minus the 5% platform fee.
                  </p>
                  {goal > 0 && (
                    <p className="text-xs font-medium text-gray-700 mt-2">
                      {payout >= goal
                        ? `Covers your ${formatMoney(goal)} goal.`
                        : `Covers ${Math.round((payout / goal) * 100)}% of your ${formatMoney(goal)} goal.`}
                    </p>
                  )}
                </div>
              );
            })()}
          </section>

          {/* Members */}
          <section className="space-y-3">
            <h2 className="font-semibold text-gray-900">Invite members</h2>

            {/* Selected */}
            {selectedMembers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedMembers.map(m => (
                  <div key={m._id} className="flex items-center gap-1.5 bg-[#e6f7f8] px-3 py-1.5 rounded-full">
                    <Avatar src={m.profilePicture} name={m.username} size={20} />
                    <span className="text-sm text-[#1BAEB6] font-medium">{m.username}</span>
                    <button type="button" onClick={() => removeMember(m._id)} className="text-[#1BAEB6] hover:text-red-500">
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Search */}
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input className="input pl-9" placeholder="Search users to invite..."
                value={searchQ}
                onChange={e => { setSearchQ(e.target.value); searchUsers(e.target.value); }} />
              {searching && <Spinner size={16} className="absolute right-3 top-1/2 -translate-y-1/2" />}
            </div>

            {searchRes.length > 0 && (
              <div className="card divide-y divide-gray-100">
                {searchRes.map(u => (
                  <button key={u._id} type="button" onClick={() => addMember(u)}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 text-left">
                    <Avatar src={u.profilePicture} name={u.username} size={36} />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-gray-900">{u.username}</p>
                      <p className="text-xs text-gray-500">{u.email}</p>
                    </div>
                    <Plus size={16} className="text-[#1BAEB6]" />
                  </button>
                ))}
              </div>
            )}

            <p className="text-xs text-gray-400">
              You can also invite people after the group is created using the invite code.
            </p>
          </section>

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? <Spinner size={18} className="text-white" /> : null}
            {submitting ? "Creating..." : "Create Group"}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
