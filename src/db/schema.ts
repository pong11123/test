import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. ประเภทการจ้างงาน 6 ประเภท (EMP01 - EMP06)
export const employmentTypes = pgTable('employment_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameTh: text('name_th').notNull(),
  nameEn: text('name_en').notNull(),
  regulationSummary: text('regulation_summary').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

// 2. กลุ่มงานและหน่วยงานย่อย (สำหรับตรวจสอบกำลังคน)
export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameTh: text('name_th').notNull(),
  description: text('description').notNull().default(''),
  minStaffRequired: integer('min_staff_required').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
});

// 3. ตำแหน่งบุคลากร
export const positions = pgTable('positions', {
  id: serial('id').primaryKey(),
  titleTh: text('title_th').notNull().unique(),
  levelName: text('level_name').notNull().default('ปฏิบัติการ'),
  isActive: boolean('is_active').notNull().default(true),
});

// 4. ทะเบียนบุคลากร
export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').notNull().unique(),
  prefix: text('prefix').notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  employmentTypeId: integer('employment_type_id')
    .references(() => employmentTypes.id)
    .notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  positionId: integer('position_id')
    .references(() => positions.id)
    .notNull(),
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  contractEndDate: text('contract_end_date'), // nullable YYYY-MM-DD
  employmentStatus: text('employment_status').notNull().default('active'), // active | probation | resigned
  photoUrl: text('photo_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. บัญชีผู้ใช้งานระบบ (เชื่อมโยง Firebase Auth UID และบทบาท RBAC)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  role: text('role').notNull().default('admin'), // staff | head | approver | admin
  employeeId: integer('employee_id').references(() => employees.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. ประเภทการลา
export const leaveTypes = pgTable('leave_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameTh: text('name_th').notNull(),
  colorHex: text('color_hex').notNull().default('#0D9488'),
  countWeekends: boolean('count_weekends').notNull().default(false),
  deductsBalance: boolean('deducts_balance').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

// 7. นโยบายสิทธิการลา (แยกตามประเภทการจ้างงาน + ประเภทการลา + วันที่มีผล)
export const leavePolicies = pgTable('leave_policies', {
  id: serial('id').primaryKey(),
  employmentTypeId: integer('employment_type_id')
    .references(() => employmentTypes.id)
    .notNull(),
  leaveTypeId: integer('leave_type_id')
    .references(() => leaveTypes.id)
    .notNull(),
  annualQuota: doublePrecision('annual_quota').notNull().default(0),
  paidLeaveQuota: doublePrecision('paid_leave_quota').notNull().default(0),
  carryForwardLimit: doublePrecision('carry_forward_limit').notNull().default(0),
  minServiceMonths: integer('min_service_months').notNull().default(0),
  paidStatus: text('paid_status').notNull().default('paid'), // paid | unpaid | conditional
  requireDocument: boolean('require_document').notNull().default(false),
  documentRuleNote: text('document_rule_note').notNull().default('ไม่บังคับ'),
  effectiveFrom: text('effective_from').notNull(), // YYYY-MM-DD
  effectiveTo: text('effective_to'), // nullable YYYY-MM-DD
  policyReference: text('policy_reference').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  updatedBy: text('updated_by').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. ยอดสิทธิการลาประจำปีงบประมาณ
export const leaveBalances = pgTable('leave_balances', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  leaveTypeId: integer('leave_type_id')
    .references(() => leaveTypes.id)
    .notNull(),
  fiscalYear: integer('fiscal_year').notNull(), // e.g., 2570 (Thai fiscal year)
  entitledDays: doublePrecision('entitled_days').notNull().default(0),
  carriedDays: doublePrecision('carried_days').notNull().default(0),
  usedDays: doublePrecision('used_days').notNull().default(0),
  pendingDays: doublePrecision('pending_days').notNull().default(0),
  adjustedDays: doublePrecision('adjusted_days').notNull().default(0),
  adjustmentReason: text('adjustment_reason').notNull().default(''),
});

// 9. รายการยื่นใบลา
export const leaveRequests = pgTable('leave_requests', {
  id: serial('id').primaryKey(),
  requestNo: text('request_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  leaveTypeId: integer('leave_type_id')
    .references(() => leaveTypes.id)
    .notNull(),
  policyId: integer('policy_id').references(() => leavePolicies.id),
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  endDate: text('end_date').notNull(), // YYYY-MM-DD
  startPeriod: text('start_period').notNull().default('full'), // full | morning | afternoon
  endPeriod: text('end_period').notNull().default('full'), // full | morning | afternoon
  totalDays: doublePrecision('total_days').notNull(),
  reason: text('reason').notNull(),
  contactInfo: text('contact_info').notNull().default(''),
  replacementEmployeeId: integer('replacement_employee_id').references(() => employees.id),
  attachmentPath: text('attachment_path').notNull().default(''),
  status: text('status').notNull().default('pending_head'),
  // Statuses: draft | pending_head | head_approved | pending_approver | approved | rejected | cancelled | revision_requested
  submittedAt: timestamp('submitted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 10. ประวัติการอนุมัติ (2 ระดับ)
export const leaveApprovals = pgTable('leave_approvals', {
  id: serial('id').primaryKey(),
  leaveRequestId: integer('leave_request_id')
    .references(() => leaveRequests.id)
    .notNull(),
  stepLevel: integer('step_level').notNull(), // 1 = หัวหน้ากลุ่มงาน, 2 = ผู้มีอำนาจอนุมัติ
  approverUserId: integer('approver_user_id').references(() => users.id),
  approverName: text('approver_name').notNull(),
  approverPosition: text('approver_position').notNull(),
  action: text('action').notNull(), // approved | rejected | revision_requested | submitted | cancelled
  comment: text('comment').notNull().default(''),
  manpowerSnapshot: text('manpower_snapshot').notNull().default(''),
  actedAt: timestamp('acted_at').defaultNow().notNull(),
});

// 11. เอกสารประกอบการลา
export const leaveAttachments = pgTable('leave_attachments', {
  id: serial('id').primaryKey(),
  leaveRequestId: integer('leave_request_id')
    .references(() => leaveRequests.id)
    .notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  fileSize: integer('file_size').notNull().default(0),
  fileData: text('file_data').notNull(), // base64 data URI
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

// 12. ปฏิทินวันทำการและวันหยุด
export const workCalendar = pgTable('work_calendar', {
  id: serial('id').primaryKey(),
  holidayDate: text('holiday_date').notNull().unique(), // YYYY-MM-DD
  nameTh: text('name_th').notNull(),
  holidayType: text('holiday_type').notNull().default('public'), // public | special
  fiscalYear: integer('fiscal_year').notNull(),
});

// 13. ผู้ปฏิบัติงานแทน
export const staffReplacements = pgTable('staff_replacements', {
  id: serial('id').primaryKey(),
  leaveRequestId: integer('leave_request_id')
    .references(() => leaveRequests.id)
    .notNull(),
  replacementEmployeeId: integer('replacement_employee_id')
    .references(() => employees.id)
    .notNull(),
  acknowledged: boolean('acknowledged').notNull().default(true),
  note: text('note').notNull().default(''),
});

// 14. การแจ้งเตือน
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  targetRole: text('target_role').notNull().default('all'),
  targetEmployeeId: integer('target_employee_id').references(() => employees.id),
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  relatedRequestId: integer('related_request_id').references(() => leaveRequests.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. ประวัติการทำรายการในระบบ (Audit Logs)
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. ตั้งค่าผู้มีอำนาจอนุมัติและระบบ
export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  settingValue: text('setting_value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const employeesRelations = relations(employees, ({ one }) => ({
  employmentType: one(employmentTypes, {
    fields: [employees.employmentTypeId],
    references: [employmentTypes.id],
  }),
  department: one(departments, {
    fields: [employees.departmentId],
    references: [departments.id],
  }),
  position: one(positions, {
    fields: [employees.positionId],
    references: [positions.id],
  }),
}));

export const leaveRequestsRelations = relations(leaveRequests, ({ one }) => ({
  employee: one(employees, {
    fields: [leaveRequests.employeeId],
    references: [employees.id],
  }),
  leaveType: one(leaveTypes, {
    fields: [leaveRequests.leaveTypeId],
    references: [leaveTypes.id],
  }),
  replacementEmployee: one(employees, {
    fields: [leaveRequests.replacementEmployeeId],
    references: [employees.id],
  }),
}));
