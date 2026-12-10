import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/router";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, EmptyState, Spinner } from "@/components/ui";
import { MessageSquare, Send, ArrowLeft } from "lucide-react";
import { format } from "date-fns";
import toast from "react-hot-toast";

function MessageBubble({ msg, isMe }) {
  return (
    <div className={`flex gap-2 mb-3 ${isMe ? "flex-row-reverse" : "flex-row"}`}>
      <Avatar src={msg.user?.profilePicture} name={msg.user?.username} size={28} className="flex-shrink-0 mt-1" />
      <div className={`max-w-[75%] ${isMe ? "items-end" : "items-start"} flex flex-col`}>
        {!isMe && <p className="text-xs text-gray-500 mb-1 ml-1">{msg.user?.username}</p>}
        <div className={`px-3.5 py-2.5 rounded-2xl text-sm ${
          isMe ? "bg-[#1BAEB6] text-white rounded-tr-sm" : "bg-white text-gray-900 border border-gray-100 rounded-tl-sm shadow-sm"
        }`}>
          {msg.message || msg.content}
        </div>
        <p className={`text-[10px] mt-1 text-gray-400 ${isMe ? "mr-1" : "ml-1"}`}>
          {msg.createdAt ? format(new Date(msg.createdAt), "h:mm a") : ""}
        </p>
      </div>
    </div>
  );
}

export default function ChatsPage() {
  const { user, loading } = useAuth();
  const socket = useSocket();
  const router = useRouter();
  const { groupId } = router.query;

  const [groups, setGroups]         = useState([]);
  const [selectedGroup, setSelected] = useState(null);
  const [messages, setMessages]      = useState([]);
  const [text, setText]              = useState("");
  const [sending, setSending]        = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [fetching, setFetching]      = useState(true);
  const endRef = useRef(null);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user) return;
    api.myGroups()
      .then(res => {
        const d = res.data;
        const arr = Array.isArray(d) ? d : (d?.data || []);
        setGroups(arr);
        if (groupId) setSelected(arr.find(g => g._id === groupId) || arr[0]);
        else if (arr.length) setSelected(arr[0]);
      })
      .catch(console.error)
      .finally(() => setFetching(false));
  }, [user, groupId]);

  useEffect(() => {
    if (!selectedGroup) return;
    setLoadingMsgs(true);
    api.getGroupChat(selectedGroup._id)
      .then(res => {
        const events = res.data || [];
        setMessages(events.filter(e => e.type === "message"));
      })
      .catch(console.error)
      .finally(() => setLoadingMsgs(false));

    if (socket) {
      const groupId = selectedGroup._id;
      const onMessage = (msg) => {
        // The socket is in one room at a time, but guard anyway
        if (msg.groupId === groupId) setMessages(m => [...m, msg]);
      };
      socket.emit("joinRoom", groupId);
      socket.on("newGroupMessage", onMessage);
      return () => {
        socket.emit("leaveRoom", groupId);
        socket.off("newGroupMessage", onMessage);
      };
    }
  }, [selectedGroup, socket]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || !selectedGroup || sending) return;
    setSending(true);
    try {
      await api.sendGroupMessage(selectedGroup._id, { message: text.trim() });
      setText("");
    } catch (err) {
      toast.error(err.message || "Message not sent");
    } finally {
      setSending(false);
    }
  };

  if (loading || fetching) return <PageLoader />;

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      {/* Sidebar - group list */}
      <div className={`${selectedGroup ? "hidden md:flex" : "flex"} flex-col w-full md:w-72 bg-white border-r border-gray-100 flex-shrink-0`}>
        {/* Desktop nav */}
        <div className="hidden md:block">
          {/* Sidebar logo area */}
        </div>

        <div className="p-4 border-b border-gray-100">
          <h1 className="font-bold text-gray-900 text-lg">Messages</h1>
          <p className="text-xs text-gray-500 mt-0.5">Group chats</p>
        </div>

        <div className="flex-1 overflow-y-auto">
          {groups.length === 0 ? (
            <EmptyState icon={MessageSquare} title="No groups yet"
              description="Join a group to start messaging" />
          ) : (
            groups.map(g => (
              <button key={g._id} onClick={() => setSelected(g)}
                className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                  selectedGroup?._id === g._id ? "bg-[#e6f7f8]" : "hover:bg-gray-50"
                }`}
              >
                <div className="w-11 h-11 rounded-xl bg-[#1BAEB6]/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-[#1BAEB6] font-bold text-sm">{g.name?.[0]}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 text-sm truncate">{g.name}</p>
                  <p className="text-xs text-gray-400 truncate">{g.users?.length} members</p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Chat area */}
      {selectedGroup ? (
        <div className="flex-1 flex flex-col min-w-0">
          {/* Chat header */}
          <div className="flex items-center gap-3 px-4 py-3 bg-white border-b border-gray-100 flex-shrink-0">
            <button onClick={() => setSelected(null)} className="md:hidden p-1.5 rounded-lg hover:bg-gray-100">
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-[#e6f7f8] flex items-center justify-center">
              <span className="text-[#1BAEB6] font-bold text-sm">{selectedGroup.name?.[0]}</span>
            </div>
            <div>
              <p className="font-semibold text-gray-900 text-sm">{selectedGroup.name}</p>
              <p className="text-xs text-gray-400">{selectedGroup.users?.length} members</p>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {loadingMsgs ? (
              <div className="flex justify-center pt-8"><Spinner /></div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <MessageSquare size={32} className="text-gray-300 mb-3" />
                <p className="text-gray-400 text-sm">No messages yet. Say hi!</p>
              </div>
            ) : (
              messages.map((msg, i) => (
                <MessageBubble key={i} msg={msg}
                  isMe={msg.user?._id === user?.userId || msg.user?.id === user?.userId} />
              ))
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form onSubmit={send} className="flex items-center gap-2 px-4 py-3 bg-white border-t border-gray-100">
            <input
              className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BAEB6] focus:border-transparent"
              placeholder="Type a message..."
              value={text}
              onChange={e => setText(e.target.value)}
              maxLength={2000}
            />
            <button type="submit" disabled={!text.trim() || sending}
              className="w-10 h-10 rounded-xl bg-[#1BAEB6] flex items-center justify-center flex-shrink-0 hover:bg-[#158e95] disabled:opacity-50 transition-colors">
              {sending ? <Spinner size={16} className="text-white" /> : <Send size={16} className="text-white" />}
            </button>
          </form>
        </div>
      ) : (
        <div className="hidden md:flex flex-1 items-center justify-center bg-gray-50">
          <div className="text-center">
            <MessageSquare size={40} className="text-gray-300 mx-auto mb-3" />
            <p className="text-gray-400">Select a group to start chatting</p>
          </div>
        </div>
      )}
    </div>
  );
}
