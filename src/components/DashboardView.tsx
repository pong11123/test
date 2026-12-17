import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatThaiDate } from '../shared/leaveCalculations.ts';
import type { BootstrapData } from '../types/leave.ts';
import { StaffAvatar } from './StaffAvatar.tsx';
import { StatusText } from './StatusText.tsx';

interface DashboardViewProps {
  data: BootstrapData;
  todayIso: string;
  onNavigate: (tab: string) => void;
}

export function DashboardView({ data, todayIso, onNavigate }: DashboardViewProps) {
  const activeEmployees = data.employees.filter((e) => e.employmentStatus === 'active');
  const pendingRequests = data.leaveRequests.filter(
    (r) => r.status === 'pending_head' || r.status === 'pending_approver' || r.status === 'head_approved',
  );
  const currentMonthPrefix = todayIso.slice(0, 7);
  const approvedThisMonth = data.leaveRequests.filter(
    (r) => r.status === 'approved' && r.startDate.startsWith(currentMonthPrefix),
  );
  const onLeaveToday = data.leaveRequests.filter(
    (r) => r.status === 'approved' && r.startDate <= todayIso && r.endDate >= todayIso,
  );

  // Chart 1: Leave days by leave type
  const leaveTypeChartData = data.leaveTypes
    .map((lt) => {
      const totalDays = data.leaveRequests
        .filter((r) => r.leaveTypeId === lt.id && r.status !== 'cancelled' && r.status !== 'rejected')
        .reduce((sum, r) => sum + r.totalDays, 0);
      return {
        name: lt.nameTh.replace(' / ประกอบพิธีฮัจย์', '').replace('ที่คลอดบุตร', ''),
        days: totalDays,
        color: lt.colorHex,
      };
    })
    .filter((item) => item.days > 0 || ['ลาป่วย', 'ลากิจส่วนตัว', 'ลาพักผ่อน'].includes(item.name));

  // Chart 2: Headcount by 6 employment types
  const empTypeChartData = data.employmentTypes.map((et) => ({
    code: et.code,
    name: et.nameTh.replace('พนักงานกระทรวงสาธารณสุข (พกส.)', 'พกส.'),
    count: activeEmployees.filter((e) => e.employmentTypeId === et.id).length,
  }));

  // Sub-department manpower status today
  const deptManpowerRows = data.departments
    .filter((d) => d.isActive)
    .map((dept) => {
      const deptStaff = activeEmployees.filter((e) => e.departmentId === dept.id);
      const deptStaffIds = new Set(deptStaff.map((e) => e.id));
      const awayToday = onLeaveToday.filter((r) => deptStaffIds.has(r.employeeId));
      const pendingTodayOverlap = data.leaveRequests.filter(
        (r) =>
          (r.status === 'pending_head' || r.status === 'pending_approver') &&
          deptStaffIds.has(r.employeeId) &&
          r.startDate <= todayIso &&
          r.endDate >= todayIso,
      );
      const onDuty = Math.max(0, deptStaff.length - awayToday.length);
      const isAlert = onDuty < dept.minStaffRequired;
      const isTight = onDuty === dept.minStaffRequired && pendingTodayOverlap.length > 0;

      return {
        dept,
        total: deptStaff.length,
        awayCount: awayToday.length,
        onDuty,
        pendingOverlap: pendingTodayOverlap.length,
        isAlert,
        isTight,
      };
    });

  const getEmp = (id: number) => data.employees.find((e) => e.id === id);
  const getDept = (id: number) => data.departments.find((d) => d.id === id);
  const getLt = (id: number) => data.leaveTypes.find((l) => l.id === id);
  const getEt = (id: number) => data.employmentTypes.find((et) => et.id === id);

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-teal-700">
            กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์ · ปีงบประมาณ {data.systemSettings['fiscal_year'] || '2570'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
            ภาพรวมการลาและกำลังคนประจำวัน
          </h1>
        </div>
        <div className="text-xs text-slate-500 font-mono-num">
          ข้อมูล ณ วันที่ {formatThaiDate(todayIso)}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>บุคลากรทั้งหมด</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 font-mono-num">
              {activeEmployees.length}
            </span>
            <span className="text-xs text-slate-500">คน (6 ประเภทการจ้าง)</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('approvals')}
          className="bg-white border border-slate-200 hover:border-teal-600 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>รออนุมัติ (2 ระดับ)</span>
            <ClipboardCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-amber-700 font-mono-num">
              {pendingRequests.length}
            </span>
            <span className="text-xs text-slate-500">
              ขั้นที่ 1: {data.leaveRequests.filter((r) => r.status === 'pending_head').length} · ขั้นที่ 2:{' '}
              {data.leaveRequests.filter((r) => r.status === 'pending_approver' || r.status === 'head_approved').length}
            </span>
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>อนุมัติแล้วเดือนนี้</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-emerald-700 font-mono-num">
              {approvedThisMonth.length}
            </span>
            <span className="text-xs text-slate-500">
              รายการ ({approvedThisMonth.reduce((s, r) => s + r.totalDays, 0)} วันทำการ)
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('calendar')}
          className="bg-white border border-slate-200 hover:border-teal-600 rounded-xl p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>ลาวันนี้</span>
            <CalendarClock className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-sky-700 font-mono-num">
              {onLeaveToday.length}
            </span>
            <span className="text-xs text-slate-500">
              ปฏิบัติงาน {Math.max(0, activeEmployees.length - onLeaveToday.length)} คน
            </span>
          </div>
        </button>
      </div>

      {/* Main Grid: Manpower Readiness & Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Manpower Availability Table (7 Sub-units) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                ความพร้อมกำลังคนรายกลุ่มงานย่อย (วันนี้)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ตรวจสอบจำนวนผู้ปฏิบัติงานจริงเทียบเกณฑ์ขั้นต่ำของระบบวิศวกรรมโรงพยาบาล
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>ตั้งค่าเกณฑ์</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-5 py-2.5">กลุ่มงานย่อย</th>
                  <th className="text-right font-medium px-3 py-2.5">ทั้งหมด</th>
                  <th className="text-right font-medium px-3 py-2.5">ลาวันนี้</th>
                  <th className="text-right font-medium px-3 py-2.5">คงเหลือ</th>
                  <th className="text-right font-medium px-3 py-2.5">ขั้นต่ำ</th>
                  <th className="text-left font-medium px-5 py-2.5">สถานะกำลังคน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deptManpowerRows.map((row) => (
                  <tr key={row.dept.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 text-slate-900 font-medium">{row.dept.nameTh}</td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-600">{row.total}</td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-600">
                      {row.awayCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-900">
                      {row.onDuty}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-500">
                      {row.dept.minStaffRequired}
                    </td>
                    <td className="px-5 py-3">
                      {row.isAlert ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>ต่ำกว่าเกณฑ์</span>
                        </span>
                      ) : row.isTight ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>พอดีเกณฑ์ (มีคำขอซ้อน {row.pendingOverlap})</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>เพียงพอ</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Charts Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-900">สถิติวันลาแยกตามประเภทการลา</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              รวมคำขอที่อนุมัติและอยู่ระหว่างพิจารณา (หน่วย: วัน)
            </p>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leaveTypeChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: unknown) => [`${val} วัน`, 'จำนวนวันลา']}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                    }}
                  />
                  <Bar dataKey="days" radius={[4, 4, 0, 0]} maxBarSize={36}>
                    {leaveTypeChartData.map((entry, idx) => (
                      <Cell key={`cell-${idx}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-900">อัตรากำลังแยกตามประเภทการจ้างงาน</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">บุคลากรทั้ง 6 ประเภท (EMP01 – EMP06)</p>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={empTypeChartData} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={105} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: unknown) => [`${val} คน`, 'จำนวนบุคลากร']}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                    }}
                  />
                  <Bar dataKey="count" fill="#0F2942" radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Pending Approvals + Who is away today */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">คำขอลาที่รอดำเนินการล่าสุด</h2>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ไปหน้าอนุมัติการลา</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {pendingRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              ไม่มีคำขอลาที่รอดำเนินการในขณะนี้
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingRequests.slice(0, 5).map((req) => {
                const emp = getEmp(req.employeeId);
                const dept = emp ? getDept(emp.departmentId) : undefined;
                const lt = getLt(req.leaveTypeId);
                const et = emp ? getEt(emp.employmentTypeId) : undefined;
                return (
                  <div
                    key={req.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StaffAvatar employee={emp} size="sm" />
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                          <span>
                            {emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-'}
                          </span>
                          <span className="text-xs font-mono-num text-slate-400">{req.requestNo}</span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span>{et?.nameTh}</span>
                          <span aria-hidden="true">·</span>
                          <span>{dept?.nameTh}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">{lt?.nameTh}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">
                            {formatThaiDate(req.startDate)} – {formatThaiDate(req.endDate)} ({req.totalDays} วัน)
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <StatusText status={req.status} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">เจ้าหน้าที่ลาวันนี้</h2>
            <span className="text-xs text-slate-500 font-mono-num">{formatThaiDate(todayIso)}</span>
          </div>
          {onLeaveToday.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              วันนี้เจ้าหน้าที่ปฏิบัติงานครบทุกกลุ่มงาน
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {onLeaveToday.map((req) => {
                const emp = getEmp(req.employeeId);
                const dept = emp ? getDept(emp.departmentId) : undefined;
                const lt = getLt(req.leaveTypeId);
                const rep = req.replacementEmployeeId ? getEmp(req.replacementEmployeeId) : undefined;
                return (
                  <div key={req.id} className="px-5 py-3.5 flex items-start gap-3">
                    <StaffAvatar employee={emp} size="sm" />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-'}
                        </span>
                        <span className="text-xs font-medium shrink-0" style={{ color: lt?.colorHex || '#0D9488' }}>
                          {lt?.nameTh}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span>{dept?.nameTh}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          ผู้ปฏิบัติงานแทน:{' '}
                          <span className="text-slate-700 font-medium">
                            {rep ? `${rep.prefix}${rep.firstName} ${rep.lastName}` : 'ไม่ได้ระบุ'}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
