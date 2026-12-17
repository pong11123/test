import type { DayPeriod, LeaveStatus, UserRole } from '../shared/leaveCalculations.ts';

export interface UserPermissions {
  canSubmitLeave: boolean;
  canApproveHead: boolean;
  canApproveFinal: boolean;
  canManageStaff: boolean;
  canManagePolicies: boolean;
  canManagePermissions: boolean;
  canViewAllReports: boolean;
}

export interface AppUser extends UserPermissions {
  id: number;
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  employeeId: number | null;
  departmentId: number | null;
  status: 'active' | 'pending' | 'suspended';
  createdAt?: string;
  updatedAt?: string;
}

export interface EmploymentType {
  id: number;
  code: string;
  nameTh: string;
  nameEn: string;
  regulationSummary: string;
  isActive: boolean;
  sortOrder: number;
}

export interface Department {
  id: number;
  code: string;
  nameTh: string;
  description: string;
  minStaffRequired: number;
  isActive: boolean;
}

export interface Position {
  id: number;
  titleTh: string;
  levelName: string;
  isActive: boolean;
}

export interface Employee {
  id: number;
  employeeCode: string;
  prefix: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  employmentTypeId: number;
  departmentId: number;
  positionId: number;
  startDate: string;
  contractEndDate: string | null;
  employmentStatus: string;
  photoUrl?: string;
}

export interface LeaveType {
  id: number;
  code: string;
  nameTh: string;
  colorHex: string;
  countWeekends: boolean;
  deductsBalance: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface LeavePolicy {
  id: number;
  employmentTypeId: number;
  leaveTypeId: number;
  annualQuota: number;
  paidLeaveQuota: number;
  carryForwardLimit: number;
  minServiceMonths: number;
  paidStatus: 'paid' | 'unpaid' | 'conditional';
  requireDocument: boolean;
  documentRuleNote: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  policyReference: string;
  isActive: boolean;
  updatedBy: string;
}

export interface LeaveBalance {
  id: number;
  employeeId: number;
  leaveTypeId: number;
  fiscalYear: number;
  entitledDays: number;
  carriedDays: number;
  usedDays: number;
  pendingDays: number;
  adjustedDays: number;
  adjustmentReason: string;
}

export interface LeaveRequest {
  id: number;
  requestNo: string;
  employeeId: number;
  departmentId?: number;
  ownerUid?: string;
  leaveTypeId: number;
  policyId: number | null;
  startDate: string;
  endDate: string;
  startPeriod: DayPeriod;
  endPeriod: DayPeriod;
  totalDays: number;
  reason: string;
  contactInfo: string;
  replacementEmployeeId: number | null;
  attachmentPath: string;
  status: LeaveStatus;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveApproval {
  id: number;
  leaveRequestId: number;
  employeeId?: number;
  departmentId?: number;
  ownerUid?: string;
  stepLevel: number;
  approverUserId: number | null;
  approverUid?: string;
  approverName: string;
  approverPosition: string;
  action: string;
  comment: string;
  manpowerSnapshot?: string;
  manpowerRemaining?: number;
  manpowerMinRequired?: number;
  actedAt: string;
}

export interface LeaveAttachmentMeta {
  id: number;
  leaveRequestId: number;
  ownerUid?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
}

export interface WorkCalendarHoliday {
  id: number;
  holidayDate: string;
  nameTh: string;
  holidayType: string;
  fiscalYear: number;
}

export interface NotificationItem {
  id: number;
  targetRole: string;
  targetEmployeeId: number | null;
  targetUid?: string | null;
  title: string;
  message: string;
  isRead: boolean;
  relatedRequestId: number | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorUserId: number | null;
  actorUid?: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface BootstrapData {
  currentUser: AppUser | null;
  allUserAccounts?: AppUser[];
  needsSeed?: boolean;
  employmentTypes: EmploymentType[];
  departments: Department[];
  positions: Position[];
  employees: Employee[];
  leaveTypes: LeaveType[];
  leavePolicies: LeavePolicy[];
  leaveBalances: LeaveBalance[];
  leaveRequests: LeaveRequest[];
  leaveApprovals: LeaveApproval[];
  leaveAttachments: LeaveAttachmentMeta[];
  workCalendar: WorkCalendarHoliday[];
  notifications: NotificationItem[];
  systemSettings: Record<string, string>;
  auditLogs: AuditLogItem[];
}

export interface ManpowerCheckResult {
  departmentName: string;
  totalDeptStaff: number;
  overlappingCount: number;
  remainingStaff: number;
  minRequired: number;
  isBelowMinimum: boolean;
  hasSelfOverlap: boolean;
  overlappingColleagues: Array<{
    id: number;
    fullName: string;
    employeeCode: string;
  }>;
}
