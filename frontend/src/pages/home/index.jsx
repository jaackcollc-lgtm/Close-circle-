import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, EmptyState, Card } from "@/components/ui";
import { Plus, Users, Bell, Settings, Copy, ChevronRight } from "lucide-react";
import toast from "react-hot-toast";

function SummaryCard({ amount, username }) {
  return (
    <div className="relative overflow-hidden rounded-2xl p-6 text-white" style={{background: "linear-gradient(135deg, #1BAEB6 0%, #0a6e74 100%)"}}>
      <div className="absolute top-0 right-0 w-40 h-40 rounded-full bg-white/5 -translate-y-1/2 translate-x-1/4" />
      <div className="absolute bottom-0 left-0 w-32 h-32 rounded-full bg-white/5 translate-y-1/2 -translate-x-1/4" />
      <p className="text-white/70 text-sm mb-1">Total contributed</p>
      <h2 className="text-4xl font-bold mb-4">${(amount || 0).toLocaleString()}</h2>
      <p className="text-white/80 text-sm">Welcome back, <span className="font-semibold text-white">{username}</span></p>
    </div>
  );
}

function GroupCard({ group }) {
  const memberCount = group.users?.length || 0;
  const maxMembers = group.requiredMembers || 0;
  const pct = maxMembers ? (memberCount / maxMembers) * 100 : 0;

  return (
    <Link href={`/groups/${group._id}`}>
      <div className="card p-4 min-w-[200px] max-w-[220px] cursor-pointer hover:shadow-md transition-shadow">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-lg bg-[#e6f7f8] flex items-center justify-center">
            <Users size={16} className="text-[#1BAEB6]" />
          </div>
          <span className="font-medium text-sm text-gray-900 truncate">{group.name}</span>
        </div>
        <p className="text-2xl font-bold text-gray-900 mb-1">${group.monthlyExpense}</p>
        <p className="text-xs text-gray-500 mb-3">per payout</p>
        <div className="w-full bg-gray-100 rounded-full h-1.5">
          <div className="bg-[#1BAEB6] h-1.5 rounded-full" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-xs text-gray-400 mt-1.5">{memberCount}/{maxMembers} members</p>
      </div>
    </Link>
  );
}

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [data, setData] = useState(null);
  const [contributed, setContributed] = useState(0);
  const [dueCount, setDueCount] = useState(0);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      api.getMe().then(res => setData(res.data)),
      api.getTransactions().then(res =>
        setContributed((res.data || []).filter(t => t.type === "payment").reduce((sum, t) => sum + t.amount, 0))
      ),
      api.getPaymentsDue().then(res => setDueCount(res.data?.paymentsDue?.length || 0)),
    ])
      .catch(console.error)
      .finally(() => setFetching(false));
  }, [user]);

  const handleInvite = async () => {
    try {
      const res = await api.inviteUser();
      const link = res.data?.inviteLink;
      if (!link) throw new Error();
      await navigator.clipboard.writeText(link);
      toast.success("Invite link copied!");
    } catch { toast.error("Failed to generate invite link"); }
  };

  if (loading || fetching || !user) return <PageLoader />;

  const groups = data?.groups || [];
  const friends = data?.friends || [];

  return (
    <AppShell
      action={
        <div className="flex items-center gap-2">
          <Link href="/notifications">
            <button className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center">
              <Bell size={18} className="text-gray-600" />
            </button>
          </Link>
          <Link href="/settings">
            <button className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center">
              <Settings size={18} className="text-gray-600" />
            </button>
          </Link>
        </div>
      }
    >
      <div className="px-4 py-6 max-w-2xl mx-auto space-y-6">
        {/* Balance */}
        <SummaryCard amount={contributed} username={data?.username || user?.username} />

        {dueCount > 0 && (
          <Link href="/settings/payment">
            <div className="card p-4 flex items-center justify-between border-l-4 border-l-amber-400 cursor-pointer hover:shadow-md">
              <p className="text-sm font-medium text-gray-900">
                You have {dueCount} payment{dueCount > 1 ? "s" : ""} due
              </p>
              <span className="text-sm text-[#1BAEB6] flex items-center gap-1">Pay now <ChevronRight size={14} /></span>
            </div>
          </Link>
        )}

        {data && !data.stripeAccountInfo?.payoutsEnabled && (
          <Link href="/settings">
            <div className="card p-4 cursor-pointer hover:shadow-md">
              <p className="text-sm font-medium text-gray-900">Set up payouts</p>
              <p className="text-xs text-gray-500 mt-0.5">Connect a bank account so you can receive the pot on your turn.</p>
            </div>
          </Link>
        )}

        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-3">
          <Link href="/create-group">
            <button className="btn-primary h-12 text-sm">
              <Plus size={18} /> New Group
            </button>
          </Link>
          <button onClick={handleInvite} className="btn-secondary h-12 text-sm">
            <Copy size={16} /> Invite Friends
          </button>
        </div>

        {/* Groups */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-900">My Groups</h2>
            <Link href="/groups" className="text-sm text-[#1BAEB6] flex items-center gap-1">
              See all <ChevronRight size={14} />
            </Link>
          </div>
          {groups.length === 0 ? (
            <EmptyState icon={Users} title="No groups yet"
              description="Create a savings group or join one to get started."
              action={<Link href="/create-group"><button className="btn-primary max-w-[200px] text-sm h-10">Create a group</button></Link>} />
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
              {groups.map(g => <GroupCard key={g._id} group={g} />)}
            </div>
          )}
        </section>

        {/* Recent Activity */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-900">Friends</h2>
            <Link href="/friends" className="text-sm text-[#1BAEB6] flex items-center gap-1">
              See all <ChevronRight size={14} />
            </Link>
          </div>
          {friends.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="text-gray-500 text-sm">No friends yet.</p>
              <Link href="/friends">
                <button className="mt-3 text-sm text-[#1BAEB6] font-medium">Find people</button>
              </Link>
            </Card>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {friends.slice(0, 8).map(f => (
                <Link key={f._id} href={`/friends/${f._id}`}>
                  <div className="flex flex-col items-center gap-1.5">
                    <Avatar src={f.profilePicture} name={f.username} size={48} />
                    <span className="text-xs text-gray-600 max-w-[52px] truncate text-center">{f.username}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
