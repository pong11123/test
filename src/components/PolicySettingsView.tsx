import { useState } from 'react';
import { AlertTriangle, Edit3, Plus, RotateCcw, Save, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatThaiDate } from '../shared/leaveCalculations.ts';
import type { BootstrapData, LeavePolicy } from '../types/leave.ts';

interface PolicySettingsViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function PolicySettingsView({ data, onRefresh }: PolicySettingsViewProps) {
  const [selectedEmpTypeId, setSelectedEmpTypeId] = useState<number>(
    data.employmentTypes[0]?.id ?? 1,
  );
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Policy Modal
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<LeavePolicy | null>(null);
  const [policyForm, setPolicyForm] = useState({
    employmentTypeId: selectedEmpTypeId,
    leaveTypeId: data.leaveTypes[0]?.id ?? 1,
    annualQuota: 10,
    paidLeaveQuota: 10,
    carryForwardLimit: 0,
    minServiceMonths: 0,
    paidStatus: 'paid' as 'paid' | 'unpaid' | 'conditional',
    requireDocument: false,
    documentRuleNote: 'ไม่บังคับ',
    effectiveFrom: '2025-10-01',
    effectiveTo: '',
    policyReference: '',
  });

  // New Leave Type Form
  const [newLtCode, setNewLtCode] = useState('');
  const [newLtName, setNewLtName] = useState('');
  const [newLtColor, setNewLtColor] = useState('#0D9488');

  // Approver System Settings
  const [headName, setHeadName] = useState(data.systemSettings['head_name'] || '');
  const [headPosition, setHeadPosition] = useState(data.systemSettings['head_position'] || '');
  const [approverName, setApproverName] = useState(data.systemSettings['approver_name'] || '');
  const [approverPosition, setApproverPosition] = useState(
    data.systemSettings['approver_position'] || '',
  );
  const [fiscalYear, setFiscalYear] = useState(data.systemSettings['fiscal_year'] || '2570');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const isAdmin = data.currentUser?.role === 'admin';

  const selectedEmpType = data.employmentTypes.find((e) => e.id === selectedEmpTypeId);
  const policiesForType = data.leavePolicies.filter(
    (p) => p.employmentTypeId === selectedEmpTypeId,
  );

  const openNewPolicy = () => {
    setEditingPolicy(null);
    setPolicyForm({
      employmentTypeId: selectedEmpTypeId,
      leaveTypeId: data.leaveTypes[0]?.id ?? 1,
      annualQuota: 10,
      paidLeaveQuota: 10,
      carryForwardLimit: 0,
      minServiceMonths: 0,
      paidStatus: selectedEmpType?.code === 'EMP04' ? 'unpaid' : 'paid',
      requireDocument: false,
      documentRuleNote: 'ไม่บังคับ',
      effectiveFrom: '2025-10-01',
      effectiveTo: '',
      policyReference: selectedEmpType?.regulationSummary ?? '',
    });
    setPolicyModalOpen(true);
  };

  const openEditPolicy = (p: LeavePolicy) => {
    setEditingPolicy(p);
    setPolicyForm({
      employmentTypeId: p.employmentTypeId,
      leaveTypeId: p.leaveTypeId,
      annualQuota: p.annualQuota,
      paidLeaveQuota: p.paidLeaveQuota,
      carryForwardLimit: p.carryForwardLimit,
      minServiceMonths: p.minServiceMonths,
      paidStatus: p.paidStatus,
      requireDocument: p.requireDocument,
      documentRuleNote: p.documentRuleNote,
      effectiveFrom: p.effectiveFrom,
      effectiveTo: p.effectiveTo || '',
      policyReference: p.policyReference,
    });
    setPolicyModalOpen(true);
  };

  const savePolicy = async () => {
    try {
      const url = editingPolicy ? `/api/policies/${editingPolicy.id}` : '/api/policies';
      const method = editingPolicy ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(policyForm) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'บันทึกสิทธิการลาไม่สำเร็จ');
      setPolicyModalOpen(false);
      setMsg({ type: 'ok', text: 'บันทึกเงื่อนไขสิทธิการลาและเก็บประวัติย้อนหลังเรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const addLeaveType = async () => {
    if (!newLtCode.trim() || !newLtName.trim()) return;
    try {
      const res = await authFetch('/api/leave-types', {
        method: 'POST',
        body: JSON.stringify({
          code: newLtCode.trim().toUpperCase(),
          nameTh: newLtName.trim(),
          colorHex: newLtColor,
          countWeekends: false,
          deductsBalance: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'เพิ่มประเภทการลาไม่สำเร็จ');
      setNewLtCode('');
      setNewLtName('');
      setMsg({ type: 'ok', text: 'เพิ่มประเภทการลาใหม่เรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const saveSystemSettings = async () => {
    try {
      const res = await authFetch('/api/settings', {
        method: 'POST',
        body: JSON.stringify({
          head_name: headName,
          head_position: headPosition,
          approver_name: approverName,
          approver_position: approverPosition,
          fiscal_year: fiscalYear,
        }),
      });
      if (!res.ok) throw new Error('บันทึกตั้งค่าระบบไม่สำเร็จ');
      setMsg({ type: 'ok', text: 'บันทึกข้อมูลผู้มีอำนาจอนุมัติ 2 ระดับเรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-teal-700">
          Leave Policy Management · กำหนดสิทธิแยกตามระเบียบ 6 ประเภทบุคลากรและตั้งค่าผู้อนุมัติ
        </p>
        <h1 className="text-2xl font-bold text-slate-900 mt-0.5">ตั้งค่าสิทธิการลาและผู้มีอำนาจอนุมัติ</h1>
      </div>

      {msg && (
        <div
          className={`p-3 rounded-lg border text-sm ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Employment Type Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {data.employmentTypes.map((et) => (
          <button
            key={et.id}
            type="button"
            onClick={() => setSelectedEmpTypeId(et.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              selectedEmpTypeId === et.id
                ? 'bg-[#0F2942] text-white border-[#0F2942]'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            <span className="font-mono-num mr-1.5 opacity-75">{et.code}</span>
            <span>{et.nameTh}</span>
          </button>
        ))}
      </div>

      {/* Policy Matrix for Selected Employment Type */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {selectedEmpType?.code} · {selectedEmpType?.nameTh}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{selectedEmpType?.regulationSummary}</p>
          </div>
          <button
            type="button"
            onClick={openNewPolicy}
            className="px-3.5 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>เพิ่มเงื่อนไขสิทธิการลา</span>
          </button>
        </div>

        {selectedEmpType?.code === 'EMP04' && (
          <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              ข้อควรระวังสำหรับจ้างเหมาบริการ: ไม่นำสิทธิการลาของข้าราชการหรือพนักงานมาใช้โดยอัตโนมัติ
              ให้กำหนดตามสัญญาจ้างและขอบเขตงาน (TOR) ที่โรงพยาบาลอนุมัติเท่านั้น
            </span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="text-left font-medium px-4 py-3">ประเภทการลา</th>
                <th className="text-right font-medium px-3 py-3">วัน/ปี</th>
                <th className="text-right font-medium px-3 py-3">รับค่าจ้าง (วัน)</th>
                <th className="text-right font-medium px-3 py-3">สะสมสูงสุด</th>
                <th className="text-left font-medium px-3 py-3">สถานะค่าจ้าง</th>
                <th className="text-left font-medium px-3 py-3">เอกสารประกอบ</th>
                <th className="text-left font-medium px-3 py-3">วันที่มีผล</th>
                <th className="text-left font-medium px-3 py-3">เอกสารอ้างอิง</th>
                <th className="text-right font-medium px-4 py-3">แก้ไข</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {policiesForType.map((p) => {
                const lt = data.leaveTypes.find((l) => l.id === p.leaveTypeId);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">{lt?.nameTh}</td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-900">
                      {p.annualQuota}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-700">
                      {p.paidLeaveQuota}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-600">
                      {p.carryForwardLimit}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      {p.paidStatus === 'paid'
                        ? 'ได้รับค่าจ้าง'
                        : p.paidStatus === 'conditional'
                          ? 'ตามเงื่อนไข'
                          : 'ไม่ได้รับค่าจ้าง'}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 max-w-[180px]">
                      {p.requireDocument ? 'บังคับ' : 'ไม่บังคับ'} · {p.documentRuleNote}
                    </td>
                    <td className="px-3 py-3 text-xs font-mono-num text-slate-600 whitespace-nowrap">
                      {formatThaiDate(p.effectiveFrom)} –{' '}
                      {p.effectiveTo ? formatThaiDate(p.effectiveTo) : 'ปัจจุบัน'}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500 max-w-[200px]">
                      {p.policyReference}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditPolicy(p)}
                        className="text-xs text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>แก้ไข</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Row: Approver Settings & Custom Leave Types */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            ตั้งค่าชื่อและตำแหน่งผู้มีอำนาจอนุมัติ (2 ระดับ)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                ชื่อหัวหน้ากลุ่มงาน (ผู้อนุมัติระดับ 1)
              </label>
              <input
                type="text"
                value={headName}
                onChange={(e) => setHeadName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">ตำแหน่งระดับ 1</label>
              <input
                type="text"
                value={headPosition}
                onChange={(e) => setHeadPosition(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                ชื่อผู้มีอำนาจอนุมัติ (ผู้อนุมัติระดับ 2)
              </label>
              <input
                type="text"
                value={approverName}
                onChange={(e) => setApproverName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">ตำแหน่งระดับ 2</label>
              <input
                type="text"
                value={approverPosition}
                onChange={(e) => setApproverPosition(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">ปีงบประมาณปัจจุบัน</label>
              <input
                type="text"
                value={fiscalYear}
                onChange={(e) => setFiscalYear(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={saveSystemSettings}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>บันทึกตั้งค่าผู้อนุมัติ</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            เพิ่มประเภทการลาแบบกำหนดค่าได้
          </h2>
          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs text-slate-600 mb-1">รหัสประเภทการลา (ภาษาอังกฤษ)</label>
              <input
                type="text"
                value={newLtCode}
                onChange={(e) => setNewLtCode(e.target.value)}
                placeholder="เช่น SPECIAL_EVENT"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">ชื่อประเภทการลา</label>
              <input
                type="text"
                value={newLtName}
                onChange={(e) => setNewLtName(e.target.value)}
                placeholder="เช่น ลาไปช่วยเหลือราชการพิเศษ"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">สีประจำประเภทในปฏิทิน</label>
              <input
                type="color"
                value={newLtColor}
                onChange={(e) => setNewLtColor(e.target.value)}
                className="h-9 w-20 border border-slate-300 rounded cursor-pointer"
              />
            </div>
            <button
              type="button"
              onClick={addLeaveType}
              className="w-full py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg cursor-pointer"
            >
              เพิ่มประเภทการลา
            </button>
          </div>
        </div>
      </div>

      {isAdmin && (
        <div className="bg-white border border-amber-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              เตรียมความพร้อมสำหรับใช้งานจริง (ล้างข้อมูลใบลาทดลอง)
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              ลบใบลาตัวอย่าง ประวัติการอนุมัติทดลอง และรีเซ็ตยอดวันลาที่ใช้ไปแล้ว/รอพิจารณาของบุคลากรให้เป็น 0
              โดยยังคงรายชื่อบุคลากรทั้ง 40 ราย รูปถ่าย สิทธิการลา วันหยุด และบัญชีผู้ใช้งานไว้ครบถ้วน
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="px-4 py-2.5 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>ล้างข้อมูลใบลาทดลอง</span>
          </button>
        </div>
      )}

      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">ยืนยันการล้างข้อมูลใบลาทดลอง</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  รายการใบลาทั้งหมดที่มีอยู่ตอนนี้ ประวัติอนุมัติ และการแจ้งเตือนจะถูกลบออก และยอดวันลาที่ใช้ไป/รอพิจารณาจะถูกตั้งกลับเป็น 0 (ข้อมูลบุคลากรทั้ง 40 รายและสิทธิ์ผู้ใช้งานจะไม่ถูกลบ)
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={async () => {
                  setResetting(true);
                  try {
                    const res = await authFetch('/api/admin/reset-test-leaves', { method: 'POST' });
                    const json = await res.json();
                    if (!res.ok) throw new Error(json.error || 'ล้างข้อมูลไม่สำเร็จ');
                    setConfirmResetOpen(false);
                    setMsg({ type: 'ok', text: 'ล้างข้อมูลใบลาทดลองและรีเซ็ตยอดวันลาเรียบร้อย พร้อมใช้งานจริงแล้ว' });
                    await onRefresh();
                  } catch (err) {
                    setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
                    setConfirmResetOpen(false);
                  } finally {
                    setResetting(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {resetting ? 'กำลังล้างข้อมูล...' : 'ยืนยันล้างข้อมูลเพื่อใช้งานจริง'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit/Create Leave Policy */}
      {policyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingPolicy ? 'แก้ไขเงื่อนไขสิทธิการลา' : 'เพิ่มเงื่อนไขสิทธิการลา'}
              </h2>
              <button
                type="button"
                onClick={() => setPolicyModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              {!editingPolicy && (
                <div className="col-span-2">
                  <label className="block text-xs text-slate-600 mb-1">ประเภทการลา</label>
                  <select
                    value={policyForm.leaveTypeId}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, leaveTypeId: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {data.leaveTypes.map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        {lt.nameTh}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-600 mb-1">จำนวนวันลาต่อปี</label>
                <input
                  type="number"
                  step="0.5"
                  value={policyForm.annualQuota}
                  onChange={(e) =>
                    setPolicyForm({ ...policyForm, annualQuota: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">จำนวนวันที่ได้รับค่าจ้าง</label>
                <input
                  type="number"
                  step="0.5"
                  value={policyForm.paidLeaveQuota}
                  onChange={(e) =>
                    setPolicyForm({ ...policyForm, paidLeaveQuota: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">วันสะสมสูงสุด</label>
                <input
                  type="number"
                  step="0.5"
                  value={policyForm.carryForwardLimit}
                  onChange={(e) =>
                    setPolicyForm({ ...policyForm, carryForwardLimit: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">อายุงานขั้นต่ำ (เดือน)</label>
                <input
                  type="number"
                  value={policyForm.minServiceMonths}
                  onChange={(e) =>
                    setPolicyForm({ ...policyForm, minServiceMonths: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">สถานะค่าจ้างระหว่างลา</label>
                <select
                  value={policyForm.paidStatus}
                  onChange={(e) =>
                    setPolicyForm({
                      ...policyForm,
                      paidStatus: e.target.value as 'paid' | 'unpaid' | 'conditional',
                    })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="paid">ได้รับค่าจ้าง</option>
                  <option value="conditional">ตามเงื่อนไข</option>
                  <option value="unpaid">ไม่ได้รับค่าจ้าง</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">เอกสารประกอบ</label>
                <select
                  value={policyForm.requireDocument ? 'yes' : 'no'}
                  onChange={(e) =>
                    setPolicyForm({ ...policyForm, requireDocument: e.target.value === 'yes' })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="no">ไม่บังคับ</option>
                  <option value="yes">บังคับตามเงื่อนไข</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">คำอธิบายเอกสารประกอบ</label>
                <input
                  type="text"
                  value={policyForm.documentRuleNote}
                  onChange={(e) =>
                    setPolicyForm({ ...policyForm, documentRuleNote: e.target.value })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">วันเริ่มมีผล</label>
                <input
                  type="date"
                  value={policyForm.effectiveFrom}
                  onChange={(e) => setPolicyForm({ ...policyForm, effectiveFrom: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">วันสิ้นสุด (เว้นว่างถ้าไม่กำหนด)</label>
                <input
                  type="date"
                  value={policyForm.effectiveTo}
                  onChange={(e) => setPolicyForm({ ...policyForm, effectiveTo: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">เอกสารอ้างอิง / ระเบียบ</label>
                <input
                  type="text"
                  value={policyForm.policyReference}
                  onChange={(e) =>
                    setPolicyForm({ ...policyForm, policyReference: e.target.value })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPolicyModalOpen(false)}
                className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={savePolicy}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] rounded-lg cursor-pointer"
              >
                บันทึกสิทธิการลา
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
