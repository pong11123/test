import { useMemo, useState } from 'react';
import { Ban, Edit3, Eye, Printer, Search, Trash2 } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import {
  formatThaiDate,
  LEAVE_STATUS_META,
  type LeaveStatus,
} from '../shared/leaveCalculations.ts';
import type { BootstrapData, LeaveRequest } from '../types/leave.ts';
import { LeaveRequestDetailModal } from './LeaveRequestDetailModal.tsx';
import { StaffAvatar } from './StaffAvatar.tsx';
import { StatusText } from './StatusText.tsx';

interface LeaveRequestsListViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function LeaveRequestsListView({ data, onRefresh }: LeaveRequestsListViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [empTypeFilter, setEmpTypeFilter] = useState<string>('all');
  const [modalState, setModalState] = useState<{
    req: LeaveRequest;
    mode: 'view' | 'edit' | 'cancel' | 'delete' | 'print';
  } | null>(null);

  const isAdmin = data.currentUser?.role === 'admin';
  const currentUid = auth.currentUser?.uid;

  const getEmp = (id: number) => data.employees.find((e) => e.id === id);
  const getDept = (id: number) => data.departments.find((d) => d.id === id);
  const getEt = (id: number) => data.employmentTypes.find((et) => et.id === id);
  const getLt = (id: number) => data.leaveTypes.find((lt) => lt.id === id);

  const filtered = useMemo(() => {
    return data.leaveRequests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      const emp = getEmp(r.employeeId);
      if (deptFilter !== 'all' && emp?.departmentId !== Number(deptFilter)) return false;
      if (empTypeFilter !== 'all' && emp?.employmentTypeId !== Number(empTypeFilter)) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const fullName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}`.toLowerCase() : '';
        if (
          !r.requestNo.toLowerCase().includes(q) &&
          !fullName.includes(q) &&
          !r.reason.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [data.leaveRequests, statusFilter, deptFilter, empTypeFilter, search, data.employees]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-teal-700">
            ติดตามสถานะคำขอลา แก้ไข ยกเลิก ลบ และพิมพ์แบบใบลา
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">ทะเบียนรายการใบลา</h1>
        </div>
        <div className="text-xs text-slate-500 font-mono-num">
          แสดง {filtered.length} จาก {data.leaveRequests.length} รายการ
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาเลขที่ใบลา, ชื่อ, เหตุผล..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
        >
          <option value="all">ทุกสถานะใบลา (8 สถานะ)</option>
          {(Object.keys(LEAVE_STATUS_META) as LeaveStatus[]).map((st) => (
            <option key={st} value={st}>
              {LEAVE_STATUS_META[st].label}
            </option>
          ))}
        </select>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
        >
          <option value="all">ทุกกลุ่มงานย่อย</option>
          {data.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nameTh}
            </option>
          ))}
        </select>
        <select
          value={empTypeFilter}
          onChange={(e) => setEmpTypeFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
        >
          <option value="all">ทุกประเภทการจ้างงาน</option>
          {data.employmentTypes.map((et) => (
            <option key={et.id} value={et.id}>
              {et.code} · {et.nameTh}
            </option>
          ))}
        </select>
      </div>

      {/* Requests Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="text-left font-medium px-4 py-3">เลขที่คำขอ</th>
                <th className="text-left font-medium px-4 py-3">เจ้าหน้าที่</th>
                <th className="text-left font-medium px-4 py-3">ประเภทการจ้าง</th>
                <th className="text-left font-medium px-4 py-3">ประเภทการลา</th>
                <th className="text-left font-medium px-4 py-3">ช่วงวันที่ลา</th>
                <th className="text-right font-medium px-4 py-3">วัน</th>
                <th className="text-left font-medium px-4 py-3">สถานะ</th>
                <th className="text-right font-medium px-4 py-3">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    ไม่พบรายการใบลาที่ตรงกับเงื่อนไข
                  </td>
                </tr>
              ) : (
                filtered.map((req) => {
                  const emp = getEmp(req.employeeId);
                  const et = emp ? getEt(emp.employmentTypeId) : undefined;
                  const dept = emp ? getDept(emp.departmentId) : undefined;
                  const lt = getLt(req.leaveTypeId);
                  const isOwner = Boolean(
                    (currentUid && req.ownerUid === currentUid) ||
                      (data.currentUser?.employeeId && data.currentUser.employeeId === req.employeeId),
                  );
                  const canEdit =
                    isAdmin ||
                    (isOwner &&
                      (req.status === 'draft' ||
                        req.status === 'revision_requested' ||
                        req.status === 'pending_head'));
                  const canCancel =
                    req.status !== 'cancelled' &&
                    req.status !== 'rejected' &&
                    (isAdmin || (isOwner && req.status !== 'approved'));
                  const canDelete = isAdmin || (isOwner && req.status === 'draft');

                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono-num text-xs text-slate-700 font-medium whitespace-nowrap">
                        {req.requestNo}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <StaffAvatar employee={emp} size="sm" />
                          <div>
                            <div className="font-medium text-slate-900">
                              {emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-'}
                            </div>
                            <div className="text-xs text-slate-500">{dept?.nameTh}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{et?.nameTh}</td>
                      <td className="px-4 py-3 text-xs font-medium" style={{ color: lt?.colorHex }}>
                        {lt?.nameTh}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs text-slate-700 whitespace-nowrap">
                        {formatThaiDate(req.startDate)} – {formatThaiDate(req.endDate)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900">
                        {req.totalDays}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={req.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setModalState({ req, mode: 'view' })}
                            className="px-2 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            title="ดูรายละเอียด"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>รายละเอียด</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setModalState({ req, mode: 'print' })}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="พิมพ์แบบฟอร์มราชการ (FM-HUM-013 / FM-HUM-014)"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setModalState({ req, mode: 'edit' })}
                              className="p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-md cursor-pointer"
                              title="แก้ไขใบลา"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => setModalState({ req, mode: 'cancel' })}
                              className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-md cursor-pointer"
                              title="ยกเลิกใบลาและคืนสิทธิ"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setModalState({ req, mode: 'delete' })}
                              className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                              title="ลบใบลา"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalState && (
        <LeaveRequestDetailModal
          data={data}
          request={modalState.req}
          initialMode={modalState.mode}
          onClose={() => setModalState(null)}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
}
