import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  departments,
  employees,
  employmentTypes,
  leaveApprovals,
  leaveAttachments,
  leaveBalances,
  leavePolicies,
  leaveRequests,
  leaveTypes,
  notifications,
  positions,
  staffReplacements,
  systemSettings,
  users,
  workCalendar,
} from './schema.ts';
import { ensureSeedData } from './seed.ts';
import {
  calculateLeaveDays,
  getThaiFiscalYear,
  type DayPeriod,
  type UserRole,
} from '../shared/leaveCalculations.ts';

export async function getOrCreateUser(uid: string, email: string, displayName: string) {
  try {
    await ensureSeedData();
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0] || 'ผู้ใช้งาน',
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('ไม่สามารถเชื่อมโยงบัญชีผู้ใช้งานกับฐานข้อมูลได้', { cause: error });
  }
}

export async function updateUserSessionProfile(
  uid: string,
  role: UserRole,
  employeeId: number | null,
) {
  try {
    const [updated] = await db
      .update(users)
      .set({ role, employeeId })
      .where(eq(users.uid, uid))
      .returning();
    return updated;
  } catch (error) {
    console.error('Failed to update user profile:', error);
    throw new Error('ไม่สามารถปรับเปลี่ยนบทบาทผู้ใช้งานได้', { cause: error });
  }
}

export async function getBootstrapData(uid: string) {
  try {
    await ensureSeedData();

    const [
      userRows,
      empTypes,
      depts,
      posList,
      empList,
      ltList,
      policyList,
      balanceList,
      reqList,
      approvalList,
      attachmentList,
      calendarList,
      notifList,
      settingsList,
      auditList,
    ] = await Promise.all([
      db.select().from(users).where(eq(users.uid, uid)),
      db.select().from(employmentTypes).orderBy(employmentTypes.sortOrder),
      db.select().from(departments).orderBy(departments.id),
      db.select().from(positions).orderBy(positions.id),
      db.select().from(employees).orderBy(employees.id),
      db.select().from(leaveTypes).orderBy(leaveTypes.sortOrder),
      db.select().from(leavePolicies).orderBy(leavePolicies.id),
      db.select().from(leaveBalances),
      db.select().from(leaveRequests).orderBy(desc(leaveRequests.id)),
      db.select().from(leaveApprovals).orderBy(leaveApprovals.actedAt),
      db
        .select({
          id: leaveAttachments.id,
          leaveRequestId: leaveAttachments.leaveRequestId,
          fileName: leaveAttachments.fileName,
          mimeType: leaveAttachments.mimeType,
          fileSize: leaveAttachments.fileSize,
          uploadedAt: leaveAttachments.uploadedAt,
        })
        .from(leaveAttachments),
      db.select().from(workCalendar).orderBy(workCalendar.holidayDate),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(30),
      db.select().from(systemSettings),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100),
    ]);

    const settingsObj: Record<string, string> = {};
    for (const s of settingsList) {
      settingsObj[s.settingKey] = s.settingValue;
    }

    return {
      currentUser: userRows[0] ?? null,
      employmentTypes: empTypes,
      departments: depts,
      positions: posList,
      employees: empList,
      leaveTypes: ltList,
      leavePolicies: policyList,
      leaveBalances: balanceList,
      leaveRequests: reqList,
      leaveApprovals: approvalList,
      leaveAttachments: attachmentList,
      workCalendar: calendarList,
      notifications: notifList,
      systemSettings: settingsObj,
      auditLogs: auditList,
    };
  } catch (error) {
    console.error('Bootstrap query failed:', error);
    throw new Error('ไม่สามารถโหลดข้อมูลระบบจากฐานข้อมูลได้', { cause: error });
  }
}

export async function checkManpowerAndOverlap(params: {
  employeeId: number;
  startDate: string;
  endDate: string;
  excludeRequestId?: number;
}) {
  try {
    const [emp] = await db.select().from(employees).where(eq(employees.id, params.employeeId));
    if (!emp) throw new Error('ไม่พบข้อมูลบุคลากร');

    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, emp.departmentId));

    const deptEmployees = await db
      .select()
      .from(employees)
      .where(
        and(eq(employees.departmentId, emp.departmentId), eq(employees.employmentStatus, 'active')),
      );

    const activeStatuses = ['pending_head', 'head_approved', 'pending_approver', 'approved'];
    const allReqs = await db.select().from(leaveRequests);

    const overlappingSameDept = allReqs.filter((r) => {
      if (params.excludeRequestId && r.id === params.excludeRequestId) return false;
      if (!activeStatuses.includes(r.status)) return false;
      const inSameDept = deptEmployees.some((de) => de.id === r.employeeId);
      if (!inSameDept) return false;
      return r.startDate <= params.endDate && r.endDate >= params.startDate;
    });

    const selfOverlap = overlappingSameDept.filter((r) => r.employeeId === params.employeeId);
    const colleagueOverlapIds = new Set(
      overlappingSameDept.filter((r) => r.employeeId !== params.employeeId).map((r) => r.employeeId),
    );
    const overlappingColleagues = deptEmployees.filter((de) => colleagueOverlapIds.has(de.id));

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
  } catch (error) {
    console.error('Manpower check failed:', error);
    throw new Error('ไม่สามารถตรวจสอบกำลังคนในกลุ่มงานได้', { cause: error });
  }
}

export async function createOrSubmitLeaveRequest(params: {
  employeeId: number;
  leaveTypeId: number;
  startDate: string;
  endDate: string;
  startPeriod: DayPeriod;
  endPeriod: DayPeriod;
  reason: string;
  contactInfo: string;
  replacementEmployeeId: number | null;
  status: 'draft' | 'pending_head';
  attachment?: { fileName: string; mimeType: string; fileSize: number; fileData: string } | null;
  actorUser: { id: number; email: string };
}) {
  try {
    const [emp] = await db.select().from(employees).where(eq(employees.id, params.employeeId));
    if (!emp) throw new Error('ไม่พบข้อมูลบุคลากร');

    const [lt] = await db.select().from(leaveTypes).where(eq(leaveTypes.id, params.leaveTypeId));
    if (!lt) throw new Error('ไม่พบประเภทการลา');

    const holidays = await db.select().from(workCalendar);
    const holidaySet = new Set(holidays.map((h) => h.holidayDate));

    const calc = calculateLeaveDays({
      startDate: params.startDate,
      endDate: params.endDate,
      startPeriod: params.startPeriod,
      endPeriod: params.endPeriod,
      countWeekends: lt.countWeekends,
      holidayDates: holidaySet,
    });

    if (calc.totalDays <= 0) {
      throw new Error('ช่วงวันที่ที่เลือกไม่มีวันทำการที่นับเป็นวันลาได้ กรุณาตรวจสอบปฏิทินวันหยุด');
    }

    const manpower = await checkManpowerAndOverlap({
      employeeId: params.employeeId,
      startDate: params.startDate,
      endDate: params.endDate,
    });

    if (manpower.hasSelfOverlap && params.status === 'pending_head') {
      throw new Error('พบคำขอลาซ้ำซ้อนในช่วงวันที่เดียวกัน กรุณาตรวจสอบรายการใบลาเดิม');
    }

    // ค้นหานโยบายที่มีผลบังคับใช้ ณ วันเริ่มลา
    const policies = await db
      .select()
      .from(leavePolicies)
      .where(
        and(
          eq(leavePolicies.employmentTypeId, emp.employmentTypeId),
          eq(leavePolicies.leaveTypeId, params.leaveTypeId),
          eq(leavePolicies.isActive, true),
        ),
      );
    const activePolicy =
      policies.find(
        (p) =>
          p.effectiveFrom <= params.startDate &&
          (!p.effectiveTo || p.effectiveTo >= params.startDate),
      ) ?? policies[0] ?? null;

    const fiscalYear = getThaiFiscalYear(params.startDate);
    const balRows = await db
      .select()
      .from(leaveBalances)
      .where(
        and(
          eq(leaveBalances.employeeId, params.employeeId),
          eq(leaveBalances.leaveTypeId, params.leaveTypeId),
          eq(leaveBalances.fiscalYear, fiscalYear),
        ),
      );

    let balance = balRows[0];
    if (!balance) {
      const [createdBal] = await db
        .insert(leaveBalances)
        .values({
          employeeId: params.employeeId,
          leaveTypeId: params.leaveTypeId,
          fiscalYear,
          entitledDays: activePolicy?.annualQuota ?? 0,
          carriedDays: 0,
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: 0,
          adjustmentReason: '',
        })
        .returning();
      balance = createdBal;
    }

    if (params.status === 'pending_head' && lt.deductsBalance && (activePolicy?.annualQuota ?? 0) > 0) {
      const available =
        balance.entitledDays +
        balance.carriedDays +
        balance.adjustedDays -
        balance.usedDays -
        balance.pendingDays;
      if (calc.totalDays > available) {
        throw new Error(
          `สิทธิวันลาคงเหลือไม่เพียงพอ (คงเหลือ ${available} วัน, ขอลา ${calc.totalDays} วัน)`,
        );
      }
    }

    const requestNo = `SRH-LV-${fiscalYear}-${String(Date.now()).slice(-5)}`;

    const [createdReq] = await db
      .insert(leaveRequests)
      .values({
        requestNo,
        employeeId: params.employeeId,
        leaveTypeId: params.leaveTypeId,
        policyId: activePolicy?.id ?? null,
        startDate: params.startDate,
        endDate: params.endDate,
        startPeriod: params.startPeriod,
        endPeriod: params.endPeriod,
        totalDays: calc.totalDays,
        reason: params.reason,
        contactInfo: params.contactInfo,
        replacementEmployeeId: params.replacementEmployeeId,
        attachmentPath: params.attachment?.fileName ?? '',
        status: params.status,
        submittedAt: params.status === 'pending_head' ? new Date() : null,
      })
      .returning();

    if (params.attachment && params.attachment.fileData) {
      await db.insert(leaveAttachments).values({
        leaveRequestId: createdReq.id,
        fileName: params.attachment.fileName,
        mimeType: params.attachment.mimeType,
        fileSize: params.attachment.fileSize,
        fileData: params.attachment.fileData,
      });
    }

    if (params.replacementEmployeeId) {
      await db.insert(staffReplacements).values({
        leaveRequestId: createdReq.id,
        replacementEmployeeId: params.replacementEmployeeId,
        acknowledged: true,
        note: 'มอบหมายผู้ปฏิบัติงานแทนระหว่างลา',
      });
    }

    if (params.status === 'pending_head') {
      await db
        .update(leaveBalances)
        .set({ pendingDays: balance.pendingDays + calc.totalDays })
        .where(eq(leaveBalances.id, balance.id));

      await db.insert(leaveApprovals).values({
        leaveRequestId: createdReq.id,
        stepLevel: 0,
        approverUserId: params.actorUser.id,
        approverName: `${emp.prefix}${emp.firstName} ${emp.lastName}`,
        approverPosition: 'ผู้ยื่นใบลา',
        action: 'submitted',
        comment: 'ยื่นคำขอลาเข้าสู่ระบบ',
        manpowerSnapshot: JSON.stringify(manpower),
      });

      await db.insert(notifications).values({
        targetRole: 'head',
        title: `คำขอลาใหม่: ${emp.prefix}${emp.firstName} ${emp.lastName}`,
        message: `${lt.nameTh} ${calc.totalDays} วัน (${manpower.departmentName}${
          manpower.isBelowMinimum ? ' — แจ้งเตือนกำลังคนต่ำกว่าเกณฑ์' : ''
        })`,
        relatedRequestId: createdReq.id,
      });
    }

    await db.insert(auditLogs).values({
      actorUserId: params.actorUser.id,
      actorEmail: params.actorUser.email,
      action: params.status === 'draft' ? 'CREATE_LEAVE_DRAFT' : 'SUBMIT_LEAVE_REQUEST',
      entityType: 'leave_request',
      entityId: createdReq.requestNo,
      details: `${emp.prefix}${emp.firstName} ${emp.lastName} ${lt.nameTh} ${calc.totalDays} วัน`,
    });

    return createdReq;
  } catch (error) {
    console.error('Create leave request failed:', error);
    if (error instanceof Error && !error.message.includes('Failed')) {
      throw error;
    }
    throw new Error('ไม่สามารถบันทึกใบลาได้ กรุณาตรวจสอบข้อมูลอีกครั้ง', { cause: error });
  }
}

export async function actOnLeaveRequest(params: {
  requestId: number;
  action:
    | 'head_approve'
    | 'head_reject'
    | 'head_revision'
    | 'final_approve'
    | 'final_reject'
    | 'final_revision'
    | 'cancel'
    | 'submit_draft'
    | 'resubmit';
  comment: string;
  actorUser: { id: number; email: string; displayName: string };
  updatedFields?: {
    startDate?: string;
    endDate?: string;
    startPeriod?: DayPeriod;
    endPeriod?: DayPeriod;
    reason?: string;
    contactInfo?: string;
    replacementEmployeeId?: number | null;
  };
}) {
  try {
    const [req] = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, params.requestId));
    if (!req) throw new Error('ไม่พบคำขอลา');

    const [emp] = await db.select().from(employees).where(eq(employees.id, req.employeeId));
    const [lt] = await db.select().from(leaveTypes).where(eq(leaveTypes.id, req.leaveTypeId));
    const settingsRows = await db.select().from(systemSettings);
    const settings: Record<string, string> = {};
    for (const s of settingsRows) settings[s.settingKey] = s.settingValue;

    const fiscalYear = getThaiFiscalYear(req.startDate);
    const [balance] = await db
      .select()
      .from(leaveBalances)
      .where(
        and(
          eq(leaveBalances.employeeId, req.employeeId),
          eq(leaveBalances.leaveTypeId, req.leaveTypeId),
          eq(leaveBalances.fiscalYear, fiscalYear),
        ),
      );

    const manpower = await checkManpowerAndOverlap({
      employeeId: req.employeeId,
      startDate: params.updatedFields?.startDate ?? req.startDate,
      endDate: params.updatedFields?.endDate ?? req.endDate,
      excludeRequestId: req.id,
    });

    let nextStatus = req.status;
    let stepLevel = 1;
    let approverName = settings['head_name'] || params.actorUser.displayName;
    let approverPosition = settings['head_position'] || 'หัวหน้ากลุ่มงาน';
    let approvalAction = 'approved';

    if (params.action === 'head_approve') {
      if (req.status !== 'pending_head') throw new Error('สถานะใบลาไม่อยู่ในขั้นตอนรอหัวหน้ากลุ่มงาน');
      nextStatus = 'pending_approver';
      stepLevel = 1;
      approvalAction = 'approved';
    } else if (params.action === 'head_reject') {
      if (req.status !== 'pending_head') throw new Error('สถานะใบลาไม่อยู่ในขั้นตอนรอหัวหน้ากลุ่มงาน');
      nextStatus = 'rejected';
      stepLevel = 1;
      approvalAction = 'rejected';
      if (balance) {
        await db
          .update(leaveBalances)
          .set({ pendingDays: Math.max(0, balance.pendingDays - req.totalDays) })
          .where(eq(leaveBalances.id, balance.id));
      }
    } else if (params.action === 'head_revision') {
      if (req.status !== 'pending_head') throw new Error('สถานะใบลาไม่อยู่ในขั้นตอนรอหัวหน้ากลุ่มงาน');
      nextStatus = 'revision_requested';
      stepLevel = 1;
      approvalAction = 'revision_requested';
      if (balance) {
        await db
          .update(leaveBalances)
          .set({ pendingDays: Math.max(0, balance.pendingDays - req.totalDays) })
          .where(eq(leaveBalances.id, balance.id));
      }
    } else if (params.action === 'final_approve') {
      if (req.status !== 'pending_approver' && req.status !== 'head_approved') {
        throw new Error('สถานะใบลาไม่อยู่ในขั้นตอนรอผู้มีอำนาจอนุมัติ');
      }
      nextStatus = 'approved';
      stepLevel = 2;
      approverName = settings['approver_name'] || params.actorUser.displayName;
      approverPosition = settings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
      approvalAction = 'approved';
      if (balance) {
        await db
          .update(leaveBalances)
          .set({
            pendingDays: Math.max(0, balance.pendingDays - req.totalDays),
            usedDays: balance.usedDays + req.totalDays,
          })
          .where(eq(leaveBalances.id, balance.id));
      }
    } else if (params.action === 'final_reject') {
      if (req.status !== 'pending_approver' && req.status !== 'head_approved') {
        throw new Error('สถานะใบลาไม่อยู่ในขั้นตอนรอผู้มีอำนาจอนุมัติ');
      }
      nextStatus = 'rejected';
      stepLevel = 2;
      approverName = settings['approver_name'] || params.actorUser.displayName;
      approverPosition = settings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
      approvalAction = 'rejected';
      if (balance) {
        await db
          .update(leaveBalances)
          .set({ pendingDays: Math.max(0, balance.pendingDays - req.totalDays) })
          .where(eq(leaveBalances.id, balance.id));
      }
    } else if (params.action === 'final_revision') {
      if (req.status !== 'pending_approver' && req.status !== 'head_approved') {
        throw new Error('สถานะใบลาไม่อยู่ในขั้นตอนรอผู้มีอำนาจอนุมัติ');
      }
      nextStatus = 'revision_requested';
      stepLevel = 2;
      approverName = settings['approver_name'] || params.actorUser.displayName;
      approverPosition = settings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
      approvalAction = 'revision_requested';
      if (balance) {
        await db
          .update(leaveBalances)
          .set({ pendingDays: Math.max(0, balance.pendingDays - req.totalDays) })
          .where(eq(leaveBalances.id, balance.id));
      }
    } else if (params.action === 'cancel') {
      if (req.status === 'cancelled' || req.status === 'rejected') {
        throw new Error('ใบลานี้ถูกยกเลิกหรือไม่อนุมัติไปแล้ว');
      }
      const prevStatus = req.status;
      nextStatus = 'cancelled';
      stepLevel = 0;
      approverName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : params.actorUser.displayName;
      approverPosition = 'ผู้ยื่นใบลา / ผู้ดูแลระบบ';
      approvalAction = 'cancelled';
      if (balance) {
        if (prevStatus === 'approved') {
          await db
            .update(leaveBalances)
            .set({ usedDays: Math.max(0, balance.usedDays - req.totalDays) })
            .where(eq(leaveBalances.id, balance.id));
        } else if (prevStatus === 'pending_head' || prevStatus === 'pending_approver' || prevStatus === 'head_approved') {
          await db
            .update(leaveBalances)
            .set({ pendingDays: Math.max(0, balance.pendingDays - req.totalDays) })
            .where(eq(leaveBalances.id, balance.id));
        }
      }
    } else if (params.action === 'submit_draft' || params.action === 'resubmit') {
      const startD = params.updatedFields?.startDate ?? req.startDate;
      const endD = params.updatedFields?.endDate ?? req.endDate;
      const startP = (params.updatedFields?.startPeriod ?? req.startPeriod) as DayPeriod;
      const endP = (params.updatedFields?.endPeriod ?? req.endPeriod) as DayPeriod;
      const holidays = await db.select().from(workCalendar);
      const calc = calculateLeaveDays({
        startDate: startD,
        endDate: endD,
        startPeriod: startP,
        endPeriod: endP,
        countWeekends: lt?.countWeekends ?? false,
        holidayDates: new Set(holidays.map((h) => h.holidayDate)),
      });
      if (calc.totalDays <= 0) throw new Error('ไม่มีวันทำการที่นับเป็นวันลา');

      await db
        .update(leaveRequests)
        .set({
          startDate: startD,
          endDate: endD,
          startPeriod: startP,
          endPeriod: endP,
          totalDays: calc.totalDays,
          reason: params.updatedFields?.reason ?? req.reason,
          contactInfo: params.updatedFields?.contactInfo ?? req.contactInfo,
          replacementEmployeeId:
            params.updatedFields?.replacementEmployeeId !== undefined
              ? params.updatedFields.replacementEmployeeId
              : req.replacementEmployeeId,
          status: 'pending_head',
          submittedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(leaveRequests.id, req.id));

      if (balance) {
        await db
          .update(leaveBalances)
          .set({ pendingDays: balance.pendingDays + calc.totalDays })
          .where(eq(leaveBalances.id, balance.id));
      }

      nextStatus = 'pending_head';
      stepLevel = 0;
      approverName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : params.actorUser.displayName;
      approverPosition = 'ผู้ยื่นใบลา';
      approvalAction = 'submitted';
    }

    if (params.action !== 'submit_draft' && params.action !== 'resubmit') {
      await db
        .update(leaveRequests)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(leaveRequests.id, req.id));
    }

    await db.insert(leaveApprovals).values({
      leaveRequestId: req.id,
      stepLevel,
      approverUserId: params.actorUser.id,
      approverName,
      approverPosition,
      action: approvalAction,
      comment: params.comment,
      manpowerSnapshot: JSON.stringify(manpower),
    });

    await db.insert(notifications).values({
      targetRole: nextStatus === 'pending_approver' ? 'approver' : 'staff',
      targetEmployeeId: req.employeeId,
      title: `อัปเดตสถานะใบลา ${req.requestNo}`,
      message: `${emp?.prefix ?? ''}${emp?.firstName ?? ''} ${emp?.lastName ?? ''} — สถานะ: ${nextStatus} ${
        params.comment ? `(${params.comment})` : ''
      }`,
      relatedRequestId: req.id,
    });

    await db.insert(auditLogs).values({
      actorUserId: params.actorUser.id,
      actorEmail: params.actorUser.email,
      action: `LEAVE_${params.action.toUpperCase()}`,
      entityType: 'leave_request',
      entityId: req.requestNo,
      details: `${approverName} ดำเนินการ ${params.action}: ${params.comment || '-'}`,
    });

    return { ok: true, status: nextStatus };
  } catch (error) {
    console.error('Leave workflow action failed:', error);
    if (error instanceof Error && !error.message.includes('Failed')) {
      throw error;
    }
    throw new Error('ไม่สามารถดำเนินการอนุมัติใบลาได้', { cause: error });
  }
}

export async function getAttachmentData(attachmentId: number) {
  try {
    const [row] = await db
      .select()
      .from(leaveAttachments)
      .where(eq(leaveAttachments.id, attachmentId));
    return row ?? null;
  } catch (error) {
    console.error('Failed to fetch attachment:', error);
    throw new Error('ไม่สามารถโหลดไฟล์เอกสารแนบได้', { cause: error });
  }
}
