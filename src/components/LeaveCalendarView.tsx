import { useMemo, useState } from 'react';
import { Ban, ChevronLeft, ChevronRight, Edit3, Eye, Printer, Trash2, Users } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { formatThaiDate } from '../shared/leaveCalculations.ts';
import type { BootstrapData, LeaveRequest } from '../types/leave.ts';
import { LeaveRequestDetailModal } from './LeaveRequestDetailModal.tsx';
import { StatusText } from './StatusText.tsx';

interface LeaveCalendarViewProps {
  data: BootstrapData;
  todayIso: string;
  onRefresh: () => Promise<void>;
}

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

export function LeaveCalendarView({ data, todayIso, onRefresh }: LeaveCalendarViewProps) {
  const initialDate = todayIso.split('-').map(Number);
  const [year, setYear] = useState(initialDate[0] || 2026);
  const [month, setMonth] = useState((initialDate[1] || 12) - 1); // 0-indexed
  const [selectedDay, setSelectedDay] = useState<string>(todayIso);

  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [empTypeFilter, setEmpTypeFilter] = useState<string>('all');
  const [staffSearch, setStaffSearch] = useState<string>('');
  const [modalReq, setModalReq] = useState<{
    req: LeaveRequest;
    mode: 'view' | 'edit' | 'cancel' | 'delete' | 'print';
  } | null>(null);

  const isAdmin = data.currentUser?.role === 'admin';
  const currentUid = auth.currentUser?.uid;

  const getEmp = (id: number) => data.employees.find((e) => e.id === id);
  const getDept = (id: number) => data.departments.find((d) => d.id === id);
  const getLt = (id: number) => data.leaveTypes.find((lt) => lt.id === id);

  const visibleRequests = useMemo(() => {
    const activeStatuses = new Set(['approved', 'pending_head', 'head_approved', 'pending_approver']);
    return data.leaveRequests.filter((r) => {
      if (!activeStatuses.has(r.status)) return false;
      const emp = getEmp(r.employeeId);
      if (!emp) return false;
      if (deptFilter !== 'all' && emp.departmentId !== Number(deptFilter)) return false;
      if (empTypeFilter !== 'all' && emp.employmentTypeId !== Number(empTypeFilter)) return false;
      if (staffSearch.trim()) {
        const q = staffSearch.trim().toLowerCase();
        const full = `${emp.prefix}${emp.firstName} ${emp.lastName}`.toLowerCase();
        if (!full.includes(q)) return false;
      }
      return true;
    });
  }, [data.leaveRequests, data.employees, deptFilter, empTypeFilter, staffSearch]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(Date.UTC(year, month, 1));
    const startWeekday = firstDayOfMonth.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ iso: `${year}-${mm}-${dd}`, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, dayNum: null });
    }
    return cells;
  }, [year, month]);

  const holidayMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of data.workCalendar) {
      map.set(h.holidayDate, h.nameTh);
    }
    return map;
  }, [data.workCalendar]);

  const selectedDayLeaves = useMemo(() => {
    return visibleRequests.filter(
      (r) => r.startDate <= selectedDay && r.endDate >= selectedDay,
    );
  }, [visibleRequests, selectedDay]);

  const prevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-teal-700">
            แสดงวันลาของบุคลากรทั้งกลุ่มงานแยกสีตามประเภทการลาและวันหยุดราชการ
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">ปฏิทินการลาและกำลังคน</h1>
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2 py-1">
          <button
            type="button"
            onClick={prevMonth}
            className="p-1.5 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
            aria-label="เดือนก่อนหน้า"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 text-sm font-semibold text-slate-900 min-w-[140px] text-center">
            {THAI_MONTHS[month]} {year + 543}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            className="p-1.5 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
            aria-label="เดือนถัดไป"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter Bar + Leave Type Legend */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">ทุกกลุ่มงานย่อย (7 งาน)</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nameTh}
              </option>
            ))}
          </select>
          <select
            value={empTypeFilter}
            onChange={(e) => setEmpTypeFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">ทุกประเภทการจ้างงาน (6 ประเภท)</option>
            {data.employmentTypes.map((et) => (
              <option key={et.id} value={et.id}>
                {et.code} · {et.nameTh}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={staffSearch}
            onChange={(e) => setStaffSearch(e.target.value)}
            placeholder="กรองตามชื่อเจ้าหน้าที่..."
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
          {data.leaveTypes.slice(0, 7).map((lt) => (
            <span key={lt.id} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block shrink-0"
                style={{ backgroundColor: lt.colorHex }}
              />
              <span>{lt.nameTh}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start no-print">
        {/* Calendar Grid */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
            {WEEKDAYS.map((w, idx) => (
              <div
                key={w}
                className={`py-2.5 text-center ${idx === 0 || idx === 6 ? 'text-red-600' : ''}`}
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
            {calendarCells.map((cell, i) => {
              if (!cell.iso || !cell.dayNum) {
                return <div key={`empty-${i}`} className="min-h-[92px] bg-slate-50/50" />;
              }
              const dayReqs = visibleRequests.filter(
                (r) => r.startDate <= cell.iso! && r.endDate >= cell.iso!,
              );
              const holidayName = holidayMap.get(cell.iso);
              const isSelected = selectedDay === cell.iso;
              const isToday = todayIso === cell.iso;
              const dayIdx = i % 7;
              const isWeekend = dayIdx === 0 || dayIdx === 6;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDay(cell.iso!)}
                  className={`min-h-[92px] p-1.5 text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                    isSelected ? 'bg-teal-50/70 ring-1 ring-inset ring-teal-600' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-mono-num font-semibold px-1.5 py-0.5 rounded ${
                        isToday
                          ? 'bg-[#0F2942] text-white'
                          : isWeekend || holidayName
                            ? 'text-red-600'
                            : 'text-slate-700'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayReqs.length > 0 && (
                      <span className="text-[10px] font-mono-num text-slate-500">
                        {dayReqs.length} คน
                      </span>
                    )}
                  </div>

                  {holidayName && (
                    <div className="text-[10px] text-red-600 truncate font-medium">
                      {holidayName}
                    </div>
                  )}

                  <div className="space-y-0.5 overflow-hidden">
                    {dayReqs.slice(0, 3).map((r) => {
                      const emp = getEmp(r.employeeId);
                      const lt = getLt(r.leaveTypeId);
                      return (
                        <div
                          key={r.id}
                          className="text-[11px] px-1.5 py-0.5 rounded text-white truncate font-medium"
                          style={{
                            backgroundColor: lt?.colorHex || '#0D9488',
                            opacity: r.status === 'approved' ? 1 : 0.72,
                          }}
                        >
                          {emp?.firstName} ({lt?.nameTh.slice(0, 6)})
                        </div>
                      );
                    })}
                    {dayReqs.length > 3 && (
                      <div className="text-[10px] text-slate-500 pl-1">
                        +{dayReqs.length - 3} รายการ
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Day Inspector Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <div className="text-xs text-slate-500">รายละเอียดประจำวัน</div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              {formatThaiDate(selectedDay)}
            </h2>
            {holidayMap.get(selectedDay) && (
              <p className="text-xs font-medium text-red-600 mt-1">
                วันหยุดราชการ: {holidayMap.get(selectedDay)}
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-teal-700" />
                <span>รายชื่อผู้ลาในวันนี้</span>
              </span>
              <span className="font-mono-num">{selectedDayLeaves.length} รายการ</span>
            </div>

            {selectedDayLeaves.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                ไม่มีรายการลาในวันที่เลือก
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {selectedDayLeaves.map((r) => {
                  const emp = getEmp(r.employeeId);
                  const dept = emp ? getDept(emp.departmentId) : undefined;
                  const lt = getLt(r.leaveTypeId);
                  const isOwner = Boolean(
                    (currentUid && r.ownerUid === currentUid) ||
                      (data.currentUser?.employeeId && data.currentUser.employeeId === r.employeeId),
                  );
                  const canEdit =
                    isAdmin ||
                    (isOwner &&
                      (r.status === 'draft' ||
                        r.status === 'revision_requested' ||
                        r.status === 'pending_head'));
                  const canCancel =
                    r.status !== 'cancelled' &&
                    r.status !== 'rejected' &&
                    (isAdmin || (isOwner && r.status !== 'approved'));
                  const canDelete = isAdmin || (isOwner && r.status === 'draft');

                  return (
                    <div key={r.id} className="p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-'}
                        </span>
                        <span
                          className="text-xs font-semibold"
                          style={{ color: lt?.colorHex }}
                        >
                          {lt?.nameTh}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">{dept?.nameTh}</div>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-[11px] font-mono-num text-slate-500">
                          {formatThaiDate(r.startDate)} – {formatThaiDate(r.endDate)}
                        </span>
                        <StatusText status={r.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setModalReq({ req: r, mode: 'view' })}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>ดู</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalReq({ req: r, mode: 'print' })}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          <span>พิมพ์ใบลา</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setModalReq({ req: r, mode: 'edit' })}
                            className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>แก้ไข</span>
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setModalReq({ req: r, mode: 'cancel' })}
                            className="px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3 h-3" />
                            <span>ยกเลิก</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setModalReq({ req: r, mode: 'delete' })}
                            className="px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>ลบ</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {modalReq && (
        <LeaveRequestDetailModal
          data={data}
          request={modalReq.req}
          initialMode={modalReq.mode}
          onClose={() => setModalReq(null)}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
}
