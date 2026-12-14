import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  FlaskConical,
  Inbox,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  PartyPopper,
  Pencil,
  Save,
  ShieldCheck,
  Shuffle,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  addTestMembers,
  clearDraw,
  deleteMember,
  errorText,
  fetchCodeRequests,
  issueOneTimeCode,
  runDraw,
  saveDates,
  setMemberStatus,
  updateMemberSignCode,
} from '@/lib/api';
import { dateOrTba } from '@/lib/format';
import {
  ADMIN_PIN,
  ADMIN_SIGN_CODE,
  CODE_REQUEST_STATUS_LABELS,
  ONE_TIME_CODE_MAX_ATTEMPTS,
  ONE_TIME_CODE_TTL_HOURS,
  STATUS_LABELS,
  type CodeRequest,
  type CodeRequestStatus,
  type EventDates,
  type Member,
  type UserStatus,
} from '@/lib/types';

interface AdminPanelProps {
  dates: EventDates;
  drawDone: boolean;
  members: Member[];
  onRefresh: () => Promise<void>;
  onExit: () => void;
  adminMember: Member | null;
}

export function AdminPanel({
  dates,
  drawDone,
  members,
  onRefresh,
  onExit,
  adminMember,
}: AdminPanelProps) {
  const [unlocked, setUnlocked] = useState(adminMember?.signCode.toUpperCase() === ADMIN_SIGN_CODE);
  const isAdmin = adminMember?.signCode.toUpperCase() === ADMIN_SIGN_CODE;

  if (!unlocked) {
    return <PinGate onUnlock={() => setUnlocked(true)} onExit={onExit} />;
  }

  return (
    <div className="relative z-10 max-w-3xl mx-auto px-5 py-10 md:py-14">
      <div className="flex items-center justify-between gap-4 mb-8">
        <div>
          <div className="badge bg-skyx-500/15 text-skyx-300 border border-skyx-500/25">
            <ShieldCheck className="h-3.5 w-3.5" />
            Удирдлага
          </div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-3">
            Зохион байгуулагчийн самбар
          </h1>
        </div>
        <button onClick={onExit} className="btn-ghost !px-4 !py-2 text-sm">
          <LogOut className="h-4 w-4" />
          Гарах
        </button>
      </div>

      {!adminMember && (
        <div className="mb-6 flex items-start gap-2 rounded-xl border border-gold-500/30 bg-gold-500/10 px-4 py-3 text-sm text-gold-300">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          Таны бүртгэлд зохион байгуулагчийн эрх байхгүй. Өөрчлөлтийг сервер (RLS)
          хүлээж авахгүй. Sign code нь {ADMIN_SIGN_CODE} бүртгэлээр нэвтэрнэ үү.
        </div>
      )}

      <div className="space-y-6">
        <ApprovalSection
          members={members}
          onRefresh={onRefresh}
          isAdmin={isAdmin}
          adminId={adminMember?.id ?? null}
        />
        {isAdmin && <CodeRequestsSection members={members} />}
        <DatesSection dates={dates} onRefresh={onRefresh} />
        <DrawSection members={members} drawDone={drawDone} onRefresh={onRefresh} />
      </div>
    </div>
  );
}

function PinGate({ onUnlock, onExit }: { onUnlock: () => void; onExit: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin === ADMIN_PIN) {
      onUnlock();
    } else {
      setError(true);
      setPin('');
    }
  };

  return (
    <div className="relative z-10 max-w-sm mx-auto px-5 py-16 md:py-28">
      <div className="glass-strong p-8 text-center animate-pop-in">
        <div className="mx-auto h-16 w-16 rounded-full bg-skyx-500/15 border border-skyx-500/30 flex items-center justify-center">
          <Lock className="h-8 w-8 text-skyx-300" />
        </div>
        <h2 className="font-display text-xl font-bold text-white mt-5">Удирдлагын нууц код</h2>
        <p className="text-sm text-slate-400 mt-2">Зөвхөн зохион байгуулагч орох эрхтэй</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <input
            className="field text-center text-2xl font-display tracking-[0.5em] tabular-nums"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
              setError(false);
            }}
            placeholder="••••"
            inputMode="numeric"
            autoFocus
          />
          {error && <p className="text-sm text-festive-400 font-semibold">Нууц код буруу байна</p>}
          <button type="submit" className="btn-gold w-full">
            <ShieldCheck className="h-5 w-5" />
            Орох
          </button>
          <button type="button" onClick={onExit} className="text-sm text-slate-400 hover:text-slate-200 underline underline-offset-4">
            Буцах
          </button>
        </form>
      </div>
    </div>
  );
}

function ApprovalSection({
  members,
  onRefresh,
  isAdmin,
  adminId,
}: {
  members: Member[];
  onRefresh: () => Promise<void>;
  isAdmin: boolean;
  adminId: string | null;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [draftCode, setDraftCode] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const startEdit = (member: Member) => {
    setConfirmId(null);
    setEditId(member.id);
    setDraftCode(member.signCode);
    setError(null);
    setNotice(null);
  };

  const saveCode = async (member: Member) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const code = await updateMemberSignCode(member.id, draftCode, member.signCode);
      await onRefresh();
      setEditId(null);
      setNotice(
        member.userId
          ? `Sign code ${code} болж хадгалагдлаа. Анхаар: гишүүн шинэ кодоор нэвтрэхийн тулд нэвтрэлтийн имэйлийг серверт ч шинэчлэх шаардлагатай.`
          : `Sign code ${code} болж хадгалагдлаа.`,
      );
    } catch (err) {
      setError(errorText(err, 'Sign code хадгалж чадсангүй.'));
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onRefresh();
      setConfirmId(null);
    } catch (err) {
      setError(errorText(err, 'Үйлдлийг гүйцэтгэж чадсангүй.'));
    } finally {
      setBusy(false);
    }
  };

  const sorted = [...members].sort((a, b) => {
    const order: Record<UserStatus, number> = { pending: 0, approved: 1, rejected: 2 };
    return order[a.status] - order[b.status] || b.createdAt - a.createdAt;
  });

  const pendingCount = members.filter((m) => m.status === 'pending').length;

  const statusStyle: Record<UserStatus, string> = {
    pending: 'bg-gold-500/15 text-gold-300 border-gold-500/30',
    approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    rejected: 'bg-festive-500/15 text-festive-400 border-festive-500/30',
  };

  return (
    <div className="glass-strong p-6 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-skyx-300" />
          Бүртгэл баталгаажуулах
          {pendingCount > 0 && (
            <span className="badge bg-festive-500/20 text-festive-400 border border-festive-500/30">
              {pendingCount} шинэ
            </span>
          )}
        </h2>
        <button
          onClick={() => void act(addTestMembers)}
          className="btn-ghost !px-3.5 !py-2 text-xs"
          disabled={busy}
        >
          <FlaskConical className="h-4 w-4" />
          Туршлага нэмэх
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-festive-500/30 bg-festive-500/10 px-4 py-3 text-sm text-festive-400">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <Check className="h-4 w-4 mt-0.5 shrink-0" />
          {notice}
        </div>
      )}

      {sorted.length === 0 ? (
        <p className="text-sm text-slate-400 bg-white/[0.03] rounded-2xl border border-white/5 p-6 text-center">
          Одоогоор бүртгэл байхгүй байна.
        </p>
      ) : (
        <div className="space-y-3">
          {sorted.map((m) => (
            <div key={m.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-white">{m.fullName}</span>
                    <span className={`badge border ${statusStyle[m.status]}`}>{STATUS_LABELS[m.status]}</span>
                  </div>
                  {editId === m.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveCode(m);
                      }}
                      className="mt-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          className="field font-mono uppercase text-center tracking-[0.2em] !py-2 text-sm w-40"
                          value={draftCode}
                          onChange={(e) => setDraftCode(e.target.value.toUpperCase().slice(0, 12))}
                          maxLength={12}
                          placeholder="112233"
                          autoCapitalize="characters"
                          autoCorrect="off"
                          spellCheck={false}
                          autoComplete="off"
                          autoFocus
                          disabled={busy}
                        />
                        <button type="submit" className="btn-gold !px-3 !py-2 text-xs" disabled={busy}>
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          Хадгалах
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditId(null);
                            setError(null);
                          }}
                          className="btn-ghost !px-3 !py-2 text-xs"
                          disabled={busy}
                        >
                          <X className="h-4 w-4" />
                          Болих
                        </button>
                      </div>
                      <p className="text-xs text-slate-500 mt-1.5">
                        4-12 тэмдэгт, латин үсэг ба тоо. Админ код болон PIN-ийг хориглоно.
                      </p>
                      {m.userId && (
                        <p className="text-xs text-gold-300 mt-1">
                          Анхаар: нэвтрэлтийн имэйл хуучин кодоос үүссэн. Шинэ кодоор нэвтрэхийн тулд
                          серверт имэйлийг ч шинэчлэх шаардлагатай.
                        </p>
                      )}
                    </form>
                  ) : (
                    <div className="text-sm text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-mono font-bold text-gold-300">{m.signCode}</span>
                      {m.phone && <span className="tabular-nums">{m.phone}</span>}
                      {isAdmin && m.id !== adminId && (
                        <button
                          type="button"
                          onClick={() => startEdit(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-0.5 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5"
                          disabled={busy}
                        >
                          <Pencil className="h-3 w-3" />
                          Засах
                        </button>
                      )}
                    </div>
                  )}
                  {m.wishlist && (
                    <p className="text-xs text-slate-500 mt-1.5 truncate max-w-md">Хүсэл: {m.wishlist}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {m.signCode === ADMIN_SIGN_CODE && (
                    <span className="badge bg-skyx-500/15 text-skyx-300 border border-skyx-500/25">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Админ
                    </span>
                  )}
                  {m.status !== 'approved' && (
                    <button
                      onClick={() => void act(() => setMemberStatus(m.id, 'approved'))}
                      className="btn-gold !px-3.5 !py-2 text-xs"
                      disabled={busy}
                    >
                      <Check className="h-4 w-4" />
                      Зөвшөөрөх
                    </button>
                  )}
                  {confirmId === m.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void act(() => setMemberStatus(m.id, 'rejected'))}
                        className="btn-danger"
                        disabled={busy}
                      >
                        <X className="h-4 w-4" />
                        Татгалзах
                      </button>
                      <button
                        onClick={() => void act(() => deleteMember(m.id))}
                        className="btn-danger"
                        disabled={busy}
                      >
                        <Trash2 className="h-4 w-4" />
                        Устгах
                      </button>
                      <button onClick={() => setConfirmId(null)} className="btn-ghost !px-3 !py-2 text-xs">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmId(m.id)} className="btn-danger" disabled={busy}>
                      <Trash2 className="h-4 w-4" />
                      Татгалзах / Устгах
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {busy && (
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Серверт хадгалж байна…
        </p>
      )}
    </div>
  );
}

function DatesSection({
  dates,
  onRefresh,
}: {
  dates: EventDates;
  onRefresh: () => Promise<void>;
}) {
  const [reg, setReg] = useState(dates.registration ?? '');
  const [draw, setDraw] = useState(dates.draw ?? '');
  const [gift, setGift] = useState(dates.giftDay ?? '');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveDates({
        ...dates,
        registration: reg || null,
        draw: draw || null,
        giftDay: gift || null,
      });
      await onRefresh();
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch (err) {
      setError(errorText(err, 'Хуваарь хадгалж чадсангүй.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass-strong p-6 md:p-7">
      <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 mb-5">
        <CalendarDays className="h-5 w-5 text-gold-400" />
        Хуваарь тохируулах
      </h2>
      <form onSubmit={submit} className="grid sm:grid-cols-3 gap-4">
        <div>
          <label className="label">Бүртгэл</label>
          <input type="date" className="field" value={reg} onChange={(e) => setReg(e.target.value)} />
        </div>
        <div>
          <label className="label">Монита сонгох</label>
          <input type="date" className="field" value={draw} onChange={(e) => setDraw(e.target.value)} />
        </div>
        <div>
          <label className="label">Бэлэг өгөх өдөр</label>
          <input type="date" className="field" value={gift} onChange={(e) => setGift(e.target.value)} />
        </div>
        <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-gold !py-2.5 text-sm" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Хуваарь хадгалах
          </button>
          {saved && <span className="text-sm font-semibold text-emerald-400">Хадгалагдлаа</span>}
          {error && <span className="text-sm font-semibold text-festive-400">{error}</span>}
        </div>
      </form>
      <p className="text-xs text-slate-500 mt-3">
        Одоогийн: Бүртгэл {dateOrTba(dates.registration)} · Сонгох {dateOrTba(dates.draw)} · Бэлэг {dateOrTba(dates.giftDay)}
      </p>
    </div>
  );
}

function DrawSection({
  members,
  drawDone,
  onRefresh,
}: {
  members: Member[];
  drawDone: boolean;
  onRefresh: () => Promise<void>;
}) {
  const approved = members.filter((m) => m.status === 'approved');
  const pending = members.filter((m) => m.status === 'pending');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onRefresh();
      setConfirming(false);
    } catch (err) {
      setError(errorText(err, 'Сугалааг гүйцэтгэж чадсангүй.'));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass-strong p-6 md:p-7">
      <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 mb-3">
        <Shuffle className="h-5 w-5 text-festive-400" />
        Сугалаа явуулах
      </h2>
      <p className="text-sm text-slate-400 leading-relaxed">
        Зөвхөн <span className="text-emerald-300 font-bold">зөвшөөрөгдсөн</span> гишүүдийн дунд
        сугалаа эхэлнэ. Хэн ч өөрийгөө сонгохгүй бөгөөд гишүүн бүр яг нэг хүнд оноогдно.
      </p>

      <div className="flex items-center gap-3 mt-4 text-sm text-slate-300">
        <Users className="h-4 w-4 text-skyx-300" />
        <span>Зөвшөөрөгдсөн: <strong className="text-white">{approved.length}</strong> хүн</span>
        <span className="text-slate-600">·</span>
        <Clock className="h-4 w-4 text-gold-400" />
        <span>Хүлээгдэж буй: <strong className="text-white">{pending.length}</strong> хүн</span>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-festive-500/30 bg-festive-500/10 px-4 py-3 text-sm text-festive-400 mt-4">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {drawDone ? (
        <div className="mt-5">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            <PartyPopper className="h-4 w-4 shrink-0" />
            Сугалаа амжилттай явагдсан. Гишүүд нэвтэрч Монитаа харна.
          </div>
          <button
            onClick={() => void act(clearDraw)}
            className="btn-ghost mt-4 !py-2.5 text-sm"
            disabled={busy}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshIcon />}
            Сугалааг дахин эхлүүлэх (устгах)
          </button>
        </div>
      ) : confirming ? (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button onClick={() => void act(() => runDraw(members).then(() => undefined))} className="btn-gold text-sm" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />}
            Тийм, эхлүүлэх
          </button>
          <button onClick={() => setConfirming(false)} className="btn-ghost !py-2.5 text-sm">
            Буцах
          </button>
        </div>
      ) : (
        <button
          onClick={() => setConfirming(true)}
          disabled={approved.length < 2 || busy}
          className="btn-gold mt-5 text-sm"
        >
          <Shuffle className="h-4 w-4" />
          Сугалаа эхлүүлэх
        </button>
      )}
    </div>
  );
}

function formatShortDateTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * "Кодоо мартсан" хүсэлтүүд. Зөвхөн админ харна (RLS: is_admin()).
 * Кодыг браузер дээр үүсгэж, сервер зөвхөн bcrypt хэш хадгална.
 */
function CodeRequestsSection({ members }: { members: Member[] }) {
  const [requests, setRequests] = useState<CodeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ id: string; code: string; expiresAt: number } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await fetchCodeRequests();
      setRequests(rows);
      setError(null);
    } catch (err) {
      setError(errorText(err, 'Хүсэлтүүдийг уншиж чадсангүй.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async (request: CodeRequest) => {
    setBusyId(request.id);
    setError(null);
    setCopied(false);
    try {
      const result = await issueOneTimeCode(request.id);
      setIssued({ id: request.id, ...result });
      await load();
    } catch (err) {
      setError(errorText(err, 'Код үүсгэж чадсангүй.'));
    } finally {
      setBusyId(null);
    }
  };

  const copy = async () => {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const nameFor = (signCode: string) =>
    members.find((m) => m.signCode.toUpperCase() === signCode.toUpperCase())?.fullName ?? '—';

  const active = requests.filter((r) => r.status === 'pending' || r.status === 'issued');
  const history = requests.filter((r) => r.status === 'used' || r.status === 'expired').slice(0, 10);

  const statusStyle: Record<CodeRequestStatus, string> = {
    pending: 'bg-gold-500/15 text-gold-300 border-gold-500/30',
    issued: 'bg-skyx-500/15 text-skyx-300 border-skyx-500/25',
    used: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    expired: 'bg-white/5 text-slate-400 border-white/10',
  };

  return (
    <div className="glass-strong p-6 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
          <Inbox className="h-5 w-5 text-festive-400" />
          Хүсэлтүүд
          {active.length > 0 && (
            <span className="badge bg-festive-500/20 text-festive-400 border border-festive-500/30">
              {active.length} хүлээгдэж буй
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={() => void load()}
          className="btn-ghost !px-3.5 !py-2 text-xs"
          disabled={loading}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshIcon />}
          Шинэчлэх
        </button>
      </div>

      <p className="text-sm text-slate-400 leading-relaxed mb-4">
        Гишүүн нэвтрэх кодоо мартсан үед энд хүсэлт ирнэ. "Код үүсгэх" дарж нэг удаагийн код үүсгэнэ.
        Код {ONE_TIME_CODE_TTL_HOURS} цаг хүчинтэй, зөвхөн нэг удаа ашиглагдана. Кодыг гишүүнд
        сайтаас гадуур хэлнэ.
      </p>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-festive-500/30 bg-festive-500/10 px-4 py-3 text-sm text-festive-400">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {issued && (
        <div className="mb-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-300 mb-1">
                Нэг удаагийн код — зөвхөн одоо харагдана
              </p>
              <p className="font-mono text-2xl md:text-3xl font-bold tracking-[0.3em] text-white break-all">
                {issued.code}
              </p>
              <p className="text-xs text-emerald-300/80 mt-1">
                Хүчинтэй: {formatShortDateTime(issued.expiresAt)} хүртэл · Нэг удаа
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => void copy()} className="btn-ghost !px-3 !py-2 text-xs">
                <Copy className="h-4 w-4" />
                {copied ? 'Хуулагдлаа' : 'Хуулах'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIssued(null);
                  setCopied(false);
                }}
                className="btn-ghost !px-3 !py-2 text-xs"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {loading && requests.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-slate-400 bg-white/[0.03] rounded-2xl border border-white/5 p-6 justify-center">
          <Loader2 className="h-4 w-4 animate-spin" />
          Хүсэлтүүдийг ачаалж байна…
        </p>
      ) : active.length === 0 ? (
        <p className="text-sm text-slate-400 bg-white/[0.03] rounded-2xl border border-white/5 p-6 text-center">
          Хүлээгдэж байгаа хүсэлт байхгүй.
        </p>
      ) : (
        <div className="space-y-3">
          {active.map((r) => (
            <div key={r.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-white">{nameFor(r.signCode)}</span>
                    <span className={`badge border ${statusStyle[r.status]}`}>
                      {CODE_REQUEST_STATUS_LABELS[r.status]}
                    </span>
                  </div>
                  <div className="text-sm text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-mono font-bold text-gold-300">{r.signCode}</span>
                    <span className="tabular-nums">{formatShortDateTime(r.createdAt)}</span>
                    {r.status === 'issued' && r.expiresAt && (
                      <span className="text-xs text-skyx-300">
                        Хүчинтэй: {formatShortDateTime(r.expiresAt)} хүртэл · {r.attempts} оролдлого
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void create(r)}
                  className="btn-gold !px-3.5 !py-2 text-xs"
                  disabled={busyId === r.id}
                >
                  {busyId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  {r.status === 'issued' ? 'Дахин үүсгэх' : 'Код үүсгэх'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-5 border-t border-white/5 pt-4">
          <p className="text-xs font-semibold text-slate-500 mb-2">Түүх</p>
          <div className="space-y-1.5">
            {history.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="font-mono">{r.signCode}</span>
                <span className={`badge border ${statusStyle[r.status]}`}>{CODE_REQUEST_STATUS_LABELS[r.status]}</span>
                <span className="tabular-nums">{formatShortDateTime(r.createdAt)}</span>
                {r.status === 'expired' && r.attempts >= ONE_TIME_CODE_MAX_ATTEMPTS && (
                  <span>буруу оролдлого: {r.attempts}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function RefreshIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}
