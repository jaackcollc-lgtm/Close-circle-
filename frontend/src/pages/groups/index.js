import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, EmptyState, Card, Spinner, Badge, Modal } from "@/components/ui";
import { Plus, Users, Search, LinkIcon, ChevronRight, Calendar, DollarSign } from "lucide-react";
import { format } from "date-fns";
import toast from "react-hot-toast";

export default function GroupsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [groups, setGroups]       = useState([]);
  const [fetching, setFetching]   = useState(true);
  const [search, setSearch]       = useState("");
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [inviteCode, setInviteCode]       = useState("");
  const [joining, setJoining]            = useState(false);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user) return;
    api.myGroups()
      .then(res => {
        const d = res.data;
        const arr = Array.isArray(d) ? d : (d?.data || d?.groups || []);
        setGroups(arr);
      })
      .catch(console.error)
      .finally(() => setFetching(false));
  }, [user]);

  const joinByCode = async () => {
    if (!inviteCode.trim()) return;
    setJoining(true);
    try {
      await api.joinByCode({ inviteCode: inviteCode.trim().toUpperCase() });
      toast.success("Join request sent!");
      setShowCodeModal(false);
      setInviteCode("");
    } catch (err) {
      toast.error(err.message || "Invalid code");
    } finally {
      setJoining(false);
    }
  };

  if (loading || fetching) return <PageLoader />;

  const filtered = groups.filter(g => g.name?.toLowerCase().includes(search.toLowerCase()));

  return (
    <AppShell title="Groups"
      action={
        <Link href="/create-group">
          <button className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1BAEB6] text-white text-sm font-medium rounded-xl">
            <Plus size={16} /> New
          </button>
        </Link>
      }
    >
      <div className="px-4 py-6 max-w-2xl mx-auto space-y-4">
        {/* Search + actions */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className="input pl-9 py-2.5 text-sm" placeholder="Search groups..."
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <button onClick={() => setShowCodeModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 text-gray-700 text-sm font-medium rounded-xl hover:bg-gray-200">
            <LinkIcon size={15} /> Code
          </button>
        </div>

        {/* Discover link */}
        <Link href="/groups/discover">
          <div className="card p-4 flex items-center justify-between cursor-pointer hover:shadow-md transition-shadow">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#e6f7f8] flex items-center justify-center">
                <Search size={18} className="text-[#1BAEB6]" />
              </div>
              <div>
                <p className="font-medium text-gray-900 text-sm">Discover groups</p>
                <p className="text-xs text-gray-500">Browse and join open savings groups</p>
              </div>
            </div>
            <ChevronRight size={18} className="text-gray-400" />
          </div>
        </Link>

        {/* Group list */}
        <div className="space-y-3">
          <h2 className="font-semibold text-gray-900">My Groups ({groups.length})</h2>
          {filtered.length === 0 ? (
            <EmptyState icon={Users} title="No groups yet"
              description="Create a group or join one using an invite code."
              action={
                <div className="flex gap-3">
                  <Link href="/create-group">
                    <button className="btn-primary max-w-[150px] text-sm h-10">Create</button>
                  </Link>
                  <button onClick={() => setShowCodeModal(true)} className="btn-secondary max-w-[150px] text-sm h-10">
                    Join by code
                  </button>
                </div>
              }
            />
          ) : (
            filtered.map(g => {
              const members = g.users?.length || 0;
              const max = g.requiredMembers || 0;
              const pct = max ? (members / max) * 100 : 0;
              const isFull = members >= max;
              return (
                <Link key={g._id} href={`/groups/${g._id}`}>
                  <div className="card p-4 cursor-pointer hover:shadow-md transition-all active:scale-[0.99]">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-[#e6f7f8] flex items-center justify-center flex-shrink-0">
                          <Users size={20} className="text-[#1BAEB6]" />
                        </div>
                        <div>
                          <p className="font-semibold text-gray-900">{g.name}</p>
                          <p className="text-xs text-gray-500">{g.description || "Savings group"}</p>
                        </div>
                      </div>
                      <Badge color={isFull ? "green" : "teal"}>{isFull ? "Full" : "Open"}</Badge>
                    </div>

                    <div className="flex items-center justify-between text-sm mb-3">
                      <div className="flex items-center gap-1 text-gray-600">
                        <DollarSign size={14} />
                        <span className="font-semibold">${g.monthlyExpense}</span>
                        <span className="text-gray-400">/month</span>
                      </div>
                      {g.startDate && (
                        <div className="flex items-center gap-1 text-gray-400 text-xs">
                          <Calendar size={12} />
                          {format(new Date(g.startDate), "MMM d, yyyy")}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex -space-x-2">
                        {(g.users || []).slice(0, 4).map((u, i) => (
                          <Avatar key={i} src={u.profilePicture} name={u.username} size={24}
                            className="border-2 border-white" />
                        ))}
                      </div>
                      <div className="flex-1 ml-1">
                        <div className="w-full bg-gray-100 rounded-full h-1.5">
                          <div className="bg-[#1BAEB6] h-1.5 rounded-full transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <span className="text-xs text-gray-500">{members}/{max}</span>
                    </div>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </div>

      {/* Join by code modal */}
      <Modal open={showCodeModal} onClose={() => setShowCodeModal(false)} title="Join by invite code">
        <p className="text-sm text-gray-500 mb-4">Enter the 6-character code shared by the group admin.</p>
        <input className="input uppercase tracking-widest text-center text-lg font-bold mb-4"
          placeholder="ABC123" maxLength={6}
          value={inviteCode} onChange={e => setInviteCode(e.target.value.toUpperCase())} />
        <button onClick={joinByCode} disabled={joining || inviteCode.length < 6} className="btn-primary">
          {joining ? <Spinner size={18} className="text-white" /> : null}
          {joining ? "Joining..." : "Join Group"}
        </button>
      </Modal>
    </AppShell>
  );
}
