import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Globe,
  KeyRound,
  Mail,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { SubjectTag } from '@/components/ui/SubjectTag';
import { LogoMark } from '@/components/Logo';
import { useAuth } from '@/components/auth/AuthProvider';
import { supabase, type Role } from '@/lib/supabase';
import { navForRole } from '@/data/nav';
import { useStudentAssignments, useStudentClasses } from '@/hooks/useStudent';
import { useNotebooks } from '@/hooks/useNotebooks';
import { useTeacherAssignments, useTeacherClasses, useToGrade } from '@/hooks/useTeacher';
import { enablePushNotifications } from '@/lib/push';
import type { SubjectKey } from '@/data/mock';

const roleLabel: Record<Role, string> = {
  student: 'Student',
  teacher: 'Teacher',
  admin: 'Administrator',
};

const roleTone: Record<Role, 'ink' | 'leaf' | 'amber'> = {
  student: 'ink',
  teacher: 'leaf',
  admin: 'amber',
};

const subjectKeys: SubjectKey[] = ['maths', 'science', 'english', 'history', 'computer'];
function subjectKey(value: string): SubjectKey {
  const normalised = value.toLowerCase();
  return subjectKeys.includes(normalised as SubjectKey) ? (normalised as SubjectKey) : 'maths';
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string | number }) {
  return (
    <div className="px-4 py-4 sm:px-5">
      <span className="w-9 h-9 grid place-items-center rounded-xl bg-ink-50 dark:bg-ink-700 text-ink-500 dark:text-ink-100">
        {icon}
      </span>
      <p className="font-heading font-extrabold text-2xl text-ink-600 dark:text-white mt-2.5 leading-none">{value}</p>
      <p className="text-xs text-ink-400 dark:text-ink-200 mt-1.5">{label}</p>
    </div>
  );
}

export default function ProfilePage() {
  const { session, profile } = useAuth();
  const role: Role = profile?.role ?? 'student';
  const isStudent = role === 'student';
  const isTeacher = role === 'teacher';

  const { assignments } = useStudentAssignments(isStudent ? session?.userId : undefined);
  const { classes } = useStudentClasses(isStudent ? session?.userId : undefined);
  const { notebooks } = useNotebooks(isStudent ? session?.userId : undefined);
  const { classes: teacherClasses } = useTeacherClasses(isTeacher ? session?.userId : undefined);
  const { assignments: teacherAssignments } = useTeacherAssignments(isTeacher ? session?.userId : undefined);
  const { items: toGrade } = useToGrade(isTeacher ? session?.userId : undefined);

  const [account, setAccount] = useState<{
    createdAt?: string;
    lastSignIn?: string;
    provider?: string;
  }>({});
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active || !data.user) return;
      setAccount({
        createdAt: data.user.created_at,
        lastSignIn: data.user.last_sign_in_at ?? undefined,
        provider:
          (data.user.app_metadata?.provider as string | undefined) ??
          data.user.identities?.[0]?.provider ??
          'email',
      });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
    void navigator.serviceWorker
      .getRegistration('/sw.js')
      .then((registration) => registration?.pushManager.getSubscription())
      .then((subscription) => {
        if (active) setPushEnabled(Boolean(subscription));
      })
      .catch(() => {
        if (active) setPushEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleEnablePush = async () => {
    if (!session?.userId) return;
    setPushBusy(true);
    setPushMessage(null);
    try {
      const enabled = await enablePushNotifications(session.userId);
      const permission = typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported';
      setNotificationPermission(permission);
      setPushEnabled(enabled);
      setPushMessage(
        enabled
          ? 'Background alerts are enabled on this browser.'
          : permission === 'denied'
          ? 'Notifications are blocked. Allow them in your browser site settings, then try again.'
          : 'We could not enable alerts on this browser. Please try again.'
      );
    } catch {
      setPushMessage('We could not enable alerts on this browser. Please try again.');
    } finally {
      setPushBusy(false);
    }
  };

  const stats = useMemo(() => {
    if (isStudent) {
      const pending = assignments.filter((a) => a.status === 'pending').length;
      const submitted = assignments.filter((a) => a.status === 'submitted').length;
      const graded = assignments.filter((a) => a.status === 'graded').length;
      return [
        { icon: <Users size={18} />, label: 'Classes joined', value: classes.length },
        { icon: <ClipboardList size={18} />, label: 'Due now', value: pending },
        { icon: <CheckCircle2 size={18} />, label: 'Submitted', value: submitted },
        { icon: <GraduationCap size={18} />, label: 'Graded', value: graded },
      ];
    }
    if (isTeacher) {
      const students = teacherClasses.reduce((total, c) => total + (c.student_count ?? 0), 0);
      return [
        { icon: <Users size={18} />, label: 'Classes taught', value: teacherClasses.length },
        { icon: <GraduationCap size={18} />, label: 'Students reached', value: students },
        { icon: <ClipboardList size={18} />, label: 'Assignments', value: teacherAssignments.length },
        { icon: <CheckCircle2 size={18} />, label: 'To grade', value: toGrade.length },
      ];
    }
    return [
      { icon: <ShieldCheck size={18} />, label: 'Access level', value: 'Admin' },
      { icon: <UserRound size={18} />, label: 'Account', value: 'Active' },
      { icon: <KeyRound size={18} />, label: 'Approvals', value: 'Manage' },
      { icon: <Sparkles size={18} />, label: 'Session', value: 'Secure' },
    ];
  }, [assignments, classes.length, isStudent, isTeacher, teacherAssignments.length, teacherClasses, toGrade.length]);

  const initials =
    (profile?.full_name ?? 'OFS Pad')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'OF';

  const quickLinks =
    role === 'teacher'
      ? [
          { label: 'My classes', to: '/teacher/classes', icon: <Users size={18} /> },
          { label: 'Assignments', to: '/teacher/assignments', icon: <ClipboardList size={18} /> },
          { label: 'Exams', to: '/teacher/exams', icon: <CalendarDays size={18} /> },
        ]
      : role === 'admin'
      ? [
          { label: 'Teacher approvals', to: '/admin', icon: <ShieldCheck size={18} /> },
          { label: 'Public home', to: '/', icon: <Globe size={18} /> },
        ]
      : [
          { label: 'My notebooks', to: '/student/notebooks', icon: <BookOpen size={18} /> },
          { label: 'Assignments', to: '/student/assignments', icon: <ClipboardList size={18} /> },
          { label: 'Planner', to: '/student/planner', icon: <CalendarDays size={18} /> },
        ];

  if (!profile) {
    return (
      <div className="min-h-screen grid place-items-center bg-paper dark:bg-ink-900">
        <p className="text-sm text-ink-300 dark:text-ink-200">Loading your profile…</p>
      </div>
    );
  }

  return (
    <AppShell role={role} nav={navForRole(role)} name={profile.full_name.split(' ')[0] ?? 'there'} notifications={[]}>
      <div className="space-y-6">
        {/* Profile hero */}
        <Card className="overflow-hidden p-0">
          <div className="relative bg-gradient-to-br from-ink-700 via-ink-600 to-ink-500 px-5 sm:px-7 py-7 text-white overflow-hidden">
            <span className="absolute -right-10 -top-12 w-52 h-52 rounded-full bg-white/10" aria-hidden="true" />
            <span className="absolute right-24 -bottom-16 w-40 h-40 rounded-full bg-[#F97316]/20" aria-hidden="true" />
            <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
              <span className="w-20 h-20 shrink-0 rounded-2xl bg-white/15 ring-4 ring-white/20 grid place-items-center font-heading font-extrabold text-2xl tracking-wide">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">Your profile dashboard</p>
                <h1 className="font-heading font-extrabold text-2xl sm:text-3xl mt-1 truncate">{profile.full_name}</h1>
                <p className="text-sm text-white/80 mt-1 inline-flex items-center gap-1.5">
                  <Mail size={14} /> {session?.email ?? 'Signed in with Google'}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <Badge tone={roleTone[role]}>{roleLabel[role]}</Badge>
                  <span className="text-xs text-white/70">Member since {formatDate(account.createdAt)}</span>
                </div>
              </div>
              <div className="hidden sm:block shrink-0 rounded-2xl bg-white/10 p-2 ring-1 ring-white/20">
                <LogoMark className="w-14 h-14" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-ink-100 dark:divide-ink-700 bg-white dark:bg-ink-800">
            {stats.map((stat) => (
              <Stat key={stat.label} icon={stat.icon} label={stat.label} value={stat.value} />
            ))}
          </div>
        </Card>

        <div className="grid lg:grid-cols-[1.35fr_1fr] gap-5 items-start">
          <div className="space-y-5">
            {/* Account details */}
            <Card>
              <div className="flex items-center gap-2 mb-4">
                <UserRound size={18} className="text-ink-500 dark:text-ink-100" />
                <h2 className="font-heading font-bold text-lg text-ink-600 dark:text-white">Your details</h2>
              </div>
              <div className="space-y-4">
                <div>
                  <span className="block text-sm font-semibold text-ink-500 dark:text-ink-100 mb-1.5">Full name</span>
                  <span className="relative block rounded-xl bg-ink-50/70 dark:bg-ink-700/50 border border-ink-100 dark:border-ink-700 px-4 h-12 flex items-center text-ink-600 dark:text-white">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300 dark:text-ink-300">
                      <UserRound size={18} />
                    </span>
                    <span className="pl-7">{profile.full_name}</span>
                  </span>
                  <span className="block text-xs text-ink-300 dark:text-ink-300 mt-1.5">Your registered name is fixed after account creation.</span>
                </div>
                <div>
                  <span className="block text-sm font-semibold text-ink-500 dark:text-ink-100 mb-1.5">Email address</span>
                  <span className="relative block rounded-xl bg-ink-50/70 dark:bg-ink-700/50 border border-ink-100 dark:border-ink-700 px-4 h-12 flex items-center text-ink-400 dark:text-ink-200">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300 dark:text-ink-300">
                      <Mail size={18} />
                    </span>
                    <span className="pl-7">{session?.email ?? 'Signed in with Google'}</span>
                  </span>
                  <span className="block text-xs text-ink-300 dark:text-ink-300 mt-1.5">
                    Your school email is your registered sign-in identity.
                  </span>
                </div>
                <Link
                  to="/auth?mode=recover"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-ink-100 px-4 text-sm font-heading font-semibold text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-600 dark:border-ink-700 dark:text-ink-100 dark:hover:bg-ink-700 dark:hover:text-white"
                >
                  <KeyRound size={17} /> Reset password by email OTP
                </Link>
              </div>
            </Card>

            {/* Notification settings */}
            <Card>
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 shrink-0 grid place-items-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-700/20 dark:text-amber-100">
                  <Bell size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading font-bold text-lg text-ink-600 dark:text-white">Notification settings</h2>
                    {pushEnabled && <Badge tone="leaf">Enabled</Badge>}
                  </div>
                  <p className="text-sm text-ink-400 dark:text-ink-200 mt-1">
                    Get important assignments, announcements, doubt answers, grades, and exam reminders even when OFS Pad is not open.
                  </p>
                  <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    {!pushEnabled && notificationPermission !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={() => void handleEnablePush()}
                        disabled={pushBusy}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ink-600 px-4 text-sm font-heading font-semibold text-white transition-colors hover:bg-ink-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-ink-500 dark:hover:bg-ink-400"
                      >
                        <Bell size={17} /> {pushBusy ? 'Enabling alerts…' : 'Enable notifications'}
                      </button>
                    )}
                    {pushEnabled && <span className="text-sm font-semibold text-leaf-700 dark:text-leaf-100">This browser is subscribed.</span>}
                    {notificationPermission === 'denied' && (
                      <span className="text-xs text-ink-400 dark:text-ink-200">Allow notifications in your browser site settings first.</span>
                    )}
                  </div>
                  {pushMessage && <p className="mt-3 text-xs text-ink-400 dark:text-ink-200">{pushMessage}</p>}
                </div>
              </div>
            </Card>
          </div>

          <div className="space-y-5">
            {/* Classes */}
            <Card>
              <div className="flex items-center gap-2 mb-3">
                <Users size={18} className="text-ink-500 dark:text-ink-100" />
                <h2 className="font-heading font-bold text-lg text-ink-600 dark:text-white">
                  {role === 'teacher' ? 'Classes you teach' : role === 'admin' ? 'Admin access' : 'Your classes'}
                </h2>
              </div>
              {isStudent ? (
                classes.length === 0 ? (
                  <p className="text-sm text-ink-400 dark:text-ink-200">
                    You have not joined a class yet. Use <strong>Join class</strong> on your home page with the code from
                    your teacher.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {classes.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-3">
                        <span className="text-sm font-heading font-semibold text-ink-600 dark:text-white truncate">
                          {c.name}
                        </span>
                        <SubjectTag subject={subjectKey(c.subject)} size="sm" />
                      </li>
                    ))}
                  </ul>
                )
              ) : isTeacher ? (
                teacherClasses.length === 0 ? (
                  <p className="text-sm text-ink-400 dark:text-ink-200">
                    No classes yet. Create your first class to share a join code with students.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {teacherClasses.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-3">
                        <span className="text-sm font-heading font-semibold text-ink-600 dark:text-white truncate">
                          {c.name}
                        </span>
                        <Badge tone="ink">{c.student_count ?? 0} students</Badge>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <p className="text-sm text-ink-400 dark:text-ink-200">
                  You can approve teacher emails, set approval windows, copy private signup links, and revoke unused
                  invitations from the admin dashboard.
                </p>
              )}
            </Card>

            {/* Quick links */}
            <Card>
              <h2 className="font-heading font-bold text-lg text-ink-600 dark:text-white mb-3">Quick links</h2>
              <div className="space-y-1.5">
                {quickLinks.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="flex items-center gap-3 px-3 h-11 rounded-xl text-sm font-heading font-semibold text-ink-500 hover:bg-ink-50 hover:text-ink-600 dark:text-ink-100 dark:hover:bg-ink-700 dark:hover:text-white transition-colors"
                  >
                    <span className="text-ink-400 dark:text-ink-200">{link.icon}</span>
                    {link.label}
                  </Link>
                ))}
              </div>
            </Card>

            {/* Account facts */}
            <Card>
              <h2 className="font-heading font-bold text-lg text-ink-600 dark:text-white mb-3">Account information</h2>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-400 dark:text-ink-200">Role</dt>
                  <dd className="font-semibold text-ink-600 dark:text-white">{roleLabel[role]}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-400 dark:text-ink-200">Sign-in method</dt>
                  <dd className="font-semibold text-ink-600 dark:text-white capitalize">{account.provider ?? 'Email'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-400 dark:text-ink-200">Last sign-in</dt>
                  <dd className="font-semibold text-ink-600 dark:text-white">{formatDate(account.lastSignIn)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-400 dark:text-ink-200">Member since</dt>
                  <dd className="font-semibold text-ink-600 dark:text-white">{formatDate(account.createdAt)}</dd>
                </div>
              </dl>
              <div className="mt-4 rounded-xl bg-leaf-50 dark:bg-ink-700/60 px-3 py-2.5 flex items-start gap-2">
                <ShieldCheck size={16} className="text-leaf-700 dark:text-leaf-100 mt-0.5 shrink-0" />
                <p className="text-xs text-leaf-700 dark:text-leaf-100">
                  Your registered profile details are protected by the school&apos;s database rules and are read-only here.
                </p>
              </div>
            </Card>
          </div>
        </div>

        {isStudent && (
          <p className="text-center text-xs text-ink-300 dark:text-ink-300 flex items-center justify-center gap-1.5 pb-2">
            <BookOpen size={12} /> {notebooks.length} notebook{notebooks.length === 1 ? '' : 's'} synced to your OFS Pad account
          </p>
        )}
      </div>
    </AppShell>
  );
}
