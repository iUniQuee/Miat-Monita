import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  Send,
  UserPlus,
} from 'lucide-react';
import { errorText, redeemOneTimeCode, requestCodeReset, signInUser, signUpUser } from '@/lib/api';

interface AuthPanelProps {
  onAuthenticated: () => Promise<void> | void;
}

type Tab = 'register' | 'login';

// Sign code талбар том, тод байх ёстой: хэрэглэгч үсэг бүрийг амархан уншина.
const SIGN_CODE_FIELD = 'field font-mono uppercase text-center text-lg md:text-xl tracking-[0.28em] py-3.5';

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [tab, setTab] = useState<Tab>('register');

  return (
    <div className="relative z-10 max-w-md mx-auto px-5 py-12 md:py-20">
      <div className="glass-strong p-7 md:p-8 animate-pop-in">
        <div className="grid grid-cols-2 gap-2 p-1.5 bg-white/5 rounded-2xl border border-white/10 mb-7">
          {(
            [
              ['register', 'Бүртгүүлэх', UserPlus],
              ['login', 'Нэвтрэх', LogIn],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition-all duration-200 ${
                tab === key
                  ? 'bg-gradient-to-b from-gold-300 to-gold-500 text-navy-950 shadow-glow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {tab === 'register' ? (
          <RegisterForm onAuthenticated={onAuthenticated} />
        ) : (
          <LoginForm onAuthenticated={onAuthenticated} />
        )}
      </div>
    </div>
  );
}

function RegisterForm({
  onAuthenticated,
}: {
  onAuthenticated: () => Promise<void> | void;
}) {
  const [fullName, setFullName] = useState('');
  const [signCode, setSignCode] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [wishlist, setWishlist] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanFullName = fullName.trim();
    const cleanSignCode = signCode.trim().toUpperCase();
    const cleanPhone = phone.trim();

    if (cleanFullName.length < 3) {
      setError('Овог, нэрээ бүрэн бичнэ үү.');
      return;
    }
    if (cleanSignCode.length < 4) {
      setError('Sign code дор хаяж 4 тэмдэгттэй байх ёстой.');
      return;
    }
    if (!/^\d{8}$/.test(cleanPhone)) {
      setError('Утасны дугаар 8 оронтой тоо байх ёстой.');
      return;
    }
    if (password.length < 6) {
      setError('Нууц үг дор хаяж 6 тэмдэгттэй байх ёстой.');
      return;
    }

    setBusy(true);
    try {
      const result = await signUpUser({
        password,
        fullName: cleanFullName,
        signCode: cleanSignCode,
        phone: cleanPhone,
        wishlist,
      });

      if (result.needsEmailConfirmation) {
        setError(
          'Supabase дээр "Confirm email" асаалттай байна. Authentication → Sign In / Providers → Email хэсэгт унтраасан эсэхээ шалгаад дахин бүртгүүлнэ үү.',
        );
      } else {
        await onAuthenticated();
      }
    } catch (err) {
      setError(errorText(err, 'Бүртгэл үүсгэж чадсангүй.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label">Овог, нэр *</label>
        <input
          className="field"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Жишээ: Батбаяр Дорж"
          required
        />
      </div>
      <div>
        <label className="label">Sign code *</label>
        <input
          className={SIGN_CODE_FIELD}
          value={signCode}
          onChange={(e) => setSignCode(e.target.value.toUpperCase())}
          placeholder="0000AA"
          maxLength={12}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          required
        />
        <p className="text-xs text-slate-500 mt-2 leading-relaxed">
          Sign code-оор нэвтэрнэ. Том үсэг, тоо холилцож болно (жишээ: 0001BH). Санаж үлдэхээр сонгоорой.
        </p>
      </div>
      <div>
        <label className="label">Утасны дугаар *</label>
        <input
          className="field tabular-nums"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 8))}
          placeholder="99112233"
          inputMode="numeric"
          required
        />
      </div>
      <div>
        <label className="label">Нууц үг *</label>
        <input
          className="field"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Дор хаяж 6 тэмдэгт"
          autoComplete="new-password"
          required
        />
      </div>
      <div>
        <label className="label">
          Миний хүсэл <span className="text-slate-500 font-normal">(бэлгийн зөвлөмж, сунан бичиж болно)</span>
        </label>
        <textarea
          className="field min-h-[84px] resize-y"
          value={wishlist}
          onChange={(e) => setWishlist(e.target.value)}
          placeholder="Жишээ: Гэрэлтдэг кружка, унших ном, шоколад..."
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-festive-500/30 bg-festive-500/10 px-4 py-3 text-sm text-festive-400">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <button type="submit" className="btn-gold w-full" disabled={busy}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <UserPlus className="h-5 w-5" />}
        Бүртгэл илгээх
      </button>
      <p className="text-xs text-slate-500 text-center leading-relaxed">
        Зохион байгуулагч баталгаажуулсны дараа таны Монита нээгдэнэ.
      </p>
    </form>
  );
}

function LoginForm({ onAuthenticated }: { onAuthenticated: () => Promise<void> | void }) {
  const [step, setStep] = useState<'login' | 'forgot' | 'otp'>('login');
  const [signCode, setSignCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signInUser(signCode, password);
      await onAuthenticated();
    } catch (err) {
      setError(errorText(err, 'Нэвтэрч чадсангүй.'));
    } finally {
      setBusy(false);
    }
  };

  if (step === 'forgot') {
    return (
      <ForgotForm
        initialCode={signCode}
        onBack={() => {
          setError(null);
          setStep('login');
        }}
        onContinue={(code) => {
          setSignCode(code);
          setError(null);
          setStep('otp');
        }}
      />
    );
  }

  if (step === 'otp') {
    return (
      <OneTimeCodeForm
        signCode={signCode}
        onSignCodeChange={setSignCode}
        onBack={() => {
          setError(null);
          setStep('forgot');
        }}
        onAuthenticated={onAuthenticated}
      />
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label">Sign code</label>
        <input
          className={SIGN_CODE_FIELD}
          value={signCode}
          onChange={(e) => setSignCode(e.target.value.toUpperCase())}
          placeholder="0000AA"
          maxLength={12}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          required
        />
      </div>
      <div>
        <label className="label">Нууц үг</label>
        <input
          className="field"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••"
          autoComplete="current-password"
          required
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-festive-500/30 bg-festive-500/10 px-4 py-3 text-sm text-festive-400">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <button type="submit" className="btn-gold w-full" disabled={busy}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <LogIn className="h-5 w-5" />}
        Нэвтрэх
      </button>

      <button
        type="button"
        onClick={() => {
          setError(null);
          setStep('forgot');
        }}
        className="w-full text-sm font-semibold text-slate-400 hover:text-gold-300 underline underline-offset-4"
      >
        Кодоо мартсан уу?
      </button>
    </form>
  );
}

/**
 * 1-р алхам: гишүүн sign code-оо бичээд хүсэлт илгээнэ.
 * Хүсэлт code_requests хүснэгтэд pending төлвөөр орно.
 */
function ForgotForm({
  initialCode,
  onBack,
  onContinue,
}: {
  initialCode: string;
  onBack: () => void;
  onContinue: (signCode: string) => void;
}) {
  const [signCode, setSignCode] = useState(initialCode);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const code = signCode.trim().toUpperCase();
    if (code.length < 4) {
      setError('Sign code дор хаяж 4 тэмдэгттэй байх ёстой.');
      return;
    }

    setBusy(true);
    try {
      await requestCodeReset(code);
      setSent(true);
    } catch (err) {
      setError(errorText(err, 'Хүсэлт илгээж чадсангүй.'));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-5 w-5 mt-0.5 shrink-0" />
          <span>
            Хүсэлт админд очлоо. Зохион байгуулагч таньд нэг удаагийн код хэлнэ. Код 24 цаг хүчинтэй,
            зөвхөн нэг удаа ашиглагдана.
          </span>
        </div>
        <button type="button" className="btn-gold w-full" onClick={() => onContinue(signCode.trim().toUpperCase())}>
          <KeyRound className="h-5 w-5" />
          Нэг удаагийн кодоор нэвтрэх
        </button>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex w-full items-center justify-center gap-2 text-sm text-slate-400 hover:text-slate-200 underline underline-offset-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Буцах
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-gold-300" />
          Кодоо мартсан
        </h2>
        <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
          Sign code-оо бичээд хүсэлт илгээнэ. Зохион байгуулагч хүсэлтийг харж, нэг удаагийн код үүсгэнэ.
        </p>
      </div>

      <div>
        <label className="label">Sign code</label>
        <input
          className={SIGN_CODE_FIELD}
          value={signCode}
          onChange={(e) => setSignCode(e.target.value.toUpperCase())}
          placeholder="0000AA"
          maxLength={12}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          autoFocus
          required
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-festive-500/30 bg-festive-500/10 px-4 py-3 text-sm text-festive-400">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <button type="submit" className="btn-gold w-full" disabled={busy}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
        Хүсэлт илгээх
      </button>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex w-full items-center justify-center gap-2 text-sm text-slate-400 hover:text-slate-200 underline underline-offset-4"
      >
        <ArrowLeft className="h-4 w-4" />
        Буцах
      </button>
    </form>
  );
}

/**
 * 2-р алхам: sign code + нэг удаагийн код + шинэ нууц үг.
 * Зөв бол код used болж, нууц үг солигдоод гишүүн шууд нэвтэрнэ.
 */
function OneTimeCodeForm({
  signCode,
  onSignCodeChange,
  onBack,
  onAuthenticated,
}: {
  signCode: string;
  onSignCodeChange: (value: string) => void;
  onBack: () => void;
  onAuthenticated: () => Promise<void> | void;
}) {
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (signCode.trim().length < 4) {
      setError('Sign code дор хаяж 4 тэмдэгттэй байх ёстой.');
      return;
    }
    if (otp.trim().length === 0) {
      setError('Нэг удаагийн код оруулна уу.');
      return;
    }
    if (password.length < 6) {
      setError('Нууц үг дор хаяж 6 тэмдэгттэй байх ёстой.');
      return;
    }
    if (password !== repeat) {
      setError('Нууц үг хоёр утга ижил байх ёстой.');
      return;
    }

    setBusy(true);
    try {
      await redeemOneTimeCode(signCode, otp, password);
      await onAuthenticated();
    } catch (err) {
      setError(errorText(err, 'Нэвтрэх боломжгүй байна.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-gold-300" />
          Нэг удаагийн кодоор нэвтрэх
        </h2>
        <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
          Зохион байгуулагчийн хэлсэн кодоо бичээд, шинэ нууц үгээ тавина.
        </p>
      </div>

      <div>
        <label className="label">Sign code</label>
        <input
          className={SIGN_CODE_FIELD}
          value={signCode}
          onChange={(e) => onSignCodeChange(e.target.value.toUpperCase())}
          placeholder="0000AA"
          maxLength={12}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          required
        />
      </div>

      <div>
        <label className="label">Нэг удаагийн код</label>
        <input
          className="field font-mono uppercase text-center text-lg tracking-[0.3em] tabular-nums"
          value={otp}
          onChange={(e) => setOtp(e.target.value.toUpperCase().slice(0, 12))}
          placeholder="XXXXXXXX"
          maxLength={12}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="one-time-code"
          required
        />
      </div>

      <div>
        <label className="label">Шинэ нууц үг</label>
        <input
          className="field"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Дор хаяж 6 тэмдэгт"
          autoComplete="new-password"
          required
        />
      </div>

      <div>
        <label className="label">Шинэ нууц үг (давтах)</label>
        <input
          className="field"
          type="password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          placeholder="••••••"
          autoComplete="new-password"
          required
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-festive-500/30 bg-festive-500/10 px-4 py-3 text-sm text-festive-400">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <button type="submit" className="btn-gold w-full" disabled={busy}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <KeyRound className="h-5 w-5" />}
        Нэвтрэх
      </button>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex w-full items-center justify-center gap-2 text-sm text-slate-400 hover:text-slate-200 underline underline-offset-4"
      >
        <ArrowLeft className="h-4 w-4" />
        Буцах
      </button>
    </form>
  );
}
