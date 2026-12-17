import { useMemo, useState } from 'react';
import { Download, History, Printer } from 'lucide-react';
import { formatThaiDate, formatThaiDateTime, LEAVE_STATUS_META } from '../shared/leaveCalculations.ts';
import type { BootstrapData } from '../types/leave.ts';

interface ReportsViewProps {
  data: BootstrapData;
}

type ReportId =
  | 'individual'
  | 'monthly'
  | 'fiscal'
  | 'by_emp_type'
  | 'by_leave_type'
  | 'frequent'
  | 'balances'
  | 'concurrent'
  | 'approval_stats'
  | 'by_dept';

const REPORT_LIST: Array<{ id: ReportId; label: string }> = [
  { id: 'individual', label: '1. รายงานการลารายบุคคล' },
  { id: 'monthly', label: '2. รายงานการลาประจำเดือน' },
  { id: 'fiscal', label: '3. รายงานการลาประจำปีงบประมาณ' },
  { id: 'by_emp_type', label: '4. รายงานแยกตามประเภทการจ้างงาน' },
  { id: 'by_leave_type', label: '5. รายงานแยกตามประเภทการลา' },
  { id: 'frequent', label: '6. รายงานผู้ที่ลาบ่อย' },
  { id: 'balances', label: '7. รายงานสิทธิวันลาคงเหลือ' },
  { id: 'concurrent', label: '8. รายงานเจ้าหน้าที่ที่ลาพร้อมกัน' },
  { id: 'approval_stats', label: '9. รายงานการอนุมัติและไม่อนุมัติ' },
  { id: 'by_dept', label: '10. รายงานประวัติแยกตามกลุ่มงานย่อย' },
];

export function ReportsView({ data }: ReportsViewProps) {
  const [viewMode, setViewMode] = useState<'reports' | 'audit'>('reports');
  const [reportId, setReportId] = useState<ReportId>('individual');
  const [monthFilter, setMonthFilter] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date()).slice(0, 7),
  );
  const [deptFilter, setDeptFilter] = useState('all');

  const getEmp = (id: number) => data.employees.find((e) => e.id === id);
  const getDept = (id: number) => data.departments.find((d) => d.id === id);
  const getEt = (id: number) => data.employmentTypes.find((et) => et.id === id);
  const getLt = (id: number) => data.leaveTypes.find((lt) => lt.id === id);

  const reportData = useMemo(() => {
    const reqs = data.leaveRequests.filter((r) => {
      if (deptFilter !== 'all') {
        const emp = getEmp(r.employeeId);
        if (emp?.departmentId !== Number(deptFilter)) return false;
      }
      return true;
    });

    if (reportId === 'individual') {
      return {
        headers: ['รหัส', 'ชื่อ-นามสกุล', 'กลุ่มงานย่อย', 'จำนวนครั้งที่ลา', 'วันลารวม (วัน)'],
        rows: data.employees
          .filter((e) => deptFilter === 'all' || e.departmentId === Number(deptFilter))
          .map((emp) => {
            const empReqs = reqs.filter((r) => r.employeeId === emp.id && r.status !== 'cancelled');
            const totalDays = empReqs.reduce((s, r) => s + r.totalDays, 0);
            return [
              emp.employeeCode,
              `${emp.prefix}${emp.firstName} ${emp.lastName}`,
              getDept(emp.departmentId)?.nameTh ?? '-',
              String(empReqs.length),
              String(totalDays),
            ];
          }),
      };
    }

    if (reportId === 'monthly') {
      const mReqs = reqs.filter((r) => r.startDate.startsWith(monthFilter));
      return {
        headers: ['เลขที่คำขอ', 'เจ้าหน้าที่', 'ประเภทการลา', 'วันที่ลา', 'จำนวนวัน', 'สถานะ'],
        rows: mReqs.map((r) => {
          const emp = getEmp(r.employeeId);
          return [
            r.requestNo,
            emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-',
            getLt(r.leaveTypeId)?.nameTh ?? '-',
            `${formatThaiDate(r.startDate)} – ${formatThaiDate(r.endDate)}`,
            String(r.totalDays),
            LEAVE_STATUS_META[r.status]?.label ?? r.status,
          ];
        }),
      };
    }

    if (reportId === 'fiscal') {
      return {
        headers: ['ปีงบประมาณ', 'เลขที่คำขอ', 'เจ้าหน้าที่', 'ประเภทการจ้าง', 'ประเภทการลา', 'จำนวนวัน'],
        rows: reqs.map((r) => {
          const emp = getEmp(r.employeeId);
          return [
            data.systemSettings['fiscal_year'] || '2570',
            r.requestNo,
            emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-',
            emp ? getEt(emp.employmentTypeId)?.nameTh ?? '-' : '-',
            getLt(r.leaveTypeId)?.nameTh ?? '-',
            String(r.totalDays),
          ];
        }),
      };
    }

    if (reportId === 'by_emp_type') {
      return {
        headers: ['รหัส', 'ประเภทการจ้างงาน', 'จำนวนบุคลากร', 'จำนวนใบลา', 'วันลารวม (วัน)'],
        rows: data.employmentTypes.map((et) => {
          const emps = data.employees.filter((e) => e.employmentTypeId === et.id);
          const empIds = new Set(emps.map((e) => e.id));
          const etReqs = reqs.filter((r) => empIds.has(r.employeeId) && r.status !== 'cancelled');
          return [
            et.code,
            et.nameTh,
            String(emps.length),
            String(etReqs.length),
            String(etReqs.reduce((s, r) => s + r.totalDays, 0)),
          ];
        }),
      };
    }

    if (reportId === 'by_leave_type') {
      return {
        headers: ['รหัส', 'ประเภทการลา', 'จำนวนใบลา', 'อนุมัติแล้ว (วัน)', 'รอดำเนินการ (วัน)'],
        rows: data.leaveTypes.map((lt) => {
          const ltReqs = reqs.filter((r) => r.leaveTypeId === lt.id);
          const appDays = ltReqs
            .filter((r) => r.status === 'approved')
            .reduce((s, r) => s + r.totalDays, 0);
          const pendDays = ltReqs
            .filter((r) => r.status === 'pending_head' || r.status === 'pending_approver')
            .reduce((s, r) => s + r.totalDays, 0);
          return [lt.code, lt.nameTh, String(ltReqs.length), String(appDays), String(pendDays)];
        }),
      };
    }

    if (reportId === 'frequent') {
      const sorted = data.employees
        .map((emp) => {
          const empReqs = reqs.filter((r) => r.employeeId === emp.id && r.status !== 'cancelled');
          return {
            emp,
            count: empReqs.length,
            days: empReqs.reduce((s, r) => s + r.totalDays, 0),
          };
        })
        .sort((a, b) => b.days - a.days || b.count - a.count);
      return {
        headers: ['อันดับ', 'เจ้าหน้าที่', 'กลุ่มงานย่อย', 'จำนวนครั้ง', 'รวมวันลา (วัน)'],
        rows: sorted.map((item, idx) => [
          String(idx + 1),
          `${item.emp.prefix}${item.emp.firstName} ${item.emp.lastName}`,
          getDept(item.emp.departmentId)?.nameTh ?? '-',
          String(item.count),
          String(item.days),
        ]),
      };
    }

    if (reportId === 'balances') {
      const vac = data.leaveTypes.find((l) => l.code === 'VACATION');
      const sick = data.leaveTypes.find((l) => l.code === 'SICK');
      return {
        headers: ['รหัส', 'ชื่อ-นามสกุล', 'ประเภทการจ้าง', 'ลาพักผ่อนคงเหลือ', 'ลาป่วยคงเหลือ'],
        rows: data.employees.map((emp) => {
          const vacB = vac
            ? data.leaveBalances.find((b) => b.employeeId === emp.id && b.leaveTypeId === vac.id)
            : undefined;
          const sickB = sick
            ? data.leaveBalances.find((b) => b.employeeId === emp.id && b.leaveTypeId === sick.id)
            : undefined;
          const calcRem = (b?: typeof vacB) =>
            b
              ? Math.max(0, b.entitledDays + b.carriedDays + b.adjustedDays - b.usedDays - b.pendingDays)
              : 0;
          return [
            emp.employeeCode,
            `${emp.prefix}${emp.firstName} ${emp.lastName}`,
            getEt(emp.employmentTypeId)?.nameTh ?? '-',
            `${calcRem(vacB)} วัน`,
            `${calcRem(sickB)} วัน`,
          ];
        }),
      };
    }

    if (reportId === 'concurrent') {
      const active = reqs.filter((r) => ['approved', 'pending_head', 'pending_approver'].includes(r.status));
      const overlaps: string[][] = [];
      for (const dept of data.departments) {
        const deptEmpIds = new Set(data.employees.filter((e) => e.departmentId === dept.id).map((e) => e.id));
        const deptReqs = active.filter((r) => deptEmpIds.has(r.employeeId));
        for (let i = 0; i < deptReqs.length; i++) {
          for (let j = i + 1; j < deptReqs.length; j++) {
            const a = deptReqs[i];
            const b = deptReqs[j];
            if (a.startDate <= b.endDate && a.endDate >= b.startDate) {
              const ea = getEmp(a.employeeId);
              const eb = getEmp(b.employeeId);
              overlaps.push([
                dept.nameTh,
                `${ea?.firstName} ${ea?.lastName} (${formatThaiDate(a.startDate)}–${formatThaiDate(a.endDate)})`,
                `${eb?.firstName} ${eb?.lastName} (${formatThaiDate(b.startDate)}–${formatThaiDate(b.endDate)})`,
                `ขั้นต่ำ ${dept.minStaffRequired} คน`,
              ]);
            }
          }
        }
      }
      return {
        headers: ['กลุ่มงานย่อย', 'เจ้าหน้าที่คนที่ 1', 'เจ้าหน้าที่คนที่ 2', 'เกณฑ์กำลังคน'],
        rows: overlaps,
      };
    }

    if (reportId === 'approval_stats') {
      const statuses = ['approved', 'pending_head', 'pending_approver', 'revision_requested', 'rejected', 'cancelled'] as const;
      return {
        headers: ['สถานะใบลา', 'จำนวนรายการ', 'รวมวันลา (วัน)'],
        rows: statuses.map((st) => {
          const matching = reqs.filter((r) => r.status === st);
          return [
            LEAVE_STATUS_META[st].label,
            String(matching.length),
            String(matching.reduce((s, r) => s + r.totalDays, 0)),
          ];
        }),
      };
    }

    // by_dept
    return {
      headers: ['กลุ่มงานย่อย', 'จำนวนบุคลากร', 'ขั้นต่ำ/วัน', 'ใบลาทั้งหมด', 'วันลารวม (วัน)'],
      rows: data.departments.map((d) => {
        const emps = data.employees.filter((e) => e.departmentId === d.id);
        const ids = new Set(emps.map((e) => e.id));
        const dReqs = reqs.filter((r) => ids.has(r.employeeId) && r.status !== 'cancelled');
        return [
          d.nameTh,
          String(emps.length),
          String(d.minStaffRequired),
          String(dReqs.length),
          String(dReqs.reduce((s, r) => s + r.totalDays, 0)),
        ];
      }),
    };
  }, [data, reportId, monthFilter, deptFilter]);

  const exportCsvExcel = () => {
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csvLines = [
      reportData.headers.map(escapeCell).join(','),
      ...reportData.rows.map((r) => r.map(escapeCell).join(',')),
    ].join('\n');
    const blob = new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `surin_leave_report_${reportId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-teal-700">
            รายงานบริหารงานบุคคล 10 ประเภท · ส่งออก Excel / พิมพ์ PDF · ประวัติตรวจสอบ
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">รายงานสถิติและประวัติการใช้งาน</h1>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setViewMode('reports')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              viewMode === 'reports' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            รายงานสถิติ (10 รูปแบบ)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              viewMode === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            ประวัติการใช้งาน ({data.auditLogs.length})
          </button>
        </div>
      </div>

      {viewMode === 'reports' ? (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={reportId}
                onChange={(e) => setReportId(e.target.value as ReportId)}
                className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {REPORT_LIST.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              {reportId === 'monthly' && (
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                />
              )}

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">ทุกกลุ่มงานย่อย</option>
                {data.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nameTh}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportCsvExcel}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ส่งออก Excel (.csv)</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>พิมพ์รายงาน (PDF)</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {REPORT_LIST.find((r) => r.id === reportId)?.label}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์ โรงพยาบาลสุรินทร์
                </p>
              </div>
              <span className="text-xs font-mono-num text-slate-500">
                จำนวน {reportData.rows.length} แถว
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    {reportData.headers.map((h) => (
                      <th key={h} className="text-left font-medium px-4 py-3">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={reportData.headers.length}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        ไม่พบข้อมูลสำหรับรายงานนี้
                      </td>
                    </tr>
                  ) : (
                    reportData.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-4 py-3 text-slate-800">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <History className="w-4 h-4 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">
              บันทึกประวัติการทำรายการและตรวจสอบย้อนหลัง (Audit Logs)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">วัน-เวลา</th>
                  <th className="text-left font-medium px-4 py-3">ผู้ดำเนินการ</th>
                  <th className="text-left font-medium px-4 py-3">เหตุการณ์</th>
                  <th className="text-left font-medium px-4 py-3">รายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                      {formatThaiDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{log.actorEmail}</td>
                    <td className="px-4 py-3 font-mono-num text-xs font-semibold text-slate-900">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
