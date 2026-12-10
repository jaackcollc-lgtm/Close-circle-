import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, EmptyState, Badge, Spinner } from "@/components/ui";
import { Users, Search, Calendar, Sparkles } from "lucide-react";
import { GOALS, goalLabel, formatMoney, formatDay } from "@/lib/format";
import toast from "react-hot-toast";

export default function DiscoverGroupsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [groups, setGroups]       = useState([]);
  const [fetching, setFetching]   = useState(true);
  const [q, setQ]                 = useState("");
  const [category, setCategory]   = useState("");
  const [maxMonthly, setMaxMonthly] = useState("");
  const [joiningId, setJoiningId] = useState(null);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  // Filters run on the server; debounce typing
  useEffect(() => {
    if (!user) return;
    const t = setTimeout(() => {
      api.availableGroups({ q: q.trim(), category, maxMonthly })
        .then(res => setGroups(res.data || []))
        .catch(console.error)
        .finally(() => setFetching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [user, q, category, maxMonthly]);

  const join = async (groupId) => {
    setJoiningId(groupId);
    try {
      await api.joinGroup({ groupId });
      toast.success("Join request sent!");
      setGroups(g => g.map(x => x._id === groupId ? { ...x, hasSentJoinRequest: true } : x));
    } catch (err) {
      toast.error(err.message || "Failed to join");
    } finally {
      setJoiningId(null);
    }
  };

  if (loading || fetching) return <PageLoader />;

  const hasInterests = (user?.interests || []).length > 0;

  return (
    <AppShell title="Discover Groups" back={() => router.push("/groups")}>
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="input pl-9" placeholder="Search by name or interest (e.g. nurses)"
            value={q} onChange={e => setQ(e.target.value)} />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select className="input py-2 text-sm" value={category} onChange={e => setCategory(e.target.value)}>
            <option value="">Any goal</option>
            {GOALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
            <input type="number" min="1" className="input py-2 pl-7 text-sm" placeholder="Max per month"
              value={maxMonthly} onChange={e => setMaxMonthly(e.target.value)} />
          </div>
        </div>

        {!hasInterests && (
          <Link href="/settings" className="block text-xs text-[#1BAEB6]">
            Add your interests in Settings to see circles that match you first →
          </Link>
        )}

        {groups.length === 0 ? (
          <EmptyState icon={Users} title="No groups match"
            description="Try a different goal or budget, or create your own circle." />
        ) : (
          <div className="space-y-3">
            {groups.map(g => {
              const members = g.users?.length || 0;
              return (
                <div key={g._id} className="card p-4">
                  <div className="flex items-start justify-between mb-2 gap-2">
                    <div className="min-w-0">
                      <Link href={`/groups/${g._id}`} className="font-semibold text-gray-900 hover:text-[#1BAEB6]">{g.name}</Link>
                      <p className="text-xs text-gray-500 mt-0.5">Saving for: {goalLabel(g.goalCategory)}</p>
                      {g.description && <p className="text-sm text-gray-500 mt-1">{g.description}</p>}
                    </div>
                    {g.matchedInterests?.length > 0 ? (
                      <Badge color="teal"><Sparkles size={11} className="mr-1" />Matches you</Badge>
                    ) : (
                      <Badge color={g.isFull ? "gray" : "teal"}>{g.isFull ? "Full" : "Open"}</Badge>
                    )}
                  </div>

                  {g.interests?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-3">
                      {g.interests.map(t => (
                        <span key={t} className={`text-[11px] px-2 py-0.5 rounded-full ${
                          g.matchedInterests?.includes(t) ? "bg-[#1BAEB6] text-white" : "bg-gray-100 text-gray-600"
                        }`}>{t}</span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm mb-4">
                    <span className="text-gray-700">
                      <strong>{formatMoney(g.monthlyExpense)}</strong> every {g.payoutIntervalDays} days
                    </span>
                    <span className="text-gray-500 text-xs">≈ {formatMoney(g.monthlyEquivalent)}/month</span>
                    <span className="flex items-center gap-1 text-gray-500 text-xs"><Users size={12} />{members}/{g.requiredMembers}</span>
                    <span className="flex items-center gap-1 text-gray-400 text-xs">
                      <Calendar size={12} />Starts {formatDay(g.startDate, { month: "short", day: "numeric" })}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex -space-x-1.5">
                      {(g.users || []).slice(0, 5).map((u, i) => (
                        <Avatar key={i} src={u.profilePicture} name={u.username} size={28} className="border-2 border-white" />
                      ))}
                    </div>
                    {!g.isFull && (
                      <button
                        onClick={() => join(g._id)}
                        disabled={g.hasSentJoinRequest || joiningId === g._id}
                        className="flex items-center gap-1.5 px-4 py-2 bg-[#1BAEB6] text-white text-sm font-medium rounded-xl hover:bg-[#158e95] disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {joiningId === g._id ? <Spinner size={14} className="text-white" /> : null}
                        {g.hasSentJoinRequest ? "Requested" : joiningId === g._id ? "Joining..." : "Request to join"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
