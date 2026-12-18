import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Info,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  calculateLeaveDays,
  computeServiceMonths,
  formatThaiDate,
  getThaiFiscalYear,
  type DayPeriod,
} from '../shared/leaveCalculations.ts';
import type { BootstrapData, ManpowerCheckResult } from '../types/leave.ts';
import { StaffAvatar } from './StaffAvatar.tsx';

interface LeaveRequestFormViewProps {
  data: BootstrapData;
  todayIso: string;
  onSuccess: () => Promise<void>;
}

export function LeaveRequestFormView({
  data,
  todayIso,
  onSuccess,
}: LeaveRequestFormViewProps) {
  const canPickAnyStaff = Boolean(
    data.currentUser &&
      (data.currentUser.role === 'admin' ||
        data.currentUser.role === 'head' ||
        data.currentUser.role === 'approver' ||
        data.currentUser.canManageStaff ||
        data.currentUser.canApproveHead ||
        data.currentUser.canApproveFinal),
  );
  const isUnlinkedStaff = !canPickAnyStaff && !data.currentUser?.employeeId;

  const defaultEmpId =
    data.currentUser?.employeeId ?? (canPickAnyStaff ? (data.employees[0]?.id ?? 0) : 0);

  const [employeeId, setEmployeeId] = useState<number>(defaultEmpId);
  const [leaveTypeId, setLeaveTypeId] = useState<number>(data.leaveTypes[2]?.id ?? data.leaveTypes[0]?.id ?? 1);
  const [startDate, setStartDate] = useState<string>(todayIso);
  const [endDate, setEndDate] = useState<string>(todayIso);
  const [startPeriod, setStartPeriod] = useState<DayPeriod>('full');
  const [endPeriod, setEndPeriod] = useState<DayPeriod>('full');
  const [reason, setReason] = useState<string>('');
  const [contactInfo, setContactInfo] = useState<string>('');
  const [replacementEmployeeId, setReplacementEmployeeId] = useState<string>('');
  const [attachment, setAttachment] = useState<{
    fileName: string;
    mimeType: string;
    fileSize: number;
    fileData: string;
  } | null>(null);

  const [manpower, setManpower] = useState<ManpowerCheckResult | null>(null);
  const [checkingManpower, setCheckingManpower] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedEmployee = data.employees.find((e) => e.id === employeeId);
  const selectedEmpType = selectedEmployee
    ? data.employmentTypes.find((et) => et.id === selectedEmployee.employmentTypeId)
    : undefined;
  const selectedDept = selectedEmployee
    ? data.departments.find((d) => d.id === selectedEmployee.departmentId)
    : undefined;
  const selectedPos = selectedEmployee
    ? data.positions.find((p) => p.id === selectedEmployee.positionId)
    : undefined;
  const selectedLeaveType = data.leaveTypes.find((l) => l.id === leaveTypeId);

  useEffect(() => {
    if (selectedEmployee && !contactInfo) {
      setContactInfo(selectedEmployee.phone);
    }
  }, [selectedEmployee, contactInfo]);

  // Active Policy for selected employee's employment type + leave type
  const activePolicy = useMemo(() => {
    if (!selectedEmployee) return undefined;
    const matches = data.leavePolicies.filter(
      (p) =>
        p.employmentTypeId === selectedEmployee.employmentTypeId &&
        p.leaveTypeId === leaveTypeId &&
        p.isActive,
    );
    return (
      matches.find(
        (p) => p.effectiveFrom <= startDate && (!p.effectiveTo || p.effectiveTo >= startDate),
      ) ?? matches[0]
    );
  }, [data.leavePolicies, selectedEmployee, leaveTypeId, startDate]);

  // Balance for fiscal year
  const fiscalYear = getThaiFiscalYear(startDate);
  const currentBalance = useMemo(() => {
    return data.leaveBalances.find(
      (b) =>
        b.employeeId === employeeId &&
        b.leaveTypeId === leaveTypeId &&
        b.fiscalYear === fiscalYear,
    );
  }, [data.leaveBalances, employeeId, leaveTypeId, fiscalYear]);

  const entitledTotal = currentBalance
    ? currentBalance.entitledDays + currentBalance.carriedDays + currentBalance.adjustedDays
    : activePolicy?.annualQuota ?? 0;
  const usedTotal = currentBalance?.usedDays ?? 0;
  const pendingTotal = currentBalance?.pendingDays ?? 0;
  const remainingBefore = Math.max(0, entitledTotal - usedTotal - pendingTotal);

  const holidaySet = useMemo(
    () => new Set(data.workCalendar.map((h) => h.holidayDate)),
    [data.workCalendar],
  );

  const dayCalc = useMemo(
    () =>
      calculateLeaveDays({
        startDate,
        endDate,
        startPeriod,
        endPeriod,
        countWeekends: selectedLeaveType?.countWeekends ?? false,
        holidayDates: holidaySet,
      }),
    [startDate, endDate, startPeriod, endPeriod, selectedLeaveType, holidaySet],
  );

  const remainingAfter = remainingBefore - dayCalc.totalDays;
  const serviceMonths = selectedEmployee
    ? computeServiceMonths(selectedEmployee.startDate, startDate)
    : 0;
  const failsMinService = activePolicy ? serviceMonths < activePolicy.minServiceMonths : false;

  // Same-department colleague options for replacement
  const replacementCandidates = useMemo(() => {
    if (!selectedEmployee) return [];
    return data.employees.filter(
      (e) =>
        e.id !== selectedEmployee.id &&
        e.employmentStatus === 'active' &&
        e.departmentId === selectedEmployee.departmentId,
    );
  }, [data.employees, selectedEmployee]);

  // Real-time manpower & overlap check via API
  useEffect(() => {
    if (!employeeId || !startDate || !endDate || endDate < startDate) {
      setManpower(null);
      return;
    }
    let cancelled = false;
    setCheckingManpower(true);
    authFetch('/api/leaves/check-manpower', {
      method: 'POST',
      body: JSON.stringify({ employeeId, startDate, endDate }),
    })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled && !json.error) {
          setManpower(json as ManpowerCheckResult);
        }
      })
      .catch(() => {
        if (!cancelled) setManpower(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingManpower(false);
      });

    return () => {
      cancelled = true;
    };
  }, [employeeId, startDate, endDate]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setAttachment(null);
      return;
    }
    const allowedTypes = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);
    if (!allowedTypes.has(file.type)) {
      setErrorMsg('รองรับเฉพาะไฟล์ PDF, PNG, JPG หรือ WebP เท่านั้น');
      e.target.value = '';
      return;
    }
    if (file.size <= 0 || file.size > 450 * 1024) {
      setErrorMsg('ขนาดไฟล์แนบต้องอยู่ระหว่าง 1 Byte ถึง 450 KB เพื่อให้บันทึกบนฐานข้อมูลได้อย่างปลอดภัย');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachment({
        fileName: file.name,
        mimeType: file.type,
        fileSize: file.size,
        fileData: String(reader.result || ''),
      });
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (submitStatus: 'draft' | 'pending_head') => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!employeeId) {
      setErrorMsg('กรุณาเลือกเจ้าหน้าที่ผู้ยื่นใบลา');
      return;
    }
    if (endDate < startDate) {
      setErrorMsg('วันที่สิ้นสุดการลาต้องไม่น้อยกว่าวันที่เริ่มลา');
      return;
    }
    if (dayCalc.totalDays <= 0) {
      setErrorMsg('ช่วงวันที่ที่เลือกไม่มีวันทำการที่นับเป็นวันลาได้');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('กรุณาระบุเหตุผลการลา');
      return;
    }
    if (
      submitStatus === 'pending_head' &&
      activePolicy?.requireDocument &&
      dayCalc.totalDays >= 3 &&
      !attachment
    ) {
      setErrorMsg(`นโยบายกำหนดให้แนบเอกสารประกอบ (${activePolicy.documentRuleNote})`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/leaves', {
        method: 'POST',
        body: JSON.stringify({
          employeeId,
          leaveTypeId,
          startDate,
          endDate,
          startPeriod,
          endPeriod,
          reason: reason.trim(),
          contactInfo: contactInfo.trim(),
          replacementEmployeeId: replacementEmployeeId ? Number(replacementEmployeeId) : null,
          status: submitStatus,
          attachment,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'ไม่สามารถยื่นใบลาได้');
      }
      setSuccessMsg(
        submitStatus === 'draft'
          ? `บันทึกร่างใบลา ${json.leaveRequest.requestNo} เรียบร้อยแล้ว`
          : `ส่งใบลา ${json.leaveRequest.requestNo} เข้าสู่การตรวจสอบของหัวหน้ากลุ่มงานเรียบร้อยแล้ว`,
      );
      setReason('');
      setAttachment(null);
      await onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึกใบลา');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-teal-700">ยื่นคำขอลาออนไลน์ · คำนวณสิทธิและกำลังคนอัตโนมัติ</p>
        <h1 className="text-2xl font-bold text-slate-900 mt-0.5">แบบฟอร์มขออนุญาตลา</h1>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Main Form (11 Fields) */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          {/* 1-3: Employee Profile Auto-fill */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              1. ข้อมูลเจ้าหน้าที่ผู้ยื่นลา
            </h2>

            {isUnlinkedStaff && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                บัญชีของคุณยังไม่ได้เชื่อมโยงกับรหัสเจ้าหน้าที่ในระบบ กรุณาแจ้งผู้ดูแลระบบ (หน้า <strong>สิทธิ์ผู้ใช้งาน</strong>) เพื่อผูกบัญชีกับรายชื่อเจ้าหน้าที่ของท่านก่อนยื่นใบลา
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  1. ชื่อ-นามสกุล (ดึงจากทะเบียนบุคลากร)
                </label>
                <select
                  value={employeeId}
                  disabled={!canPickAnyStaff}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setEmployeeId(nextId);
                    const nextEmp = data.employees.find((emp) => emp.id === nextId);
                    setContactInfo(nextEmp?.phone || '');
                    setReplacementEmployeeId('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {isUnlinkedStaff && <option value={0}>-- รอผู้ดูแลระบบเชื่อมโยงรหัสเจ้าหน้าที่ --</option>}
                  {data.employees
                    .filter((e) => e.employmentStatus === 'active')
                    .map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employeeCode} — {emp.prefix}
                        {emp.firstName} {emp.lastName}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  2. ประเภทการจ้างงาน (ระบบกำหนดอัตโนมัติ)
                </label>
                <div className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium">
                  {selectedEmpType ? `${selectedEmpType.code} · ${selectedEmpType.nameTh}` : '-'}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  3. ตำแหน่งและกลุ่มงานย่อย
                </label>
                <div className="px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 flex items-center gap-3">
                  <StaffAvatar employee={selectedEmployee} size="md" />
                  <div>
                    <div className="font-medium text-slate-900">
                      {selectedPos?.titleTh ?? '-'} · {selectedDept?.nameTh ?? '-'}
                    </div>
                    <div className="text-xs text-slate-500">
                      รหัส {selectedEmployee?.employeeCode} · เริ่มงาน{' '}
                      {formatThaiDate(selectedEmployee?.startDate)} · อายุงาน {serviceMonths} เดือน
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-7: Leave Type & Dates */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              2. รายละเอียดประเภทและวันเวลาที่ขอลา
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  4. ประเภทการลา
                </label>
                <select
                  value={leaveTypeId}
                  onChange={(e) => setLeaveTypeId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-600"
                >
                  {data.leaveTypes
                    .filter((l) => l.isActive)
                    .map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        {lt.nameTh} {lt.countWeekends ? '(นับวันต่อเนื่องรวมวันหยุด)' : '(นับเฉพาะวันทำการ)'}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  5. วันที่เริ่มลา
                </label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (e.target.value > endDate) setEndDate(e.target.value);
                    }}
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-num focus:outline-none focus:border-teal-600"
                  />
                  <select
                    value={startPeriod}
                    onChange={(e) => setStartPeriod(e.target.value as DayPeriod)}
                    className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="full">เต็มวัน</option>
                    <option value="morning">ครึ่งเช้า</option>
                    <option value="afternoon">ครึ่งบ่าย</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  6. วันที่สิ้นสุดการลา
                </label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-num focus:outline-none focus:border-teal-600"
                  />
                  <select
                    value={endPeriod}
                    onChange={(e) => setEndPeriod(e.target.value as DayPeriod)}
                    disabled={startDate === endDate && startPeriod !== 'full'}
                    className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-100"
                  >
                    <option value="full">เต็มวัน</option>
                    <option value="morning">ครึ่งเช้า</option>
                    <option value="afternoon">ครึ่งบ่าย</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-800">7. จำนวนวันลาที่ระบบคำนวณ:</span>{' '}
                  {selectedLeaveType?.countWeekends
                    ? 'นับวันต่อเนื่องตามปฏิทิน'
                    : `หักวันเสาร์-อาทิตย์ (${dayCalc.skippedWeekendCount} วัน) และวันหยุดราชการ (${dayCalc.skippedHolidayCount} วัน)`}
                </div>
                <div className="text-lg font-bold text-teal-700 font-mono-num">
                  {dayCalc.totalDays} วัน
                </div>
              </div>
            </div>
          </div>

          {/* 8-11: Reason, Contact, Replacement, Document */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              3. เหตุผล ผู้ปฏิบัติงานแทน และเอกสารประกอบ
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                8. เหตุผลการลา
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="ระบุเหตุผลการลาอย่างชัดเจน..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  9. ที่อยู่หรือช่องทางติดต่อระหว่างลา
                </label>
                <input
                  type="text"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="เบอร์โทรศัพท์ / ช่องทางติดต่อฉุกเฉิน"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  10. ผู้ปฏิบัติงานแทน (ในกลุ่มงานย่อยเดียวกัน)
                </label>
                <select
                  value={replacementEmployeeId}
                  onChange={(e) => setReplacementEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-600"
                >
                  <option value="">-- เลือกผู้ปฏิบัติงานแทน --</option>
                  {replacementCandidates.map((cand) => {
                    const isAway = manpower?.overlappingColleagues.some((c) => c.id === cand.id);
                    return (
                      <option key={cand.id} value={cand.id}>
                        {cand.prefix}
                        {cand.firstName} {cand.lastName} {isAway ? '(ติดลาในช่วงนี้)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                11. ไฟล์เอกสารประกอบ (ใบรับรองแพทย์ / หนังสืออนุมัติ / หลักฐานอ้างอิง)
              </label>
              <label className="flex items-center justify-between gap-3 px-4 py-3 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors">
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <FileUp className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="truncate">
                    {attachment
                      ? `${attachment.fileName} (${Math.round(attachment.fileSize / 1024)} KB)`
                      : 'คลิกเพื่อเลือกไฟล์แนบ (PDF, JPG, PNG ขนาดไม่เกิน 450 KB)'}
                  </span>
                </div>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {activePolicy && (
                <p className="text-xs text-slate-500 mt-1.5">
                  เงื่อนไขเอกสารตามระเบียบ: {activePolicy.documentRuleNote}
                </p>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={submitting || isUnlinkedStaff}
              onClick={() => handleSubmit('draft')}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              บันทึกร่างใบลา
            </button>
            <button
              type="button"
              disabled={submitting || isUnlinkedStaff || Boolean(manpower?.hasSelfOverlap)}
              onClick={() => handleSubmit('pending_head')}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg transition-colors inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'กำลังส่งคำขอ...' : 'ส่งใบลาเข้าสู่การอนุมัติ'}</span>
            </button>
          </div>
        </div>

        {/* Right: Policy Entitlement & Real-Time Manpower Panel */}
        <div className="lg:col-span-4 space-y-5">
          {/* Entitlement Check Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                ตรวจสอบสิทธิวันลา ({fiscalYear})
              </h3>
              <span className="text-xs font-mono-num text-slate-500">{selectedEmpType?.code}</span>
            </div>

            {selectedEmpType?.code === 'EMP04' && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
                <div className="font-semibold">หมายเหตุบุคลากรจ้างเหมาบริการ</div>
                <p>
                  สิทธิการลาและค่าตอบแทนยึดตามสัญญาจ้างและขอบเขตงาน (TOR)
                  ไม่ใช้สิทธิลาของข้าราชการหรือพนักงานกระทรวงฯ โดยอัตโนมัติ
                </p>
              </div>
            )}

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">สิทธิประจำปี + วันสะสม</span>
                <span className="font-mono-num font-medium text-slate-900">{entitledTotal} วัน</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">ใช้ไปแล้ว / รอพิจารณา</span>
                <span className="font-mono-num text-slate-700">
                  {usedTotal} / {pendingTotal} วัน
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <span className="text-slate-700 font-medium">สิทธิคงเหลือก่อนยื่น</span>
                <span className="font-mono-num font-semibold text-slate-900">{remainingBefore} วัน</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-700 font-medium">ขอลาครั้งนี้</span>
                <span className="font-mono-num font-semibold text-teal-700">- {dayCalc.totalDays} วัน</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200">
                <span className="font-semibold text-slate-900">คงเหลือหลังหักสิทธิ</span>
                <span
                  className={`font-mono-num font-bold ${
                    selectedLeaveType?.deductsBalance && (activePolicy?.annualQuota ?? 0) > 0 && remainingAfter < 0
                      ? 'text-red-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {selectedLeaveType?.deductsBalance && (activePolicy?.annualQuota ?? 0) > 0
                    ? `${remainingAfter} วัน`
                    : 'ไม่หักวันสะสม'}
                </span>
              </div>
            </div>

            {activePolicy && (
              <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                <div>
                  <span className="text-slate-700 font-medium">การรับค่าจ้างระหว่างลา:</span>{' '}
                  {activePolicy.paidStatus === 'paid'
                    ? `ได้รับค่าจ้าง (สูงสุด ${activePolicy.paidLeaveQuota} วัน/ปี)`
                    : activePolicy.paidStatus === 'conditional'
                      ? `ตามเงื่อนไข (รับจากส่วนราชการ ${activePolicy.paidLeaveQuota} วัน)`
                      : 'ไม่ได้รับค่าจ้างตามสัญญา'}
                </div>
                <div>
                  <span className="text-slate-700 font-medium">ระเบียบอ้างอิง:</span>{' '}
                  {activePolicy.policyReference}
                </div>
                {failsMinService && (
                  <div className="text-amber-700 font-medium pt-1">
                    อายุงานปัจจุบัน {serviceMonths} เดือน (เกณฑ์ขั้นต่ำ {activePolicy.minServiceMonths} เดือน)
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Manpower Verification Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                ตรวจสอบกำลังคนกลุ่มงานย่อย
              </h3>
              {checkingManpower && <span className="text-xs text-slate-400">กำลังตรวจสอบ...</span>}
            </div>

            {manpower ? (
              <div className="space-y-3 text-xs">
                <div className="text-slate-600">{manpower.departmentName}</div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div>
                    <div className="text-slate-500">ทั้งหมด</div>
                    <div className="text-base font-bold text-slate-900 font-mono-num mt-0.5">
                      {manpower.totalDeptStaff}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">คงเหลือ</div>
                    <div
                      className={`text-base font-bold font-mono-num mt-0.5 ${
                        manpower.isBelowMinimum ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {manpower.remainingStaff}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">ขั้นต่ำ</div>
                    <div className="text-base font-bold text-slate-900 font-mono-num mt-0.5">
                      {manpower.minRequired}
                    </div>
                  </div>
                </div>

                {manpower.hasSelfOverlap && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>พบใบลาซ้ำซ้อนของเจ้าหน้าที่ท่านนี้ในช่วงวันที่เลือก</span>
                  </div>
                )}

                {manpower.isBelowMinimum ? (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      กำลังคนคงเหลือ ({manpower.remainingStaff} คน) ต่ำกว่าเกณฑ์ขั้นต่ำ ({manpower.minRequired} คน)
                      หัวหน้ากลุ่มงานจะเห็นคำเตือนนี้ระหว่างพิจารณา
                    </span>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>กำลังคนคงเหลือเพียงพอต่อการดูแลระบบวิศวกรรม</span>
                  </div>
                )}

                {manpower.overlappingColleagues.length > 0 && (
                  <div className="pt-1">
                    <div className="font-medium text-slate-700 mb-1">
                      ผู้ร่วมงานที่ลาในช่วงเวลาเดียวกัน:
                    </div>
                    <ul className="space-y-1 text-slate-600">
                      {manpower.overlappingColleagues.map((col) => (
                        <li key={col.id}>
                          • {col.fullName} ({col.employeeCode})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">เลือกวันที่เพื่อประเมินกำลังคน</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
