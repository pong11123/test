import express from 'express';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  departments,
  employees,
  leaveBalances,
  leavePolicies,
  leaveTypes,
  notifications,
  systemSettings,
  workCalendar,
} from './src/db/schema.ts';
import {
  actOnLeaveRequest,
  checkManpowerAndOverlap,
  createOrSubmitLeaveRequest,
  getAttachmentData,
  getBootstrapData,
  getOrCreateUser,
  updateUserSessionProfile,
} from './src/db/queries.ts';
import type { DayPeriod, UserRole } from './src/shared/leaveCalculations.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '12mb' }));

// Health endpoint (does NOT touch DB on startup)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'surin-leave-management' });
});

// Bootstrap & Session Sync
app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const name = (req.user!.name as string | undefined) ?? '';
    await getOrCreateUser(uid, email, name);
    const data = await getBootstrapData(uid);
    res.json(data);
  } catch (error: unknown) {
    console.error('Bootstrap error:', error);
    const message = error instanceof Error ? error.message : 'ไม่สามารถโหลดข้อมูลได้';
    res.status(500).json({ error: message });
  }
});

// Switch active role / linked employee for testing & RBAC preview
app.post('/api/session/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const { role, employeeId } = req.body as { role: UserRole; employeeId?: number | null };
    const allowed: UserRole[] = ['staff', 'head', 'approver', 'admin'];
    if (!allowed.includes(role)) {
      res.status(400).json({ error: 'บทบาทผู้ใช้งานไม่ถูกต้อง' });
      return;
    }
    const user = await getOrCreateUser(uid, email, (req.user!.name as string | undefined) ?? '');
    const updated = await updateUserSessionProfile(uid, role, employeeId ?? null);
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: email,
      action: 'CHANGE_ROLE_VIEW',
      entityType: 'user',
      entityId: String(user.id),
      details: `เปลี่ยนมุมมองบทบาทเป็น ${role}${employeeId ? ` (ผูกกับบุคลากร ID ${employeeId})` : ''}`,
    });
    res.json({ user: updated });
  } catch (error: unknown) {
    console.error('Update session profile failed:', error);
    res.status(500).json({ error: 'ไม่สามารถบันทึกการตั้งค่าบทบาทได้' });
  }
});

// Real-time manpower & overlap check before submitting leave
app.post('/api/leaves/check-manpower', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { employeeId, startDate, endDate, excludeRequestId } = req.body as {
      employeeId: number;
      startDate: string;
      endDate: string;
      excludeRequestId?: number;
    };
    const result = await checkManpowerAndOverlap({
      employeeId: Number(employeeId),
      startDate,
      endDate,
      excludeRequestId,
    });
    res.json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'ไม่สามารถตรวจสอบกำลังคนได้';
    res.status(500).json({ error: message });
  }
});

// Create or submit leave request
app.post('/api/leaves', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const body = req.body as {
      employeeId: number;
      leaveTypeId: number;
      startDate: string;
      endDate: string;
      startPeriod: DayPeriod;
      endPeriod: DayPeriod;
      reason: string;
      contactInfo?: string;
      replacementEmployeeId?: number | null;
      status: 'draft' | 'pending_head';
      attachment?: { fileName: string; mimeType: string; fileSize: number; fileData: string } | null;
    };
    const created = await createOrSubmitLeaveRequest({
      employeeId: Number(body.employeeId),
      leaveTypeId: Number(body.leaveTypeId),
      startDate: body.startDate,
      endDate: body.endDate,
      startPeriod: body.startPeriod || 'full',
      endPeriod: body.endPeriod || 'full',
      reason: body.reason,
      contactInfo: body.contactInfo ?? '',
      replacementEmployeeId: body.replacementEmployeeId ? Number(body.replacementEmployeeId) : null,
      status: body.status === 'draft' ? 'draft' : 'pending_head',
      attachment: body.attachment ?? null,
      actorUser: { id: user.id, email: user.email },
    });
    res.json({ leaveRequest: created });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'ไม่สามารถยื่นใบลาได้';
    res.status(400).json({ error: message });
  }
});

// 2-tier approval, cancel, revision, resubmit
app.post('/api/leaves/:id/action', requireAuth, async (req: AuthRequest, res) => {
  try {
    const requestId = Number(req.params.id);
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const { action, comment, updatedFields } = req.body as {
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
      comment?: string;
      updatedFields?: {
        startDate?: string;
        endDate?: string;
        startPeriod?: DayPeriod;
        endPeriod?: DayPeriod;
        reason?: string;
        contactInfo?: string;
        replacementEmployeeId?: number | null;
      };
    };

    const result = await actOnLeaveRequest({
      requestId,
      action,
      comment: comment ?? '',
      actorUser: { id: user.id, email: user.email, displayName: user.displayName },
      updatedFields,
    });
    res.json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'ไม่สามารถดำเนินการกับใบลาได้';
    res.status(400).json({ error: message });
  }
});

// Download / view attachment
app.get('/api/attachments/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const row = await getAttachmentData(Number(req.params.id));
    if (!row) {
      res.status(404).json({ error: 'ไม่พบเอกสารแนบ' });
      return;
    }
    res.json({ attachment: row });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'ไม่สามารถดึงเอกสารได้';
    res.status(500).json({ error: message });
  }
});

// Employees CRUD & Balance Adjustment
app.post('/api/employees', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const b = req.body;
    const [created] = await db
      .insert(employees)
      .values({
        employeeCode: b.employeeCode,
        prefix: b.prefix,
        firstName: b.firstName,
        lastName: b.lastName,
        email: b.email ?? '',
        phone: b.phone ?? '',
        employmentTypeId: Number(b.employmentTypeId),
        departmentId: Number(b.departmentId),
        positionId: Number(b.positionId),
        startDate: b.startDate,
        contractEndDate: b.contractEndDate || null,
        employmentStatus: b.employmentStatus || 'active',
        photoUrl: typeof b.photoUrl === 'string' ? b.photoUrl : '',
      })
      .returning();

    // Auto-create fiscal year 2570 balances from active policies for this employment type
    const policies = await db
      .select()
      .from(leavePolicies)
      .where(
        and(
          eq(leavePolicies.employmentTypeId, created.employmentTypeId),
          eq(leavePolicies.isActive, true),
        ),
      );
    if (policies.length > 0) {
      await db.insert(leaveBalances).values(
        policies.map((p) => ({
          employeeId: created.id,
          leaveTypeId: p.leaveTypeId,
          fiscalYear: 2570,
          entitledDays: p.annualQuota,
          carriedDays: 0,
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: 0,
          adjustmentReason: '',
        })),
      );
    }

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'CREATE_EMPLOYEE',
      entityType: 'employee',
      entityId: created.employeeCode,
      details: `เพิ่มบุคลากรใหม่: ${created.prefix}${created.firstName} ${created.lastName}`,
    });

    res.json({ employee: created });
  } catch (error: unknown) {
    console.error('Create employee failed:', error);
    res.status(400).json({ error: 'ไม่สามารถเพิ่มบุคลากรได้ (รหัสพนักงานอาจซ้ำ)' });
  }
});

app.put('/api/employees/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const b = req.body;
    const updateValues: Record<string, unknown> = {
      prefix: b.prefix,
      firstName: b.firstName,
      lastName: b.lastName,
      email: b.email ?? '',
      phone: b.phone ?? '',
      employmentTypeId: Number(b.employmentTypeId),
      departmentId: Number(b.departmentId),
      positionId: Number(b.positionId),
      startDate: b.startDate,
      contractEndDate: b.contractEndDate || null,
      employmentStatus: b.employmentStatus || 'active',
    };
    if (typeof b.photoUrl === 'string') {
      updateValues.photoUrl = b.photoUrl;
    }

    const [updated] = await db
      .update(employees)
      .set(updateValues)
      .where(eq(employees.id, id))
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'UPDATE_EMPLOYEE',
      entityType: 'employee',
      entityId: updated.employeeCode,
      details: `แก้ไขข้อมูลบุคลากร: ${updated.prefix}${updated.firstName} ${updated.lastName}`,
    });

    res.json({ employee: updated });
  } catch (error: unknown) {
    console.error('Update employee failed:', error);
    res.status(400).json({ error: 'ไม่สามารถแก้ไขข้อมูลบุคลากรได้' });
  }
});

app.post('/api/employees/:id/photo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const { photoUrl } = req.body as { photoUrl: string };
    const [updated] = await db
      .update(employees)
      .set({ photoUrl: photoUrl || '' })
      .where(eq(employees.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบข้อมูลบุคลากร' });
      return;
    }
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'UPDATE_EMPLOYEE_PHOTO',
      entityType: 'employee',
      entityId: updated.employeeCode,
      details: `อัปเดตรูปถ่ายเจ้าหน้าที่: ${updated.prefix}${updated.firstName} ${updated.lastName}`,
    });
    res.json({ employee: updated });
  } catch (error: unknown) {
    console.error('Update photo failed:', error);
    res.status(400).json({ error: 'ไม่สามารถอัปเดตรูปถ่ายได้' });
  }
});

app.post('/api/leave-balances/adjust', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const { employeeId, leaveTypeId, fiscalYear, adjustedDays, carriedDays, reason } = req.body as {
      employeeId: number;
      leaveTypeId: number;
      fiscalYear: number;
      adjustedDays: number;
      carriedDays: number;
      reason: string;
    };
    if (!reason || !reason.trim()) {
      res.status(400).json({ error: 'กรุณาระบุเหตุผลการปรับยอดสิทธิวันลา' });
      return;
    }

    const existing = await db
      .select()
      .from(leaveBalances)
      .where(
        and(
          eq(leaveBalances.employeeId, Number(employeeId)),
          eq(leaveBalances.leaveTypeId, Number(leaveTypeId)),
          eq(leaveBalances.fiscalYear, Number(fiscalYear)),
        ),
      );

    let balance;
    if (existing[0]) {
      [balance] = await db
        .update(leaveBalances)
        .set({
          adjustedDays: Number(adjustedDays),
          carriedDays: Number(carriedDays),
          adjustmentReason: reason.trim(),
        })
        .where(eq(leaveBalances.id, existing[0].id))
        .returning();
    } else {
      [balance] = await db
        .insert(leaveBalances)
        .values({
          employeeId: Number(employeeId),
          leaveTypeId: Number(leaveTypeId),
          fiscalYear: Number(fiscalYear),
          entitledDays: 0,
          carriedDays: Number(carriedDays),
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: Number(adjustedDays),
          adjustmentReason: reason.trim(),
        })
        .returning();
    }

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'ADJUST_LEAVE_BALANCE',
      entityType: 'leave_balance',
      entityId: `${employeeId}-${leaveTypeId}-${fiscalYear}`,
      details: `ปรับยอดวันลา (สะสม=${carriedDays}, ปรับเพิ่ม/ลด=${adjustedDays}) เหตุผล: ${reason}`,
    });

    res.json({ balance });
  } catch (error: unknown) {
    console.error('Adjust leave balance failed:', error);
    res.status(400).json({ error: 'ไม่สามารถปรับยอดวันลาได้' });
  }
});

// Departments (Sub-units) CRUD
app.post('/api/departments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const { code, nameTh, description, minStaffRequired } = req.body;
    const [created] = await db
      .insert(departments)
      .values({
        code,
        nameTh,
        description: description ?? '',
        minStaffRequired: Number(minStaffRequired) || 1,
      })
      .returning();
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'CREATE_DEPARTMENT',
      entityType: 'department',
      entityId: created.code,
      details: `เพิ่มกลุ่มงานย่อย: ${created.nameTh} (ขั้นต่ำ ${created.minStaffRequired} คน)`,
    });
    res.json({ department: created });
  } catch (error: unknown) {
    console.error('Create department failed:', error);
    res.status(400).json({ error: 'ไม่สามารถเพิ่มกลุ่มงานย่อยได้' });
  }
});

app.put('/api/departments/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const { nameTh, description, minStaffRequired, isActive } = req.body;
    const [updated] = await db
      .update(departments)
      .set({
        nameTh,
        description: description ?? '',
        minStaffRequired: Number(minStaffRequired) || 1,
        isActive: isActive !== false,
      })
      .where(eq(departments.id, id))
      .returning();
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'UPDATE_DEPARTMENT',
      entityType: 'department',
      entityId: updated.code,
      details: `แก้ไขกลุ่มงานย่อย: ${updated.nameTh} (ขั้นต่ำ ${updated.minStaffRequired} คน)`,
    });
    res.json({ department: updated });
  } catch (error: unknown) {
    console.error('Update department failed:', error);
    res.status(400).json({ error: 'ไม่สามารถแก้ไขกลุ่มงานย่อยได้' });
  }
});

// Leave Policies Management
app.post('/api/policies', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const b = req.body;
    const [created] = await db
      .insert(leavePolicies)
      .values({
        employmentTypeId: Number(b.employmentTypeId),
        leaveTypeId: Number(b.leaveTypeId),
        annualQuota: Number(b.annualQuota),
        paidLeaveQuota: Number(b.paidLeaveQuota),
        carryForwardLimit: Number(b.carryForwardLimit) || 0,
        minServiceMonths: Number(b.minServiceMonths) || 0,
        paidStatus: b.paidStatus || 'paid',
        requireDocument: Boolean(b.requireDocument),
        documentRuleNote: b.documentRuleNote || 'ไม่บังคับ',
        effectiveFrom: b.effectiveFrom,
        effectiveTo: b.effectiveTo || null,
        policyReference: b.policyReference || '',
        isActive: true,
        updatedBy: user.email,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'CREATE_LEAVE_POLICY',
      entityType: 'leave_policy',
      entityId: String(created.id),
      details: `สร้างนโยบายสิทธิการลาใหม่ (ประเภทจ้าง ID ${created.employmentTypeId}, ประเภทลา ID ${created.leaveTypeId}, สิทธิ ${created.annualQuota} วัน, มีผล ${created.effectiveFrom})`,
    });
    res.json({ policy: created });
  } catch (error: unknown) {
    console.error('Create policy failed:', error);
    res.status(400).json({ error: 'ไม่สามารถสร้างนโยบายสิทธิการลาได้' });
  }
});

app.put('/api/policies/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const b = req.body;
    const [updated] = await db
      .update(leavePolicies)
      .set({
        annualQuota: Number(b.annualQuota),
        paidLeaveQuota: Number(b.paidLeaveQuota),
        carryForwardLimit: Number(b.carryForwardLimit) || 0,
        minServiceMonths: Number(b.minServiceMonths) || 0,
        paidStatus: b.paidStatus || 'paid',
        requireDocument: Boolean(b.requireDocument),
        documentRuleNote: b.documentRuleNote || 'ไม่บังคับ',
        effectiveFrom: b.effectiveFrom,
        effectiveTo: b.effectiveTo || null,
        policyReference: b.policyReference || '',
        isActive: b.isActive !== false,
        updatedBy: user.email,
      })
      .where(eq(leavePolicies.id, id))
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'UPDATE_LEAVE_POLICY',
      entityType: 'leave_policy',
      entityId: String(updated.id),
      details: `แก้ไขนโยบายสิทธิการลา ID ${updated.id}: สิทธิ ${updated.annualQuota} วัน / รับค่าจ้าง ${updated.paidLeaveQuota} วัน / อ้างอิง: ${updated.policyReference}`,
    });
    res.json({ policy: updated });
  } catch (error: unknown) {
    console.error('Update policy failed:', error);
    res.status(400).json({ error: 'ไม่สามารถแก้ไขนโยบายสิทธิการลาได้' });
  }
});

// Leave Types CRUD
app.post('/api/leave-types', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const b = req.body;
    const [created] = await db
      .insert(leaveTypes)
      .values({
        code: b.code,
        nameTh: b.nameTh,
        colorHex: b.colorHex || '#0D9488',
        countWeekends: Boolean(b.countWeekends),
        deductsBalance: Boolean(b.deductsBalance),
        sortOrder: Number(b.sortOrder) || 99,
      })
      .returning();
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'CREATE_LEAVE_TYPE',
      entityType: 'leave_type',
      entityId: created.code,
      details: `เพิ่มประเภทการลา: ${created.nameTh}`,
    });
    res.json({ leaveType: created });
  } catch (error: unknown) {
    console.error('Create leave type failed:', error);
    res.status(400).json({ error: 'ไม่สามารถเพิ่มประเภทการลาได้' });
  }
});

// Work Calendar Holidays
app.post('/api/holidays', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const { holidayDate, nameTh, holidayType, fiscalYear } = req.body;
    const [created] = await db
      .insert(workCalendar)
      .values({
        holidayDate,
        nameTh,
        holidayType: holidayType || 'public',
        fiscalYear: Number(fiscalYear) || 2570,
      })
      .returning();
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'ADD_HOLIDAY',
      entityType: 'work_calendar',
      entityId: created.holidayDate,
      details: `เพิ่มวันหยุด: ${created.holidayDate} (${created.nameTh})`,
    });
    res.json({ holiday: created });
  } catch (error: unknown) {
    console.error('Add holiday failed:', error);
    res.status(400).json({ error: 'ไม่สามารถเพิ่มวันหยุดได้ (วันที่อาจซ้ำ)' });
  }
});

app.delete('/api/holidays/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.delete(workCalendar).where(eq(workCalendar.id, Number(req.params.id)));
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('Delete holiday failed:', error);
    res.status(400).json({ error: 'ไม่สามารถลบวันหยุดได้' });
  }
});

// System Settings (Approver names/positions)
app.post('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? '',
    );
    const entries = Object.entries(req.body as Record<string, string>);
    for (const [key, value] of entries) {
      await db
        .insert(systemSettings)
        .values({ settingKey: key, settingValue: String(value) })
        .onConflictDoUpdate({
          target: systemSettings.settingKey,
          set: { settingValue: String(value), updatedAt: new Date() },
        });
    }
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'UPDATE_SYSTEM_SETTINGS',
      entityType: 'system_settings',
      entityId: 'approvers',
      details: `อัปเดตรายชื่อผู้มีอำนาจอนุมัติและตั้งค่าระบบ`,
    });
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('Save settings failed:', error);
    res.status(500).json({ error: 'ไม่สามารถบันทึกการตั้งค่าระบบได้' });
  }
});

// Mark notifications read
app.post('/api/notifications/read-all', requireAuth, async (_req: AuthRequest, res) => {
  try {
    await db.update(notifications).set({ isRead: true });
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('Failed to mark notifications read:', error);
    res.status(500).json({ error: 'ไม่สามารถอัปเดตการแจ้งเตือนได้' });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Surin Hospital Leave Management server listening on 0.0.0.0:${port}`);
  });
}

startServer();
