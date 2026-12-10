import Link from "next/link";
import { useRouter } from "next/router";
import { Home, Users, MessageSquare, Bell, Settings, UserPlus, CreditCard, LogOut } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Avatar } from "@/components/ui";

const NAV = [
  { href: "/home",          icon: Home,          label: "Home" },
  { href: "/groups",        icon: Users,          label: "Groups" },
  { href: "/friends",       icon: UserPlus,       label: "Friends" },
  { href: "/chats",         icon: MessageSquare,  label: "Chats" },
  { href: "/notifications", icon: Bell,           label: "Alerts" },
  { href: "/settings",      icon: Settings,       label: "Settings" },
];

function Sidebar() {
  const { user, logout } = useAuth();
  const router = useRouter();

  return (
    <aside className="hidden md:flex flex-col w-20 bg-white border-r border-gray-100 min-h-screen py-6 items-center gap-1 sticky top-0 h-screen">
      {/* Logo */}
      <Link href="/home" className="mb-6">
        <div className="w-10 h-10 rounded-xl bg-[#1BAEB6] flex items-center justify-center">
          <span className="text-white font-bold text-sm">CC</span>
        </div>
      </Link>

      {/* Nav items */}
      <nav className="flex flex-col gap-1 flex-1">
        {NAV.map(({ href, icon: Icon, label }) => {
          const active = router.pathname.startsWith(href);
          return (
            <Link key={href} href={href} title={label}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
                active ? "bg-[#e6f7f8] text-[#1BAEB6]" : "text-gray-400 hover:bg-gray-50 hover:text-gray-600"
              }`}>
                <Icon size={22} />
              </div>
            </Link>
          );
        })}
      </nav>

      {/* User + Logout */}
      <div className="flex flex-col items-center gap-3 mt-auto">
        <Link href="/settings">
          <Avatar src={user?.profilePicture} name={user?.username || user?.fullName} size={36} />
        </Link>
        <button onClick={logout} title="Log out" className="w-10 h-10 rounded-xl text-gray-400 hover:bg-red-50 hover:text-red-500 flex items-center justify-center transition-colors">
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
}

function BottomNav() {
  const router = useRouter();

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-40 safe-area-pb">
      <div className="flex items-center justify-around px-2 py-1">
        {NAV.slice(0, 5).map(({ href, icon: Icon, label }) => {
          const active = router.pathname.startsWith(href);
          return (
            <Link key={href} href={href}>
              <div className={`flex flex-col items-center gap-0.5 py-2 px-3 rounded-xl transition-colors ${
                active ? "text-[#1BAEB6]" : "text-gray-400"
              }`}>
                <Icon size={22} strokeWidth={active ? 2.5 : 1.8} />
                <span className={`text-[10px] font-medium ${active ? "text-[#1BAEB6]" : "text-gray-400"}`}>{label}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export default function AppShell({ children, title, back, action }) {
  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen">
        {/* Mobile header */}
        {(title || back || action) && (
          <header className="md:hidden flex items-center justify-between px-4 py-3 bg-white border-b border-gray-100 sticky top-0 z-30">
            <div className="flex items-center gap-3">
              {back && (
                <button onClick={back} className="p-1.5 rounded-lg hover:bg-gray-100">
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <path d="M12.5 15L7.5 10L12.5 5" stroke="#374151" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>
              )}
              {title && <h1 className="font-semibold text-gray-900">{title}</h1>}
            </div>
            {action && <div>{action}</div>}
          </header>
        )}

        <main className="flex-1 pb-20 md:pb-0">
          {children}
        </main>

        <BottomNav />
      </div>
    </div>
  );
}
