import { useMemo, useState, type ChangeEvent } from 'react';
import { Briefcase, CalendarDays, Camera, Edit3, Plus, SlidersHorizontal, Trash2, Users, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatThaiDate } from '../shared/leaveCalculations.ts';
import type { BootstrapData, Department, Employee, Position } from '../types/leave.ts';
import { resizeImageFileToDataUrl, StaffAvatar } from './StaffAvatar.tsx';

interface StaffManagementViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function StaffManagementView({ data, onRefresh }: StaffManagementViewProps) {
  const isAdmin = data.currentUser?.role === 'admin';
  const [tab, setTab] = useState<'employees' | 'departments' | 'positions' | 'holidays'>('employees');
  const [empTypeFilter, setEmpTypeFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Employee Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [deletingEmp, setDeletingEmp] = useState<Employee | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [empForm, setEmpForm] = useState({
    employeeCode: '',
    prefix: 'นาย',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    employmentTypeId: data.employmentTypes[0]?.id ?? 1,
    departmentId: data.departments[0]?.id ?? 1,
    positionId: data.positions[0]?.id ?? 1,
    positionTitle: data.positions[0]?.titleTh ?? '',
    startDate: '2026-01-01',
    contractEndDate: '',
    employmentStatus: 'active',
    photoUrl: '',
  });

  // Adjust Balance Modal
  const [adjustEmp, setAdjustEmp] = useState<Employee | null>(null);
  const [adjustLeaveTypeId, setAdjustLeaveTypeId] = useState<number>(data.leaveTypes[2]?.id ?? 3);
  const [adjustCarried, setAdjustCarried] = useState<number>(0);
  const [adjustDelta, setAdjustDelta] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState<string>('');

  // Department Modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deletingDept, setDeletingDept] = useState<Department | null>(null);
  const [reassignDeptId, setReassignDeptId] = useState<number>(0);
  const [deletingDeptBusy, setDeletingDeptBusy] = useState(false);
  const [deptForm, setDeptForm] = useState({
    code: '',
    nameTh: '',
    description: '',
    minStaffRequired: 2,
  });

  // Position Modal
  const [posModalOpen, setPosModalOpen] = useState(false);
  const [editingPos, setEditingPos] = useState<Position | null>(null);
  const [deletingPos, setDeletingPos] = useState<Position | null>(null);
  const [reassignPosId, setReassignPosId] = useState<number>(0);
  const [deletingPosBusy, setDeletingPosBusy] = useState(false);
  const [posForm, setPosForm] = useState({
    titleTh: '',
    levelName: 'ปฏิบัติงาน',
  });

  // Holiday form
  const [holidayDate, setHolidayDate] = useState('2027-05-01');
  const [holidayName, setHolidayName] = useState('');

  const filteredEmps = useMemo(() => {
    return data.employees.filter((e) => {
      if (empTypeFilter !== 'all' && e.employmentTypeId !== Number(empTypeFilter)) return false;
      if (deptFilter !== 'all' && e.departmentId !== Number(deptFilter)) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const full = `${e.employeeCode} ${e.prefix}${e.firstName} ${e.lastName}`.toLowerCase();
        if (!full.includes(q)) return false;
      }
      return true;
    });
  }, [data.employees, empTypeFilter, deptFilter, search]);

  const openNewEmp = () => {
    setEditingEmp(null);
    const defaultPos = data.positions[0];
    setEmpForm({
      employeeCode: `SRH-ENG-${String(data.employees.length + 1).padStart(3, '0')}`,
      prefix: 'นาย',
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      employmentTypeId: data.employmentTypes[0]?.id ?? 1,
      departmentId: data.departments[0]?.id ?? 1,
      positionId: defaultPos?.id ?? 1,
      positionTitle: defaultPos?.titleTh ?? '',
      startDate: '2026-10-01',
      contractEndDate: '',
      employmentStatus: 'active',
      photoUrl: '',
    });
    setEmpModalOpen(true);
  };

  const openEditEmp = (emp: Employee) => {
    setEditingEmp(emp);
    const currentPos = data.positions.find((p) => p.id === emp.positionId);
    setEmpForm({
      employeeCode: emp.employeeCode,
      prefix: emp.prefix,
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email,
      phone: emp.phone,
      employmentTypeId: emp.employmentTypeId,
      departmentId: emp.departmentId,
      positionId: emp.positionId,
      positionTitle: currentPos?.titleTh ?? '',
      startDate: emp.startDate,
      contractEndDate: emp.contractEndDate || '',
      employmentStatus: emp.employmentStatus,
      photoUrl: emp.photoUrl || '',
    });
    setEmpModalOpen(true);
  };

  const handleModalPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 256);
      setEmpForm((prev) => ({ ...prev, photoUrl: dataUrl }));
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'อัปโหลดรูปภาพไม่สำเร็จ' });
    }
  };

  const handleQuickPhotoUpload = async (empId: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const photoUrl = await resizeImageFileToDataUrl(file, 256);
      const res = await authFetch(`/api/employees/${empId}/photo`, {
        method: 'POST',
        body: JSON.stringify({ photoUrl }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'อัปโหลดรูปไม่สำเร็จ');
      setMsg({ type: 'ok', text: 'อัปเดตรูปถ่ายเจ้าหน้าที่เรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const saveEmployee = async () => {
    if (!empForm.positionTitle.trim()) {
      setMsg({ type: 'err', text: 'กรุณาระบุชื่อตำแหน่งงาน' });
      return;
    }
    try {
      const url = editingEmp ? `/api/employees/${editingEmp.id}` : '/api/employees';
      const method = editingEmp ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(empForm) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'บันทึกไม่สำเร็จ');
      setEmpModalOpen(false);
      setMsg({ type: 'ok', text: 'บันทึกข้อมูลบุคลากรเรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const confirmDeleteEmployee = async () => {
    if (!deletingEmp) return;
    setDeletingBusy(true);
    try {
      const res = await authFetch(`/api/employees/${deletingEmp.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ลบข้อมูลเจ้าหน้าที่ไม่สำเร็จ');
      const deletedName = `${deletingEmp.prefix}${deletingEmp.firstName} ${deletingEmp.lastName}`;
      setDeletingEmp(null);
      setEmpModalOpen(false);
      setMsg({ type: 'ok', text: `ลบข้อมูลเจ้าหน้าที่ "${deletedName}" ออกจากระบบเรียบร้อยแล้ว` });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการลบเจ้าหน้าที่' });
    } finally {
      setDeletingBusy(false);
    }
  };

  const savePosition = async () => {
    if (!posForm.titleTh.trim()) {
      setMsg({ type: 'err', text: 'กรุณาระบุชื่อตำแหน่งงาน' });
      return;
    }
    try {
      const url = editingPos ? `/api/positions/${editingPos.id}` : '/api/positions';
      const method = editingPos ? 'PUT' : 'POST';
      const res = await authFetch(url, {
        method,
        body: JSON.stringify({
          titleTh: posForm.titleTh.trim(),
          levelName: posForm.levelName.trim() || 'ปฏิบัติงาน',
          isActive: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'บันทึกตำแหน่งงานไม่สำเร็จ');
      setPosModalOpen(false);
      setMsg({ type: 'ok', text: 'บันทึกข้อมูลตำแหน่งงานเรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const openAdjustModal = (emp: Employee) => {
    setAdjustEmp(emp);
    const defaultLt = data.leaveTypes[2]?.id ?? data.leaveTypes[0]?.id ?? 1;
    setAdjustLeaveTypeId(defaultLt);
    const bal = data.leaveBalances.find(
      (b) => b.employeeId === emp.id && b.leaveTypeId === defaultLt && b.fiscalYear === 2570,
    );
    setAdjustCarried(bal?.carriedDays ?? 0);
    setAdjustDelta(bal?.adjustedDays ?? 0);
    setAdjustReason(bal?.adjustmentReason ?? '');
  };

  const saveAdjustment = async () => {
    if (!adjustEmp) return;
    try {
      const res = await authFetch('/api/leave-balances/adjust', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: adjustEmp.id,
          leaveTypeId: adjustLeaveTypeId,
          fiscalYear: 2570,
          carriedDays: adjustCarried,
          adjustedDays: adjustDelta,
          reason: adjustReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ปรับยอดไม่สำเร็จ');
      setAdjustEmp(null);
      setMsg({ type: 'ok', text: 'ปรับยอดสิทธิวันลาและบันทึกประวัติเรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const saveDept = async () => {
    if (!deptForm.nameTh.trim()) {
      setMsg({ type: 'err', text: 'กรุณาระบุชื่อกลุ่มงานย่อย' });
      return;
    }
    try {
      const url = editingDept ? `/api/departments/${editingDept.id}` : '/api/departments';
      const method = editingDept ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(deptForm) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'บันทึกกลุ่มงานไม่สำเร็จ');
      setDeptModalOpen(false);
      setMsg({ type: 'ok', text: 'บันทึกข้อมูลกลุ่มงานย่อยเรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const openDeleteDept = (dept: Department) => {
    const firstOther = data.departments.find((d) => d.id !== dept.id);
    setReassignDeptId(firstOther?.id ?? 0);
    setDeletingDept(dept);
  };

  const confirmDeleteDept = async () => {
    if (!deletingDept) return;
    setDeletingDeptBusy(true);
    try {
      const assignedCount = data.employees.filter((e) => e.departmentId === deletingDept.id).length;
      const res = await authFetch(`/api/departments/${deletingDept.id}`, {
        method: 'DELETE',
        body: JSON.stringify(assignedCount > 0 ? { reassignToId: reassignDeptId } : {}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ลบกลุ่มงานย่อยไม่สำเร็จ');
      const name = deletingDept.nameTh;
      setDeletingDept(null);
      setDeptModalOpen(false);
      setMsg({ type: 'ok', text: `ลบกลุ่มงานย่อย "${name}" เรียบร้อยแล้ว` });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการลบกลุ่มงานย่อย' });
    } finally {
      setDeletingDeptBusy(false);
    }
  };

  const openDeletePos = (pos: Position) => {
    const firstOther = data.positions.find((p) => p.id !== pos.id);
    setReassignPosId(firstOther?.id ?? 0);
    setDeletingPos(pos);
  };

  const confirmDeletePos = async () => {
    if (!deletingPos) return;
    setDeletingPosBusy(true);
    try {
      const assignedCount = data.employees.filter((e) => e.positionId === deletingPos.id).length;
      const res = await authFetch(`/api/positions/${deletingPos.id}`, {
        method: 'DELETE',
        body: JSON.stringify(assignedCount > 0 ? { reassignToId: reassignPosId } : {}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'ลบตำแหน่งงานไม่สำเร็จ');
      const title = deletingPos.titleTh;
      setDeletingPos(null);
      setPosModalOpen(false);
      setMsg({ type: 'ok', text: `ลบตำแหน่งงาน "${title}" เรียบร้อยแล้ว` });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการลบตำแหน่งงาน' });
    } finally {
      setDeletingPosBusy(false);
    }
  };

  const addHoliday = async () => {
    if (!holidayDate || !holidayName.trim()) return;
    try {
      const res = await authFetch('/api/holidays', {
        method: 'POST',
        body: JSON.stringify({
          holidayDate,
          nameTh: holidayName.trim(),
          holidayType: 'public',
          fiscalYear: 2570,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'เพิ่มวันหยุดไม่สำเร็จ');
      setHolidayName('');
      setMsg({ type: 'ok', text: 'เพิ่มวันหยุดในปฏิทินเรียบร้อยแล้ว' });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    }
  };

  const deleteHoliday = async (id: number) => {
    await authFetch(`/api/holidays/${id}`, { method: 'DELETE' });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-teal-700">
            ทะเบียนบุคลากร 6 ประเภท · กลุ่มงานย่อย · ปฏิทินวันหยุดราชการ
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">จัดการบุคลากรและโครงสร้างหน่วยงาน</h1>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('employees')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'employees' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            ทะเบียนบุคลากร ({data.employees.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('departments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'departments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            กลุ่มงานย่อย ({data.departments.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('positions')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'positions' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            ตำแหน่งงาน ({data.positions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('holidays')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'holidays' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            วันหยุดราชการ ({data.workCalendar.length})
          </button>
        </div>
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

      {tab === 'employees' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหารหัสหรือชื่อเจ้าหน้าที่..."
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg min-w-[210px]"
              />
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
            <button
              type="button"
              onClick={openNewEmp}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มบุคลากร</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">รหัส</th>
                    <th className="text-left font-medium px-4 py-3">ชื่อ-นามสกุล</th>
                    <th className="text-left font-medium px-4 py-3">ประเภทการจ้างงาน</th>
                    <th className="text-left font-medium px-4 py-3">กลุ่มงานย่อย / ตำแหน่ง</th>
                    <th className="text-left font-medium px-4 py-3">วันเริ่มจ้าง</th>
                    <th className="text-right font-medium px-4 py-3">ลาพักผ่อนคงเหลือ</th>
                    <th className="text-right font-medium px-4 py-3">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmps.map((emp) => {
                    const et = data.employmentTypes.find((x) => x.id === emp.employmentTypeId);
                    const dept = data.departments.find((x) => x.id === emp.departmentId);
                    const pos = data.positions.find((x) => x.id === emp.positionId);
                    const vacType = data.leaveTypes.find((l) => l.code === 'VACATION');
                    const vacBal = vacType
                      ? data.leaveBalances.find(
                          (b) =>
                            b.employeeId === emp.id &&
                            b.leaveTypeId === vacType.id &&
                            b.fiscalYear === 2570,
                        )
                      : undefined;
                    const vacRem = vacBal
                      ? Math.max(
                          0,
                          vacBal.entitledDays +
                            vacBal.carriedDays +
                            vacBal.adjustedDays -
                            vacBal.usedDays -
                            vacBal.pendingDays,
                        )
                      : 0;

                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono-num text-xs text-slate-700 font-medium">
                          {emp.employeeCode}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <StaffAvatar employee={emp} size="sm" />
                            <div className="font-medium text-slate-900">
                              {emp.prefix}
                              {emp.firstName} {emp.lastName}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          <span className="font-mono-num text-slate-500 mr-1">{et?.code}</span>
                          {et?.nameTh}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="text-slate-900">{dept?.nameTh}</div>
                          <div className="text-slate-500">{pos?.titleTh}</div>
                        </td>
                        <td className="px-4 py-3 font-mono-num text-xs text-slate-600">
                          {formatThaiDate(emp.startDate)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold text-teal-700">
                          {vacRem} วัน
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          <label className="px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1 cursor-pointer">
                            <Camera className="w-3.5 h-3.5" />
                            <span>รูปถ่าย</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleQuickPhotoUpload(emp.id, e)}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => openAdjustModal(emp)}
                            className="px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1 cursor-pointer"
                            title="ปรับยอดวันลา"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>ปรับยอดลา</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditEmp(emp)}
                            className="px-2 py-1 text-xs text-teal-700 hover:bg-teal-50 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>แก้ไข</span>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeletingEmp(emp)}
                              className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded inline-flex items-center gap-1 cursor-pointer"
                              title="ลบเจ้าหน้าที่ออกจากระบบ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ลบ</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditingDept(null);
                setDeptForm({
                  code: `DEPT-0${data.departments.length + 1}`,
                  nameTh: '',
                  description: '',
                  minStaffRequired: 1,
                });
                setDeptModalOpen(true);
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มกลุ่มงานย่อย</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.departments.map((dept) => {
              const count = data.employees.filter(
                (e) => e.departmentId === dept.id && e.employmentStatus === 'active',
              ).length;
              return (
                <div
                  key={dept.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono-num text-slate-400">{dept.code}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDept(dept);
                            setDeptForm({
                              code: dept.code,
                              nameTh: dept.nameTh,
                              description: dept.description,
                              minStaffRequired: dept.minStaffRequired,
                            });
                            setDeptModalOpen(true);
                          }}
                          className="text-xs text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>แก้ไข</span>
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openDeleteDept(dept)}
                            className="text-xs text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบ</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 mt-1">{dept.nameTh}</h3>
                    <p className="text-xs text-slate-500 mt-1">{dept.description}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      <span>บุคลากรปัจจุบัน {count} คน</span>
                    </span>
                    <span className="font-semibold text-slate-900 font-mono-num">
                      เกณฑ์ขั้นต่ำ {dept.minStaffRequired} คน/วัน
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'positions' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2.5 text-xs text-slate-600">
              <Briefcase className="w-4 h-4 text-teal-700 shrink-0" />
              <span>
                แก้ไขชื่อตำแหน่งงานหลักเพื่ออัปเดตให้บุคลากรทุกท่านที่สังกัดตำแหน่งนั้น หรือเพิ่มตำแหน่งใหม่ในระบบ
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingPos(null);
                setPosForm({ titleTh: '', levelName: 'ปฏิบัติงาน' });
                setPosModalOpen(true);
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มตำแหน่งงาน</span>
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">ชื่อตำแหน่ง</th>
                  <th className="text-left font-medium px-4 py-3">ระดับ / สายงาน</th>
                  <th className="text-right font-medium px-4 py-3">จำนวนบุคลากร</th>
                  <th className="text-right font-medium px-4 py-3">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.positions.map((pos) => {
                  const staffCount = data.employees.filter(
                    (e) => e.positionId === pos.id && e.employmentStatus === 'active',
                  ).length;
                  return (
                    <tr key={pos.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{pos.titleTh}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{pos.levelName || '-'}</td>
                      <td className="px-4 py-3 text-right font-mono-num text-xs text-slate-700">
                        {staffCount} คน
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPos(pos);
                            setPosForm({
                              titleTh: pos.titleTh,
                              levelName: pos.levelName || 'ปฏิบัติงาน',
                            });
                            setPosModalOpen(true);
                          }}
                          className="px-2.5 py-1 text-xs text-teal-700 hover:bg-teal-50 rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>แก้ไข</span>
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openDeletePos(pos)}
                            className="px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบ</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'holidays' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <CalendarDays className="w-4 h-4 text-teal-700" />
              <span>เพิ่มวันหยุดราชการ / วันหยุดพิเศษ</span>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">วันที่</label>
              <input
                type="date"
                value={holidayDate}
                onChange={(e) => setHolidayDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">ชื่อวันหยุด</label>
              <input
                type="text"
                value={holidayName}
                onChange={(e) => setHolidayName(e.target.value)}
                placeholder="เช่น วันหยุดชดเชยพิเศษ..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={addHoliday}
              className="w-full py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg cursor-pointer"
            >
              เพิ่มวันหยุดในปฏิทิน
            </button>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">วันที่</th>
                  <th className="text-left font-medium px-4 py-2.5">วันหยุดราชการ</th>
                  <th className="text-right font-medium px-4 py-2.5">ปีงบประมาณ</th>
                  <th className="text-right font-medium px-4 py-2.5">ลบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.workCalendar.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-mono-num text-xs text-slate-700">
                      {formatThaiDate(h.holidayDate)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-900">{h.nameTh}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-xs text-slate-500">
                      {h.fiscalYear}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => deleteHoliday(h.id)}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Employee Create / Edit */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingEmp ? 'แก้ไขข้อมูลบุคลากร' : 'เพิ่มบุคลากรใหม่'}
              </h2>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex items-center gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <StaffAvatar
                employee={{
                  id: editingEmp?.id ?? 0,
                  employeeCode: empForm.employeeCode,
                  prefix: empForm.prefix,
                  firstName: empForm.firstName || 'จ',
                  lastName: empForm.lastName || 'น',
                  email: empForm.email,
                  phone: empForm.phone,
                  employmentTypeId: empForm.employmentTypeId,
                  departmentId: empForm.departmentId,
                  positionId: empForm.positionId,
                  startDate: empForm.startDate,
                  contractEndDate: empForm.contractEndDate || null,
                  employmentStatus: empForm.employmentStatus,
                  photoUrl: empForm.photoUrl,
                }}
                size="lg"
              />
              <div className="flex-1 space-y-1">
                <div className="text-xs font-medium text-slate-800">รูปถ่ายประจำตัวเจ้าหน้าที่</div>
                <div className="flex items-center gap-2">
                  <label className="px-2.5 py-1 text-xs font-medium text-teal-700 bg-white border border-slate-300 rounded cursor-pointer hover:bg-slate-50 inline-flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    <span>เลือกรูปภาพ</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleModalPhotoChange}
                      className="hidden"
                    />
                  </label>
                  {empForm.photoUrl && (
                    <button
                      type="button"
                      onClick={() => setEmpForm((prev) => ({ ...prev, photoUrl: '' }))}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      ลบรูป
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs text-slate-600 mb-1">รหัสบุคลากร</label>
                <input
                  type="text"
                  disabled={Boolean(editingEmp)}
                  value={empForm.employeeCode}
                  onChange={(e) => setEmpForm({ ...empForm, employeeCode: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">คำนำหน้า</label>
                <input
                  type="text"
                  value={empForm.prefix}
                  onChange={(e) => setEmpForm({ ...empForm, prefix: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">ชื่อ</label>
                <input
                  type="text"
                  value={empForm.firstName}
                  onChange={(e) => setEmpForm({ ...empForm, firstName: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">นามสกุล</label>
                <input
                  type="text"
                  value={empForm.lastName}
                  onChange={(e) => setEmpForm({ ...empForm, lastName: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">ประเภทการจ้างงาน</label>
                <select
                  value={empForm.employmentTypeId}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, employmentTypeId: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {data.employmentTypes.map((et) => (
                    <option key={et.id} value={et.id}>
                      {et.code} · {et.nameTh}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">กลุ่มงานย่อย</label>
                <select
                  value={empForm.departmentId}
                  onChange={(e) => setEmpForm({ ...empForm, departmentId: Number(e.target.value) })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {data.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nameTh}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs text-slate-600">ตำแหน่ง</label>
                  <span className="text-[11px] text-slate-400">
                    เลือกจากรายการหรือพิมพ์แก้ไขชื่อตำแหน่งได้
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={
                      data.positions.some(
                        (p) => p.titleTh.trim() === empForm.positionTitle.trim(),
                      )
                        ? String(
                            data.positions.find(
                              (p) => p.titleTh.trim() === empForm.positionTitle.trim(),
                            )?.id,
                          )
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value === '__custom__') return;
                      const selected = data.positions.find((p) => p.id === Number(e.target.value));
                      if (selected) {
                        setEmpForm((prev) => ({
                          ...prev,
                          positionId: selected.id,
                          positionTitle: selected.titleTh,
                        }));
                      }
                    }}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-sm"
                  >
                    {data.positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.titleTh}
                      </option>
                    ))}
                    {!data.positions.some(
                      (p) => p.titleTh.trim() === empForm.positionTitle.trim(),
                    ) && <option value="__custom__">+ กำหนดตำแหน่งใหม่</option>}
                  </select>
                  <input
                    type="text"
                    value={empForm.positionTitle}
                    onChange={(e) => setEmpForm({ ...empForm, positionTitle: e.target.value })}
                    placeholder="พิมพ์แก้ไขหรือระบุตำแหน่งใหม่..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">วันที่เริ่มจ้าง</label>
                <input
                  type="date"
                  value={empForm.startDate}
                  onChange={(e) => setEmpForm({ ...empForm, startDate: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">เบอร์ติดต่อ</label>
                <input
                  type="text"
                  value={empForm.phone}
                  onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <div>
                {editingEmp && isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDeletingEmp(editingEmp)}
                    className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 border border-red-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบเจ้าหน้าที่</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={saveEmployee}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] rounded-lg cursor-pointer"
                >
                  บันทึกข้อมูล
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Adjust Leave Balance */}
      {adjustEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                ปรับยอดวันลา: {adjustEmp.prefix}
                {adjustEmp.firstName} {adjustEmp.lastName}
              </h2>
              <button
                type="button"
                onClick={() => setAdjustEmp(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-600 mb-1">ประเภทการลา (ปีงบประมาณ 2570)</label>
                <select
                  value={adjustLeaveTypeId}
                  onChange={(e) => setAdjustLeaveTypeId(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {data.leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lt.nameTh}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">วันลาสะสมยกมา</label>
                  <input
                    type="number"
                    step="0.5"
                    value={adjustCarried}
                    onChange={(e) => setAdjustCarried(Number(e.target.value))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">ปรับเพิ่ม/ลด (+/- วัน)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={adjustDelta}
                    onChange={(e) => setAdjustDelta(Number(e.target.value))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  เหตุผลการปรับยอด (บันทึกในประวัติตรวจสอบ)
                </label>
                <textarea
                  rows={2}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="ระบุคำสั่ง/บันทึกข้อความอ้างอิง..."
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setAdjustEmp(null)}
                className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={saveAdjustment}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-lg cursor-pointer"
              >
                บันทึกการปรับยอด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Department Create / Edit */}
      {deptModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingDept ? 'แก้ไขกลุ่มงานย่อย' : 'เพิ่มกลุ่มงานย่อยใหม่'}
              </h2>
              <button
                type="button"
                onClick={() => setDeptModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              {!editingDept && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">รหัสกลุ่มงาน</label>
                  <input
                    type="text"
                    value={deptForm.code}
                    onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-600 mb-1">ชื่อกลุ่มงานย่อย</label>
                <input
                  type="text"
                  value={deptForm.nameTh}
                  onChange={(e) => setDeptForm({ ...deptForm, nameTh: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">หน้าที่ความรับผิดชอบ</label>
                <textarea
                  rows={2}
                  value={deptForm.description}
                  onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  จำนวนเจ้าหน้าที่ขั้นต่ำที่ต้องปฏิบัติงาน (คน/วัน)
                </label>
                <input
                  type="number"
                  min={1}
                  value={deptForm.minStaffRequired}
                  onChange={(e) =>
                    setDeptForm({ ...deptForm, minStaffRequired: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <div>
                {editingDept && isAdmin && (
                  <button
                    type="button"
                    onClick={() => openDeleteDept(editingDept)}
                    className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 border border-red-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบกลุ่มงาน</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDeptModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={saveDept}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] rounded-lg cursor-pointer"
                >
                  บันทึกกลุ่มงาน
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Position Create / Edit */}
      {posModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingPos ? 'แก้ไขชื่อตำแหน่งงาน' : 'เพิ่มตำแหน่งงานใหม่'}
              </h2>
              <button
                type="button"
                onClick={() => setPosModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-600 mb-1">ชื่อตำแหน่ง</label>
                <input
                  type="text"
                  value={posForm.titleTh}
                  onChange={(e) => setPosForm({ ...posForm, titleTh: e.target.value })}
                  placeholder="เช่น นายช่างเทคนิค, วิศวกรชีวการแพทย์..."
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">ระดับ / สายงาน</label>
                <input
                  type="text"
                  value={posForm.levelName}
                  onChange={(e) => setPosForm({ ...posForm, levelName: e.target.value })}
                  placeholder="เช่น ปฏิบัติงาน, ชำนาญงาน, ปฏิบัติการ, หัวหน้างาน"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <div>
                {editingPos && isAdmin && (
                  <button
                    type="button"
                    onClick={() => openDeletePos(editingPos)}
                    className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 border border-red-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบตำแหน่ง</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPosModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={savePosition}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0D9488] rounded-lg cursor-pointer"
                >
                  บันทึกตำแหน่งงาน
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete Employee */}
      {deletingEmp && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-red-700">ยืนยันการลบเจ้าหน้าที่</h2>
              <button
                type="button"
                onClick={() => !deletingBusy && setDeletingEmp(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-slate-700">
              <p>
                คุณต้องการลบเจ้าหน้าที่{' '}
                <span className="font-semibold text-slate-900">
                  {deletingEmp.prefix}
                  {deletingEmp.firstName} {deletingEmp.lastName}
                </span>{' '}
                (รหัส <span className="font-mono-num">{deletingEmp.employeeCode}</span>) ออกจากระบบใช่หรือไม่?
              </p>
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                <p className="font-medium">ข้อมูลที่จะถูกลบถาวร:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>ข้อมูลทะเบียนประวัติและช่องทางติดต่อของเจ้าหน้าที่</li>
                  <li>
                    สิทธิวันลาและรายการใบลาที่เกี่ยวข้อง (
                    {data.leaveRequests.filter((r) => r.employeeId === deletingEmp.id).length} รายการ)
                  </li>
                  <li>หากมีบัญชีผู้ใช้งานผูกอยู่ ระบบจะยกเลิกการผูกให้โดยอัตโนมัติ</li>
                </ul>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingEmp(null)}
                className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={confirmDeleteEmployee}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {deletingBusy ? 'กำลังลบ...' : 'ยืนยันลบเจ้าหน้าที่'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete Department */}
      {deletingDept && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-red-700">ยืนยันการลบกลุ่มงานย่อย</h2>
              <button
                type="button"
                onClick={() => !deletingDeptBusy && setDeletingDept(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(() => {
              const assignedCount = data.employees.filter(
                (e) => e.departmentId === deletingDept.id,
              ).length;
              const otherDepts = data.departments.filter((d) => d.id !== deletingDept.id);
              const blockedLast = assignedCount > 0 && otherDepts.length === 0;
              return (
                <>
                  <div className="space-y-3 text-sm text-slate-700">
                    <p>
                      คุณต้องการลบกลุ่มงานย่อย{' '}
                      <span className="font-semibold text-slate-900">{deletingDept.nameTh}</span>{' '}
                      ({deletingDept.code}) ใช่หรือไม่?
                    </p>
                    {assignedCount > 0 && otherDepts.length > 0 && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2 text-xs text-amber-900">
                        <p className="font-medium">
                          มีบุคลากรสังกัดกลุ่มงานนี้อยู่ {assignedCount} คน — กรุณาเลือกกลุ่มงานปลายทางที่จะย้ายไปก่อนลบ:
                        </p>
                        <select
                          value={reassignDeptId}
                          onChange={(e) => setReassignDeptId(Number(e.target.value))}
                          className="w-full px-3 py-1.5 border border-amber-300 rounded-lg bg-white text-slate-900 text-xs"
                        >
                          {otherDepts.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.nameTh} ({d.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {blockedLast && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                        ไม่สามารถลบกลุ่มงานสุดท้ายได้ เนื่องจากยังมีบุคลากรสังกัดอยู่ {assignedCount} คน และไม่มีกลุ่มงานอื่นให้ย้ายไป
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      disabled={deletingDeptBusy}
                      onClick={() => setDeletingDept(null)}
                      className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={deletingDeptBusy || blockedLast}
                      onClick={confirmDeleteDept}
                      className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {deletingDeptBusy ? 'กำลังลบ...' : 'ยืนยันลบกลุ่มงาน'}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete Position */}
      {deletingPos && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-red-700">ยืนยันการลบตำแหน่งงาน</h2>
              <button
                type="button"
                onClick={() => !deletingPosBusy && setDeletingPos(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(() => {
              const assignedCount = data.employees.filter(
                (e) => e.positionId === deletingPos.id,
              ).length;
              const otherPositions = data.positions.filter((p) => p.id !== deletingPos.id);
              const blockedLast = assignedCount > 0 && otherPositions.length === 0;
              return (
                <>
                  <div className="space-y-3 text-sm text-slate-700">
                    <p>
                      คุณต้องการลบตำแหน่งงาน{' '}
                      <span className="font-semibold text-slate-900">{deletingPos.titleTh}</span>{' '}
                      ใช่หรือไม่?
                    </p>
                    {assignedCount > 0 && otherPositions.length > 0 && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2 text-xs text-amber-900">
                        <p className="font-medium">
                          มีบุคลากรใช้งานตำแหน่งนี้อยู่ {assignedCount} คน — กรุณาเลือกตำแหน่งปลายทางที่จะย้ายไปก่อนลบ:
                        </p>
                        <select
                          value={reassignPosId}
                          onChange={(e) => setReassignPosId(Number(e.target.value))}
                          className="w-full px-3 py-1.5 border border-amber-300 rounded-lg bg-white text-slate-900 text-xs"
                        >
                          {otherPositions.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.titleTh} ({p.levelName || '-'})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {blockedLast && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                        ไม่สามารถลบตำแหน่งสุดท้ายได้ เนื่องจากยังมีบุคลากรใช้งานอยู่ {assignedCount} คน
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      disabled={deletingPosBusy}
                      onClick={() => setDeletingPos(null)}
                      className="px-4 py-2 text-xs text-slate-700 border border-slate-300 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={deletingPosBusy || blockedLast}
                      onClick={confirmDeletePos}
                      className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {deletingPosBusy ? 'กำลังลบ...' : 'ยืนยันลบตำแหน่ง'}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
