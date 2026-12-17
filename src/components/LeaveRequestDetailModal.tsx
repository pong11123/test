import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Edit3,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { auth, authFetch } from '../lib/firebase.ts';
import {
  calculateLeaveDays,
  DAY_PERIOD_LABELS,
  formatThaiDate,
  formatThaiDateTime,
  type DayPeriod,
} from '../shared/leaveCalculations.ts';
import type { BootstrapData, LeaveRequest } from '../types/leave.ts';
import { StaffAvatar } from './StaffAvatar.tsx';
import { StatusText } from './StatusText.tsx';

interface LeaveRequestDetailModalProps {
  data: BootstrapData;
  request: LeaveRequest;
  initialMode?: 'view' | 'edit' | 'cancel' | 'delete';
  onClose: () => void;
  onRefresh: () => Promise<void>;
}

export function LeaveRequestDetailModal({
  data,
  request,
  initialMode = 'view',
  onClose,
  onRefresh,
}: LeaveRequestDetailModalProps) {
  const [printMode, setPrintMode] = useState(false);
  const [isEditing, setIsEditing] = useState(initialMode === 'edit');
  const [confirmKind, setConfirmKind] = useState<'cancel' | 'delete' | null>(
    initialMode === 'cancel' ? 'cancel' : initialMode === 'delete' ? 'delete' : null,
  );

  const [editLeaveTypeId, setEditLeaveTypeId] = useState<number>(request.leaveTypeId);
  const [editStart, setEditStart] = useState<string>(request.startDate);
  const [editEnd, setEditEnd] = useState<string>(request.endDate);
  const [editStartPeriod, setEditStartPeriod] = useState<DayPeriod>(request.startPeriod);
  const [editEndPeriod, setEditEndPeriod] = useState<DayPeriod>(request.endPeriod);
  const [editReason, setEditReason] = useState<string>(request.reason);
  const [editContact, setEditContact] = useState<string>(request.contactInfo || '');
  const [editRepId, setEditRepId] = useState<string>(
    request.replacementEmployeeId ? String(request.replacementEmployeeId) : '',
  );

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getEmp = (id: number) => data.employees.find((e) => e.id === id);
  const getDept = (id: number) => data.departments.find((d) => d.id === id);
  const getEt = (id: number) => data.employmentTypes.find((et) => et.id === id);
  const getLt = (id: number) => data.leaveTypes.find((lt) => lt.id === id);
  const getPos = (id: number) => data.positions.find((p) => p.id === id);

  const emp = getEmp(request.employeeId);
  const dept = emp ? getDept(emp.departmentId) : undefined;
  const et = emp ? getEt(emp.employmentTypeId) : undefined;
  const pos = emp ? getPos(emp.positionId) : undefined;
  const lt = getLt(request.leaveTypeId);
  const rep = request.replacementEmployeeId ? getEmp(request.replacementEmployeeId) : undefined;

  const isAdmin = data.currentUser?.role === 'admin';
  const currentUid = auth.currentUser?.uid;
  const isOwner = Boolean(
    (currentUid && request.ownerUid === currentUid) ||
      (data.currentUser?.employeeId && data.currentUser.employeeId === request.employeeId),
  );

  const canEdit =
    isAdmin ||
    (isOwner &&
      (request.status === 'draft' ||
        request.status === 'revision_requested' ||
        request.status === 'pending_head'));

  const canCancel =
    request.status !== 'cancelled' &&
    request.status !== 'rejected' &&
    (isAdmin || (isOwner && request.status !== 'approved'));

  const canDelete = isAdmin || (isOwner && request.status === 'draft');

  const approvals = data.leaveApprovals.filter((a) => a.leaveRequestId === request.id);

  const editLt = getLt(editLeaveTypeId);
  const previewCalc = calculateLeaveDays({
    startDate: editStart,
    endDate: editEnd,
    startPeriod: editStartPeriod,
    endPeriod: editEndPeriod,
    countWeekends: editLt?.countWeekends ?? false,
    holidayDates: new Set(data.workCalendar.map((h) => h.holidayDate)),
  });

  const handleSaveEdit = async () => {
    setErrorMsg(null);
    if (!editReason.trim()) {
      setErrorMsg('กรุณาระบุเหตุผลการลา');
      return;
    }
    if (editEnd < editStart) {
      setErrorMsg('วันที่สิ้นสุดการลาต้องไม่น้อยกว่าวันที่เริ่มลา');
      return;
    }
    if (previewCalc.totalDays <= 0) {
      setErrorMsg('ช่วงวันที่ที่เลือกไม่มีวันทำการที่นับเป็นวันลาได้');
      return;
    }

    setBusy(true);
    try {
      const res = await authFetch(`/api/leaves/${request.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          leaveTypeId: editLeaveTypeId,
          startDate: editStart,
          endDate: editEnd,
          startPeriod: editStartPeriod,
          endPeriod: editEndPeriod,
          reason: editReason.trim(),
          contactInfo: editContact.trim(),
          replacementEmployeeId: editRepId ? Number(editRepId) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ไม่สามารถแก้ไขข้อมูลใบลาได้');
      await onRefresh();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึก');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/leaves/${request.id}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'cancel',
          comment: 'ยกเลิกใบลาและคืนสิทธิวันลาเรียบร้อย',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ยกเลิกใบลาไม่สำเร็จ');
      await onRefresh();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/leaves/${request.id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ลบใบลาไม่สำเร็จ');
      await onRefresh();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDraft = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/leaves/${request.id}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action: request.status === 'draft' ? 'submit_draft' : 'resubmit',
          comment: 'ส่งคำขอเข้าสู่ระบบอนุมัติ',
          updatedFields: {
            startDate: editStart,
            endDate: editEnd,
            startPeriod: editStartPeriod,
            endPeriod: editEndPeriod,
            reason: editReason.trim(),
            contactInfo: editContact.trim(),
            replacementEmployeeId: editRepId ? Number(editRepId) : null,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ส่งใบลาไม่สำเร็จ');
      await onRefresh();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full p-6 space-y-5 my-8 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">
              {printMode
                ? 'แบบฟอร์มใบลา (ฉบับพิมพ์ PDF)'
                : isEditing
                  ? `แก้ไขใบลา ${request.requestNo}`
                  : `รายละเอียดใบลา ${request.requestNo}`}
            </h2>
            <StatusText status={request.status} />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isEditing && (
              <button
                type="button"
                onClick={() => setPrintMode((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{printMode ? 'มุมมองปกติ' : 'ดูแบบฟอร์มราชการ'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2 no-print">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {printMode ? (
          <div className="space-y-5 text-sm text-slate-900 p-4 border border-slate-300 rounded-lg bg-white">
            <div className="text-center space-y-1">
              <div className="text-base font-bold">แบบใบขออนุญาตลา</div>
              <div className="text-xs text-slate-600">
                กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์ โรงพยาบาลสุรินทร์
              </div>
              <div className="text-xs font-mono-num text-slate-500">
                เลขที่คำขอ: {request.requestNo}
              </div>
            </div>

            <div className="space-y-4">
              <div className="text-right text-xs">
                วันที่ยื่นคำขอ: {formatThaiDate(request.createdAt.slice(0, 10))}
              </div>
              <div className="space-y-1.5 leading-relaxed">
                <p>
                  <strong>เรื่อง:</strong> ขอ{lt?.nameTh}
                </p>
                <p>
                  <strong>เรียน:</strong>{' '}
                  {data.systemSettings['approver_position'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์'} (ผ่าน{' '}
                  {data.systemSettings['head_position'] || 'หัวหน้ากลุ่มงานฯ'})
                </p>
                <p className="pt-2">
                  ข้าพเจ้า <strong>{emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-'}</strong>{' '}
                  รหัสบุคลากร <span className="font-mono-num">{emp?.employeeCode}</span>{' '}
                  ประเภทการจ้างงาน <strong>{et?.nameTh}</strong> ตำแหน่ง <strong>{pos?.titleTh}</strong>{' '}
                  สังกัด <strong>{dept?.nameTh}</strong>
                </p>
                <p>
                  ขออนุญาต <strong>{lt?.nameTh}</strong> เนื่องจาก {request.reason}
                </p>
                <p>
                  ตั้งแต่วันที่ <strong>{formatThaiDate(request.startDate)}</strong> (
                  {DAY_PERIOD_LABELS[request.startPeriod]}) ถึงวันที่{' '}
                  <strong>{formatThaiDate(request.endDate)}</strong> (
                  {DAY_PERIOD_LABELS[request.endPeriod]}) มีกำหนด{' '}
                  <strong className="font-mono-num">{request.totalDays}</strong> วันทำการ
                </p>
                <p>
                  ในระหว่างลามอบหมายให้{' '}
                  <strong>{rep ? `${rep.prefix}${rep.firstName} ${rep.lastName}` : '-'}</strong>{' '}
                  เป็นผู้ปฏิบัติงานแทน และติดต่อข้าพเจ้าได้ที่ {request.contactInfo || '-'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-6 pt-6 border-t border-slate-200 text-xs">
                <div className="space-y-2 border border-slate-200 p-3 rounded">
                  <div className="font-semibold">ความเห็นหัวหน้ากลุ่มงาน (ขั้นที่ 1)</div>
                  {approvals.find((a) => a.stepLevel === 1) ? (
                    <>
                      <div>ผลพิจารณา: {approvals.find((a) => a.stepLevel === 1)?.action}</div>
                      <div>ความเห็น: {approvals.find((a) => a.stepLevel === 1)?.comment || '-'}</div>
                      <div className="pt-2">
                        ลงชื่อ {approvals.find((a) => a.stepLevel === 1)?.approverName}
                      </div>
                    </>
                  ) : (
                    <div className="text-slate-400">รอการพิจารณา</div>
                  )}
                </div>
                <div className="space-y-2 border border-slate-200 p-3 rounded">
                  <div className="font-semibold">คำสั่งผู้มีอำนาจอนุมัติ (ขั้นที่ 2)</div>
                  {approvals.find((a) => a.stepLevel === 2) ? (
                    <>
                      <div>ผลพิจารณา: {approvals.find((a) => a.stepLevel === 2)?.action}</div>
                      <div>ความเห็น: {approvals.find((a) => a.stepLevel === 2)?.comment || '-'}</div>
                      <div className="pt-2">
                        ลงชื่อ {approvals.find((a) => a.stepLevel === 2)?.approverName}
                      </div>
                    </>
                  ) : (
                    <div className="text-slate-400">รอการอนุมัติ</div>
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-[#0F2942] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>สั่งพิมพ์ / บันทึกเป็น PDF</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Staff Summary Banner */}
            <div className="flex items-center gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
              <StaffAvatar employee={emp} size="md" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 flex-1 text-sm">
                <div>
                  <div className="text-xs text-slate-500">ผู้ยื่นลา</div>
                  <div className="font-semibold text-slate-900">
                    {emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">ประเภทการจ้าง</div>
                  <div className="text-slate-800">{et?.nameTh}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">กลุ่มงานย่อย</div>
                  <div className="text-slate-800">{dept?.nameTh}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">ประเภท / จำนวนวัน</div>
                  <div className="font-semibold text-teal-700 font-mono-num">
                    {lt?.nameTh} ({isEditing ? previewCalc.totalDays : request.totalDays} วัน)
                  </div>
                </div>
              </div>
            </div>

            {isEditing ? (
              <div className="space-y-4 p-4 border border-teal-200 bg-teal-50/30 rounded-lg">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-teal-900">
                    แก้ไขรายละเอียดใบลา (ระบบจะคำนวณวันลาและปรับยอดวันลาคงเหลือให้อัตโนมัติ)
                  </span>
                  <span className="text-xs font-mono-num font-bold text-teal-800">
                    รวม {previewCalc.totalDays} วันทำการ
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">ประเภทการลา</label>
                    <select
                      value={editLeaveTypeId}
                      onChange={(e) => setEditLeaveTypeId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {data.leaveTypes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.nameTh}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-600 mb-1">วันที่เริ่มลา</label>
                    <input
                      type="date"
                      value={editStart}
                      onChange={(e) => setEditStart(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">ช่วงเวลาวันเริ่ม</label>
                    <select
                      value={editStartPeriod}
                      onChange={(e) => setEditStartPeriod(e.target.value as DayPeriod)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="full">เต็มวัน</option>
                      <option value="morning">ครึ่งวันเช้า</option>
                      <option value="afternoon">ครึ่งวันบ่าย</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-600 mb-1">วันที่สิ้นสุด</label>
                    <input
                      type="date"
                      value={editEnd}
                      onChange={(e) => setEditEnd(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">ช่วงเวลาวันสิ้นสุด</label>
                    <select
                      value={editEndPeriod}
                      onChange={(e) => setEditEndPeriod(e.target.value as DayPeriod)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="full">เต็มวัน</option>
                      <option value="morning">ครึ่งวันเช้า</option>
                      <option value="afternoon">ครึ่งวันบ่าย</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-600 mb-1">ผู้ปฏิบัติงานแทน</label>
                    <select
                      value={editRepId}
                      onChange={(e) => setEditRepId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- ไม่ระบุ --</option>
                      {data.employees
                        .filter((e) => e.id !== request.employeeId && e.employmentStatus === 'active')
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.employeeCode} — {e.prefix}
                            {e.firstName} {e.lastName}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-600 mb-1">เบอร์ติดต่อระหว่างลา</label>
                    <input
                      type="text"
                      value={editContact}
                      onChange={(e) => setEditContact(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">เหตุผลการลา</label>
                    <textarea
                      rows={2}
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-sm space-y-2">
                <div>
                  <span className="text-xs text-slate-500">ช่วงวันที่: </span>
                  <span className="font-mono-num font-medium">
                    {formatThaiDate(request.startDate)} ({DAY_PERIOD_LABELS[request.startPeriod]}) –{' '}
                    {formatThaiDate(request.endDate)} ({DAY_PERIOD_LABELS[request.endPeriod]})
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500">เหตุผล: </span>
                  <span>{request.reason}</span>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
                  <span>
                    ผู้ปฏิบัติงานแทน: {rep ? `${rep.prefix}${rep.firstName} ${rep.lastName}` : '-'}
                  </span>
                  <span>ติดต่อ: {request.contactInfo || '-'}</span>
                </div>
              </div>
            )}

            {/* Confirmation Box for Cancel or Delete */}
            {confirmKind && (
              <div
                className={`p-4 rounded-lg border text-xs space-y-3 ${
                  confirmKind === 'delete'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      {confirmKind === 'delete'
                        ? 'ยืนยันการลบใบลานี้ออกจากระบบถาวร?'
                        : 'ยืนยันการยกเลิกใบลาและคืนสิทธิวันลา?'}
                    </div>
                    <p className="mt-0.5 leading-relaxed">
                      {confirmKind === 'delete'
                        ? 'รายการใบลาและประวัติอนุมัติของคำขอนี้จะถูกลบออก และระบบจะคืนวันลาเข้ายอดคงเหลือของเจ้าหน้าที่โดยอัตโนมัติ'
                        : 'สถานะใบลาจะเปลี่ยนเป็น "ยกเลิก" และคืนวันลาที่หักไว้กลับเข้าสิทธิคงเหลือของเจ้าหน้าที่โดยอัตโนมัติ'}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmKind(null)}
                    className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg cursor-pointer"
                  >
                    ไม่ใช่ / กลับไป
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={confirmKind === 'delete' ? handleConfirmDelete : handleConfirmCancel}
                    className={`px-3.5 py-1.5 text-white font-medium rounded-lg cursor-pointer disabled:opacity-50 ${
                      confirmKind === 'delete'
                        ? 'bg-red-600 hover:bg-red-700'
                        : 'bg-amber-700 hover:bg-amber-800'
                    }`}
                  >
                    {busy
                      ? 'กำลังดำเนินการ...'
                      : confirmKind === 'delete'
                        ? 'ยืนยันลบใบลาถาวร'
                        : 'ยืนยันยกเลิกและคืนสิทธิ'}
                  </button>
                </div>
              </div>
            )}

            {/* Timeline */}
            {!isEditing && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Timeline การดำเนินงานและอนุมัติ 2 ระดับ
                </div>
                {approvals.length === 0 ? (
                  <p className="text-xs text-slate-500">ยังไม่มีประวัติการพิจารณา (ร่างใบลา)</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {approvals.map((ap) => (
                      <div key={ap.id} className="px-3.5 py-2.5 text-xs">
                        <div className="flex justify-between font-medium text-slate-900">
                          <span>
                            {ap.approverName} ({ap.approverPosition})
                          </span>
                          <span className="font-mono-num text-slate-400">
                            {formatThaiDateTime(ap.actedAt)}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          [{ap.action}] {ap.comment}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Footer Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                {!isEditing && canDelete && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmKind('delete')}
                    className="px-3.5 py-2 text-xs font-medium text-red-700 border border-red-300 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบใบลา</span>
                  </button>
                )}
                {!isEditing && canCancel && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmKind('cancel')}
                    className="px-3.5 py-2 text-xs font-medium text-amber-800 border border-amber-300 hover:bg-amber-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>ยกเลิกใบลาและคืนสิทธิ</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {isEditing ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setIsEditing(false);
                        setErrorMsg(null);
                      }}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      ยกเลิกการแก้ไข
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSaveEdit}
                      className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{busy ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}</span>
                    </button>
                  </>
                ) : (
                  <>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmKind(null);
                          setIsEditing(true);
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>แก้ไขใบลา</span>
                      </button>
                    )}
                    {(request.status === 'draft' || request.status === 'revision_requested') &&
                      (isOwner || isAdmin) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleSubmitDraft}
                          className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>ส่งคำขอเข้าสู่การอนุมัติ</span>
                        </button>
                      )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
