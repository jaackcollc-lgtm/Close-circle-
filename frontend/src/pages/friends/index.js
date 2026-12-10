import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, EmptyState, Spinner } from "@/components/ui";
import { Search, UserPlus, UserCheck, X } from "lucide-react";
import toast from "react-hot-toast";

export default function FriendsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [friends, setFriends]     = useState([]);
  const [searchQ, setSearchQ]     = useState("");
  const [searchRes, setSearchRes] = useState([]);
  const [searching, setSearching] = useState(false);
  const [fetching, setFetching]   = useState(true);
  const [actionId, setActionId]   = useState(null);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user) return;
    api.getMe()
      .then(res => setFriends(res.data?.friends || []))
      .catch(console.error)
      .finally(() => setFetching(false));
  }, [user]);

  const doSearch = async (q) => {
    if (q.trim().length < 2) { setSearchRes([]); return; }
    setSearching(true);
    try {
      const res = await api.searchFriends(q);
      setSearchRes(res.data || []);
    } catch { setSearchRes([]); }
    finally { setSearching(false); }
  };

  const sendRequest = async (receiverId) => {
    setActionId(receiverId);
    try {
      await api.sendFriendRequest({ receiverId });
      toast.success("Friend request sent!");
      setSearchRes(r => r.map(u => u._id === receiverId ? { ...u, isFriendRequestSent: true } : u));
    } catch (err) {
      toast.error(err.message || "Failed to send request");
    } finally {
      setActionId(null);
    }
  };

  const removeFriend = async (friendId) => {
    try {
      await api.removeFriend({ friendId });
      setFriends(f => f.filter(x => x._id !== friendId));
      toast.success("Friend removed");
    } catch (err) {
      toast.error(err.message || "Failed to remove friend");
    }
  };

  if (loading || fetching) return <PageLoader />;

  const displayFriends = searchQ ? [] : friends;

  return (
    <AppShell title="Friends">
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Search */}
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="input pl-9" placeholder="Search by name or exact email..."
            value={searchQ}
            onChange={e => { setSearchQ(e.target.value); doSearch(e.target.value); }} />
          {searching && <Spinner size={16} className="absolute right-3 top-1/2 -translate-y-1/2" />}
        </div>

        {/* Search results */}
        {searchQ && (
          <section>
            <h2 className="font-semibold text-gray-900 mb-3">Search results</h2>
            {searchRes.length === 0 && !searching ? (
              <p className="text-sm text-gray-400 text-center py-6">
                {searchQ.trim().length < 2 ? "Type at least 2 characters" : `No users found for "${searchQ}"`}
              </p>
            ) : (
              <div className="space-y-2">
                {searchRes.map(u => (
                  <div key={u._id} className="card p-3 flex items-center gap-3">
                    <Avatar src={u.profilePicture} name={u.username} size={44} />
                    <div className="flex-1">
                      <p className="font-medium text-gray-900 text-sm">{u.username}</p>
                      <p className="text-xs text-gray-500">{u.email}</p>
                    </div>
                    {u.isFriend ? (
                      <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                        <UserCheck size={14} /> Friends
                      </span>
                    ) : u.isFriendRequestSent ? (
                      <span className="text-xs text-gray-400">Request sent</span>
                    ) : (
                      <button onClick={() => sendRequest(u._id)} disabled={actionId === u._id}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1BAEB6] text-white text-xs font-medium rounded-xl hover:bg-[#158e95] disabled:opacity-50">
                        {actionId === u._id ? <Spinner size={12} className="text-white" /> : <UserPlus size={12} />}
                        Add
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Friends list */}
        {!searchQ && (
          <section>
            <h2 className="font-semibold text-gray-900 mb-3">My Friends ({friends.length})</h2>
            {friends.length === 0 ? (
              <EmptyState icon={UserPlus} title="No friends yet"
                description="Search for people you know and send them a friend request."
              />
            ) : (
              <div className="space-y-2">
                {friends.map(f => (
                  <div key={f._id} className="card p-3 flex items-center gap-3">
                    <Link href={`/friends/${f._id}`}>
                      <Avatar src={f.profilePicture} name={f.username} size={44} className="cursor-pointer" />
                    </Link>
                    <div className="flex-1 min-w-0">
                      <Link href={`/friends/${f._id}`}>
                        <p className="font-medium text-gray-900 text-sm hover:text-[#1BAEB6] truncate">{f.username}</p>
                      </Link>
                      <p className="text-xs text-gray-500 truncate">{f.email}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => removeFriend(f._id)}
                        className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center hover:bg-red-50 group">
                        <X size={14} className="text-gray-400 group-hover:text-red-400" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
