import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  calculateLeaveDays,
  getThaiFiscalYear,
  type DayPeriod,
  type LeaveStatus,
  type UserRole,
} from '../shared/leaveCalculations.ts';
import type {
  AppUser,
  AuditLogItem,
  BootstrapData,
  Department,
  Employee,
  EmploymentType,
  LeaveApproval,
  LeaveAttachmentMeta,
  LeaveBalance,
  LeavePolicy,
  LeaveRequest,
  LeaveType,
  ManpowerCheckResult,
  NotificationItem,
  Position,
  UserPermissions,
  WorkCalendarHoliday,
} from '../types/leave.ts';
import {
  SEED_DEPARTMENTS,
  SEED_EMPLOYMENT_TYPES,
  SEED_HOLIDAYS,
  SEED_LEAVE_TYPES,
  SEED_POLICY_TEMPLATES,
  SEED_POSITIONS,
  SEED_SAMPLE_REQUESTS,
  SEED_STAFF_ROSTER,
} from './firebaseSeedData.ts';

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, UserPermissions> = {
  staff: {
    canSubmitLeave: true,
    canApproveHead: false,
    canApproveFinal: false,
    canManageStaff: false,
    canManagePolicies: false,
    canManagePermissions: false,
    canViewAllReports: false,
  },
  head: {
    canSubmitLeave: true,
    canApproveHead: true,
    canApproveFinal: false,
    canManageStaff: false,
    canManagePolicies: false,
    canManagePermissions: false,
    canViewAllReports: true,
  },
  approver: {
    canSubmitLeave: true,
    canApproveHead: false,
    canApproveFinal: true,
    canManageStaff: false,
    canManagePolicies: false,
    canManagePermissions: false,
    canViewAllReports: true,
  },
  admin: {
    canSubmitLeave: true,
    canApproveHead: true,
    canApproveFinal: true,
    canManageStaff: true,
    canManagePolicies: true,
    canManagePermissions: true,
    canViewAllReports: true,
  },
};

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function nextNumericId(): number {
  return Math.floor(Date.now() % 1000000000) + Math.floor(Math.random() * 1000);
}

function isBootstrappedAdminUser(email: string | null | undefined, emailVerified: boolean): boolean {
  return email === 'pong088078@gmail.com' && emailVerified === true;
}

async function listDocs<T>(colName: string, ...constraints: QueryConstraint[]): Promise<T[]> {
  try {
    const q = query(collection(db, colName), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

async function runStep<T>(stepLabel: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`[${stepLabel}] ${msg}`);
  }
}

async function commitInBatches(ops: Array<(batch: ReturnType<typeof writeBatch>) => void>) {
  const CHUNK_SIZE = 380;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of slice) apply(batch);
    await batch.commit();
  }
}

export async function ensureCurrentUserAccount(registrationMeta?: {
  username?: string;
  displayName?: string;
  employeeId?: number | null;
}): Promise<AppUser> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนดำเนินการ');
  }

  const isBootstrapAdmin = isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified);
  if (isBootstrapAdmin) {
    const adminRef = doc(db, 'admins', fbUser.uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: fbUser.uid,
          email: fbUser.email || '',
          grantedBy: 'bootstrap',
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${fbUser.uid}`);
    }
  }

  const userRef = doc(db, 'userAccounts', fbUser.uid);
  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      const raw = existingSnap.data();
      return {
        id: 1,
        uid: String(raw.uid),
        username: String(raw.username),
        email: String(raw.email),
        displayName: String(raw.displayName),
        role: raw.role as UserRole,
        employeeId: typeof raw.employeeId === 'number' ? raw.employeeId : null,
        departmentId: typeof raw.departmentId === 'number' ? raw.departmentId : null,
        status: (raw.status as AppUser['status']) || 'active',
        canSubmitLeave: Boolean(raw.canSubmitLeave),
        canApproveHead: Boolean(raw.canApproveHead),
        canApproveFinal: Boolean(raw.canApproveFinal),
        canManageStaff: Boolean(raw.canManageStaff),
        canManagePolicies: Boolean(raw.canManagePolicies),
        canManagePermissions: Boolean(raw.canManagePermissions),
        canViewAllReports: Boolean(raw.canViewAllReports),
        createdAt: tsToIso(raw.createdAt),
        updatedAt: tsToIso(raw.updatedAt),
      };
    }

    const email = fbUser.email || `${fbUser.uid.slice(0, 10)}@surinhosp.local`;
    const username =
      (registrationMeta?.username || email.split('@')[0] || fbUser.uid.slice(0, 10))
        .trim()
        .toLowerCase()
        .slice(0, 64);
    const displayName =
      (registrationMeta?.displayName || fbUser.displayName || username).trim().slice(0, 160);
    const role: UserRole = isBootstrapAdmin ? 'admin' : 'staff';
    const perms = ROLE_DEFAULT_PERMISSIONS[role];

    const newPayload = {
      uid: fbUser.uid,
      username,
      email,
      displayName,
      role,
      employeeId: null as number | null,
      departmentId: null as number | null,
      status: 'active' as const,
      ...perms,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newPayload);
    return {
      id: 1,
      ...newPayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userAccounts/${fbUser.uid}`);
  }
}

export async function seedFirestoreInitialData(): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('กรุณาเข้าสู่ระบบก่อนดำเนินการ');

  const metaRef = doc(db, 'appMeta', 'seed_v1');
  try {
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists()) return false;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'appMeta/seed_v1');
  }

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const et of SEED_EMPLOYMENT_TYPES) {
    ops.push((b) => b.set(doc(db, 'employmentTypes', String(et.id)), et));
  }
  const empTypeMap = new Map(SEED_EMPLOYMENT_TYPES.map((e) => [e.code, e.id]));

  for (const dept of SEED_DEPARTMENTS) {
    ops.push((b) => b.set(doc(db, 'departments', String(dept.id)), dept));
  }
  const deptMap = new Map(SEED_DEPARTMENTS.map((d) => [d.code, d.id]));

  for (const pos of SEED_POSITIONS) {
    ops.push((b) => b.set(doc(db, 'positions', String(pos.id)), pos));
  }
  const posMap = new Map(SEED_POSITIONS.map((p) => [p.titleTh, p.id]));

  for (const lt of SEED_LEAVE_TYPES) {
    ops.push((b) => b.set(doc(db, 'leaveTypes', String(lt.id)), lt));
  }
  const ltMap = new Map(SEED_LEAVE_TYPES.map((l) => [l.code, l.id]));

  const policies: LeavePolicy[] = SEED_POLICY_TEMPLATES.map((p, idx) => ({
    id: idx + 1,
    employmentTypeId: empTypeMap.get(p.emp)!,
    leaveTypeId: ltMap.get(p.lt)!,
    annualQuota: p.annual,
    paidLeaveQuota: p.paid,
    carryForwardLimit: p.carry,
    minServiceMonths: p.minM,
    paidStatus: p.paidStatus,
    requireDocument: p.doc,
    documentRuleNote: p.docNote,
    effectiveFrom: '2025-10-01',
    effectiveTo: null,
    policyReference: p.ref,
    isActive: true,
    updatedBy: 'ระบบตั้งต้น รพ.สุรินทร์',
  }));
  for (const pol of policies) {
    ops.push((b) => b.set(doc(db, 'leavePolicies', String(pol.id)), pol));
  }

  const seededEmployees: Array<Employee> = SEED_STAFF_ROSTER.map((s, idx) => ({
    id: idx + 1,
    employeeCode: s.code,
    prefix: s.prefix,
    firstName: s.fn,
    lastName: s.ln,
    email: s.email,
    phone: s.phone,
    employmentTypeId: empTypeMap.get(s.et)!,
    departmentId: deptMap.get(s.dept)!,
    positionId: posMap.get(s.pos)!,
    startDate: s.start,
    contractEndDate: s.end,
    employmentStatus: 'active',
    photoUrl: '',
  }));
  const empCodeMap = new Map(seededEmployees.map((e) => [e.employeeCode, e]));

  for (const emp of seededEmployees) {
    const { email, phone, ...directoryFields } = emp;
    ops.push((b) => b.set(doc(db, 'employees', String(emp.id)), directoryFields));
    ops.push((b) =>
      b.set(doc(db, 'employeeContacts', String(emp.id)), {
        employeeId: emp.id,
        email,
        phone,
      }),
    );
  }

  for (const hol of SEED_HOLIDAYS) {
    ops.push((b) => b.set(doc(db, 'workCalendar', String(hol.id)), hol));
  }

  const balances: LeaveBalance[] = [];
  let balId = 1;
  for (const emp of seededEmployees) {
    const matching = policies.filter((p) => p.employmentTypeId === emp.employmentTypeId);
    for (const pol of matching) {
      const isVacation = pol.leaveTypeId === ltMap.get('VACATION');
      balances.push({
        id: balId++,
        employeeId: emp.id,
        leaveTypeId: pol.leaveTypeId,
        fiscalYear: 2570,
        entitledDays: pol.annualQuota,
        carriedDays: isVacation ? Math.min(pol.carryForwardLimit, 4) : 0,
        usedDays: 0,
        pendingDays: 0,
        adjustedDays: 0,
        adjustmentReason: '',
      });
    }
  }

  const findPolicy = (empCode: string, ltCode: string) => {
    const e = empCodeMap.get(empCode)!;
    const ltId = ltMap.get(ltCode)!;
    return policies.find((p) => p.employmentTypeId === e.employmentTypeId && p.leaveTypeId === ltId)?.id ?? null;
  };

  SEED_SAMPLE_REQUESTS.forEach((r, idx) => {
    const emp = empCodeMap.get(r.empCode)!;
    const ltId = ltMap.get(r.ltCode)!;
    const bal = balances.find((b) => b.employeeId === emp.id && b.leaveTypeId === ltId);
    if (bal) {
      if (r.status === 'approved') bal.usedDays += r.totalDays;
      else if (r.status === 'pending_head' || r.status === 'pending_approver') bal.pendingDays += r.totalDays;
    }

    const reqId = idx + 1;
    ops.push((b) =>
      b.set(doc(db, 'leaveRequests', String(reqId)), {
        id: reqId,
        requestNo: r.requestNo,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        ownerUid: fbUser.uid,
        leaveTypeId: ltId,
        policyId: findPolicy(r.empCode, r.ltCode),
        startDate: r.startDate,
        endDate: r.endDate,
        startPeriod: r.startPeriod,
        endPeriod: r.endPeriod,
        totalDays: r.totalDays,
        reason: r.reason,
        contactInfo: r.contactInfo,
        replacementEmployeeId: empCodeMap.get(r.repCode)!.id,
        attachmentPath: '',
        status: r.status,
        submittedAt: '2026-12-14T09:00:00.000Z',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  for (const bal of balances) {
    ops.push((b) => b.set(doc(db, 'leaveBalances', String(bal.id)), bal));
  }

  const sampleApprovals = [
    { id: 1, reqIdx: 0, step: 1, name: 'นายอัธยา วงศาประเทศ', pos: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์', action: 'approved', comment: 'ตรวจสอบกำลังคนงานปรับอากาศแล้ว คงเหลือปฏิบัติงานผ่านเกณฑ์' },
    { id: 2, reqIdx: 0, step: 2, name: 'ผู้อำนวยการโรงพยาบาลสุรินทร์', pos: 'ผู้มีอำนาจอนุมัติ', action: 'approved', comment: 'อนุมัติตามเสนอ' },
    { id: 3, reqIdx: 3, step: 1, name: 'นายอัธยา วงศาประเทศ', pos: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์', action: 'approved', comment: 'เห็นควรอนุมัติ เป็นการอบรมพัฒนาทักษะเครื่องมือแพทย์ มีผู้ปฏิบัติงานแทนเรียบร้อย' },
    { id: 4, reqIdx: 6, step: 1, name: 'นายอัธยา วงศาประเทศ', pos: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์', action: 'revision_requested', comment: 'กรุณาแนบไฟล์ใบรับรองแพทย์เพิ่มเติมเนื่องจากลาป่วยครบ 3 วันทำการ' },
  ];
  for (const ap of sampleApprovals) {
    const reqSeed = SEED_SAMPLE_REQUESTS[ap.reqIdx];
    const emp = empCodeMap.get(reqSeed.empCode)!;
    ops.push((b) =>
      b.set(doc(db, 'leaveApprovals', String(ap.id)), {
        id: ap.id,
        leaveRequestId: ap.reqIdx + 1,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        ownerUid: fbUser.uid,
        stepLevel: ap.step,
        approverUid: fbUser.uid,
        approverName: ap.name,
        approverPosition: ap.pos,
        action: ap.action,
        comment: ap.comment,
        manpowerRemaining: 5,
        manpowerMinRequired: 2,
        actedAt: serverTimestamp(),
      }),
    );
  }

  ops.push((b) =>
    b.set(doc(db, 'notifications', '1'), {
      id: 1,
      targetRole: 'head',
      targetEmployeeId: null,
      targetUid: null,
      title: 'แจ้งเตือนคำขอลาซ้อน (งานก๊าซทางการแพทย์)',
      message: 'นายภานุวัฒน์ วันสุข (รหัส 592) ยื่นลากิจ 16-18 ธ.ค. 2569 ซ้อนกับวันลาป่วยของนายพงษ์ทอง กริชกระโทก (รหัส 532)',
      isRead: false,
      relatedRequestId: 3,
      createdAt: serverTimestamp(),
    }),
  );
  ops.push((b) =>
    b.set(doc(db, 'notifications', '2'), {
      id: 2,
      targetRole: 'approver',
      targetEmployeeId: null,
      targetUid: null,
      title: 'คำขอลาผ่านการรับรองขั้นที่ 1 รอลงนามอนุมัติ',
      message: 'นายกฤตนัย ขันทอง (รหัส 533 · ลาศึกษา/ฝึกอบรม 3 วัน) ผ่านการพิจารณาจากหัวหน้ากลุ่มงานแล้ว',
      isRead: false,
      relatedRequestId: 4,
      createdAt: serverTimestamp(),
    }),
  );

  const defaultSettings: Record<string, string> = {
    head_name: 'นายอัธยา วงศาประเทศ',
    head_position: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
    approver_name: 'ผู้อำนวยการโรงพยาบาลสุรินทร์',
    approver_position: 'ผู้อำนวยการโรงพยาบาลสุรินทร์ (ผู้มีอำนาจอนุมัติ)',
    fiscal_year: '2570',
  };
  for (const [k, v] of Object.entries(defaultSettings)) {
    ops.push((b) =>
      b.set(doc(db, 'systemSettings', k), {
        settingKey: k,
        settingValue: v,
        updatedAt: serverTimestamp(),
      }),
    );
  }

  ops.push((b) =>
    b.set(doc(db, 'auditLogs', '1'), {
      id: 1,
      actorUid: fbUser.uid,
      actorEmail: fbUser.email || 'admin@surinhosp.local',
      action: 'INITIALIZE_FIREBASE_SYSTEM',
      entityType: 'system',
      entityId: '2570',
      details: 'นำเข้ารายชื่อบุคลากรจริง 40 ราย กลุ่มงานย่อย 7 งาน และระเบียบการลาปีงบประมาณ 2570 เข้าสู่ Firebase',
      createdAt: serverTimestamp(),
    }),
  );

  ops.push((b) =>
    b.set(metaRef, {
      seeded: true,
      version: '2570-v1',
      seededByUid: fbUser.uid,
      seededAt: serverTimestamp(),
    }),
  );

  try {
    await commitInBatches(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedFirestoreInitialData');
  }
  return true;
}

export async function getFirebaseBootstrapData(): Promise<BootstrapData> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('กรุณาเข้าสู่ระบบก่อนดำเนินการ');

  const currentUser = await ensureCurrentUserAccount();
  if (currentUser.status === 'suspended') {
    throw new Error('บัญชีผู้ใช้งานนี้ถูกระงับสิทธิ์ชั่วคราว กรุณาติดต่อผู้ดูแลระบบ');
  }

  const isBootstrapAdmin = isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified);
  const isAdmin = isBootstrapAdmin || currentUser.role === 'admin';
  const isReviewer = isAdmin || currentUser.role === 'head' || currentUser.role === 'approver' || currentUser.canApproveHead || currentUser.canApproveFinal;
  const isStaffMgr = isAdmin || currentUser.canManageStaff;
  const isPermMgr = isAdmin || currentUser.canManagePermissions;

  let needsSeed = false;
  try {
    const metaSnap = await getDoc(doc(db, 'appMeta', 'seed_v1'));
    if (!metaSnap.exists()) {
      if (isAdmin) {
        await seedFirestoreInitialData();
      } else {
        needsSeed = true;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'appMeta/seed_v1');
  }

  const [
    employmentTypes,
    departments,
    positions,
    rawEmployees,
    leaveTypes,
    leavePolicies,
    workCalendar,
    settingsDocs,
  ] = await Promise.all([
    listDocs<EmploymentType>('employmentTypes', where('id', '>=', 0), limit(50)),
    listDocs<Department>('departments', where('id', '>=', 0), limit(50)),
    listDocs<Position>('positions', where('id', '>=', 0), limit(100)),
    listDocs<Omit<Employee, 'email' | 'phone'>>('employees', where('id', '>=', 0), limit(300)),
    listDocs<LeaveType>('leaveTypes', where('id', '>=', 0), limit(50)),
    listDocs<LeavePolicy>('leavePolicies', where('id', '>=', 0), limit(200)),
    listDocs<WorkCalendarHoliday>('workCalendar', where('id', '>=', 0), limit(200)),
    listDocs<{ settingKey: string; settingValue: string }>('systemSettings', where('settingKey', '>=', ''), limit(50)),
  ]);

  let contacts: Array<{ employeeId: number; email: string; phone: string }> = [];
  if (isReviewer || isStaffMgr) {
    contacts = await listDocs('employeeContacts', limit(300));
  } else if (currentUser.employeeId) {
    contacts = await listDocs('employeeContacts', where('employeeId', '==', currentUser.employeeId), limit(5));
  }
  const contactMap = new Map(contacts.map((c) => [c.employeeId, c]));

  const employees: Employee[] = rawEmployees
    .map((e) => {
      const c = contactMap.get(e.id);
      return {
        ...e,
        email: c?.email ?? '',
        phone: c?.phone ?? '',
      };
    })
    .sort((a, b) => a.id - b.id);

  let leaveBalances: LeaveBalance[] = [];
  if (isReviewer || isStaffMgr) {
    leaveBalances = await listDocs<LeaveBalance>('leaveBalances', limit(500));
  } else if (currentUser.employeeId) {
    leaveBalances = await listDocs<LeaveBalance>(
      'leaveBalances',
      where('employeeId', '==', currentUser.employeeId),
      limit(50),
    );
  }

  let leaveRequests: LeaveRequest[] = [];
  if (isReviewer || isStaffMgr) {
    const rawReqs = await listDocs<Record<string, unknown>>('leaveRequests', limit(400));
    leaveRequests = rawReqs.map(normalizeLeaveRequest);
  } else {
    const queries: Array<Promise<Array<Record<string, unknown>>>> = [
      listDocs<Record<string, unknown>>('leaveRequests', where('ownerUid', '==', fbUser.uid), limit(100)),
    ];
    if (currentUser.employeeId) {
      queries.push(
        listDocs<Record<string, unknown>>('leaveRequests', where('employeeId', '==', currentUser.employeeId), limit(100)),
      );
    }
    if (currentUser.departmentId) {
      queries.push(
        listDocs<Record<string, unknown>>('leaveRequests', where('departmentId', '==', currentUser.departmentId), limit(100)),
      );
    }
    const reqChunks = await Promise.all(queries);
    const reqMap = new Map<number, LeaveRequest>();
    for (const chunk of reqChunks) {
      for (const raw of chunk) {
        const norm = normalizeLeaveRequest(raw);
        reqMap.set(norm.id, norm);
      }
    }
    leaveRequests = Array.from(reqMap.values());
  }
  leaveRequests.sort((a, b) => b.id - a.id);

  let leaveApprovals: LeaveApproval[] = [];
  if (isReviewer || isStaffMgr) {
    const rawAps = await listDocs<Record<string, unknown>>('leaveApprovals', limit(500));
    leaveApprovals = rawAps.map(normalizeApproval);
  } else {
    const apQueries: Array<Promise<Array<Record<string, unknown>>>> = [
      listDocs<Record<string, unknown>>('leaveApprovals', where('ownerUid', '==', fbUser.uid), limit(150)),
    ];
    if (currentUser.employeeId) {
      apQueries.push(
        listDocs<Record<string, unknown>>('leaveApprovals', where('employeeId', '==', currentUser.employeeId), limit(150)),
      );
    }
    const apChunks = await Promise.all(apQueries);
    const apMap = new Map<number, LeaveApproval>();
    for (const chunk of apChunks) {
      for (const raw of chunk) {
        const norm = normalizeApproval(raw);
        apMap.set(norm.id, norm);
      }
    }
    leaveApprovals = Array.from(apMap.values());
  }
  leaveApprovals.sort((a, b) => a.actedAt.localeCompare(b.actedAt));

  let leaveAttachments: LeaveAttachmentMeta[] = [];
  const rawAtts =
    isReviewer || isStaffMgr
      ? await listDocs<Record<string, unknown>>('leaveAttachments', limit(200))
      : await listDocs<Record<string, unknown>>('leaveAttachments', where('ownerUid', '==', fbUser.uid), limit(50));
  leaveAttachments = rawAtts.map((a) => ({
    id: Number(a.id),
    leaveRequestId: Number(a.leaveRequestId),
    ownerUid: String(a.ownerUid || ''),
    fileName: String(a.fileName),
    mimeType: String(a.mimeType),
    fileSize: Number(a.fileSize),
    uploadedAt: tsToIso(a.uploadedAt),
  }));

  let notifications: NotificationItem[] = [];
  if (isAdmin) {
    const rawNotifs = await listDocs<Record<string, unknown>>('notifications', limit(60));
    notifications = rawNotifs.map(normalizeNotification);
  } else {
    const notifQueries: Array<Promise<Array<Record<string, unknown>>>> = [
      listDocs<Record<string, unknown>>('notifications', where('targetRole', '==', currentUser.role), limit(30)),
      listDocs<Record<string, unknown>>('notifications', where('targetUid', '==', fbUser.uid), limit(30)),
    ];
    if (currentUser.employeeId) {
      notifQueries.push(
        listDocs<Record<string, unknown>>('notifications', where('targetEmployeeId', '==', currentUser.employeeId), limit(30)),
      );
    }
    const nChunks = await Promise.all(notifQueries);
    const nMap = new Map<number, NotificationItem>();
    for (const chunk of nChunks) {
      for (const raw of chunk) {
        const norm = normalizeNotification(raw);
        nMap.set(norm.id, norm);
      }
    }
    notifications = Array.from(nMap.values());
  }
  notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const rawLogs = isAdmin
    ? await listDocs<Record<string, unknown>>('auditLogs', limit(100))
    : await listDocs<Record<string, unknown>>('auditLogs', where('actorUid', '==', fbUser.uid), limit(40));
  const auditLogs: AuditLogItem[] = rawLogs
    .map((l) => ({
      id: Number(l.id),
      actorUserId: null,
      actorUid: String(l.actorUid || ''),
      actorEmail: String(l.actorEmail || ''),
      action: String(l.action || ''),
      entityType: String(l.entityType || ''),
      entityId: String(l.entityId || ''),
      details: String(l.details || ''),
      createdAt: tsToIso(l.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  let allUserAccounts: AppUser[] = [currentUser];
  if (isAdmin || isPermMgr) {
    const rawUsers = await listDocs<Record<string, unknown>>('userAccounts', limit(200));
    allUserAccounts = rawUsers.map((u, idx) => ({
      id: idx + 1,
      uid: String(u.uid),
      username: String(u.username || ''),
      email: String(u.email || ''),
      displayName: String(u.displayName || ''),
      role: (u.role as UserRole) || 'staff',
      employeeId: typeof u.employeeId === 'number' ? u.employeeId : null,
      departmentId: typeof u.departmentId === 'number' ? u.departmentId : null,
      status: (u.status as AppUser['status']) || 'active',
      canSubmitLeave: Boolean(u.canSubmitLeave),
      canApproveHead: Boolean(u.canApproveHead),
      canApproveFinal: Boolean(u.canApproveFinal),
      canManageStaff: Boolean(u.canManageStaff),
      canManagePolicies: Boolean(u.canManagePolicies),
      canManagePermissions: Boolean(u.canManagePermissions),
      canViewAllReports: Boolean(u.canViewAllReports),
      createdAt: tsToIso(u.createdAt),
      updatedAt: tsToIso(u.updatedAt),
    }));
  }

  const systemSettings: Record<string, string> = {};
  for (const s of settingsDocs) {
    systemSettings[s.settingKey] = s.settingValue;
  }

  return {
    currentUser,
    allUserAccounts,
    needsSeed,
    employmentTypes: [...employmentTypes].sort((a, b) => a.sortOrder - b.sortOrder),
    departments: [...departments].sort((a, b) => a.id - b.id),
    positions: [...positions].sort((a, b) => a.id - b.id),
    employees,
    leaveTypes: [...leaveTypes].sort((a, b) => a.sortOrder - b.sortOrder),
    leavePolicies: [...leavePolicies].sort((a, b) => a.id - b.id),
    leaveBalances,
    leaveRequests,
    leaveApprovals,
    leaveAttachments,
    workCalendar: [...workCalendar].sort((a, b) => a.holidayDate.localeCompare(b.holidayDate)),
    notifications,
    systemSettings,
    auditLogs,
  };
}

function normalizeLeaveRequest(raw: Record<string, unknown>): LeaveRequest {
  return {
    id: Number(raw.id),
    requestNo: String(raw.requestNo),
    employeeId: Number(raw.employeeId),
    departmentId: typeof raw.departmentId === 'number' ? raw.departmentId : undefined,
    ownerUid: String(raw.ownerUid || ''),
    leaveTypeId: Number(raw.leaveTypeId),
    policyId: typeof raw.policyId === 'number' ? raw.policyId : null,
    startDate: String(raw.startDate),
    endDate: String(raw.endDate),
    startPeriod: (raw.startPeriod as DayPeriod) || 'full',
    endPeriod: (raw.endPeriod as DayPeriod) || 'full',
    totalDays: Number(raw.totalDays),
    reason: String(raw.reason),
    contactInfo: String(raw.contactInfo || ''),
    replacementEmployeeId: typeof raw.replacementEmployeeId === 'number' ? raw.replacementEmployeeId : null,
    attachmentPath: String(raw.attachmentPath || ''),
    status: (raw.status as LeaveStatus) || 'pending_head',
    submittedAt: raw.submittedAt ? String(raw.submittedAt) : null,
    createdAt: tsToIso(raw.createdAt),
    updatedAt: tsToIso(raw.updatedAt),
  };
}

function normalizeApproval(raw: Record<string, unknown>): LeaveApproval {
  return {
    id: Number(raw.id),
    leaveRequestId: Number(raw.leaveRequestId),
    employeeId: typeof raw.employeeId === 'number' ? raw.employeeId : undefined,
    departmentId: typeof raw.departmentId === 'number' ? raw.departmentId : undefined,
    ownerUid: String(raw.ownerUid || ''),
    stepLevel: Number(raw.stepLevel),
    approverUserId: null,
    approverUid: String(raw.approverUid || ''),
    approverName: String(raw.approverName),
    approverPosition: String(raw.approverPosition || ''),
    action: String(raw.action),
    comment: String(raw.comment || ''),
    manpowerRemaining: typeof raw.manpowerRemaining === 'number' ? raw.manpowerRemaining : undefined,
    manpowerMinRequired: typeof raw.manpowerMinRequired === 'number' ? raw.manpowerMinRequired : undefined,
    actedAt: tsToIso(raw.actedAt),
  };
}

function normalizeNotification(raw: Record<string, unknown>): NotificationItem {
  return {
    id: Number(raw.id),
    targetRole: String(raw.targetRole),
    targetEmployeeId: typeof raw.targetEmployeeId === 'number' ? raw.targetEmployeeId : null,
    targetUid: typeof raw.targetUid === 'string' ? raw.targetUid : null,
    title: String(raw.title),
    message: String(raw.message),
    isRead: Boolean(raw.isRead),
    relatedRequestId: typeof raw.relatedRequestId === 'number' ? raw.relatedRequestId : null,
    createdAt: tsToIso(raw.createdAt),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function computeFirebaseManpower(params: {
  employeeId: number;
  startDate: string;
  endDate: string;
  excludeRequestId?: number;
}): Promise<ManpowerCheckResult> {
  const empSnap = await getDoc(doc(db, 'employees', String(params.employeeId)));
  if (!empSnap.exists()) throw new Error('ไม่พบข้อมูลบุคลากร');
  const emp = empSnap.data() as Employee;

  const deptSnap = await getDoc(doc(db, 'departments', String(emp.departmentId)));
  const dept = deptSnap.exists() ? (deptSnap.data() as Department) : null;

  const deptEmployees = (
    await listDocs<Employee>('employees', where('id', '>=', 0), limit(300))
  ).filter((e) => e.departmentId === emp.departmentId && e.employmentStatus === 'active');

  const userSnap = auth.currentUser
    ? await getDoc(doc(db, 'userAccounts', auth.currentUser.uid))
    : null;
  const acc = userSnap?.exists() ? userSnap.data() : null;
  const isPriv =
    acc?.role === 'admin' ||
    acc?.role === 'head' ||
    acc?.role === 'approver' ||
    acc?.canApproveHead === true ||
    acc?.canApproveFinal === true ||
    acc?.canManageStaff === true ||
    (auth.currentUser?.email === 'pong088078@gmail.com' && auth.currentUser?.emailVerified);

  let deptReqsRaw: Array<Record<string, unknown>> = [];
  if (isPriv || acc?.departmentId === emp.departmentId) {
    deptReqsRaw = await listDocs<Record<string, unknown>>(
      'leaveRequests',
      where('departmentId', '==', emp.departmentId),
      limit(300),
    );
  } else if (auth.currentUser) {
    deptReqsRaw = await listDocs<Record<string, unknown>>(
      'leaveRequests',
      where('ownerUid', '==', auth.currentUser.uid),
      limit(100),
    );
  }
  const activeStatuses = ['pending_head', 'head_approved', 'pending_approver', 'approved'];
  const overlapping = deptReqsRaw.map(normalizeLeaveRequest).filter((r) => {
    if (params.excludeRequestId && r.id === params.excludeRequestId) return false;
    if (!activeStatuses.includes(r.status)) return false;
    return r.startDate <= params.endDate && r.endDate >= params.startDate;
  });

  const selfOverlap = overlapping.filter((r) => r.employeeId === params.employeeId);
  const colleagueIds = new Set(overlapping.filter((r) => r.employeeId !== params.employeeId).map((r) => r.employeeId));
  const overlappingColleagues = deptEmployees.filter((de) => colleagueIds.has(de.id));
  const totalDeptStaff = deptEmployees.length;
  const remainingStaff = Math.max(0, totalDeptStaff - 1 - overlappingColleagues.length);
  const minRequired = dept?.minStaffRequired ?? 1;

  return {
    departmentName: dept?.nameTh ?? '-',
    totalDeptStaff,
    overlappingCount: overlappingColleagues.length,
    remainingStaff,
    minRequired,
    isBelowMinimum: remainingStaff < minRequired,
    hasSelfOverlap: selfOverlap.length > 0,
    overlappingColleagues: overlappingColleagues.map((c) => ({
      id: c.id,
      fullName: `${c.prefix}${c.firstName} ${c.lastName}`,
      employeeCode: c.employeeCode,
    })),
  };
}

async function appendAuditLog(action: string, entityType: string, entityId: string, details: string) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const id = nextNumericId();
  try {
    await setDoc(doc(db, 'auditLogs', String(id)), {
      id,
      actorUid: fbUser.uid,
      actorEmail: fbUser.email || 'user@surinhosp.local',
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 64),
      entityId: String(entityId).slice(0, 128),
      details: details.slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function updateUserPermissions(params: {
  targetUid: string;
  role: UserRole;
  status: 'active' | 'pending' | 'suspended';
  employeeId: number | null;
  departmentId: number | null;
  displayName: string;
  permissions: UserPermissions;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('กรุณาเข้าสู่ระบบก่อนดำเนินการ');

  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'userAccounts', params.targetUid);
    batch.update(userRef, {
      displayName: params.displayName.trim().slice(0, 160),
      role: params.role,
      status: params.status,
      employeeId: params.employeeId,
      departmentId: params.departmentId,
      ...params.permissions,
      updatedAt: serverTimestamp(),
    });

    const adminRef = doc(db, 'admins', params.targetUid);
    const adminSnap = await getDoc(adminRef);
    if (params.role === 'admin' && params.status === 'active') {
      if (!adminSnap.exists()) {
        const targetSnap = await getDoc(userRef);
        const targetEmail = targetSnap.exists() ? String(targetSnap.data().email || '') : '';
        batch.set(adminRef, {
          uid: params.targetUid,
          email: targetEmail,
          grantedBy: fbUser.uid,
          createdAt: serverTimestamp(),
        });
      }
    } else if (adminSnap.exists() && params.targetUid !== fbUser.uid) {
      batch.delete(adminRef);
    }

    await batch.commit();
    await appendAuditLog(
      'UPDATE_USER_PERMISSIONS',
      'user_account',
      params.targetUid,
      `กำหนดสิทธิ์ผู้ใช้ ${params.displayName} เป็น ${params.role} (${params.status})`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userAccounts/${params.targetUid}`);
  }
}

export async function handleFirebaseApi(input: string, init: RequestInit = {}): Promise<Response> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    return jsonResponse({ error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ' }, 401);
  }

  const method = (init.method || 'GET').toUpperCase();
  const urlPath = input.split('?')[0];
  const body =
    typeof init.body === 'string' && init.body.trim().length > 0
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : {};

  try {
    if (method === 'GET' && urlPath === '/api/bootstrap') {
      const data = await getFirebaseBootstrapData();
      return jsonResponse(data);
    }

    if (method === 'POST' && urlPath === '/api/seed') {
      await seedFirestoreInitialData();
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/leaves/check-manpower') {
      const res = await computeFirebaseManpower({
        employeeId: Number(body.employeeId),
        startDate: String(body.startDate),
        endDate: String(body.endDate),
        excludeRequestId: body.excludeRequestId ? Number(body.excludeRequestId) : undefined,
      });
      return jsonResponse(res);
    }

    if (method === 'POST' && urlPath === '/api/leaves') {
      const empId = Number(body.employeeId);
      const ltId = Number(body.leaveTypeId);
      const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const caller = callerSnap.exists() ? callerSnap.data() : null;
      const callerPrivileged =
        isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) ||
        caller?.role === 'admin' ||
        caller?.role === 'head' ||
        caller?.role === 'approver' ||
        caller?.canManageStaff === true ||
        caller?.canApproveHead === true ||
        caller?.canApproveFinal === true;
      if (!callerPrivileged && caller?.employeeId !== empId) {
        return jsonResponse(
          { error: 'กรุณาให้ผู้ดูแลระบบเชื่อมโยงบัญชีกับรหัสเจ้าหน้าที่ของท่านก่อนยื่นใบลา' },
          403,
        );
      }

      const empSnap = await getDoc(doc(db, 'employees', String(empId)));
      const ltSnap = await getDoc(doc(db, 'leaveTypes', String(ltId)));
      if (!empSnap.exists() || !ltSnap.exists()) {
        return jsonResponse({ error: 'ไม่พบข้อมูลบุคลากรหรือประเภทการลา' }, 400);
      }
      const emp = empSnap.data() as Employee;
      const lt = ltSnap.data() as LeaveType;

      const startDate = String(body.startDate);
      const endDate = String(body.endDate);
      const startPeriod = (body.startPeriod as DayPeriod) || 'full';
      const endPeriod = (body.endPeriod as DayPeriod) || 'full';
      const status = body.status === 'draft' ? 'draft' : 'pending_head';

      const holidays = await listDocs<WorkCalendarHoliday>('workCalendar', where('id', '>=', 0), limit(200));
      const calc = calculateLeaveDays({
        startDate,
        endDate,
        startPeriod,
        endPeriod,
        countWeekends: lt.countWeekends,
        holidayDates: new Set(holidays.map((h) => h.holidayDate)),
      });
      if (calc.totalDays <= 0) {
        return jsonResponse({ error: 'ช่วงวันที่ที่เลือกไม่มีวันทำการที่นับเป็นวันลาได้ กรุณาตรวจสอบปฏิทินวันหยุด' }, 400);
      }

      const manpower = await computeFirebaseManpower({ employeeId: empId, startDate, endDate });
      if (manpower.hasSelfOverlap && status === 'pending_head') {
        return jsonResponse({ error: 'พบคำขอลาซ้ำซ้อนในช่วงวันที่เดียวกัน กรุณาตรวจสอบรายการใบลาเดิม' }, 400);
      }

      const policies = (
        await listDocs<LeavePolicy>('leavePolicies', where('id', '>=', 0), limit(200))
      ).filter((p) => p.employmentTypeId === emp.employmentTypeId && p.leaveTypeId === ltId && p.isActive);
      const activePolicy =
        policies.find((p) => p.effectiveFrom <= startDate && (!p.effectiveTo || p.effectiveTo >= startDate)) ??
        policies[0] ??
        null;

      const fiscalYear = getThaiFiscalYear(startDate);
      const balDocs = await runStep('leaveBalances/list', () =>
        getDocs(query(collection(db, 'leaveBalances'), where('employeeId', '==', empId), limit(50))),
      );
      const balDoc = balDocs.docs.find((d) => {
        const b = d.data() as LeaveBalance;
        return b.leaveTypeId === ltId && b.fiscalYear === fiscalYear;
      });
      const balance = balDoc ? (balDoc.data() as LeaveBalance) : null;

      if (status === 'pending_head' && lt.deductsBalance && (activePolicy?.annualQuota ?? 0) > 0 && balance) {
        const available =
          balance.entitledDays + balance.carriedDays + balance.adjustedDays - balance.usedDays - balance.pendingDays;
        if (calc.totalDays > available) {
          return jsonResponse(
            { error: `สิทธิวันลาคงเหลือไม่เพียงพอ (คงเหลือ ${available} วัน, ขอลา ${calc.totalDays} วัน)` },
            400,
          );
        }
      }

      const reqId = Math.trunc(nextNumericId());
      const requestNo = `SRH-LV-${fiscalYear}-${String(Date.now()).slice(-5)}`;
      const att = body.attachment as { fileName: string; mimeType: string; fileSize: number; fileData: string } | null | undefined;
      const submittedAt = status === 'pending_head' ? new Date().toISOString() : null;
      const cleanReason = String(body.reason || '').trim().slice(0, 1000);
      if (!cleanReason) {
        return jsonResponse({ error: 'กรุณาระบุเหตุผลการลา' }, 400);
      }
      const cleanDeptId = Math.trunc(Number(emp.departmentId));
      const cleanEmpId = Math.trunc(empId);
      const cleanLtId = Math.trunc(ltId);
      const cleanPolicyId = activePolicy?.id != null ? Math.trunc(Number(activePolicy.id)) : null;
      const cleanRepId = body.replacementEmployeeId ? Math.trunc(Number(body.replacementEmployeeId)) : null;
      const cleanTotalDays = Math.round(calc.totalDays * 100) / 100;

      try {
        await setDoc(doc(db, 'leaveRequests', String(reqId)), {
          id: reqId,
          requestNo,
          employeeId: cleanEmpId,
          departmentId: cleanDeptId,
          ownerUid: fbUser.uid,
          leaveTypeId: cleanLtId,
          policyId: cleanPolicyId,
          startDate,
          endDate,
          startPeriod,
          endPeriod,
          totalDays: cleanTotalDays,
          reason: cleanReason,
          contactInfo: String(body.contactInfo || '').slice(0, 200),
          replacementEmployeeId: cleanRepId,
          attachmentPath: att?.fileName ? String(att.fileName).slice(0, 200) : '',
          status,
          submittedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        const diag = `emp=${cleanEmpId}, callerEmp=${String(caller?.employeeId ?? 'null')}, dept=${cleanDeptId}, lt=${cleanLtId}, pol=${String(cleanPolicyId)}, days=${cleanTotalDays}, status=${status}, role=${String(caller?.role ?? 'none')}, acctStatus=${String(caller?.status ?? 'none')}`;
        throw new Error(`[leaveRequests/create] ${msg} (${diag})`);
      }

      if (att?.fileData) {
        const attId = nextNumericId();
        await runStep('leaveAttachments/create', () =>
          setDoc(doc(db, 'leaveAttachments', String(attId)), {
            id: attId,
            leaveRequestId: reqId,
            ownerUid: fbUser.uid,
            fileName: String(att.fileName).slice(0, 200),
            mimeType: String(att.mimeType).slice(0, 100),
            fileSize: Number(att.fileSize) || 0,
            fileData: String(att.fileData).slice(0, 700000),
            uploadedAt: serverTimestamp(),
          }),
        );
      }

      if (status === 'pending_head') {
        if (balDoc && balance) {
          await runStep('leaveBalances/update', () =>
            updateDoc(balDoc.ref, {
              pendingDays: Math.max(0, Math.round((Number(balance.pendingDays || 0) + calc.totalDays) * 100) / 100),
            }),
          );
        }
        const apId = nextNumericId();
        await runStep('leaveApprovals/create', () =>
          setDoc(doc(db, 'leaveApprovals', String(apId)), {
            id: apId,
            leaveRequestId: reqId,
            employeeId: empId,
            departmentId: emp.departmentId,
            ownerUid: fbUser.uid,
            stepLevel: 0,
            approverUid: fbUser.uid,
            approverName: `${emp.prefix}${emp.firstName} ${emp.lastName}`.trim().slice(0, 160),
            approverPosition: 'ผู้ยื่นใบลา',
            action: 'submitted',
            comment: 'ยื่นคำขอลาเข้าสู่ระบบ',
            manpowerRemaining: Math.trunc(manpower.remainingStaff),
            manpowerMinRequired: Math.trunc(manpower.minRequired),
            actedAt: serverTimestamp(),
          }),
        );

        const notifId = nextNumericId();
        await runStep('notifications/create', () =>
          setDoc(doc(db, 'notifications', String(notifId)), {
            id: notifId,
            targetRole: 'head',
            targetEmployeeId: null,
            targetUid: null,
            title: `คำขอลาใหม่: ${emp.prefix}${emp.firstName} ${emp.lastName}`.slice(0, 200),
            message: `${lt.nameTh} ${calc.totalDays} วัน (${manpower.departmentName})`.slice(0, 600),
            isRead: false,
            relatedRequestId: reqId,
            createdAt: serverTimestamp(),
          }),
        );
      }

      await appendAuditLog(
        status === 'draft' ? 'CREATE_LEAVE_DRAFT' : 'SUBMIT_LEAVE_REQUEST',
        'leave_request',
        requestNo,
        `${emp.prefix}${emp.firstName} ${emp.lastName} ${lt.nameTh} ${calc.totalDays} วัน`,
      );
      return jsonResponse({ leaveRequest: { id: reqId, requestNo } });
    }

    const actionMatch = urlPath.match(/^\/api\/leaves\/(\d+)\/action$/);
    if (method === 'POST' && actionMatch) {
      const reqId = Number(actionMatch[1]);
      const reqRef = doc(db, 'leaveRequests', String(reqId));
      const reqSnap = await getDoc(reqRef);
      if (!reqSnap.exists()) return jsonResponse({ error: 'ไม่พบคำขอลา' }, 404);
      const req = normalizeLeaveRequest(reqSnap.data());

      const empSnap = await getDoc(doc(db, 'employees', String(req.employeeId)));
      const emp = empSnap.exists() ? (empSnap.data() as Employee) : null;
      const ltSnap = await getDoc(doc(db, 'leaveTypes', String(req.leaveTypeId)));
      const lt = ltSnap.exists() ? (ltSnap.data() as LeaveType) : null;
      const settingsDocs = await listDocs<{ settingKey: string; settingValue: string }>(
        'systemSettings',
        where('settingKey', '>=', ''),
        limit(20),
      );
      const settings: Record<string, string> = {};
      for (const s of settingsDocs) settings[s.settingKey] = s.settingValue;

      const fiscalYear = getThaiFiscalYear(req.startDate);
      const balDocs = await runStep('leaveBalances/list', () =>
        getDocs(query(collection(db, 'leaveBalances'), where('employeeId', '==', req.employeeId), limit(50))),
      );
      const balDoc = balDocs.docs.find((d) => {
        const b = d.data() as LeaveBalance;
        return b.leaveTypeId === req.leaveTypeId && b.fiscalYear === fiscalYear;
      });
      const balance = balDoc ? (balDoc.data() as LeaveBalance) : null;

      const action = String(body.action);
      const comment = String(body.comment || '').slice(0, 600);
      const updatedFields = (body.updatedFields || {}) as Record<string, unknown>;
      const manpower = await computeFirebaseManpower({
        employeeId: req.employeeId,
        startDate: String(updatedFields.startDate ?? req.startDate),
        endDate: String(updatedFields.endDate ?? req.endDate),
        excludeRequestId: req.id,
      });

      const roundDays = (v: number) => Math.max(0, Math.round(v * 100) / 100);
      let nextStatus: LeaveStatus = req.status;
      let stepLevel = 1;
      let approverName = settings['head_name'] || 'หัวหน้ากลุ่มงาน';
      let approverPosition = settings['head_position'] || 'หัวหน้ากลุ่มงาน';
      let approvalAction = 'approved';

      if (action === 'head_approve') {
        nextStatus = 'pending_approver';
      } else if (action === 'head_reject') {
        nextStatus = 'rejected';
        approvalAction = 'rejected';
        if (balDoc && balance) {
          await runStep('leaveBalances/update', () =>
            updateDoc(balDoc.ref, { pendingDays: roundDays(Number(balance.pendingDays || 0) - req.totalDays) }),
          );
        }
      } else if (action === 'head_revision') {
        nextStatus = 'revision_requested';
        approvalAction = 'revision_requested';
        if (balDoc && balance) {
          await runStep('leaveBalances/update', () =>
            updateDoc(balDoc.ref, { pendingDays: roundDays(Number(balance.pendingDays || 0) - req.totalDays) }),
          );
        }
      } else if (action === 'final_approve') {
        nextStatus = 'approved';
        stepLevel = 2;
        approverName = settings['approver_name'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์';
        approverPosition = settings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
        if (balDoc && balance) {
          await runStep('leaveBalances/update', () =>
            updateDoc(balDoc.ref, {
              pendingDays: roundDays(Number(balance.pendingDays || 0) - req.totalDays),
              usedDays: roundDays(Number(balance.usedDays || 0) + req.totalDays),
            }),
          );
        }
      } else if (action === 'final_reject') {
        nextStatus = 'rejected';
        stepLevel = 2;
        approverName = settings['approver_name'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์';
        approverPosition = settings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
        approvalAction = 'rejected';
        if (balDoc && balance) {
          await runStep('leaveBalances/update', () =>
            updateDoc(balDoc.ref, { pendingDays: roundDays(Number(balance.pendingDays || 0) - req.totalDays) }),
          );
        }
      } else if (action === 'final_revision') {
        nextStatus = 'revision_requested';
        stepLevel = 2;
        approverName = settings['approver_name'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์';
        approverPosition = settings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
        approvalAction = 'revision_requested';
        if (balDoc && balance) {
          await runStep('leaveBalances/update', () =>
            updateDoc(balDoc.ref, { pendingDays: roundDays(Number(balance.pendingDays || 0) - req.totalDays) }),
          );
        }
      } else if (action === 'cancel') {
        const prev = req.status;
        nextStatus = 'cancelled';
        stepLevel = 0;
        approverName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : 'ผู้ยื่นใบลา';
        approverPosition = 'ผู้ยื่นใบลา / ผู้ดูแลระบบ';
        approvalAction = 'cancelled';
        if (balDoc && balance) {
          if (prev === 'approved') {
            await runStep('leaveBalances/update', () =>
              updateDoc(balDoc.ref, { usedDays: roundDays(Number(balance.usedDays || 0) - req.totalDays) }),
            );
          } else if (prev === 'pending_head' || prev === 'pending_approver' || prev === 'head_approved') {
            await runStep('leaveBalances/update', () =>
              updateDoc(balDoc.ref, { pendingDays: roundDays(Number(balance.pendingDays || 0) - req.totalDays) }),
            );
          }
        }
      } else if (action === 'submit_draft' || action === 'resubmit') {
        const startD = String(updatedFields.startDate ?? req.startDate);
        const endD = String(updatedFields.endDate ?? req.endDate);
        const startP = (updatedFields.startPeriod ?? req.startPeriod) as DayPeriod;
        const endP = (updatedFields.endPeriod ?? req.endPeriod) as DayPeriod;
        const holidays = await listDocs<WorkCalendarHoliday>('workCalendar', where('id', '>=', 0), limit(200));
        const calc = calculateLeaveDays({
          startDate: startD,
          endDate: endD,
          startPeriod: startP,
          endPeriod: endP,
          countWeekends: lt?.countWeekends ?? false,
          holidayDates: new Set(holidays.map((h) => h.holidayDate)),
        });
        const cleanReason = String(updatedFields.reason ?? req.reason).trim().slice(0, 1000) || req.reason;
        nextStatus = 'pending_head';
        stepLevel = 0;
        approverName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : 'ผู้ยื่นใบลา';
        approverPosition = 'ผู้ยื่นใบลา';
        approvalAction = 'submitted';
        await runStep('leaveRequests/update', () =>
          updateDoc(reqRef, {
            startDate: startD,
            endDate: endD,
            startPeriod: startP,
            endPeriod: endP,
            totalDays: calc.totalDays,
            reason: cleanReason,
            contactInfo: String(updatedFields.contactInfo ?? req.contactInfo).slice(0, 200),
            replacementEmployeeId:
              updatedFields.replacementEmployeeId !== undefined
                ? (updatedFields.replacementEmployeeId as number | null)
                : req.replacementEmployeeId,
            status: nextStatus,
            submittedAt: new Date().toISOString(),
            updatedAt: serverTimestamp(),
          }),
        );
        if (balDoc && balance) {
          await runStep('leaveBalances/update', () =>
            updateDoc(balDoc.ref, {
              pendingDays: roundDays(Number(balance.pendingDays || 0) + calc.totalDays),
            }),
          );
        }
      }

      if (action !== 'submit_draft' && action !== 'resubmit') {
        await runStep('leaveRequests/update', () =>
          updateDoc(reqRef, { status: nextStatus, updatedAt: serverTimestamp() }),
        );
      }

      const apId = nextNumericId();
      await runStep('leaveApprovals/create', () =>
        setDoc(doc(db, 'leaveApprovals', String(apId)), {
          id: apId,
          leaveRequestId: req.id,
          employeeId: req.employeeId,
          departmentId: req.departmentId ?? emp?.departmentId ?? 1,
          ownerUid: req.ownerUid || fbUser.uid,
          stepLevel,
          approverUid: fbUser.uid,
          approverName: approverName.trim().slice(0, 160),
          approverPosition: approverPosition.slice(0, 160),
          action: approvalAction,
          comment,
          manpowerRemaining: Math.trunc(manpower.remainingStaff),
          manpowerMinRequired: Math.trunc(manpower.minRequired),
          actedAt: serverTimestamp(),
        }),
      );

      const notifId = nextNumericId();
      await runStep('notifications/create', () =>
        setDoc(doc(db, 'notifications', String(notifId)), {
          id: notifId,
          targetRole: nextStatus === 'pending_approver' ? 'approver' : 'staff',
          targetEmployeeId: req.employeeId,
          targetUid: req.ownerUid || null,
          title: `อัปเดตสถานะใบลา ${req.requestNo}`.slice(0, 200),
          message: `${emp?.prefix ?? ''}${emp?.firstName ?? ''} ${emp?.lastName ?? ''} — สถานะ: ${nextStatus}`.slice(0, 600),
          isRead: false,
          relatedRequestId: req.id,
          createdAt: serverTimestamp(),
        }),
      );

      await appendAuditLog(`LEAVE_${action.toUpperCase()}`, 'leave_request', req.requestNo, `${approverName} ดำเนินการ ${action}`);
      return jsonResponse({ ok: true, status: nextStatus });
    }

    const leaveItemMatch = urlPath.match(/^\/api\/leaves\/(\d+)$/);
    if (method === 'PUT' && leaveItemMatch) {
      const reqId = Number(leaveItemMatch[1]);
      const reqRef = doc(db, 'leaveRequests', String(reqId));
      const reqSnap = await getDoc(reqRef);
      if (!reqSnap.exists()) return jsonResponse({ error: 'ไม่พบคำขอลา' }, 404);
      const req = normalizeLeaveRequest(reqSnap.data());

      const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const caller = callerSnap.exists() ? callerSnap.data() : null;
      const isAdminCaller =
        isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) || caller?.role === 'admin';
      const isOwnerEditable =
        (req.ownerUid === fbUser.uid || (caller?.employeeId != null && caller.employeeId === req.employeeId)) &&
        (req.status === 'draft' || req.status === 'revision_requested' || req.status === 'pending_head');

      if (!isAdminCaller && !isOwnerEditable) {
        return jsonResponse(
          { error: 'ไม่มีสิทธิ์แก้ไขใบลานี้ (เฉพาะผู้ดูแลระบบ หรือเจ้าของใบลาที่ยังไม่อนุมัติขั้นต้นเท่านั้น)' },
          403,
        );
      }

      const empSnap = await getDoc(doc(db, 'employees', String(req.employeeId)));
      if (!empSnap.exists()) return jsonResponse({ error: 'ไม่พบข้อมูลบุคลากร' }, 400);
      const emp = empSnap.data() as Employee;

      const nextLtId = body.leaveTypeId !== undefined ? Number(body.leaveTypeId) : req.leaveTypeId;
      const ltSnap = await getDoc(doc(db, 'leaveTypes', String(nextLtId)));
      if (!ltSnap.exists()) return jsonResponse({ error: 'ไม่พบประเภทการลา' }, 400);
      const lt = ltSnap.data() as LeaveType;

      const startDate = String(body.startDate ?? req.startDate);
      const endDate = String(body.endDate ?? req.endDate);
      const startPeriod = (body.startPeriod ?? req.startPeriod) as DayPeriod;
      const endPeriod = (body.endPeriod ?? req.endPeriod) as DayPeriod;
      const reason = String(body.reason ?? req.reason).trim().slice(0, 1000);
      const contactInfo = String(body.contactInfo ?? req.contactInfo).trim().slice(0, 200);
      const replacementEmployeeId =
        body.replacementEmployeeId !== undefined
          ? body.replacementEmployeeId
            ? Number(body.replacementEmployeeId)
            : null
          : req.replacementEmployeeId;

      if (!reason) {
        return jsonResponse({ error: 'กรุณาระบุเหตุผลการลา' }, 400);
      }
      if (endDate < startDate) {
        return jsonResponse({ error: 'วันที่สิ้นสุดการลาต้องไม่น้อยกว่าวันที่เริ่มลา' }, 400);
      }

      const holidays = await listDocs<WorkCalendarHoliday>('workCalendar', where('id', '>=', 0), limit(200));
      const calc = calculateLeaveDays({
        startDate,
        endDate,
        startPeriod,
        endPeriod,
        countWeekends: lt.countWeekends,
        holidayDates: new Set(holidays.map((h) => h.holidayDate)),
      });
      if (calc.totalDays <= 0) {
        return jsonResponse(
          { error: 'ช่วงวันที่ที่เลือกไม่มีวันทำการที่นับเป็นวันลาได้ กรุณาตรวจสอบปฏิทินวันหยุด' },
          400,
        );
      }

      let nextStatus: LeaveStatus = req.status;
      if (body.status && isAdminCaller) {
        nextStatus = body.status as LeaveStatus;
      } else if (!isAdminCaller && req.status === 'revision_requested') {
        nextStatus = 'pending_head';
      }

      const isActiveStatus = (st: LeaveStatus) =>
        st === 'pending_head' || st === 'head_approved' || st === 'pending_approver' || st === 'approved';
      if (isActiveStatus(nextStatus)) {
        const manpower = await computeFirebaseManpower({
          employeeId: req.employeeId,
          startDate,
          endDate,
          excludeRequestId: reqId,
        });
        if (manpower.hasSelfOverlap) {
          return jsonResponse(
            { error: 'พบคำขอลาซ้ำซ้อนในช่วงวันที่เดียวกัน กรุณาตรวจสอบรายการใบลาเดิม' },
            400,
          );
        }
      }

      const policies = (
        await listDocs<LeavePolicy>('leavePolicies', where('id', '>=', 0), limit(200))
      ).filter((p) => p.employmentTypeId === emp.employmentTypeId && p.leaveTypeId === nextLtId && p.isActive);
      const activePolicy =
        policies.find((p) => p.effectiveFrom <= startDate && (!p.effectiveTo || p.effectiveTo >= startDate)) ??
        policies[0] ??
        null;

      const oldFy = getThaiFiscalYear(req.startDate);
      const newFy = getThaiFiscalYear(startDate);
      const balDocs = await runStep('leaveBalances/list', () =>
        getDocs(query(collection(db, 'leaveBalances'), where('employeeId', '==', req.employeeId), limit(50))),
      );
      const findBalDoc = (ltId: number, fy: number) =>
        balDocs.docs.find((d) => {
          const b = d.data() as LeaveBalance;
          return b.leaveTypeId === ltId && b.fiscalYear === fy;
        });

      const oldBalDoc = findBalDoc(req.leaveTypeId, oldFy);
      const newBalDoc = findBalDoc(nextLtId, newFy);

      const oldUsedDelta = req.status === 'approved' ? req.totalDays : 0;
      const oldPendingDelta =
        req.status === 'pending_head' || req.status === 'head_approved' || req.status === 'pending_approver'
          ? req.totalDays
          : 0;
      const newUsedDelta = nextStatus === 'approved' ? calc.totalDays : 0;
      const newPendingDelta =
        nextStatus === 'pending_head' || nextStatus === 'head_approved' || nextStatus === 'pending_approver'
          ? calc.totalDays
          : 0;

      const roundDays = (v: number) => Math.max(0, Math.round(v * 100) / 100);
      if (oldBalDoc && newBalDoc && oldBalDoc.id === newBalDoc.id) {
        const b = oldBalDoc.data() as LeaveBalance;
        const nextUsed = roundDays(b.usedDays - oldUsedDelta + newUsedDelta);
        const nextPending = roundDays(b.pendingDays - oldPendingDelta + newPendingDelta);
        if (nextUsed !== b.usedDays || nextPending !== b.pendingDays) {
          const balPatch: Record<string, number> = { pendingDays: nextPending };
          if (nextUsed !== b.usedDays) balPatch.usedDays = nextUsed;
          await runStep('leaveBalances/update', () => updateDoc(oldBalDoc.ref, balPatch));
        }
      } else {
        if (oldBalDoc && (oldUsedDelta > 0 || oldPendingDelta > 0)) {
          const ob = oldBalDoc.data() as LeaveBalance;
          const nextUsed = roundDays(ob.usedDays - oldUsedDelta);
          const nextPending = roundDays(ob.pendingDays - oldPendingDelta);
          const balPatch: Record<string, number> = { pendingDays: nextPending };
          if (nextUsed !== ob.usedDays) balPatch.usedDays = nextUsed;
          await runStep('leaveBalances/update', () => updateDoc(oldBalDoc.ref, balPatch));
        }
        if (newBalDoc && (newUsedDelta > 0 || newPendingDelta > 0)) {
          const nb = newBalDoc.data() as LeaveBalance;
          const nextUsed = roundDays(nb.usedDays + newUsedDelta);
          const nextPending = roundDays(nb.pendingDays + newPendingDelta);
          const balPatch: Record<string, number> = { pendingDays: nextPending };
          if (nextUsed !== nb.usedDays) balPatch.usedDays = nextUsed;
          await runStep('leaveBalances/update', () => updateDoc(newBalDoc.ref, balPatch));
        }
      }

      await runStep('leaveRequests/update', () =>
        updateDoc(reqRef, {
          leaveTypeId: nextLtId,
          policyId: activePolicy?.id ?? req.policyId,
          startDate,
          endDate,
          startPeriod,
          endPeriod,
          totalDays: calc.totalDays,
          reason,
          contactInfo,
          replacementEmployeeId,
          status: nextStatus,
          submittedAt:
            nextStatus === 'pending_head' && !req.submittedAt
              ? new Date().toISOString()
              : req.submittedAt,
          updatedAt: serverTimestamp(),
        }),
      );

      const apId = nextNumericId();
      const actorName = String(caller?.displayName || fbUser.displayName || fbUser.email || 'ผู้ใช้งาน');
      await runStep('leaveApprovals/create', () =>
        setDoc(doc(db, 'leaveApprovals', String(apId)), {
          id: apId,
          leaveRequestId: req.id,
          employeeId: req.employeeId,
          departmentId: req.departmentId ?? emp.departmentId,
          ownerUid: req.ownerUid || fbUser.uid,
          stepLevel: 0,
          approverUid: fbUser.uid,
          approverName: actorName.trim().slice(0, 160),
          approverPosition: isAdminCaller ? 'ผู้ดูแลระบบ' : 'ผู้ยื่นใบลา',
          action: 'edited',
          comment: `แก้ไขรายละเอียดใบลา (${lt.nameTh} ${startDate} ถึง ${endDate}, ${calc.totalDays} วัน)`.slice(0, 600),
          manpowerRemaining: 0,
          manpowerMinRequired: 0,
          actedAt: serverTimestamp(),
        }),
      );

      await appendAuditLog(
        'EDIT_LEAVE_REQUEST',
        'leave_request',
        req.requestNo,
        `${actorName} แก้ไขใบลาของ ${emp.prefix}${emp.firstName} ${emp.lastName} (${calc.totalDays} วัน)`,
      );
      return jsonResponse({ ok: true, totalDays: calc.totalDays, status: nextStatus });
    }

    if (method === 'DELETE' && leaveItemMatch) {
      const reqId = Number(leaveItemMatch[1]);
      const reqRef = doc(db, 'leaveRequests', String(reqId));
      const reqSnap = await getDoc(reqRef);
      if (!reqSnap.exists()) return jsonResponse({ error: 'ไม่พบคำขอลา' }, 404);
      const req = normalizeLeaveRequest(reqSnap.data());

      const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const caller = callerSnap.exists() ? callerSnap.data() : null;
      const isAdminCaller =
        isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) || caller?.role === 'admin';
      const isOwnerDraft =
        (req.ownerUid === fbUser.uid || (caller?.employeeId != null && caller.employeeId === req.employeeId)) &&
        req.status === 'draft';

      if (!isAdminCaller && !isOwnerDraft) {
        return jsonResponse(
          { error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถลบใบลาที่ส่งแล้วได้ (เจ้าของสามารถลบร่างใบลาได้)' },
          403,
        );
      }

      // Restore balance if approved or pending
      if (
        req.status === 'approved' ||
        req.status === 'pending_head' ||
        req.status === 'head_approved' ||
        req.status === 'pending_approver'
      ) {
        const fy = getThaiFiscalYear(req.startDate);
        const balDocs = await runStep('leaveBalances/list', () =>
          getDocs(query(collection(db, 'leaveBalances'), where('employeeId', '==', req.employeeId), limit(50))),
        );
        const balDoc = balDocs.docs.find((d) => {
          const b = d.data() as LeaveBalance;
          return b.leaveTypeId === req.leaveTypeId && b.fiscalYear === fy;
        });
        if (balDoc) {
          const b = balDoc.data() as LeaveBalance;
          if (req.status === 'approved') {
            await runStep('leaveBalances/update', () =>
              updateDoc(balDoc.ref, { usedDays: Math.max(0, b.usedDays - req.totalDays) }),
            );
          } else {
            await runStep('leaveBalances/update', () =>
              updateDoc(balDoc.ref, { pendingDays: Math.max(0, b.pendingDays - req.totalDays) }),
            );
          }
        }
      }

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (b) => b.delete(reqRef),
      ];

      if (isAdminCaller) {
        const apSnaps = await runStep('leaveApprovals/list', () =>
          getDocs(query(collection(db, 'leaveApprovals'), where('leaveRequestId', '==', reqId), limit(100))),
        );
        for (const d of apSnaps.docs) ops.push((b) => b.delete(d.ref));

        const attSnaps = await runStep('leaveAttachments/list', () =>
          getDocs(query(collection(db, 'leaveAttachments'), where('leaveRequestId', '==', reqId), limit(50))),
        );
        for (const d of attSnaps.docs) ops.push((b) => b.delete(d.ref));
      } else {
        const attSnaps = await runStep('leaveAttachments/list', () =>
          getDocs(query(collection(db, 'leaveAttachments'), where('ownerUid', '==', fbUser.uid), limit(50))),
        );
        for (const d of attSnaps.docs) {
          if (Number(d.data().leaveRequestId) === reqId) ops.push((b) => b.delete(d.ref));
        }
      }

      await runStep('leaveRequests/delete-commit', () => commitInBatches(ops));
      await appendAuditLog(
        'DELETE_LEAVE_REQUEST',
        'leave_request',
        req.requestNo,
        `ลบรายการใบลา ${req.requestNo} ออกจากระบบเรียบร้อยแล้ว`,
      );
      return jsonResponse({ ok: true });
    }

    const attMatch = urlPath.match(/^\/api\/attachments\/(\d+)$/);
    if (method === 'GET' && attMatch) {
      const attSnap = await getDoc(doc(db, 'leaveAttachments', attMatch[1]));
      if (!attSnap.exists()) return jsonResponse({ error: 'ไม่พบเอกสารแนบ' }, 404);
      return jsonResponse({ attachment: attSnap.data() });
    }

    const resolvePositionId = async (
      positionIdInput: unknown,
      positionTitleInput: unknown,
      levelNameInput?: unknown,
    ): Promise<number> => {
      const cleanTitle =
        typeof positionTitleInput === 'string' ? positionTitleInput.trim().slice(0, 160) : '';
      if (!cleanTitle) {
        const fallbackId = Number(positionIdInput);
        if (!Number.isFinite(fallbackId) || fallbackId <= 0) {
          throw new Error('กรุณาระบุตำแหน่งงาน');
        }
        return fallbackId;
      }

      const existingPositions = await listDocs<Position>(
        'positions',
        where('id', '>=', 0),
        limit(200),
      );
      const matched = existingPositions.find(
        (p) => p.titleTh.trim().toLowerCase() === cleanTitle.toLowerCase(),
      );
      if (matched) {
        return matched.id;
      }

      const posId = nextNumericId();
      const levelName =
        typeof levelNameInput === 'string' && levelNameInput.trim()
          ? levelNameInput.trim().slice(0, 80)
          : 'ปฏิบัติงาน';
      const createdPos: Position = {
        id: posId,
        titleTh: cleanTitle,
        levelName,
        isActive: true,
      };
      await setDoc(doc(db, 'positions', String(posId)), createdPos);
      await appendAuditLog('CREATE_POSITION', 'position', String(posId), `เพิ่มตำแหน่งงานใหม่: ${cleanTitle}`);
      return posId;
    };

    if (method === 'POST' && urlPath === '/api/employees') {
      const firstName = String(body.firstName || '').trim().slice(0, 120);
      const lastName = String(body.lastName || '').trim().slice(0, 120);
      if (!firstName || !lastName) {
        return jsonResponse({ error: 'กรุณาระบุชื่อและนามสกุลให้ครบถ้วน' }, 400);
      }
      const resolvedPositionId = await resolvePositionId(body.positionId, body.positionTitle);
      const id = nextNumericId();
      const created = {
        id,
        employeeCode: String(body.employeeCode || '').trim().slice(0, 32),
        prefix: String(body.prefix || '').trim().slice(0, 40),
        firstName,
        lastName,
        employmentTypeId: Number(body.employmentTypeId),
        departmentId: Number(body.departmentId),
        positionId: resolvedPositionId,
        startDate: String(body.startDate),
        contractEndDate: body.contractEndDate ? String(body.contractEndDate) : null,
        employmentStatus: String(body.employmentStatus || 'active'),
        photoUrl: typeof body.photoUrl === 'string' ? body.photoUrl.slice(0, 150000) : '',
      };
      await setDoc(doc(db, 'employees', String(id)), created);
      await setDoc(doc(db, 'employeeContacts', String(id)), {
        employeeId: id,
        email: String(body.email || '').slice(0, 160),
        phone: String(body.phone || '').slice(0, 40),
      });
      const policies = (
        await listDocs<LeavePolicy>('leavePolicies', where('id', '>=', 0), limit(200))
      ).filter((p) => p.employmentTypeId === created.employmentTypeId && p.isActive);
      const currentFiscalYear = getThaiFiscalYear(
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date()),
      );
      for (const p of policies) {
        const bId = nextNumericId();
        await setDoc(doc(db, 'leaveBalances', String(bId)), {
          id: bId,
          employeeId: id,
          leaveTypeId: p.leaveTypeId,
          fiscalYear: currentFiscalYear,
          entitledDays: p.annualQuota,
          carriedDays: 0,
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: 0,
          adjustmentReason: '',
        });
      }
      await appendAuditLog('CREATE_EMPLOYEE', 'employee', created.employeeCode, `เพิ่มบุคลากรใหม่: ${created.prefix}${created.firstName} ${created.lastName}`);
      return jsonResponse({ employee: created });
    }

    const empPhotoMatch = urlPath.match(/^\/api\/employees\/(\d+)\/photo$/);
    if (method === 'POST' && empPhotoMatch) {
      const empId = Number(empPhotoMatch[1]);
      await updateDoc(doc(db, 'employees', String(empId)), {
        photoUrl: typeof body.photoUrl === 'string' ? body.photoUrl.slice(0, 150000) : '',
      });
      await appendAuditLog('UPDATE_EMPLOYEE_PHOTO', 'employee', String(empId), `อัปเดตรูปถ่ายเจ้าหน้าที่ ID ${empId}`);
      return jsonResponse({ ok: true });
    }

    const empMatch = urlPath.match(/^\/api\/employees\/(\d+)$/);
    if (method === 'PUT' && empMatch) {
      const empId = Number(empMatch[1]);
      const empRef = doc(db, 'employees', String(empId));
      const snap = await getDoc(empRef);
      if (!snap.exists()) return jsonResponse({ error: 'ไม่พบข้อมูลบุคลากร' }, 404);
      const prev = snap.data() as Employee;
      const firstName = String(body.firstName ?? prev.firstName).trim().slice(0, 120);
      const lastName = String(body.lastName ?? prev.lastName).trim().slice(0, 120);
      if (!firstName || !lastName) {
        return jsonResponse({ error: 'กรุณาระบุชื่อและนามสกุลให้ครบถ้วน' }, 400);
      }
      const resolvedPositionId = await resolvePositionId(
        body.positionId ?? prev.positionId,
        body.positionTitle,
      );
      const updated = {
        id: empId,
        employeeCode: prev.employeeCode,
        prefix: String(body.prefix ?? prev.prefix).trim().slice(0, 40),
        firstName,
        lastName,
        employmentTypeId: Number(body.employmentTypeId),
        departmentId: Number(body.departmentId),
        positionId: resolvedPositionId,
        startDate: String(body.startDate),
        contractEndDate: body.contractEndDate ? String(body.contractEndDate) : null,
        employmentStatus: String(body.employmentStatus || 'active'),
        photoUrl: typeof body.photoUrl === 'string' ? body.photoUrl.slice(0, 150000) : (prev.photoUrl || ''),
      };
      await runStep('employees/update', () => setDoc(empRef, updated));
      await runStep('employeeContacts/update', () =>
        setDoc(doc(db, 'employeeContacts', String(empId)), {
          employeeId: empId,
          email: String(body.email || '').slice(0, 160),
          phone: String(body.phone || '').slice(0, 40),
        }),
      );
      if (prev.departmentId !== updated.departmentId) {
        try {
          const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
          const caller = callerSnap.exists() ? callerSnap.data() : null;
          if (
            isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) ||
            caller?.role === 'admin' ||
            caller?.canManagePermissions === true
          ) {
            const linkedAccs = await getDocs(
              query(collection(db, 'userAccounts'), where('employeeId', '==', empId), limit(20)),
            );
            for (const accDoc of linkedAccs.docs) {
              await updateDoc(accDoc.ref, {
                departmentId: updated.departmentId,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch {
          // Non-fatal if caller lacks permission to sync userAccounts
        }
      }
      await appendAuditLog('UPDATE_EMPLOYEE', 'employee', prev.employeeCode, `แก้ไขข้อมูลบุคลากร: ${updated.prefix}${updated.firstName} ${updated.lastName}`);
      return jsonResponse({ employee: updated });
    }

    if (method === 'DELETE' && empMatch) {
      const empId = Number(empMatch[1]);
      const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const caller = callerSnap.exists() ? callerSnap.data() : null;
      const isAdminCaller =
        isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) || caller?.role === 'admin';
      if (!isAdminCaller) {
        return jsonResponse(
          { error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบเจ้าหน้าที่ออกจากระบบได้' },
          403,
        );
      }

      const empRef = doc(db, 'employees', String(empId));
      const empSnap = await getDoc(empRef);
      if (!empSnap.exists()) return jsonResponse({ error: 'ไม่พบข้อมูลบุคลากร' }, 404);
      const emp = empSnap.data() as Employee;

      const [balSnaps, reqSnaps, apSnaps, notifSnaps, accSnaps] = await runStep('employees/delete-query', () =>
        Promise.all([
          getDocs(query(collection(db, 'leaveBalances'), where('employeeId', '==', empId), limit(200))),
          getDocs(query(collection(db, 'leaveRequests'), where('employeeId', '==', empId), limit(500))),
          getDocs(query(collection(db, 'leaveApprovals'), where('employeeId', '==', empId), limit(500))),
          getDocs(query(collection(db, 'notifications'), where('targetEmployeeId', '==', empId), limit(200))),
          getDocs(query(collection(db, 'userAccounts'), where('employeeId', '==', empId), limit(20))),
        ]),
      );

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (b) => b.delete(empRef),
        (b) => b.delete(doc(db, 'employeeContacts', String(empId))),
      ];

      for (const d of balSnaps.docs) ops.push((b) => b.delete(d.ref));
      for (const d of apSnaps.docs) ops.push((b) => b.delete(d.ref));
      for (const d of notifSnaps.docs) ops.push((b) => b.delete(d.ref));

      for (const reqDoc of reqSnaps.docs) {
        ops.push((b) => b.delete(reqDoc.ref));
        const reqId = Number(reqDoc.data().id ?? reqDoc.id);
        if (Number.isFinite(reqId) && reqId > 0) {
          const attSnaps = await runStep('leaveAttachments/list', () =>
            getDocs(query(collection(db, 'leaveAttachments'), where('leaveRequestId', '==', reqId), limit(50))),
          );
          for (const att of attSnaps.docs) ops.push((b) => b.delete(att.ref));
        }
      }

      for (const accDoc of accSnaps.docs) {
        ops.push((b) =>
          b.update(accDoc.ref, {
            employeeId: null,
            departmentId: null,
            updatedAt: serverTimestamp(),
          }),
        );
      }

      await runStep('employees/delete-commit', () => commitInBatches(ops));
      await appendAuditLog(
        'DELETE_EMPLOYEE',
        'employee',
        emp.employeeCode,
        `ลบเจ้าหน้าที่ ${emp.prefix}${emp.firstName} ${emp.lastName} (${emp.employeeCode}) ออกจากระบบ`,
      );
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/leave-balances/adjust') {
      const reason = String(body.reason || '').trim().slice(0, 300);
      if (!reason) return jsonResponse({ error: 'กรุณาระบุเหตุผลการปรับยอดสิทธิวันลา' }, 400);
      const empId = Number(body.employeeId);
      const ltId = Number(body.leaveTypeId);
      const fy = Number(body.fiscalYear);
      const balDocs = await getDocs(
        query(collection(db, 'leaveBalances'), where('employeeId', '==', empId), limit(50)),
      );
      const existingBalDoc = balDocs.docs.find((d) => {
        const b = d.data() as LeaveBalance;
        return b.leaveTypeId === ltId && b.fiscalYear === fy;
      });
      if (existingBalDoc) {
        await updateDoc(existingBalDoc.ref, {
          adjustedDays: Number(body.adjustedDays),
          carriedDays: Number(body.carriedDays),
          adjustmentReason: reason,
        });
      } else {
        const bId = nextNumericId();
        await setDoc(doc(db, 'leaveBalances', String(bId)), {
          id: bId,
          employeeId: empId,
          leaveTypeId: ltId,
          fiscalYear: fy,
          entitledDays: 0,
          carriedDays: Number(body.carriedDays),
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: Number(body.adjustedDays),
          adjustmentReason: reason,
        });
      }
      await appendAuditLog('ADJUST_LEAVE_BALANCE', 'leave_balance', `${empId}-${ltId}-${fy}`, `ปรับยอดวันลา เหตุผล: ${reason}`);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/departments') {
      const nameTh = String(body.nameTh || '').trim().slice(0, 160);
      if (!nameTh) return jsonResponse({ error: 'กรุณาระบุชื่อกลุ่มงานย่อย' }, 400);
      const id = nextNumericId();
      const created = {
        id,
        code: String(body.code || `DEPT-${id}`).trim().slice(0, 32),
        nameTh,
        description: String(body.description || '').slice(0, 500),
        minStaffRequired: Number(body.minStaffRequired) || 1,
        isActive: true,
      };
      await setDoc(doc(db, 'departments', String(id)), created);
      await appendAuditLog('CREATE_DEPARTMENT', 'department', created.code, `เพิ่มกลุ่มงานย่อย: ${created.nameTh}`);
      return jsonResponse({ department: created });
    }

    const deptMatch = urlPath.match(/^\/api\/departments\/(\d+)$/);
    if (method === 'PUT' && deptMatch) {
      const deptId = Number(deptMatch[1]);
      const deptRef = doc(db, 'departments', String(deptId));
      const snap = await getDoc(deptRef);
      if (!snap.exists()) return jsonResponse({ error: 'ไม่พบกลุ่มงาน' }, 404);
      const prev = snap.data() as Department;
      const nameTh = String(body.nameTh ?? prev.nameTh).trim().slice(0, 160);
      if (!nameTh) return jsonResponse({ error: 'กรุณาระบุชื่อกลุ่มงานย่อย' }, 400);
      const updated = {
        id: deptId,
        code: prev.code,
        nameTh,
        description: String(body.description || '').slice(0, 500),
        minStaffRequired: Number(body.minStaffRequired) || 1,
        isActive: body.isActive !== false,
      };
      await setDoc(deptRef, updated);
      await appendAuditLog('UPDATE_DEPARTMENT', 'department', prev.code, `แก้ไขกลุ่มงานย่อย: ${updated.nameTh}`);
      return jsonResponse({ department: updated });
    }

    if (method === 'DELETE' && deptMatch) {
      const deptId = Number(deptMatch[1]);
      const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const caller = callerSnap.exists() ? callerSnap.data() : null;
      const isAdminCaller =
        isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) || caller?.role === 'admin';
      if (!isAdminCaller) {
        return jsonResponse(
          { error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบกลุ่มงานย่อยได้' },
          403,
        );
      }

      const deptRef = doc(db, 'departments', String(deptId));
      const deptSnap = await getDoc(deptRef);
      if (!deptSnap.exists()) return jsonResponse({ error: 'ไม่พบกลุ่มงานย่อย' }, 404);
      const dept = deptSnap.data() as Department;

      const [allEmpSnaps, accSnaps] = await runStep('departments/delete-query', () =>
        Promise.all([
          getDocs(query(collection(db, 'employees'), where('id', '>=', 0), limit(500))),
          getDocs(query(collection(db, 'userAccounts'), where('departmentId', '==', deptId), limit(100))),
        ]),
      );
      const affectedEmpDocs = allEmpSnaps.docs.filter(
        (d) => Number(d.data().departmentId) === deptId,
      );

      let targetDeptId: number | null = null;
      if (affectedEmpDocs.length > 0) {
        const reassignToId = Number(body?.reassignToId);
        if (!Number.isFinite(reassignToId) || reassignToId <= 0 || reassignToId === deptId) {
          return jsonResponse(
            {
              error: `มีบุคลากรสังกัดอยู่ในกลุ่มงาน "${dept.nameTh}" จำนวน ${affectedEmpDocs.length} คน กรุณาเลือกกลุ่มงานปลายทางก่อนลบ`,
            },
            400,
          );
        }
        const targetSnap = await getDoc(doc(db, 'departments', String(reassignToId)));
        if (!targetSnap.exists()) {
          return jsonResponse({ error: 'ไม่พบกลุ่มงานปลายทางที่ต้องการย้ายบุคลากร' }, 400);
        }
        targetDeptId = reassignToId;
      }

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const empDoc of affectedEmpDocs) {
        if (targetDeptId !== null) {
          ops.push((b) => b.update(empDoc.ref, { departmentId: targetDeptId }));
        }
      }
      for (const accDoc of accSnaps.docs) {
        ops.push((b) =>
          b.update(accDoc.ref, {
            departmentId: targetDeptId,
            updatedAt: serverTimestamp(),
          }),
        );
      }
      ops.push((b) => b.delete(deptRef));

      await runStep('departments/delete-commit', () => commitInBatches(ops));
      await appendAuditLog(
        'DELETE_DEPARTMENT',
        'department',
        dept.code,
        `ลบกลุ่มงานย่อย: ${dept.nameTh}` +
          (targetDeptId !== null ? ` (ย้ายบุคลากร ${affectedEmpDocs.length} คนไปยังกลุ่มงาน ID ${targetDeptId})` : ''),
      );
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/positions') {
      const titleTh = String(body.titleTh || '').trim().slice(0, 160);
      if (!titleTh) return jsonResponse({ error: 'กรุณาระบุชื่อตำแหน่งงาน' }, 400);
      const levelName = String(body.levelName || 'ปฏิบัติงาน').trim().slice(0, 80);
      const id = nextNumericId();
      const created: Position = {
        id,
        titleTh,
        levelName,
        isActive: body.isActive !== false,
      };
      await setDoc(doc(db, 'positions', String(id)), created);
      await appendAuditLog('CREATE_POSITION', 'position', String(id), `เพิ่มตำแหน่งงาน: ${created.titleTh}`);
      return jsonResponse({ position: created });
    }

    const posMatch = urlPath.match(/^\/api\/positions\/(\d+)$/);
    if (method === 'PUT' && posMatch) {
      const posId = Number(posMatch[1]);
      const posRef = doc(db, 'positions', String(posId));
      const snap = await getDoc(posRef);
      if (!snap.exists()) return jsonResponse({ error: 'ไม่พบข้อมูลตำแหน่งงาน' }, 404);
      const prev = snap.data() as Position;
      const titleTh = String(body.titleTh ?? prev.titleTh).trim().slice(0, 160);
      if (!titleTh) return jsonResponse({ error: 'กรุณาระบุชื่อตำแหน่งงาน' }, 400);
      const levelName = String(body.levelName ?? prev.levelName).trim().slice(0, 80);
      const updated: Position = {
        id: posId,
        titleTh,
        levelName,
        isActive: body.isActive !== false,
      };
      await setDoc(posRef, updated);
      await appendAuditLog(
        'UPDATE_POSITION',
        'position',
        String(posId),
        `แก้ไขชื่อตำแหน่งงาน: "${prev.titleTh}" -> "${updated.titleTh}"`,
      );
      return jsonResponse({ position: updated });
    }

    if (method === 'DELETE' && posMatch) {
      const posId = Number(posMatch[1]);
      const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const caller = callerSnap.exists() ? callerSnap.data() : null;
      const isAdminCaller =
        isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) || caller?.role === 'admin';
      if (!isAdminCaller) {
        return jsonResponse(
          { error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบตำแหน่งงานได้' },
          403,
        );
      }

      const posRef = doc(db, 'positions', String(posId));
      const posSnap = await getDoc(posRef);
      if (!posSnap.exists()) return jsonResponse({ error: 'ไม่พบข้อมูลตำแหน่งงาน' }, 404);
      const pos = posSnap.data() as Position;

      const allEmpSnaps = await runStep('positions/delete-query', () =>
        getDocs(query(collection(db, 'employees'), where('id', '>=', 0), limit(500))),
      );
      const affectedEmpDocs = allEmpSnaps.docs.filter(
        (d) => Number(d.data().positionId) === posId,
      );

      let targetPosId: number | null = null;
      if (affectedEmpDocs.length > 0) {
        const reassignToId = Number(body?.reassignToId);
        if (!Number.isFinite(reassignToId) || reassignToId <= 0 || reassignToId === posId) {
          return jsonResponse(
            {
              error: `มีบุคลากรใช้งานตำแหน่ง "${pos.titleTh}" จำนวน ${affectedEmpDocs.length} คน กรุณาเลือกตำแหน่งปลายทางก่อนลบ`,
            },
            400,
          );
        }
        const targetSnap = await getDoc(doc(db, 'positions', String(reassignToId)));
        if (!targetSnap.exists()) {
          return jsonResponse({ error: 'ไม่พบตำแหน่งปลายทางที่ต้องการย้ายบุคลากร' }, 400);
        }
        targetPosId = reassignToId;
      }

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const empDoc of affectedEmpDocs) {
        if (targetPosId !== null) {
          ops.push((b) => b.update(empDoc.ref, { positionId: targetPosId }));
        }
      }
      ops.push((b) => b.delete(posRef));

      await runStep('positions/delete-commit', () => commitInBatches(ops));
      await appendAuditLog(
        'DELETE_POSITION',
        'position',
        String(posId),
        `ลบตำแหน่งงาน: ${pos.titleTh}` +
          (targetPosId !== null ? ` (ย้ายบุคลากร ${affectedEmpDocs.length} คนไปยังตำแหน่ง ID ${targetPosId})` : ''),
      );
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/policies') {
      const id = nextNumericId();
      const created = {
        id,
        employmentTypeId: Number(body.employmentTypeId),
        leaveTypeId: Number(body.leaveTypeId),
        annualQuota: Number(body.annualQuota),
        paidLeaveQuota: Number(body.paidLeaveQuota),
        carryForwardLimit: Number(body.carryForwardLimit) || 0,
        minServiceMonths: Number(body.minServiceMonths) || 0,
        paidStatus: (body.paidStatus as LeavePolicy['paidStatus']) || 'paid',
        requireDocument: Boolean(body.requireDocument),
        documentRuleNote: String(body.documentRuleNote || 'ไม่บังคับ').slice(0, 400),
        effectiveFrom: String(body.effectiveFrom),
        effectiveTo: body.effectiveTo ? String(body.effectiveTo) : null,
        policyReference: String(body.policyReference || '').slice(0, 300),
        isActive: true,
        updatedBy: (fbUser.email || 'admin').slice(0, 160),
      };
      await setDoc(doc(db, 'leavePolicies', String(id)), created);
      await appendAuditLog('CREATE_LEAVE_POLICY', 'leave_policy', String(id), `สร้างนโยบายสิทธิการลาใหม่`);
      return jsonResponse({ policy: created });
    }

    const polMatch = urlPath.match(/^\/api\/policies\/(\d+)$/);
    if (method === 'PUT' && polMatch) {
      const polId = Number(polMatch[1]);
      const polRef = doc(db, 'leavePolicies', String(polId));
      const snap = await getDoc(polRef);
      if (!snap.exists()) return jsonResponse({ error: 'ไม่พบนโยบาย' }, 404);
      const prev = snap.data() as LeavePolicy;
      const updated = {
        ...prev,
        annualQuota: Number(body.annualQuota),
        paidLeaveQuota: Number(body.paidLeaveQuota),
        carryForwardLimit: Number(body.carryForwardLimit) || 0,
        minServiceMonths: Number(body.minServiceMonths) || 0,
        paidStatus: (body.paidStatus as LeavePolicy['paidStatus']) || 'paid',
        requireDocument: Boolean(body.requireDocument),
        documentRuleNote: String(body.documentRuleNote || 'ไม่บังคับ').slice(0, 400),
        effectiveFrom: String(body.effectiveFrom),
        effectiveTo: body.effectiveTo ? String(body.effectiveTo) : null,
        policyReference: String(body.policyReference || '').slice(0, 300),
        isActive: body.isActive !== false,
        updatedBy: (fbUser.email || 'admin').slice(0, 160),
      };
      await setDoc(polRef, updated);
      await appendAuditLog('UPDATE_LEAVE_POLICY', 'leave_policy', String(polId), `แก้ไขนโยบายสิทธิการลา ID ${polId}`);
      return jsonResponse({ policy: updated });
    }

    if (method === 'POST' && urlPath === '/api/leave-types') {
      const id = nextNumericId();
      const created = {
        id,
        code: String(body.code).slice(0, 32),
        nameTh: String(body.nameTh).slice(0, 120),
        colorHex: String(body.colorHex || '#0D9488').slice(0, 16),
        countWeekends: Boolean(body.countWeekends),
        deductsBalance: Boolean(body.deductsBalance),
        isActive: true,
        sortOrder: Number(body.sortOrder) || 99,
      };
      await setDoc(doc(db, 'leaveTypes', String(id)), created);
      await appendAuditLog('CREATE_LEAVE_TYPE', 'leave_type', created.code, `เพิ่มประเภทการลา: ${created.nameTh}`);
      return jsonResponse({ leaveType: created });
    }

    if (method === 'POST' && urlPath === '/api/holidays') {
      const id = nextNumericId();
      const created = {
        id,
        holidayDate: String(body.holidayDate),
        nameTh: String(body.nameTh).slice(0, 160),
        holidayType: String(body.holidayType || 'public'),
        fiscalYear: Number(body.fiscalYear) || 2570,
      };
      await setDoc(doc(db, 'workCalendar', String(id)), created);
      await appendAuditLog('ADD_HOLIDAY', 'work_calendar', created.holidayDate, `เพิ่มวันหยุด: ${created.nameTh}`);
      return jsonResponse({ holiday: created });
    }

    const holMatch = urlPath.match(/^\/api\/holidays\/(\d+)$/);
    if (method === 'DELETE' && holMatch) {
      await deleteDoc(doc(db, 'workCalendar', holMatch[1]));
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/settings') {
      for (const [k, v] of Object.entries(body)) {
        await setDoc(doc(db, 'systemSettings', k), {
          settingKey: k,
          settingValue: String(v).slice(0, 300),
          updatedAt: serverTimestamp(),
        });
      }
      await appendAuditLog('UPDATE_SYSTEM_SETTINGS', 'system_settings', 'approvers', 'อัปเดตรายชื่อผู้มีอำนาจอนุมัติและตั้งค่าระบบ');
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/notifications/read-all') {
      const userSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const acc = userSnap.exists() ? userSnap.data() : null;
      const role = acc?.role || 'staff';
      const notifSnaps =
        role === 'admin'
          ? await getDocs(query(collection(db, 'notifications'), where('isRead', '==', false), limit(30)))
          : await getDocs(query(collection(db, 'notifications'), where('targetRole', '==', role), limit(30)));
      for (const d of notifSnaps.docs) {
        await updateDoc(d.ref, { isRead: true });
      }
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/admin/reset-test-leaves') {
      const callerSnap = await getDoc(doc(db, 'userAccounts', fbUser.uid));
      const caller = callerSnap.exists() ? callerSnap.data() : null;
      const isAdminCaller =
        isBootstrappedAdminUser(fbUser.email, fbUser.emailVerified) || caller?.role === 'admin';
      if (!isAdminCaller) {
        return jsonResponse({ error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถล้างข้อมูลใบลาทดลองได้' }, 403);
      }

      const [reqSnaps, apSnaps, attSnaps, notifSnaps, balSnaps] = await Promise.all([
        getDocs(query(collection(db, 'leaveRequests'), limit(500))),
        getDocs(query(collection(db, 'leaveApprovals'), limit(500))),
        getDocs(query(collection(db, 'leaveAttachments'), limit(500))),
        getDocs(query(collection(db, 'notifications'), limit(500))),
        getDocs(query(collection(db, 'leaveBalances'), limit(500))),
      ]);

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const d of reqSnaps.docs) ops.push((b) => b.delete(d.ref));
      for (const d of apSnaps.docs) ops.push((b) => b.delete(d.ref));
      for (const d of attSnaps.docs) ops.push((b) => b.delete(d.ref));
      for (const d of notifSnaps.docs) ops.push((b) => b.delete(d.ref));
      for (const d of balSnaps.docs) {
        ops.push((b) => b.update(d.ref, { usedDays: 0, pendingDays: 0 }));
      }
      await commitInBatches(ops);
      await appendAuditLog(
        'RESET_TEST_DATA_FOR_PRODUCTION',
        'system',
        'production',
        'ล้างข้อมูลใบลาทดลอง ประวัติอนุมัติ และการแจ้งเตือน เพื่อเริ่มใช้งานจริง (คงรายชื่อบุคลากรและสิทธิ์เดิม)',
      );
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: `ไม่พบเส้นทาง API: ${urlPath}` }, 404);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อ Firebase';
    return jsonResponse({ error: msg }, 400);
  }
}
