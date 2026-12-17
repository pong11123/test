import { useMemo, useState } from 'react';
import {
  Ban,
  Eye,
  Printer,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  DAY_PERIOD_LABELS,
  formatThaiDate,
  formatThaiDateTime,
  LEAVE_STATUS_META,
  type LeaveStatus,
} from '../shared/leaveCalculations.ts';
import type { BootstrapData, LeaveRequest } from '../types/leave.ts';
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
  const [activeReq, setActiveReq] = useState<LeaveRequest | null>(null);
  const [printMode, setPrintMode] = useState(false);
  const [editReason, setEditReason] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const getEmp = (id: number) => data.employees.find((e) => e.id === id);
  const getDept = (id: number) => data.departments.find((d) => d.id === id);
  const getEt = (id: number) => data.employmentTypes.find((et) => et.id === id);
  const getLt = (id: number) => data.leaveTypes.find((lt) => lt.id === id);
  const getPos = (id: number) => data.positions.find((p) => p.id === id);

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

  const openDetail = (req: LeaveRequest) => {
    setActiveReq(req);
    setEditReason(req.reason);
    setEditStart(req.startDate);
    setEditEnd(req.endDate);
    setPrintMode(false);
    setMsg(null);
  };

  const handleAction = async (
    reqId: number,
    action: 'cancel' | 'submit_draft' | 'resubmit',
    updatedFields?: Record<string, unknown>,
  ) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await authFetch(`/api/leaves/${reqId}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          comment: action === 'cancel' ? 'ผู้ใช้งานขอยกเลิกใบลาและคืนสิทธิ' : 'ส่งข้อมูลแก้ไขเข้าสู่ระบบ',
          updatedFields,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ดำเนินการไม่สำเร็จ');
      setMsg('อัปเดตสถานะใบลาเรียบร้อยแล้ว');
      setActiveReq(null);
      await onRefresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-teal-700">ติดตามสถานะคำขอลาทั้ง 8 สถานะ และพิมพ์แบบใบลา</p>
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

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 no-print">
          {msg}
        </div>
      )}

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
                        <button
                          type="button"
                          onClick={() => openDetail(req)}
                          className="px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>รายละเอียด</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Detail + Edit/Cancel + Printable Official Thai Leave Form */}
      {activeReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 no-print">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-bold text-slate-900">
                  {printMode ? 'แบบฟอร์มใบลา (ฉบับพิมพ์ PDF)' : `รายละเอียดใบลา ${activeReq.requestNo}`}
                </h2>
                <StatusText status={activeReq.status} />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintMode((v) => !v)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{printMode ? 'มุมมองปกติ' : 'ดูแบบฟอร์มราชการ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReq(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {printMode ? (
              /* Official Thai Leave Document Print View */
              <div className="space-y-5 text-sm text-slate-900 p-4 border border-slate-300 rounded-lg bg-white">
                <div className="text-center space-y-1">
                  <div className="text-base font-bold">แบบใบขออนุญาตลา</div>
                  <div className="text-xs text-slate-600">
                    กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์ โรงพยาบาลสุรินทร์
                  </div>
                  <div className="text-xs font-mono-num text-slate-500">
                    เลขที่คำขอ: {activeReq.requestNo}
                  </div>
                </div>

                {(() => {
                  const emp = getEmp(activeReq.employeeId);
                  const et = emp ? getEt(emp.employmentTypeId) : undefined;
                  const dept = emp ? getDept(emp.departmentId) : undefined;
                  const pos = emp ? getPos(emp.positionId) : undefined;
                  const lt = getLt(activeReq.leaveTypeId);
                  const rep = activeReq.replacementEmployeeId
                    ? getEmp(activeReq.replacementEmployeeId)
                    : undefined;
                  const approvals = data.leaveApprovals.filter(
                    (a) => a.leaveRequestId === activeReq.id && a.stepLevel > 0,
                  );

                  return (
                    <div className="space-y-4">
                      <div className="text-right text-xs">
                        วันที่ยื่นคำขอ: {formatThaiDate(activeReq.createdAt.slice(0, 10))}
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
                          ขออนุญาต <strong>{lt?.nameTh}</strong> เนื่องจาก {activeReq.reason}
                        </p>
                        <p>
                          ตั้งแต่วันที่ <strong>{formatThaiDate(activeReq.startDate)}</strong> (
                          {DAY_PERIOD_LABELS[activeReq.startPeriod]}) ถึงวันที่{' '}
                          <strong>{formatThaiDate(activeReq.endDate)}</strong> (
                          {DAY_PERIOD_LABELS[activeReq.endPeriod]}) มีกำหนด{' '}
                          <strong className="font-mono-num">{activeReq.totalDays}</strong> วันทำการ
                        </p>
                        <p>
                          ในระหว่างลามอบหมายให้{' '}
                          <strong>
                            {rep ? `${rep.prefix}${rep.firstName} ${rep.lastName}` : '-'}
                          </strong>{' '}
                          เป็นผู้ปฏิบัติงานแทน และติดต่อข้าพเจ้าได้ที่ {activeReq.contactInfo || '-'}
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
                  );
                })()}
              </div>
            ) : (
              /* Interactive Detail / Resubmit / Cancel View */
              <div className="space-y-5">
                {(() => {
                  const emp = getEmp(activeReq.employeeId);
                  const dept = emp ? getDept(emp.departmentId) : undefined;
                  const et = emp ? getEt(emp.employmentTypeId) : undefined;
                  const lt = getLt(activeReq.leaveTypeId);
                  const approvals = data.leaveApprovals.filter(
                    (a) => a.leaveRequestId === activeReq.id,
                  );
                  const canEdit =
                    activeReq.status === 'draft' || activeReq.status === 'revision_requested';
                  const canCancel =
                    activeReq.status !== 'cancelled' && activeReq.status !== 'rejected';

                  return (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm bg-slate-50 p-4 rounded-lg border border-slate-200">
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
                            {lt?.nameTh} ({activeReq.totalDays} วัน)
                          </div>
                        </div>
                      </div>

                      {canEdit ? (
                        <div className="space-y-3 p-4 border border-amber-200 bg-amber-50/40 rounded-lg">
                          <div className="text-xs font-semibold text-amber-800">
                            แก้ไขข้อมูลใบลาเพื่อส่งเข้าสู่ระบบอนุมัติ
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs text-slate-600 mb-1">วันที่เริ่มลา</label>
                              <input
                                type="date"
                                value={editStart}
                                onChange={(e) => setEditStart(e.target.value)}
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-slate-600 mb-1">วันที่สิ้นสุด</label>
                              <input
                                type="date"
                                value={editEnd}
                                onChange={(e) => setEditEnd(e.target.value)}
                                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-mono-num"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">เหตุผลการลา</label>
                            <textarea
                              rows={2}
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="text-sm space-y-2">
                          <div>
                            <span className="text-xs text-slate-500">ช่วงวันที่: </span>
                            <span className="font-mono-num font-medium">
                              {formatThaiDate(activeReq.startDate)} – {formatThaiDate(activeReq.endDate)}
                            </span>
                          </div>
                          <div>
                            <span className="text-xs text-slate-500">เหตุผล: </span>
                            <span>{activeReq.reason}</span>
                          </div>
                        </div>
                      )}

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

                      <div className="flex flex-wrap justify-end gap-2.5 pt-3 border-t border-slate-200">
                        {canCancel && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAction(activeReq.id, 'cancel')}
                            className="px-3.5 py-2 text-xs font-medium text-red-700 border border-red-300 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>ยกเลิกใบลาและคืนสิทธิ</span>
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleAction(
                                activeReq.id,
                                activeReq.status === 'draft' ? 'submit_draft' : 'resubmit',
                                {
                                  startDate: editStart,
                                  endDate: editEnd,
                                  reason: editReason,
                                },
                              )
                            }
                            className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>ส่งคำขอเข้าสู่การอนุมัติ</span>
                          </button>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
