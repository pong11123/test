import { useState } from 'react';
import { Check, Edit3, Shield, UserCheck, UserX, X } from 'lucide-react';
import { ROLE_DEFAULT_PERMISSIONS, updateUserPermissions } from '../lib/firebaseDb.ts';
import { ROLE_META, type UserRole } from '../shared/leaveCalculations.ts';
import type { AppUser, BootstrapData, UserPermissions } from '../types/leave.ts';
import { StaffAvatar } from './StaffAvatar.tsx';

interface UserPermissionsViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

const PERMISSION_LABELS: Array<{ key: keyof UserPermissions; label: string; desc: string }> = [
  { key: 'canSubmitLeave', label: 'ยื่นขอลาออนไลน์', desc: 'สามารถสร้าง แก้ไขร่าง และส่งคำขอลาได้' },
  { key: 'canApproveHead', label: 'อนุมัติขั้นที่ 1 (หัวหน้ากลุ่มงาน)', desc: 'ตรวจสอบกำลังคนและรับรอง/ไม่อนุมัติใบลาขั้นแรก' },
  { key: 'canApproveFinal', label: 'อนุมัติขั้นที่ 2 (ผู้มีอำนาจ)', desc: 'พิจารณาลงนามอนุมัติหรือส่งกลับแก้ไขขั้นสุดท้าย' },
  { key: 'canManageStaff', label: 'จัดการบุคลากรและวันหยุด', desc: 'เพิ่ม/แก้ไขข้อมูลเจ้าหน้าที่ กลุ่มงานย่อย รูปถ่าย และปฏิทิน' },
  { key: 'canManagePolicies', label: 'ตั้งค่าสิทธิการลาและนโยบาย', desc: 'กำหนดโควตาวันลา เงื่อนไข 6 ประเภทจ้างงาน และรายชื่อผู้อนุมัติ' },
  { key: 'canManagePermissions', label: 'กำหนดสิทธิ์ผู้ใช้งานระบบ', desc: 'ปรับบทบาท สถานะ และสิทธิ์รายฟังก์ชันของบัญชีสมาชิก' },
  { key: 'canViewAllReports', label: 'ดูรายงานสถิติทั้งหมด', desc: 'เข้าถึงข้อมูลภาพรวม สถิติการลา และส่งออกข้อมูลทั้งฝ่าย' },
];

export function UserPermissionsView({ data, onRefresh }: UserPermissionsViewProps) {
  const accounts = data.allUserAccounts ?? (data.currentUser ? [data.currentUser] : []);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [status, setStatus] = useState<'active' | 'pending' | 'suspended'>('active');
  const [employeeId, setEmployeeId] = useState<number | ''>('');
  const [permissions, setPermissions] = useState<UserPermissions>(ROLE_DEFAULT_PERMISSIONS.staff);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openEdit = (user: AppUser) => {
    setEditingUser(user);
    setDisplayName(user.displayName);
    setRole(user.role);
    setStatus(user.status);
    setEmployeeId(user.employeeId ?? '');
    setPermissions({
      canSubmitLeave: user.canSubmitLeave,
      canApproveHead: user.canApproveHead,
      canApproveFinal: user.canApproveFinal,
      canManageStaff: user.canManageStaff,
      canManagePolicies: user.canManagePolicies,
      canManagePermissions: user.canManagePermissions,
      canViewAllReports: user.canViewAllReports,
    });
    setError(null);
  };

  const handleRolePresetChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setPermissions({ ...ROLE_DEFAULT_PERMISSIONS[nextRole] });
  };

  const handleSave = async () => {
    if (!editingUser) return;
    setSaving(true);
    setError(null);
    try {
      const linkedEmp =
        employeeId !== '' ? data.employees.find((e) => e.id === Number(employeeId)) : undefined;
      await updateUserPermissions({
        targetUid: editingUser.uid,
        displayName,
        role,
        status,
        employeeId: linkedEmp ? linkedEmp.id : null,
        departmentId: linkedEmp ? linkedEmp.departmentId : null,
        permissions,
      });
      await onRefresh();
      setEditingUser(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกสิทธิ์ผู้ใช้งานได้');
    } finally {
      setSaving(false);
    }
  };

  const empMap = new Map(data.employees.map((e) => [e.id, e]));
  const deptMap = new Map(data.departments.map((d) => [d.id, d]));

  const activeCount = accounts.filter((a) => a.status === 'active').length;
  const adminOrApproverCount = accounts.filter(
    (a) => a.role === 'admin' || a.role === 'head' || a.role === 'approver',
  ).length;
  const suspendedCount = accounts.filter((a) => a.status === 'suspended').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">จัดการผู้ใช้งานและกำหนดสิทธิ์ (Firebase RBAC)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            กำหนดบทบาท เชื่อมโยงรหัสเจ้าหน้าที่ และควบคุมสิทธิ์การเข้าถึงรายโมดูลของบัญชีที่สมัครใช้งาน
          </p>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">บัญชีผู้ใช้งานทั้งหมด</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">{accounts.length}</div>
          <div className="text-xs text-emerald-700 mt-1">เปิดใช้งาน {activeCount} บัญชี</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">ผู้มีสิทธิ์อนุมัติ / ผู้ดูแลระบบ</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">{adminOrApproverCount}</div>
          <div className="text-xs text-slate-500 mt-1">หัวหน้างาน ผู้อนุมัติ และ Admin</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">บัญชีที่ถูกระงับสิทธิ์</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">{suspendedCount}</div>
          <div className="text-xs text-slate-500 mt-1">ไม่สามารถเข้าถึงข้อมูลระบบ</div>
        </div>
      </div>

      {/* User Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">ผู้ใช้งาน / ชื่อผู้ใช้</th>
                <th className="px-4 py-3">เชื่อมโยงบุคลากร</th>
                <th className="px-4 py-3">บทบาท</th>
                <th className="px-4 py-3">สิทธิ์ที่เปิดใช้งาน</th>
                <th className="px-4 py-3">สถานะ</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((u) => {
                const linkedEmp = u.employeeId ? empMap.get(u.employeeId) : undefined;
                const linkedDept = linkedEmp ? deptMap.get(linkedEmp.departmentId) : undefined;
                const enabledPerms = PERMISSION_LABELS.filter((p) => u[p.key]).length;
                return (
                  <tr key={u.uid} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {linkedEmp ? (
                          <StaffAvatar employee={linkedEmp} size="sm" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center shrink-0">
                            {u.displayName.slice(0, 2)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{u.displayName}</div>
                          <div className="text-xs text-slate-500 font-mono-num truncate">
                            @{u.username} · {u.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {linkedEmp ? (
                        <div>
                          <div className="font-medium">
                            [{linkedEmp.employeeCode}] {linkedEmp.prefix}
                            {linkedEmp.firstName} {linkedEmp.lastName}
                          </div>
                          <div className="text-slate-500">{linkedDept?.nameTh}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">ยังไม่ผูกข้อมูลบุคลากร</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium ${
                          u.role === 'admin'
                            ? 'bg-slate-900 text-white'
                            : u.role === 'approver'
                              ? 'bg-teal-50 text-teal-800 border border-teal-200'
                              : u.role === 'head'
                                ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <Shield className="w-3 h-3" />
                        {ROLE_META[u.role]?.label || u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 font-mono-num">
                      {enabledPerms} / {PERMISSION_LABELS.length} สิทธิ์
                    </td>
                    <td className="px-4 py-3">
                      {u.status === 'active' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <UserCheck className="w-3.5 h-3.5" />
                          ใช้งานได้
                        </span>
                      ) : u.status === 'pending' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          รอตรวจสอบ
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                          <UserX className="w-3.5 h-3.5" />
                          ระงับสิทธิ์
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>กำหนดสิทธิ์</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Permissions Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">กำหนดสิทธิ์ผู้ใช้งาน</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  @{editingUser.username} ({editingUser.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ชื่อที่แสดงในระบบ
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    สถานะบัญชี
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'pending' | 'suspended')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    <option value="active">เปิดใช้งาน (Active)</option>
                    <option value="pending">รอตรวจสอบ (Pending)</option>
                    <option value="suspended">ระงับสิทธิ์ (Suspended)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    บทบาทหลัก (กำหนดค่าสิทธิ์อัตโนมัติ)
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRolePresetChange(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(ROLE_META) as UserRole[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_META[r].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    เชื่อมโยงรายชื่อเจ้าหน้าที่ (40 ราย)
                  </label>
                  <select
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    <option value="">-- ยังไม่ผูกกับบุคลากร --</option>
                    {data.employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        [{emp.employeeCode}] {emp.prefix}
                        {emp.firstName} {emp.lastName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <div className="text-xs font-semibold text-slate-800 mb-3">
                  กำหนดสิทธิ์รายฟังก์ชัน
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PERMISSION_LABELS.map((item) => {
                    const checked = permissions[item.key];
                    return (
                      <label
                        key={item.key}
                        className={`p-3 border rounded-lg flex items-start gap-3 cursor-pointer transition-colors ${
                          checked ? 'border-teal-600 bg-teal-50/40' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setPermissions((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            {item.desc}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? 'กำลังบันทึก...' : 'บันทึกสิทธิ์ผู้ใช้งาน'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
