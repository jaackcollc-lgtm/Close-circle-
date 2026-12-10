import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, EmptyState, Spinner, Badge } from "@/components/ui";
import { Bell, Users, UserPlus, DollarSign, Check, X, RefreshCw } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import toast from "react-hot-toast";

const TABS = ["all", "requests", "general", "balance"];

function NotificationItem({ notif, onAction, onRead }) {
  const [acting, setActing] = useState(false);

  const handleAction = async (response) => {
    setActing(true);
    await onAction(notif, response);
    setActing(false);
  };

  const icon = notif.type === "Request"
    ? <UserPlus size={16} className="text-[#1BAEB6]" />
    : notif.type === "Balance"
    ? <DollarSign size={16} className="text-green-500" />
    : <Bell size={16} className="text-gray-400" />;

  const isRequest = notif.type === "Request" && (notif.groupJoinRequest || notif.friendRequest || notif.swapMonthsRequest);
  const isUnread = !notif.isRead;

  return (
    <div
      className={`card p-4 cursor-pointer transition-all ${isUnread ? "border-l-4 border-l-[#1BAEB6]" : ""}`}
      onClick={() => !isUnread ? null : onRead(notif._id)}
    >
      <div className="flex gap-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
          notif.type === "Request" ? "bg-[#e6f7f8]" : notif.type === "Balance" ? "bg-green-50" : "bg-gray-100"
        }`}>
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium text-gray-900 text-sm">{notif.title}</p>
            {isUnread && <div className="w-2 h-2 rounded-full bg-[#1BAEB6] flex-shrink-0 mt-1.5" />}
          </div>
          <p className="text-sm text-gray-500 mt-0.5">{notif.message}</p>
          {notif.createdAt && (
            <p className="text-xs text-gray-400 mt-1">
              {formatDistanceToNow(new Date(notif.createdAt), { addSuffix: true })}
            </p>
          )}

          {/* Action buttons for request-type notifications */}
          {isRequest && (
            <div className="flex gap-2 mt-3">
              <button
                onClick={(e) => { e.stopPropagation(); handleAction("accepted"); }}
                disabled={acting}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1BAEB6] text-white text-xs font-medium rounded-xl hover:bg-[#158e95] disabled:opacity-50"
              >
                {acting ? <Spinner size={12} className="text-white" /> : <Check size={12} />}
                Accept
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); handleAction("denied"); }}
                disabled={acting}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 text-xs font-medium rounded-xl hover:bg-red-50 hover:text-red-500 disabled:opacity-50"
              >
                <X size={12} /> Decline
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function NotificationsPage() {
  const { user, loading } = useAuth();
  const socket = useSocket();
  const router = useRouter();
  const [notifs, setNotifs]     = useState({ general: [], balance: [], requests: [] });
  const [fetching, setFetching] = useState(true);
  const [tab, setTab]           = useState("all");

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  const loadNotifs = async () => {
    try {
      const res = await api.getNotifications();
      setNotifs(res.data || { general: [], balance: [], requests: [] });
    } catch (err) {
      console.error(err);
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => { if (user) loadNotifs(); }, [user]);

  useEffect(() => {
    if (!socket) return;
    socket.on("groupJoinRequest",       () => loadNotifs());
    socket.on("friendRequest",          () => loadNotifs());
    socket.on("friendRequestResponse",  () => loadNotifs());
    return () => {
      socket.off("groupJoinRequest");
      socket.off("friendRequest");
      socket.off("friendRequestResponse");
    };
  }, [socket]);

  const handleAction = async (notif, response) => {
    try {
      if (notif.groupJoinRequest) {
        await api.respondJoinRequest({ requestId: notif.groupJoinRequest._id || notif.groupJoinRequest, response });
      } else if (notif.friendRequest) {
        await api.respondFriendRequest({ requestId: notif.friendRequest._id || notif.friendRequest, response });
      } else if (notif.swapMonthsRequest) {
        await api.handleSwapRequest({ notificationId: notif._id, response });
      }
      toast.success(response === "accepted" ? "Accepted!" : "Declined");
      loadNotifs();
    } catch (err) {
      toast.error(err.message || "Action failed");
    }
  };

  const markRead = async (id) => {
    try {
      await api.markAsRead({ notificationId: id });
      loadNotifs();
    } catch {}
  };

  if (loading || fetching) return <PageLoader />;

  const all = [...notifs.general, ...notifs.balance, ...notifs.requests]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const displayed = tab === "all" ? all
    : tab === "requests" ? notifs.requests
    : tab === "balance"  ? notifs.balance
    : notifs.general;

  const unreadCount = all.filter(n => !n.isRead).length;

  return (
    <AppShell title={`Notifications${unreadCount ? ` (${unreadCount})` : ""}`}
      action={
        <button onClick={loadNotifs} className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center">
          <RefreshCw size={16} className="text-gray-600" />
        </button>
      }
    >
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
          {TABS.map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`flex-1 py-2 text-xs font-medium rounded-lg capitalize transition-all ${
                tab === t ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {t}
              {t !== "all" && notifs[t === "requests" ? "requests" : t]?.filter(n => !n.isRead).length > 0 && (
                <span className="ml-1 bg-[#1BAEB6] text-white text-[10px] px-1.5 py-0.5 rounded-full">
                  {notifs[t === "requests" ? "requests" : t].filter(n => !n.isRead).length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Notifications */}
        {displayed.length === 0 ? (
          <EmptyState icon={Bell} title="No notifications"
            description="You're all caught up! Notifications will appear here." />
        ) : (
          <div className="space-y-2">
            {displayed.map(n => (
              <NotificationItem key={n._id} notif={n} onAction={handleAction} onRead={markRead} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
