import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Printer,
  RotateCcw,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatThaiDate, formatThaiDateTime, getThaiFiscalYear } from '../shared/leaveCalculations.ts';
import type { BootstrapData, LeaveRequest } from '../types/leave.ts';
import { LeaveRequestDetailModal } from './LeaveRequestDetailModal.tsx';
import { StaffAvatar } from './StaffAvatar.tsx';
import { StatusText } from './StatusText.tsx';

interface ApprovalsViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function ApprovalsView({ data, onRefresh }: ApprovalsViewProps) {
  const [subTab, setSubTab] = useState<'step1' | 'step2' | 'history'>('step1');
  const [selectedReqId, setSelectedReqId] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [printReq, setPrintReq] = useState<LeaveRequest | null>(null);

  const step1List = data.leaveRequests.filter((r) => r.status === 'pending_head');
  const step2List = data.leaveRequests.filter(
    (r) => r.status === 'pending_approver' || r.status === 'head_approved',
  );
  const historyList = data.leaveRequests.filter(
    (r) => r.status === 'approved' || r.status === 'rejected' || r.status === 'revision_requested',
  );

  const activeList = subTab === 'step1' ? step1List : subTab === 'step2' ? step2List : historyList;

  const selectedReq: LeaveRequest | undefined =
    activeList.find((r) => r.id === selectedReqId) ?? activeList[0];

  const getEmp = (id: number) => data.employees.find((e) => e.id === id);
  const getDept = (id: number) => data.departments.find((d) => d.id === id);
  const getEt = (id: number) => data.employmentTypes.find((et) => et.id === id);
  const getLt = (id: number) => data.leaveTypes.find((lt) => lt.id === id);
  const getPos = (id: number) => data.positions.find((p) => p.id === id);

  // Compute live manpower & overlap context for the selected request
  const reviewContext = useMemo(() => {
    if (!selectedReq) return null;
    const emp = getEmp(selectedReq.employeeId);
    if (!emp) return null;
    const dept = getDept(emp.departmentId);
    const deptStaff = data.employees.filter(
      (e) => e.departmentId === emp.departmentId && e.employmentStatus === 'active',
    );
    const deptIds = new Set(deptStaff.map((e) => e.id));
    const overlappingReqs = data.leaveRequests.filter(
      (r) =>
        r.id !== selectedReq.id &&
        ['pending_head', 'head_approved', 'pending_approver', 'approved'].includes(r.status) &&
        deptIds.has(r.employeeId) &&
        r.startDate <= selectedReq.endDate &&
        r.endDate >= selectedReq.startDate,
    );
    const overlappingStaff = overlappingReqs
      .map((r) => ({ req: r, emp: getEmp(r.employeeId) }))
      .filter((item) => item.emp);

    const remainingStaff = Math.max(0, deptStaff.length - 1 - overlappingStaff.length);
    const minRequired = dept?.minStaffRequired ?? 1;

    const fy = getThaiFiscalYear(selectedReq.startDate);
    const balance = data.leaveBalances.find(
      (b) =>
        b.employeeId === selectedReq.employeeId &&
        b.leaveTypeId === selectedReq.leaveTypeId &&
        b.fiscalYear === fy,
    );
    const entitled = balance ? balance.entitledDays + balance.carriedDays + balance.adjustedDays : 0;
    const remainingBalance = balance ? Math.max(0, entitled - balance.usedDays) : 0;

    const approvals = data.leaveApprovals.filter((a) => a.leaveRequestId === selectedReq.id);
    const attachments = data.leaveAttachments.filter((a) => a.leaveRequestId === selectedReq.id);

    return {
      emp,
      dept,
      et: getEt(emp.employmentTypeId),
      pos: getPos(emp.positionId),
      lt: getLt(selectedReq.leaveTypeId),
      rep: selectedReq.replacementEmployeeId ? getEmp(selectedReq.replacementEmployeeId) : undefined,
      totalDeptStaff: deptStaff.length,
      overlappingStaff,
      remainingStaff,
      minRequired,
      isBelowMin: remainingStaff < minRequired,
      remainingBalance,
      entitled,
      approvals,
      attachments,
    };
  }, [selectedReq, data]);

  const handleDecision = async (
    action:
      | 'head_approve'
      | 'head_reject'
      | 'head_revision'
      | 'final_approve'
      | 'final_reject'
      | 'final_revision',
  ) => {
    if (!selectedReq) return;
    if ((action.includes('reject') || action.includes('revision')) && !comment.trim()) {
      setFeedback({ type: 'err', text: 'กรุณาระบุความเห็นหรือเหตุผลประกอบการส่งกลับ/ไม่อนุมัติ' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/leaves/${selectedReq.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, comment: comment.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ดำเนินการไม่สำเร็จ');
      setComment('');
      setFeedback({ type: 'ok', text: `บันทึกผลการพิจารณาใบลา ${selectedReq.requestNo} เรียบร้อยแล้ว` });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึกผล',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenAttachment = async (attId: number) => {
    try {
      const res = await authFetch(`/api/attachments/${attId}`);
      const json = await res.json();
      const fileData = String(json.attachment?.fileData || '');
      if (
        !res.ok ||
        !/^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i.test(
          fileData,
        )
      ) {
        setFeedback({ type: 'err', text: 'รูปแบบไฟล์แนบไม่ปลอดภัยหรือเสียหาย' });
        return;
      }
      const link = document.createElement('a');
      link.href = fileData;
      link.download = String(json.attachment.fileName || 'attachment');
      link.click();
    } catch {
      setFeedback({ type: 'err', text: 'ไม่สามารถดาวน์โหลดเอกสารแนบได้' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-teal-700">
            ระบบอนุมัติ 2 ระดับ · หัวหน้ากลุ่มงานและผู้มีอำนาจอนุมัติ
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">ตรวจสอบและอนุมัติการลา</h1>
        </div>

        {/* Segmented Filter Control */}
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => {
              setSubTab('step1');
              setSelectedReqId(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'step1' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ขั้นที่ 1 หัวหน้ากลุ่มงาน ({step1List.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('step2');
              setSelectedReqId(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'step2' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ขั้นที่ 2 ผู้มีอำนาจอนุมัติ ({step2List.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('history');
              setSelectedReqId(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            พิจารณาแล้ว ({historyList.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start no-print">
        {/* Left Queue List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
            รายการคำขอลา ({activeList.length} รายการ)
          </div>
          {activeList.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              ไม่มีรายการคำขอลาในขั้นตอนนี้
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {activeList.map((req) => {
                const emp = getEmp(req.employeeId);
                const dept = emp ? getDept(emp.departmentId) : undefined;
                const lt = getLt(req.leaveTypeId);
                const isSelected = selectedReq?.id === req.id;
                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => {
                      setSelectedReqId(req.id);
                      setFeedback(null);
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <StaffAvatar employee={emp} size="sm" />
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '-'}
                        </span>
                      </div>
                      <span className="text-xs font-mono-num text-slate-400 shrink-0">{req.requestNo}</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
                      <span className="font-medium" style={{ color: lt?.colorHex }}>
                        {lt?.nameTh}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {formatThaiDate(req.startDate)} – {formatThaiDate(req.endDate)} ({req.totalDays} วัน)
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="truncate">{dept?.nameTh}</span>
                      <StatusText status={req.status} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail & Decision Panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          {!selectedReq || !reviewContext ? (
            <div className="p-10 text-center text-sm text-slate-500">
              เลือกรายการคำขอลาทางด้านซ้ายเพื่อตรวจสอบรายละเอียดและกำลังคน
            </div>
          ) : (
            <div className="space-y-6">
              {/* Top Info Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="flex items-start gap-3.5">
                  <StaffAvatar employee={reviewContext.emp} size="lg" />
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-num">
                      <span>{selectedReq.requestNo}</span>
                      <span>·</span>
                      <span>รหัส {reviewContext.emp.employeeCode}</span>
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                      {reviewContext.emp.prefix}
                      {reviewContext.emp.firstName} {reviewContext.emp.lastName}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {reviewContext.et?.nameTh} · {reviewContext.pos?.titleTh} ·{' '}
                      {reviewContext.dept?.nameTh}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPrintReq(selectedReq)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>แบบฟอร์มราชการ</span>
                  </button>
                  <StatusText status={selectedReq.status} />
                </div>
              </div>

              {/* Core Details Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500">ประเภทการลา</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {reviewContext.lt?.nameTh}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">จำนวนวันที่ขอลา</div>
                  <div className="font-semibold text-teal-700 font-mono-num mt-0.5">
                    {selectedReq.totalDays} วัน
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">ช่วงวันที่</div>
                  <div className="font-medium text-slate-900 font-mono-num mt-0.5 text-xs">
                    {formatThaiDate(selectedReq.startDate)} – {formatThaiDate(selectedReq.endDate)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">สิทธิการลาคงเหลือ</div>
                  <div className="font-semibold text-slate-900 font-mono-num mt-0.5">
                    {reviewContext.remainingBalance} / {reviewContext.entitled} วัน
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-sm">
                <div>
                  <span className="text-xs font-medium text-slate-500">เหตุผลการลา: </span>
                  <span className="text-slate-900">{selectedReq.reason}</span>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
                  <span>
                    ผู้ปฏิบัติงานแทน:{' '}
                    <strong className="text-slate-800">
                      {reviewContext.rep
                        ? `${reviewContext.rep.prefix}${reviewContext.rep.firstName} ${reviewContext.rep.lastName}`
                        : 'ไม่ระบุ'}
                    </strong>
                  </span>
                  <span>ช่องทางติดต่อ: {selectedReq.contactInfo || '-'}</span>
                </div>
                {reviewContext.attachments.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-2">
                    {reviewContext.attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => handleOpenAttachment(att.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>ดาวน์โหลดเอกสารแนบ: {att.fileName}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Manpower & Overlap Check Section (Critical Hospital Requirement) */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Users className="w-4 h-4 text-teal-700" />
                  <span>ผลตรวจสอบกำลังคนและรายชื่อเจ้าหน้าที่ที่ลาซ้อนกัน</span>
                </div>

                <div
                  className={`p-4 rounded-lg border text-xs space-y-2 ${
                    reviewContext.isBelowMin
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      {reviewContext.isBelowMin ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : (
                        <ShieldCheck className="w-4 h-4" />
                      )}
                      <span>
                        {reviewContext.isBelowMin
                          ? 'แจ้งเตือน: กำลังคนคงเหลือต่ำกว่าเกณฑ์ขั้นต่ำของกลุ่มงานย่อย'
                          : 'กำลังคนคงเหลือผ่านเกณฑ์ขั้นต่ำของกลุ่มงานย่อย'}
                      </span>
                    </span>
                    <span className="font-mono-num">
                      เหลือปฏิบัติงาน {reviewContext.remainingStaff} / {reviewContext.totalDeptStaff} คน
                      (ขั้นต่ำ {reviewContext.minRequired} คน)
                    </span>
                  </div>

                  {reviewContext.overlappingStaff.length > 0 ? (
                    <div className="pt-1 border-t border-black/10">
                      <div className="font-medium mb-1">
                        รายชื่อเจ้าหน้าที่ใน {reviewContext.dept?.nameTh} ที่ลาซ้อนกัน:
                      </div>
                      <ul className="space-y-0.5">
                        {reviewContext.overlappingStaff.map(({ req: oReq, emp: oEmp }) => (
                          <li key={oReq.id}>
                            • {oEmp!.prefix}
                            {oEmp!.firstName} {oEmp!.lastName} ({getLt(oReq.leaveTypeId)?.nameTh}{' '}
                            {formatThaiDate(oReq.startDate)}–{formatThaiDate(oReq.endDate)})
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div>ไม่มีเจ้าหน้าที่ในกลุ่มงานย่อยเดียวกันลาซ้อนในช่วงวันดังกล่าว</div>
                  )}
                </div>
              </div>

              {/* Approval Timeline */}
              {reviewContext.approvals.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">ประวัติการพิจารณาที่ผ่านมา</div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {reviewContext.approvals.map((ap) => (
                      <div key={ap.id} className="px-3.5 py-2.5 text-xs flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {ap.stepLevel === 0
                              ? 'ผู้ยื่นคำขอ'
                              : ap.stepLevel === 1
                                ? 'ขั้นที่ 1 หัวหน้ากลุ่มงาน'
                                : 'ขั้นที่ 2 ผู้มีอำนาจอนุมัติ'}{' '}
                            · {ap.approverName}
                          </span>
                          <span className="text-slate-400 font-mono-num">
                            {formatThaiDateTime(ap.actedAt)}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          การดำเนินการ: <strong className="text-slate-800">{ap.action}</strong>
                          {ap.comment ? ` — "${ap.comment}"` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Decision Controls */}
              {(selectedReq.status === 'pending_head' ||
                selectedReq.status === 'pending_approver' ||
                selectedReq.status === 'head_approved') && (
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <label className="block text-xs font-medium text-slate-700">
                    ความเห็นประกอบการพิจารณา ({selectedReq.status === 'pending_head' ? 'หัวหน้ากลุ่มงาน' : 'ผู้มีอำนาจอนุมัติ'})
                  </label>
                  <textarea
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="ระบุความเห็นเพิ่มเติม (บังคับกรอกกรณีส่งกลับแก้ไขหรือไม่อนุมัติ)..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                  />

                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    {selectedReq.status === 'pending_head' ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision('head_reject')}
                          className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>ไม่อนุมัติ</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision('head_revision')}
                          className="px-3.5 py-2 text-xs font-medium text-amber-800 bg-white border border-amber-300 hover:bg-amber-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>ส่งกลับแก้ไขข้อมูล</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision('head_approve')}
                          className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>รับรองและส่งต่อผู้มีอำนาจอนุมัติ</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision('final_reject')}
                          className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>ไม่อนุมัติ</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision('final_revision')}
                          className="px-3.5 py-2 text-xs font-medium text-amber-800 bg-white border border-amber-300 hover:bg-amber-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>ส่งกลับแก้ไขข้อมูล</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision('final_approve')}
                          className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>อนุมัติใบลา (ขั้นสุดท้าย)</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {printReq && (
        <LeaveRequestDetailModal
          data={data}
          request={printReq}
          initialMode="print"
          onClose={() => setPrintReq(null)}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
}
