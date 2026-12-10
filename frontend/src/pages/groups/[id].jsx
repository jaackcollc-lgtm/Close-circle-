import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import AppShell from "@/components/layout/AppShell";
import { Avatar, PageLoader, Badge, Modal, Spinner } from "@/components/ui";
import {
  Settings, Copy, DollarSign, Check, X, MessageSquare, Play
} from "lucide-react";
import { formatDay, formatMoney, HOLIDAY_COUNTRIES, goalLabel } from "@/lib/format";
import toast from "react-hot-toast";

export default function GroupDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const { user, loading } = useAuth();
  const [group, setGroup]     = useState(null);
  const [fetching, setFetching] = useState(true);
  const [tab, setTab]         = useState("members");
  const [showSettings, setShowSettings] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.push("/auth/login");
  }, [user, loading, router]);

  const [busy, setBusy] = useState(false);

  const savePayoutSettings = async (changes) => {
    const previous = group;
    setGroup((g) => ({ ...g, ...changes })); // show the change immediately
    setBusy(true);
    try {
      await api.updatePayoutSettings({ groupId: id, ...changes });
      toast.success("Payout settings saved");
      await fetchGroup();
    } catch (err) {
      setGroup(previous);
      toast.error(err.message || "Couldn't save settings");
    } finally { setBusy(false); }
  };

  const requestJoin = async () => {
    setBusy(true);
    try {
      await api.joinGroup({ groupId: id });
      toast.success("Join request sent!");
      fetchGroup();
    } catch (err) {
      toast.error(err.message || "Failed to send request");
    } finally { setBusy(false); }
  };

  const leaveOrDelete = async () => {
    const admin = group.admin?.id === user?.userId;
    if (!window.confirm(admin ? "Delete this group for everyone?" : "Leave this group?")) return;
    setBusy(true);
    try {
      if (admin) await api.deleteGroup({ groupId: id });
      else await api.leaveGroup({ groupId: id });
      toast.success(admin ? "Group deleted" : "You left the group");
      router.push("/groups");
    } catch (err) {
      toast.error(err.message || "Action failed");
    } finally { setBusy(false); }
  };

  const fetchGroup = async () => {
    if (!id) return;
    try {
      const res = await api.getGroup(id);
      setGroup(res.data);
    } catch (err) {
      toast.error("Failed to load group");
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => { if (id && user) fetchGroup(); }, [id, user]);

  const copyInviteCode = async () => {
    try {
      const res = await api.getInviteCode(id);
      const code = res.data?.inviteCode;
      await navigator.clipboard.writeText(code);
      toast.success(`Code "${code}" copied!`);
    } catch { toast.error("Couldn't get invite code"); }
  };

  const startPayouts = async () => {
    setStarting(true);
    try {
      await api.startPayouts({ groupId: id });
      toast.success("Payouts started!");
      fetchGroup();
    } catch (err) {
      toast.error(err.message || "Failed to start payouts");
    } finally {
      setStarting(false);
    }
  };

  const respondToRequest = async (requestId, response) => {
    try {
      await api.respondJoinRequest({ requestId, response });
      toast.success(response === "accepted" ? "Member added!" : "Request denied");
      fetchGroup();
    } catch (err) {
      toast.error(err.message || "Action failed");
    }
  };

  if (loading || (fetching && !group)) return <PageLoader />;
  if (!group) return (
    <AppShell title="Group" back={() => router.push("/groups")}>
      <div className="text-center py-20 text-gray-500 text-sm">This group could not be found.</div>
    </AppShell>
  );

  if (group.isMember === false) {
    const count = group.memberCount || 0;
    const full = count >= group.requiredMembers;
    return (
      <AppShell title={group.name} back={() => router.push("/groups/discover")}>
        <div className="max-w-2xl mx-auto px-4 py-6">
          <div className="card p-5 space-y-4">
            <div>
              <h1 className="text-xl font-bold text-gray-900">{group.name}</h1>
              {group.description && <p className="text-sm text-gray-500 mt-0.5">{group.description}</p>}
              <p className="text-xs text-gray-400 mt-1">Saving for: {goalLabel(group.goalCategory)} · Admin: {group.admin?.username}</p>
              {group.interests?.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {group.interests.map(t => <span key={t} className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{t}</span>)}
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div><p className="text-xl font-bold">${group.monthlyExpense}</p><p className="text-xs text-gray-500">≈ {formatMoney(group.monthlyEquivalent)}/mo</p></div>
              <div><p className="text-xl font-bold">{count}/{group.requiredMembers}</p><p className="text-xs text-gray-500">members</p></div>
              <div><p className="text-xl font-bold">{group.payoutIntervalDays}d</p><p className="text-xs text-gray-500">interval</p></div>
            </div>
            {!group.payoutStarted && !full && (
              <button onClick={requestJoin} disabled={busy || group.hasSentJoinRequest} className="btn-primary">
                {group.hasSentJoinRequest ? "Request sent" : busy ? "Sending..." : "Request to join"}
              </button>
            )}
          </div>
        </div>
      </AppShell>
    );
  }

  const isAdmin = group.admin?.id === user?.userId || group.admin?._id === user?.userId;
  const members = group.users || [];
  const payments = group.payments || [];
  const payout = group.payoutSchedule || [];
  const isFull = members.length >= group.requiredMembers;

  const TABS = ["members", "payments", "schedule"];

  return (
    <AppShell
      back={() => router.push("/groups")}
      title={group.name}
      action={
        <button onClick={() => setShowSettings(true)} title="Group settings"
          className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center">
          <Settings size={18} className="text-gray-600" />
        </button>
      }
    >
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Header card */}
        <div className="card p-5">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h1 className="text-xl font-bold text-gray-900">{group.name}</h1>
              {group.description && <p className="text-sm text-gray-500 mt-0.5">{group.description}</p>}
            </div>
            <Badge color={isFull ? "green" : "teal"}>{isFull ? "Full" : `${members.length}/${group.requiredMembers}`}</Badge>
          </div>

          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-xl font-bold text-gray-900">${group.monthlyExpense}</p>
              <p className="text-xs text-gray-500">per payout</p>
            </div>
            <div>
              <p className="text-xl font-bold text-gray-900">
                {formatMoney(group.payoutAmount ?? group.monthlyExpense * (group.requiredMembers - 1) * 0.95)}
              </p>
              <p className="text-xs text-gray-500">each payout (after 5% fee)</p>
            </div>
            <div>
              <p className="text-xl font-bold text-gray-900">{group.payoutIntervalDays || 30}d</p>
              <p className="text-xs text-gray-500">payout interval</p>
            </div>
          </div>

          {group.homeCurrencyEstimate && (
            <p className="text-xs text-gray-500 mt-3 text-center">
              ≈ {formatMoney(group.homeCurrencyEstimate.amount, group.homeCurrencyEstimate.currency)}
              {formatMoney(1, group.homeCurrencyEstimate.currency).includes(group.homeCurrencyEstimate.currency) ? "" : ` ${group.homeCurrencyEstimate.currency}`}
              {" "}at today's rate (estimate) ·{" "}
              <a href={group.homeCurrencyEstimate.attribution.url} target="_blank" rel="noopener noreferrer" className="underline">
                {group.homeCurrencyEstimate.attribution.text}
              </a>
            </p>
          )}

          {/* Actions */}
          <div className="flex gap-2 mt-4 flex-wrap">
            <button onClick={copyInviteCode}
              className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 text-gray-700 text-sm font-medium rounded-xl hover:bg-gray-200 flex-1">
              <Copy size={14} /> Invite code
            </button>
            <Link href={`/chats?groupId=${id}`} className="flex-1">
              <button className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-[#e6f7f8] text-[#1BAEB6] text-sm font-medium rounded-xl hover:bg-[#d4eef0]">
                <MessageSquare size={14} /> Group chat
              </button>
            </Link>
            {isAdmin && !group.payoutStarted && isFull && (
              <button onClick={startPayouts} disabled={starting}
                className="flex items-center gap-1.5 px-3 py-2 bg-[#1BAEB6] text-white text-sm font-medium rounded-xl hover:bg-[#158e95] flex-1">
                {starting ? <Spinner size={14} className="text-white" /> : <Play size={14} />}
                {starting ? "Starting..." : "Start payouts"}
              </button>
            )}
          </div>
        </div>

        {/* Savings goal */}
        <div className="card p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-900">Saving for: {goalLabel(group.goalCategory)}</p>
            <p className="text-xs text-gray-500">≈ {formatMoney(group.monthlyEquivalent)}/month per member</p>
          </div>
          {group.goalAmount > 0 && group.payoutAmount != null && (
            <div>
              <div className="w-full bg-gray-100 rounded-full h-2">
                <div className="bg-[#1BAEB6] h-2 rounded-full" style={{ width: `${Math.min(100, (group.payoutAmount / group.goalAmount) * 100)}%` }} />
              </div>
              <p className="text-xs text-gray-600 mt-1">
                {group.payoutAmount >= group.goalAmount
                  ? `Your payout covers the ${formatMoney(group.goalAmount)} goal.`
                  : `Your payout covers ${Math.round((group.payoutAmount / group.goalAmount) * 100)}% of the ${formatMoney(group.goalAmount)} goal.`}
              </p>
            </div>
          )}
          {group.goalTrend && (
            <p className="text-xs text-gray-500">
              {group.goalTrend.item} {group.goalTrend.annualRate >= 0 ? "rose" : "fell"}{" "}
              {Math.abs(group.goalTrend.annualRate * 100).toFixed(1)}% over the last 12 months
              {group.goalTrend.annualRate > 0.02 ? " — buying sooner may cost less." : group.goalTrend.annualRate < 0 ? " — waiting a little won't hurt." : "."}
              {" "}<a href={group.goalTrend.source.url} target="_blank" rel="noopener noreferrer" className="underline">{group.goalTrend.source.text}</a>, {group.goalTrend.period}
            </p>
          )}
          {group.interests?.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {group.interests.map(t => <span key={t} className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{t}</span>)}
            </div>
          )}
        </div>

        {/* Join requests (admin only) */}
        {isAdmin && group.joinRequests?.filter(r => r.status === "pending" || !r.status).length > 0 && (
          <div className="card p-4">
            <h3 className="font-semibold text-gray-900 mb-3">Join Requests</h3>
            <div className="space-y-3">
              {group.joinRequests.filter(r => r.status === "pending" || !r.status).map(req => (
                <div key={req.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Avatar src={req.sender?.profilePicture} name={req.sender?.username} size={36} />
                    <div>
                      <p className="text-sm font-medium text-gray-900">{req.sender?.username}</p>
                      <p className="text-xs text-gray-500">{req.sender?.email}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => respondToRequest(req.id, "accepted")}
                      className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center hover:bg-green-200">
                      <Check size={14} className="text-green-600" />
                    </button>
                    <button onClick={() => respondToRequest(req.id, "denied")}
                      className="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center hover:bg-red-200">
                      <X size={14} className="text-red-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-gray-200">
          {TABS.map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`flex-1 py-2.5 text-sm font-medium capitalize transition-colors ${
                tab === t ? "text-[#1BAEB6] border-b-2 border-[#1BAEB6]" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {tab === "members" && (
          <div className="space-y-2">
            {members.map(m => (
              <div key={m.id || m._id} className="card p-3 flex items-center gap-3">
                <Avatar src={m.profilePicture} name={m.username} size={40} />
                <div className="flex-1">
                  <p className="font-medium text-gray-900 text-sm">{m.username}</p>
                  <p className="text-xs text-gray-500">{m.email}</p>
                </div>
                {(m.id || m._id) === (group.admin?.id || group.admin?._id) && (
                  <Badge color="teal">Admin</Badge>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "payments" && (
          <div className="space-y-2">
            {payments.length === 0 ? (
              <div className="text-center py-8 text-gray-400 text-sm">No payments yet</div>
            ) : (
              payments.map(p => (
                <div key={p.id} className="card p-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Avatar src={p.user?.profilePicture} name={p.user?.username} size={36} />
                    <div>
                      <p className="text-sm font-medium text-gray-900">{p.user?.username}</p>
                      <p className="text-xs text-gray-500">
                        {p.month ? formatDay(p.month) : "—"}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-gray-900">${p.amount}</p>
                    <Badge color={p.paid ? "green" : "amber"}>{p.paid ? "Paid" : "Pending"}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "schedule" && (
          <div className="space-y-2">
            {payout.length === 0 ? (
              <div className="text-center py-8 text-gray-400 text-sm">
                {group.payoutStarted ? "Schedule will appear here" : "Start payouts to see the schedule"}
              </div>
            ) : (
              <>
                {payout.map((s, i) => (
                  <div key={s.userId || i} className="card p-3 flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-[#e6f7f8] flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-bold text-[#1BAEB6]">#{i + 1}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{s.username}</p>
                      <p className="text-xs text-gray-500 flex flex-wrap items-center gap-1.5">
                        {formatDay(s.payoutDate)}
                        {s.shifted && (
                          <Badge color="teal">Moved from {formatDay(s.baseDate, { month: "short", day: "numeric" })}{s.dayInfo?.holiday ? ` (${s.dayInfo.holiday})` : ""}</Badge>
                        )}
                        {!s.shifted && s.dayInfo && (
                          <Badge color="amber">
                            {s.dayInfo.holiday || "Weekend"}
                            {s.suggestedDate ? ` — next business day ${formatDay(s.suggestedDate, { month: "short", day: "numeric" })}` : ""}
                          </Badge>
                        )}
                      </p>
                      {s.daysBeforePayday && (
                        <p className="text-xs text-amber-600 mt-0.5">
                          You pay this {s.daysBeforePayday} day{s.daysBeforePayday > 1 ? "s" : ""} before your payday — keep the money aside.
                        </p>
                      )}
                      {s.realValueToday != null && (
                        <p className="text-xs text-gray-400 mt-0.5"
                          title={`Estimate using ${(group.inflation.annualRate * 100).toFixed(1)}% inflation over the last 12 months (${group.inflation.period}). Source: ${group.inflation.source.text}.`}>
                          Paid in ~{s.monthsAway} month{s.monthsAway === 1 ? "" : "s"} — worth about {formatMoney(s.realValueToday)} in today's dollars ⓘ
                        </p>
                      )}
                    </div>
                    <DollarSign size={14} className="text-gray-400 mt-1" />
                  </div>
                ))}
                {group.inflation && (
                  <p className="text-[11px] text-gray-400 text-center pt-1">
                    Inflation estimates use CPI data from the{" "}
                    <a href={group.inflation.source.url} target="_blank" rel="noopener noreferrer" className="underline">{group.inflation.source.text}</a>.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <Modal open={showSettings} onClose={() => setShowSettings(false)} title="Group settings">
        <div className="space-y-3">
          <div className="hidden md:block">
            <button onClick={copyInviteCode} className="btn-secondary text-sm">Copy invite code</button>
          </div>
          {isAdmin && !group.payoutStarted && (
            <div className="border border-gray-100 rounded-xl p-3 space-y-3">
              <p className="text-sm font-medium text-gray-900">Bank holidays</p>
              <label className="block text-xs text-gray-500">
                Country for holiday checks
                <select className="input mt-1 py-2 text-sm" value={group.country || "US"} disabled={busy}
                  onChange={(e) => savePayoutSettings({ country: e.target.value })}>
                  {HOLIDAY_COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                </select>
              </label>
              <label className="flex items-start gap-2 text-sm text-gray-700">
                <input type="checkbox" className="mt-1" checked={!!group.shiftPayoutsOffHolidays} disabled={busy}
                  onChange={(e) => savePayoutSettings({ shiftPayoutsOffHolidays: e.target.checked })} />
                <span>
                  Shift payouts off holidays
                  <span className="block text-xs text-gray-400">
                    Payouts on a weekend or bank holiday move to the next business day. Dates lock when payouts start.
                  </span>
                </span>
              </label>
              {group.holidayDataAvailable === false && (
                <p className="text-xs text-amber-600">Holiday data is unavailable right now, so only weekends are checked.</p>
              )}
            </div>
          )}
          {group.payoutStarted ? (
            <p className="text-sm text-gray-500">
              Payouts have started, so members can't leave and the group can't be deleted until the rotation ends.
            </p>
          ) : (
            <button onClick={leaveOrDelete} disabled={busy}
              className="w-full py-3 bg-red-500 text-white font-semibold rounded-xl hover:bg-red-600 disabled:opacity-50">
              {isAdmin ? "Delete group" : "Leave group"}
            </button>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
