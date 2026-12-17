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
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  authFetch,
  detectRuntimeMode,
  logOut,
  signInWithGoogle,
  type RuntimeMode,
} from './lib/firebase.ts';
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

type NavTab =
  | 'dashboard'
  | 'request'
  | 'approvals'
  | 'requests'
  | 'calendar'
  | 'staff'
  | 'policies'
  | 'reports';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'ภาพรวมระบบ', icon: LayoutDashboard },
  { id: 'request', label: 'ยื่นขอลา', icon: FilePlus2 },
  { id: 'approvals', label: 'อนุมัติการลา', icon: CheckSquare },
  { id: 'requests', label: 'รายการใบลา', icon: FileSpreadsheet },
  { id: 'calendar', label: 'ปฏิทินวันลา', icon: Calendar },
  { id: 'staff', label: 'จัดการบุคลากร', icon: Users },
  { id: 'policies', label: 'ตั้งค่าสิทธิการลา', icon: Settings },
  { id: 'reports', label: 'รายงานสถิติ', icon: BarChart3 },
];

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode | null>(null);
  const [staticSignedIn, setStaticSignedIn] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<BootstrapData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const todayIso = '2026-12-16';

  useEffect(() => {
    void detectRuntimeMode().then((mode) => {
      setRuntimeMode(mode);
    });
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isAuthenticated =
    runtimeMode === 'static' ? staticSignedIn : runtimeMode === 'server' && fbUser !== null;

  const loadBootstrap = useCallback(async () => {
    if (!runtimeMode) return;
    if (runtimeMode === 'server' && !auth.currentUser) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const res = await authFetch('/api/bootstrap');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ไม่สามารถโหลดข้อมูลได้');
      setData(json as BootstrapData);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล');
    } finally {
      setLoadingData(false);
    }
  }, [runtimeMode]);

  useEffect(() => {
    if (isAuthenticated && runtimeMode) {
      void loadBootstrap();
    } else if (!isAuthenticated) {
      setData(null);
    }
  }, [isAuthenticated, runtimeMode, loadBootstrap]);

  const handleSignIn = async () => {
    if (runtimeMode === 'static') {
      setStaticSignedIn(true);
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    if (runtimeMode === 'static') {
      setStaticSignedIn(false);
      return;
    }
    void logOut();
  };

  const handleRoleSwitch = async (role: UserRole, employeeId: number | null) => {
    try {
      await authFetch('/api/session/profile', {
        method: 'POST',
        body: JSON.stringify({ role, employeeId }),
      });
      await loadBootstrap();
    } catch {
      // ignore transient error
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

  if (!authReady || !runtimeMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        กำลังตรวจสอบสถานะผู้ใช้งาน...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        loading={authBusy}
        error={authError}
        staticMode={runtimeMode === 'static'}
      />
    );
  }

  const pendingCount =
    data?.leaveRequests.filter(
      (r) =>
        r.status === 'pending_head' ||
        r.status === 'pending_approver' ||
        r.status === 'head_approved',
    ).length ?? 0;

  const unreadNotifCount = data?.notifications.filter((n) => !n.isRead).length ?? 0;
  const activeRole = (data?.currentUser?.role as UserRole) || 'admin';
  const currentTabMeta = NAV_ITEMS.find((n) => n.id === activeTab);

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
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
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

        {/* Role & Employee Context Selector inside Sidebar Footer */}
        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">บทบาทผู้ใช้งาน (RBAC)</label>
            <select
              value={activeRole}
              onChange={(e) =>
                handleRoleSwitch(e.target.value as UserRole, data?.currentUser?.employeeId ?? null)
              }
              className="w-full px-2.5 py-1.5 rounded bg-slate-900/60 border border-white/15 text-white text-xs"
            >
              {(Object.keys(ROLE_META) as UserRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0">
              <div className="font-medium text-white truncate">
                {fbUser?.displayName || fbUser?.email || data?.currentUser?.displayName || 'ผู้ดูแลระบบ'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {fbUser?.email || data?.currentUser?.email || 'surin-eng@surinhosp.go.th'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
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
              {NAV_ITEMS.map((item) => {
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
                      activeTab === item.id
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
              <span className="truncate">
                {fbUser?.email || data?.currentUser?.email || 'surin-eng@surinhosp.go.th'}
              </span>
              <button type="button" onClick={handleSignOut} className="text-slate-300">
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
            {/* Real Notification Bell */}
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

            <button
              type="button"
              onClick={() => setActiveTab('request')}
              className="px-4 py-2 bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              ยื่นขอลา
            </button>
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
          ) : data ? (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  data={data}
                  todayIso={todayIso}
                  onNavigate={(t) => setActiveTab(t as NavTab)}
                />
              )}
              {activeTab === 'request' && (
                <LeaveRequestFormView
                  data={data}
                  todayIso={todayIso}
                  onSuccess={loadBootstrap}
                />
              )}
              {activeTab === 'approvals' && (
                <ApprovalsView data={data} onRefresh={loadBootstrap} />
              )}
              {activeTab === 'requests' && (
                <LeaveRequestsListView data={data} onRefresh={loadBootstrap} />
              )}
              {activeTab === 'calendar' && (
                <LeaveCalendarView data={data} todayIso={todayIso} />
              )}
              {activeTab === 'staff' && (
                <StaffManagementView data={data} onRefresh={loadBootstrap} />
              )}
              {activeTab === 'policies' && (
                <PolicySettingsView data={data} onRefresh={loadBootstrap} />
              )}
              {activeTab === 'reports' && <ReportsView data={data} />}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
