import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CheckSquare,
  FilePlus2,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  authFetch,
  logOut,
  registerWithUsernamePassword,
  signInWithGoogle,
  signInWithUsernamePassword,
} from './lib/firebase.ts';
import { ensureCurrentUserAccount, getFirebaseBootstrapData } from './lib/firebaseDb.ts';
import { ROLE_META, type UserRole } from './shared/leaveCalculations.ts';
import type { BootstrapData } from './types/leave.ts';
import { ApprovalsView } from './components/ApprovalsView.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { LeaveCalendarView } from './components/LeaveCalendarView.tsx';
import { LeaveRequestFormView } from './components/LeaveRequestFormView.tsx';
import { LeaveRequestsListView } from './components/LeaveRequestsListView.tsx';
import { PolicySettingsView } from './components/PolicySettingsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { StaffManagementView } from './components/StaffManagementView.tsx';
import { UserPermissionsView } from './components/UserPermissionsView.tsx';

type NavTab =
  | 'dashboard'
  | 'request'
  | 'approvals'
  | 'requests'
  | 'calendar'
  | 'staff'
  | 'policies'
  | 'reports'
  | 'users';

const ALL_NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'ภาพรวมระบบ', icon: LayoutDashboard },
  { id: 'request', label: 'ยื่นขอลา', icon: FilePlus2 },
  { id: 'approvals', label: 'อนุมัติการลา', icon: CheckSquare },
  { id: 'requests', label: 'รายการใบลา', icon: FileSpreadsheet },
  { id: 'calendar', label: 'ปฏิทินวันลา', icon: Calendar },
  { id: 'staff', label: 'จัดการบุคลากร', icon: Users },
  { id: 'policies', label: 'ตั้งค่าสิทธิการลา', icon: Settings },
  { id: 'reports', label: 'รายงานสถิติ', icon: BarChart3 },
  { id: 'users', label: 'สิทธิ์ผู้ใช้งาน', icon: Shield },
];

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/email-already-in-use') {
    return 'ชื่อผู้ใช้หรืออีเมลนี้ถูกสมัครใช้งานไปแล้ว กรุณาเข้าสู่ระบบหรือใช้ชื่อผู้ใช้อื่น';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
  }
  if (code === 'auth/weak-password') {
    return 'รหัสผ่านสั้นเกินไป กรุณาตั้งอย่างน้อย 6 ตัวอักษร';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'กรุณาเปิดใช้งานการเข้าสู่ระบบแบบ Email/Password ใน Firebase Console (Authentication -> Sign-in method) ก่อนสมัครด้วยชื่อผู้ใช้และรหัสผ่าน หรือเข้าสู่ระบบด้วย Google Account';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'โดเมนนี้ยังไม่ได้เพิ่มใน Authorized domains ของ Firebase Authentication กรุณาเพิ่มโดเมนนี้ใน Firebase Console';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'ยกเลิกการเข้าสู่ระบบด้วย Google';
  }
  return err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ';
}

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<BootstrapData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(
    new Date(),
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadBootstrap = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const bootstrap = await getFirebaseBootstrapData();
      setData(bootstrap);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล Firebase');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (fbUser) {
      void loadBootstrap();
    } else {
      setData(null);
    }
  }, [fbUser, loadBootstrap]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePasswordSignIn = async (usernameOrEmail: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithUsernamePassword(usernameOrEmail, password);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async (params: { username: string; password: string; displayName: string }) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await registerWithUsernamePassword(params);
      await ensureCurrentUserAccount({
        username: params.username,
        displayName: params.displayName,
      });
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await authFetch('/api/notifications/read-all', { method: 'POST' });
      await loadBootstrap();
    } catch {
      // ignore
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        กำลังตรวจสอบสถานะผู้ใช้งาน...
      </div>
    );
  }

  if (!fbUser) {
    return (
      <AuthGate
        onGoogleSignIn={handleGoogleSignIn}
        onPasswordSignIn={handlePasswordSignIn}
        onRegister={handleRegister}
        loading={authBusy}
        error={authError}
      />
    );
  }

  const currentUser = data?.currentUser;
  const activeRole = (currentUser?.role as UserRole) || 'staff';
  const isAdmin = activeRole === 'admin';

  const visibleNavItems = ALL_NAV_ITEMS.filter((item) => {
    if (!currentUser) return item.id === 'dashboard';
    if (isAdmin) return true;
    switch (item.id) {
      case 'dashboard':
      case 'calendar':
        return true;
      case 'request':
      case 'requests':
        return currentUser.canSubmitLeave;
      case 'approvals':
        return currentUser.canApproveHead || currentUser.canApproveFinal;
      case 'staff':
        return currentUser.canManageStaff;
      case 'policies':
        return currentUser.canManagePolicies;
      case 'reports':
        return currentUser.canViewAllReports;
      case 'users':
        return currentUser.canManagePermissions;
      default:
        return false;
    }
  });

  const safeActiveTab = visibleNavItems.some((i) => i.id === activeTab) ? activeTab : 'dashboard';

  const pendingCount =
    data?.leaveRequests.filter(
      (r) =>
        r.status === 'pending_head' ||
        r.status === 'pending_approver' ||
        r.status === 'head_approved',
    ).length ?? 0;

  const unreadNotifCount = data?.notifications.filter((n) => !n.isRead).length ?? 0;
  const currentTabMeta = visibleNavItems.find((n) => n.id === safeActiveTab);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0F2942] text-slate-100 no-print">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0D9488] text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm tracking-tight text-white truncate">
              SURIN HOSPITAL
            </div>
            <div className="text-[11px] text-slate-300 truncate">
              โครงสร้างพื้นฐานและวิศวกรรมฯ
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = safeActiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0D9488] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'approvals' && pendingCount > 0 && (
                  <span className="text-xs font-mono-num bg-white/15 px-1.5 py-0.5 rounded">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* User Profile & Role Badge in Sidebar Footer */}
        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div className="px-2.5 py-2 rounded bg-slate-900/50 border border-white/10">
            <div className="text-[10px] text-slate-400">สิทธิ์การใช้งานปัจจุบัน</div>
            <div className="font-semibold text-teal-300 mt-0.5">
              {ROLE_META[activeRole]?.label || activeRole}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0">
              <div className="font-medium text-white truncate">
                {currentUser?.displayName || fbUser.displayName || fbUser.email}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                @{currentUser?.username || fbUser.email}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logOut()}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded cursor-pointer"
              title="ออกจากระบบ"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0F2942] text-white flex flex-col z-10">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <span className="font-display font-bold text-sm">SURIN HOSPITAL</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      safeActiveTab === item.id
                        ? 'bg-[#0D9488] text-white'
                        : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10 flex items-center justify-between text-xs">
              <span className="truncate">{currentUser?.displayName || fbUser.email}</span>
              <button type="button" onClick={() => void logOut()} className="text-slate-300">
                ออกจากระบบ
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>โรงพยาบาลสุรินทร์</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{currentTabMeta?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg relative cursor-pointer"
                aria-label="การแจ้งเตือน"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-mono-num flex items-center justify-center">
                    {unreadNotifCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">การแจ้งเตือนระบบลา</span>
                    <button
                      type="button"
                      onClick={handleMarkNotificationsRead}
                      className="text-[11px] text-teal-700 hover:underline cursor-pointer"
                    >
                      อ่านทั้งหมด
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {!data?.notifications.length ? (
                      <div className="p-4 text-xs text-slate-500 text-center">ไม่มีการแจ้งเตือน</div>
                    ) : (
                      data.notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 text-xs space-y-0.5 ${
                            n.isRead ? 'bg-white' : 'bg-teal-50/40'
                          }`}
                        >
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <div className="text-slate-600 leading-relaxed">{n.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {(!currentUser || currentUser.canSubmitLeave) && (
              <button
                type="button"
                onClick={() => setActiveTab('request')}
                className="px-4 py-2 bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                ยื่นขอลา
              </button>
            )}
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {dataError ? (
            <div className="bg-white border border-red-200 rounded-xl p-6 text-center space-y-3">
              <p className="text-sm text-red-700 font-medium">{dataError}</p>
              <button
                type="button"
                onClick={loadBootstrap}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-lg cursor-pointer"
              >
                ลองโหลดใหม่อีกครั้ง
              </button>
            </div>
          ) : loadingData && !data ? (
            <div className="space-y-4">
              <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl p-5" />
                ))}
              </div>
              <div className="h-80 bg-white border border-slate-200 rounded-xl" />
            </div>
          ) : data?.needsSeed ? (
            <div className="bg-white border border-amber-200 rounded-xl p-6 max-w-xl mx-auto mt-8 space-y-3 text-center">
              <h2 className="text-base font-bold text-slate-900">
                รอผู้ดูแลระบบนำเข้าข้อมูลเริ่มต้นเข้าสู่ Firebase
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                บัญชีของคุณ ({currentUser?.displayName}) ถูกสร้างใน Firebase เรียบร้อยแล้ว ขณะนี้ระบบกำลังรอผู้ดูแลระบบหลักเข้าสู่ระบบครั้งแรกเพื่อนำเข้าข้อมูลบุคลากร 40 รายและกำหนดสิทธิ์การใช้งานให้คุณ
              </p>
              <button
                type="button"
                onClick={() => void loadBootstrap()}
                className="px-4 py-2 bg-[#0D9488] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                รีเฟรชข้อมูล
              </button>
            </div>
          ) : data ? (
            <>
              {safeActiveTab === 'dashboard' && (
                <DashboardView
                  data={data}
                  todayIso={todayIso}
                  onNavigate={(t) => setActiveTab(t as NavTab)}
                />
              )}
              {safeActiveTab === 'request' && (
                <LeaveRequestFormView
                  data={data}
                  todayIso={todayIso}
                  onSuccess={loadBootstrap}
                />
              )}
              {safeActiveTab === 'approvals' && (
                <ApprovalsView data={data} onRefresh={loadBootstrap} />
              )}
              {safeActiveTab === 'requests' && (
                <LeaveRequestsListView data={data} onRefresh={loadBootstrap} />
              )}
              {safeActiveTab === 'calendar' && (
                <LeaveCalendarView data={data} todayIso={todayIso} onRefresh={loadBootstrap} />
              )}
              {safeActiveTab === 'staff' && (
                <StaffManagementView data={data} onRefresh={loadBootstrap} />
              )}
              {safeActiveTab === 'policies' && (
                <PolicySettingsView data={data} onRefresh={loadBootstrap} />
              )}
              {safeActiveTab === 'reports' && <ReportsView data={data} />}
              {safeActiveTab === 'users' && (
                <UserPermissionsView data={data} onRefresh={loadBootstrap} />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
