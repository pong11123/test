# Phase 0: Security Specification — Surin Hospital Leave Management System

## 1. Data Invariants
1. A `UserAccount` (`/userAccounts/{uid}`) document ID MUST equal `request.auth.uid`, and its `uid` field MUST equal `request.auth.uid`. Non-admin registrants MUST NOT assign themselves `role != 'staff'` or elevated permission booleans (`canApproveHead`, `canApproveFinal`, `canManageStaff`, `canManagePolicies`, `canManagePermissions`, `canViewAllReports`).
2. `AdminMarker` (`/admins/{uid}`) may ONLY be created/deleted by existing admins or the bootstrapped project admin (`pong088078@gmail.com` with verified email).
3. Personal contact PII (`email`, `phone`) for hospital employees MUST reside in `/employeeContacts/{empId}` separately from the non-PII `/employees/{empId}` directory, readable only by reviewers, staff managers, admins, or the linked employee.
4. Every `LeaveRequest` (`/leaveRequests/{requestId}`) MUST set `ownerUid == request.auth.uid` on creation, start in `'draft'` or `'pending_head'` status, and use server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
5. Terminal `LeaveRequest` states (`approved`, `rejected`, `cancelled`) MUST block subsequent updates from non-admin users. Only `head` / `approver` / `admin` may perform tier-1 and tier-2 approval transitions, strictly constrained to allowed `affectedKeys()`.
6. Master tables (`employmentTypes`, `departments`, `positions`, `leaveTypes`, `leavePolicies`, `workCalendar`, `systemSettings`) may only be modified by users with admin or policy/staff management permission.
7. `AuditLogItem` entries are append-only (`allow update, delete: if false;`) and MUST bind `actorUid == request.auth.uid` and `createdAt == request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Privilege Escalation on Registration**: Creating `/userAccounts/{uid}` with `role: 'admin'`, `canManagePermissions: true` as a standard registrant -> `PERMISSION_DENIED`.
2. **Ghost Field Injection (Shadow Update)**: Updating `/userAccounts/{uid}` with extra field `isSuperAdmin: true` -> `PERMISSION_DENIED`.
3. **Email Spoofing Attack**: Authenticating with unverified token (`email_verified: false`) claiming `pong088078@gmail.com` -> `PERMISSION_DENIED`.
4. **PII Directory Scraping**: Reading `/employeeContacts/{empId}` as a standard `staff` user linked to a different `employeeId` -> `PERMISSION_DENIED`.
5. **Unauthenticated Access**: Attempting `get` or `list` on `/employees` or `/leaveRequests` without `request.auth` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating a document with a 1.5KB junk document ID containing `/` or spaces -> `PERMISSION_DENIED`.
7. **Identity Spoofing on Leave Request**: Creating `/leaveRequests/{id}` with `ownerUid: 'other_uid'` -> `PERMISSION_DENIED`.
8. **State Shortcutting**: Creating `/leaveRequests/{id}` directly with `status: 'approved'` as a regular staff user -> `PERMISSION_DENIED`.
9. **Unauthorized Tier-2 Approval**: Updating another user's `/leaveRequests/{id}` from `pending_approver` to `approved` while holding `role: 'staff'` -> `PERMISSION_DENIED`.
10. **Terminal State Tampering**: Updating a `LeaveRequest` already in `status: 'approved'` as a non-admin -> `PERMISSION_DENIED`.
11. **Backdated Timestamp Forgery**: Creating `/leaveRequests/{id}` with client-supplied `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time` -> `PERMISSION_DENIED`.
12. **Audit Log Erasure**: Attempting `update` or `delete` on `/auditLogs/{logId}` -> `PERMISSION_DENIED`.
