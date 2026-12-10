import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, EmptyState } from "@/components/ui";
import { Users, UserX } from "lucide-react";

export default function FriendProfilePage() {
  const router = useRouter();
  const { id } = router.query;
  const { user, loading: authLoading } = useAuth();
  const [friend, setFriend] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authLoading && !user) router.push("/auth/login");
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!id || !user) return;
    api.getFriendDetails({ friendId: id })
      .then(res => setFriend(res.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id, user]);

  if (authLoading || loading) return <PageLoader />;
  if (!friend) return (
    <AppShell title="Profile" back={() => router.push("/friends")}>
      <EmptyState icon={UserX} title="User not found" description="This account may have been deleted." />
    </AppShell>
  );

  return (
    <AppShell title={friend.username} back={() => router.push("/friends")}>
      <div className="max-w-lg mx-auto px-4 py-6 space-y-5">
        {/* Profile */}
        <div className="card p-6 flex flex-col items-center text-center">
          <Avatar src={friend.profilePicture} name={friend.username || friend.fullName} size={72} className="mb-3" />
          <h1 className="text-xl font-bold text-gray-900">{friend.fullName || friend.username}</h1>
          <p className="text-sm text-gray-500">{friend.email}</p>
          {friend.country && <p className="text-xs text-gray-400 mt-1">{friend.country}</p>}
        </div>

        {/* Mutual groups */}
        {friend.groups?.length > 0 && (
          <section>
            <h2 className="font-semibold text-gray-900 mb-3">Groups you share</h2>
            <div className="space-y-2">
              {friend.groups.map(g => (
                <Link key={g.id} href={`/groups/${g.id}`}>
                  <div className="card p-3 flex items-center gap-3 hover:shadow-md transition-shadow cursor-pointer">
                    <div className="w-10 h-10 rounded-xl bg-[#e6f7f8] flex items-center justify-center">
                      <Users size={18} className="text-[#1BAEB6]" />
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900 text-sm">{g.name}</p>
                      <p className="text-xs text-gray-500">{g.memberCount}/{g.requiredMembers} members · ${g.monthlyExpense}/mo</p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
