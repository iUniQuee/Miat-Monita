import { isSupabaseConfigured, supabase, envHint } from './supabase';
import {
  ADMIN_PIN,
  ADMIN_SIGN_CODE,
  EMPTY_DATES,
  type Assignment,
  type CodeRequest,
  type CodeRequestStatus,
  type EventDates,
  type Member,
  type MonitaRecipient,
  type UserStatus,
} from './types';

interface ProfileRow {
  id: string;
  user_id: string | null;
  email: string | null;
  full_name: string;
  sign_code: string;
  phone: string | null;
  wishlist: string;
  status: UserStatus;
  created_at: string;
}

const DUMMY_NAMES = [
  'Болд Энхжин',
  'Сарантуяа Отгон',
  'Ганбаяр Хүрлээ',
  'Наранцэцэг Жаргал',
  'Тэмүүлэн Батаа',
  'Оюунчимэг Сүх',
  'Мөнхбат Дорж',
  'Хишигтунгалаг Тумур',
];

const AUTH_ERRORS: Array<[RegExp, string]> = [
  [/invalid login credentials/i, 'Имэйл эсвэл нууц үг тохирохгүй байна.'],
  [
    /email not confirmed/i,
    'Бүртгэл баталгаажаагүй байна. Supabase → Authentication → Email → "Confirm email" унтраалтыг шалгаад дахин бүртгүүлнэ үү.',
  ],
  [/user already registered|already been registered/i, 'Энэ имэйлээр бүртгэл үүссэн байна.'],
  [/password should be at least/i, 'Нууц үг дор хаяж 6 тэмдэгттэй байх ёстой.'],
  [/sign_code_required/i, 'Sign code оруулна уу.'],
  [/sign_code_not_found/i, 'Ийм Sign code-той нэвтрэх бүртгэл олдсонгүй.'],
  [/code_not_found/i, 'Идэвхтэй нэг удаагийн код байхгүй. Админд хандаж шинэ код авна уу.'],
  [/code_expired/i, 'Нэг удаагийн кодын хугацаа дууссан. Админд хандаж шинэ код авна уу.'],
  [/code_incorrect/i, 'Нэг удаагийн код буруу байна. Дахин шалгана уу.'],
  [
    /code_attempts_exceeded/i,
    'Хэт олон удаа буруу оруулсан тул код хүчингүй боллоо. Админд хандана уу.',
  ],
  [/password_too_short/i, 'Нууц үг дор хаяж 6 тэмдэгттэй байх ёстой.'],
  [/password_too_long/i, 'Нууц үг хэт урт байна. 72 тэмдэгтээс бага байх ёстой.'],
  [
    /auth_email_mismatch/i,
    'Таны нэвтрэх мэдээлэл сервер дээр зөрүүтэй байна. Зохион байгуулагчид хандана уу.',
  ],
  [/admin_only/i, 'Зөвхөн зохион байгуулагч энэ үйлдлийг хийж чадна.'],
  [/request_not_found/i, 'Хүсэлт олдсонгүй. Жагсаалтыг шинэчилж дахин оролдоно уу.'],
  [/request_already_used/i, 'Энэ хүсэлтээр нууц үг аль хэдийн солигдсон байна.'],
  [/one_time_code_invalid/i, 'Нэг удаагийн код 6-аас доошгүй тэмдэгт байх ёстой.'],
  [
    /could not find the function/i,
    'Сервер дээр шинэ функц байхгүй байна. Supabase SQL Editor дээр supabase/one-time-code.sql файлыг ажиллуулна уу.',
  ],
  [
    /relation .*code_requests.* does not exist/i,
    'code_requests хүснэгт байхгүй байна. Supabase SQL Editor дээр supabase/one-time-code.sql файлыг ажиллуулна уу.',
  ],
  [
    /duplicate key|unique constraint/i,
    'Sign code эсвэл утасны дугаар аль хэдийн бүртгэгдсэн байна.',
  ],
  [/rate limit|too many requests/i, 'Хэт олон оролдлого хийсэн. Түр хүлээгээд дахин оролдоно уу.'],
  [/invalid email|unable to validate email/i, 'Имэйл хаяг буруу байна.'],
  [
    /email signups are disabled|email_provider_disabled/i,
    'Supabase дээр Email provider унтарсан байна. Authentication → Sign In / Providers → Email хэсэгт "Enable Email provider"-ийг асаана уу.',
  ],
  [
    /error sending confirmation email|confirmation email/i,
    'Supabase дээр "Confirm email" асаалттай байна. Authentication → Sign In / Providers → Email хэсэгт унтраана уу.',
  ],
];

export function errorText(error: unknown, fallback = 'Алдаа гарлаа. Дахин оролдоно уу.'): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && 'message' in error
          ? String((error as { message: unknown }).message)
          : '';

  for (const [pattern, text] of AUTH_ERRORS) {
    if (pattern.test(raw)) return text;
  }
  return raw.trim() || fallback;
}

function ensureConfigured() {
  if (!isSupabaseConfigured) throw new Error(envHint);
}

function mapProfile(row: ProfileRow): Member {
  return {
    id: row.id,
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name,
    signCode: row.sign_code,
    phone: row.phone ?? '',
    wishlist: row.wishlist ?? '',
    status: row.status,
    createdAt: new Date(row.created_at).getTime(),
  };
}

/* ------------------------------------------------------------
 * Authentication
 * ---------------------------------------------------------- */

export async function getSessionUserId(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

export function onAuthStateChange(handler: (userId: string | null) => void): () => void {
  if (!isSupabaseConfigured) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    const userId = session?.user.id ?? null;
    // Auth callback-ийн дотор шууд query хийвэл lock-д орж болзошгүй.
    setTimeout(() => handler(userId), 0);
  });
  return () => data.subscription.unsubscribe();
}

export interface SignUpInput {
  password: string;
  fullName: string;
  signCode: string;
  phone: string;
  wishlist: string;
}

/**
 * Апп имэйл ашиглахгүй: хэрэглэгч Sign code + нууц үгээр нэвтэрнэ. Supabase Auth
 * имэйл шаарддаг тул Sign code-оос техникийн хаяг үүсгэнэ. Энэ хаяг руу хэзээ ч
 * имэйл илгээгдэхгүй (Confirm email унтраалттай байх ёстой), зөвхөн нэвтрэлтийн
 * identity болно. Домэйн нь Supabase-ийн имэйл шалгалтад тэнцсэн байх шаардлагатай.
 */
export const AUTH_EMAIL_DOMAIN = 'monita.mn';

export function authEmailFor(signCode: string): string {
  const local = signCode.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return `${local}@${AUTH_EMAIL_DOMAIN}`;
}

export async function registrationError(signCode: string, phone: string): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc('registration_error', {
    p_sign_code: signCode.trim().toUpperCase(),
    p_phone: phone.trim(),
  });
  // SQL schema ажиллаагүй бол сервер талын trigger давхардлыг барина.
  if (error) return null;
  return (data as string | null) ?? null;
}

export async function signUpUser(input: SignUpInput): Promise<{ needsEmailConfirmation: boolean }> {
  ensureConfigured();

  const duplicate = await registrationError(input.signCode, input.phone);
  if (duplicate) throw new Error(duplicate);

  const { data, error } = await supabase.auth.signUp({
    email: authEmailFor(input.signCode),
    password: input.password,
    options: {
      data: {
        full_name: input.fullName.trim(),
        sign_code: input.signCode.trim().toUpperCase(),
        phone: input.phone.trim(),
        wishlist: input.wishlist.trim(),
      },
    },
  });

  if (error) throw new Error(errorText(error));
  return { needsEmailConfirmation: !data.session };
}

export async function signInUser(signCode: string, password: string): Promise<void> {
  ensureConfigured();
  const { error } = await supabase.auth.signInWithPassword({
    email: authEmailFor(signCode),
    password,
  });
  if (error) throw new Error(errorText(error));
}

export async function signOutUser(): Promise<void> {
  if (!isSupabaseConfigured) return;
  await supabase.auth.signOut();
}

/* ------------------------------------------------------------
 * Нэвтрэх кодоо мартсан: нэг удаагийн код
 * (SQL: supabase/one-time-code.sql)
 * ---------------------------------------------------------- */

interface CodeRequestRow {
  id: string;
  profile_id: string;
  sign_code: string;
  status: CodeRequestStatus;
  attempts: number | null;
  expires_at: string | null;
  created_at: string;
}

/** 8 тэмдэгт, 0/O/1/I зэрэг андуурах тэмдэгтгүй. Браузер дээр үүсгэнэ. */
export function generateOneTimeCode(length = 8): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

/** Гишүүн хүсэлт илгээнэ. anon ч дуудаж чадна (RPC). */
export async function requestCodeReset(signCode: string): Promise<void> {
  ensureConfigured();

  const code = signCode.trim().toUpperCase();
  if (code.length === 0) throw new Error('Sign code оруулна уу.');

  const { error } = await supabase.rpc('request_code_reset', { p_sign_code: code });
  if (error) throw new Error(errorText(error));
}

/** Админ хүлээгдэж байгаа хүсэлтүүдийг уншина (RLS: зөвхөн админ). */
export async function fetchCodeRequests(): Promise<CodeRequest[]> {
  if (!isSupabaseConfigured) return [];

  const { data, error } = await supabase
    .from('code_requests')
    .select('id, profile_id, sign_code, status, attempts, expires_at, created_at')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw new Error(errorText(error));

  return ((data ?? []) as CodeRequestRow[]).map((row) => ({
    id: row.id,
    profileId: row.profile_id,
    signCode: row.sign_code,
    status: row.status,
    attempts: row.attempts ?? 0,
    expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : null,
    createdAt: new Date(row.created_at).getTime(),
  }));
}

/** Админ нэг удаагийн код үүсгэнэ. Кодыг зөвхөн нэг удаа буцаана. */
export async function issueOneTimeCode(
  requestId: string,
): Promise<{ code: string; expiresAt: number }> {
  ensureConfigured();

  const code = generateOneTimeCode();
  const { data, error } = await supabase.rpc('issue_one_time_code', {
    p_request_id: requestId,
    p_code: code,
  });
  if (error) throw new Error(errorText(error));

  const raw = data as string | null;
  return {
    code,
    expiresAt: raw ? new Date(raw).getTime() : Date.now() + 24 * 3600 * 1000,
  };
}

/**
 * Гишүүн кодоо ашиглаж, шинэ нууц үг тавина. Амжилттай бол шууд нэвтэрнэ.
 * Нэвтрэлтийн имэйл sign code-оос үүсдэг тул ердийн signInUser-ээр нэвтэрнэ.
 */
export async function redeemOneTimeCode(
  signCode: string,
  oneTimeCode: string,
  newPassword: string,
): Promise<void> {
  ensureConfigured();

  const code = signCode.trim().toUpperCase();
  const otp = oneTimeCode.trim().toUpperCase();

  if (code.length === 0) throw new Error('Sign code оруулна уу.');
  if (otp.length === 0) throw new Error('Нэг удаагийн код оруулна уу.');
  if (newPassword.length < 6) throw new Error('Нууц үг дор хаяж 6 тэмдэгттэй байх ёстой.');

  const { error } = await supabase.rpc('redeem_code_and_set_password', {
    p_sign_code: code,
    p_code: otp,
    p_new_password: newPassword,
  });
  if (error) throw new Error(errorText(error));

  await signInUser(code, newPassword);
}

/* ------------------------------------------------------------
 * Data
 * ---------------------------------------------------------- */

export async function fetchMembers(): Promise<Member[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorText(error));
  return ((data ?? []) as ProfileRow[]).map(mapProfile);
}

export async function fetchDates(): Promise<EventDates> {
  if (!isSupabaseConfigured) return EMPTY_DATES;
  const { data, error } = await supabase
    .from('event_dates')
    .select('registration, draw, gift_day, draw_done')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw new Error(errorText(error));
  if (!data) return EMPTY_DATES;

  const row = data as {
    registration: string | null;
    draw: string | null;
    gift_day: string | null;
    draw_done: boolean | null;
  };

  return {
    registration: row.registration,
    draw: row.draw,
    giftDay: row.gift_day,
    drawDone: Boolean(row.draw_done),
  };
}

export async function saveDates(dates: EventDates): Promise<void> {
  ensureConfigured();
  const { error } = await supabase
    .from('event_dates')
    .update({
      registration: dates.registration,
      draw: dates.draw,
      gift_day: dates.giftDay,
      draw_done: dates.drawDone,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1);
  if (error) throw new Error(errorText(error));
}

export async function fetchMyMonita(): Promise<MonitaRecipient | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc('get_my_monita');
  if (error) return null;
  const rows = (data ?? []) as Array<{ full_name: string; sign_code: string; wishlist: string }>;
  const row = rows[0];
  if (!row) return null;
  return {
    fullName: row.full_name,
    signCode: row.sign_code,
    wishlist: row.wishlist ?? '',
  };
}

export async function updateWishlist(profileId: string, wishlist: string): Promise<void> {
  ensureConfigured();
  const { error } = await supabase
    .from('profiles')
    .update({ wishlist: wishlist.trim() })
    .eq('id', profileId);
  if (error) throw new Error(errorText(error));
}

/* ------------------------------------------------------------
 * Admin actions (RLS: зөвхөн sign code 1804MB)
 * ---------------------------------------------------------- */

export async function setMemberStatus(id: string, status: UserStatus): Promise<void> {
  ensureConfigured();
  // select('id') нь сервер үнэхээр мөр өөрчилсөн эсэхийг буцаана.
  // RLS өөрчлөлтийг хаавал 0 мөр буцаж, хэрэглэгч алдааг шууд харна.
  const { data, error } = await supabase
    .from('profiles')
    .update({ status })
    .eq('id', id)
    .select('id');
  if (error) throw new Error(errorText(error));
  if (!data || data.length === 0) {
    throw new Error(
      'Сервер өөрчлөлтийг хүлээж аваагүй. Таны бүртгэлд зохион байгуулагчийн эрх байхгүй байна (RLS).',
    );
  }
}

export async function deleteMember(id: string): Promise<void> {
  ensureConfigured();
  const { error } = await supabase.from('profiles').delete().eq('id', id);
  if (error) throw new Error(errorText(error));
}

/*
 * Sign code солих. Бүртгэлийн дүрэмтэй ижил: 4-12 тэмдэгт, том латин үсэг ба тоо.
 * Зөвхөн тухайн мөрийн sign_code талбарыг л илгээнэ. RLS болон
 * protect_profile_columns trigger нь админ биш хэрэглэгчийн өөрчлөлтийг хаана.
 */
export const SIGN_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;

export function checkSignCode(raw: string): string {
  const code = raw.trim().toUpperCase();

  if (code.length === 0) throw new Error('Sign code хоосон байна.');
  if (code.length < 4) throw new Error('Sign code дор хаяж 4 тэмдэгттэй байх ёстой.');
  if (code.length > 12) throw new Error('Sign code 12 тэмдэгтээс урт байж болохгүй.');
  if (!SIGN_CODE_PATTERN.test(code)) {
    throw new Error('Sign code-д зөвхөн латин үсэг (A-Z) ба тоо (0-9) хэрэглэнэ.');
  }
  if (code === ADMIN_SIGN_CODE) throw new Error('Админ код руу солихыг хориглоно.');
  if (code === ADMIN_PIN) throw new Error('Удирдлагын PIN код руу солихыг хориглоно.');

  return code;
}

export async function updateMemberSignCode(
  id: string,
  rawCode: string,
  currentCode: string,
): Promise<string> {
  ensureConfigured();

  const code = checkSignCode(rawCode);
  if (code === currentCode.trim().toUpperCase()) {
    throw new Error('Шинэ код одоогийн кодтой ижил байна.');
  }

  const duplicate = await registrationError(code, '');
  if (duplicate) throw new Error('Энэ Sign code өөр гишүүнд ашиглагдаж байна. Өөр код оруулна уу.');

  const { data, error } = await supabase
    .from('profiles')
    .update({ sign_code: code })
    .eq('id', id)
    .select('id');
  if (error) throw new Error(errorText(error));
  if (!data || data.length === 0) {
    throw new Error(
      'Сервер өөрчлөлтийг хүлээж аваагүй. Таны бүртгэлд зохион байгуулагчийн эрх байхгүй байна (RLS).',
    );
  }

  return code;
}

export async function addTestMembers(): Promise<void> {
  ensureConfigured();
  const stamp = Math.random().toString(36).slice(2, 6).toUpperCase();
  const base = Date.now() % 1000000;

  const rows = DUMMY_NAMES.map((name, index) => ({
    full_name: name,
    sign_code: `TEST${stamp}${index + 1}`,
    phone: `99${String((base + index) % 1000000).padStart(6, '0')}`,
    wishlist: index % 2 === 0 ? 'Гар утасны тэжээгч, амттан' : 'Уншвал зохих ном, дулаан цүнх',
    status: 'approved' as UserStatus,
  }));

  const { error } = await supabase.from('profiles').insert(rows);
  if (error) throw new Error(errorText(error));
}

function buildDerangement(pool: Member[]): Assignment[] {
  for (let attempt = 0; attempt < 80; attempt++) {
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const valid = shuffled.every((member, index) => member.id !== pool[index].id);
    if (valid) {
      return shuffled.map((recipient, index) => ({
        giverId: pool[index].id,
        recipientId: recipient.id,
      }));
    }
  }
  throw new Error('Сугалаа бүтсэнгүй. Дахин оролдоно уу.');
}

export async function runDraw(members: Member[]): Promise<Assignment[]> {
  ensureConfigured();
  const pool = members.filter((member) => member.status === 'approved');
  if (pool.length < 2) {
    throw new Error('Сугалаа хийхэд дор хаяж 2 зөвшөөрөгдсөн гишүүн шаардлагатай.');
  }

  const pairs = buildDerangement(pool);

  const { error: deleteError } = await supabase
    .from('assignments')
    .delete()
    .not('giver_id', 'is', null);
  if (deleteError) throw new Error(errorText(deleteError));

  const { error: insertError } = await supabase
    .from('assignments')
    .insert(pairs.map((pair) => ({ giver_id: pair.giverId, recipient_id: pair.recipientId })));
  if (insertError) throw new Error(errorText(insertError));

  const { error: datesError } = await supabase
    .from('event_dates')
    .update({ draw_done: true, updated_at: new Date().toISOString() })
    .eq('id', 1);
  if (datesError) throw new Error(errorText(datesError));

  return pairs;
}

export async function clearDraw(): Promise<void> {
  ensureConfigured();
  const { error: deleteError } = await supabase
    .from('assignments')
    .delete()
    .not('giver_id', 'is', null);
  if (deleteError) throw new Error(errorText(deleteError));

  const { error } = await supabase
    .from('event_dates')
    .update({ draw_done: false, updated_at: new Date().toISOString() })
    .eq('id', 1);
  if (error) throw new Error(errorText(error));
}

/* ------------------------------------------------------------
 * Realtime sync
 * ---------------------------------------------------------- */

export function subscribeToUpdates(onChange: () => void): () => void {
  if (!isSupabaseConfigured) return () => {};

  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, 250);
  };

  const channel = supabase
    .channel('monita-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, schedule)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments' }, schedule)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'event_dates' }, schedule)
    .subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    void supabase.removeChannel(channel);
  };
}
