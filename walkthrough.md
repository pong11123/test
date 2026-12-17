# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Self-Registration Staff Binding | `firestore.rules` | 421 | Self-registering users were restricted to the `staff` role but could supply an arbitrary `employeeId` or `departmentId` on account creation, potentially exposing another employee's contact details or leave records. | High | Fixed | Enforced `employeeId == null` and `departmentId == null` for all non-admin self-registrations so only an administrator can link accounts to staff profiles. |
| Cross-Employee Leave Creation | `firestore.rules` | 550 | Active non-privileged members could submit a `leaveRequests` document targeting another employee's `employeeId` if calling Firestore directly outside the UI. | High | Fixed | Restricted `leaveRequests` creation for regular staff so `incoming().employeeId` must match their own linked `userAccount().employeeId`. |
| Approval History Spoofing | `firestore.rules` | 611 | Regular staff owners could write a `leaveApprovals` entry with `stepLevel` 1 or 2 or an `approved` action if bypassing the UI, and the `'edited'` action needed explicit schema allowance. | Medium | Fixed | Added `'edited'` to allowed actions and restricted non-reviewers to `stepLevel == 0` with `'submitted'`, `'cancelled'`, or `'edited'` actions only. |
| Unsafe Attachment & Photo Data URLs | `firestore.rules`, `src/components/StaffAvatar.tsx`, `src/components/ApprovalsView.tsx`, `src/components/LeaveRequestFormView.tsx` | 190, 336, 43, 145, 191 | Uploaded attachment sizes (up to 2 MB) exceeded the Firestore 500 KB/700 KB rule bound, and `photoUrl` / `fileData` lacked strict base64 image/PDF MIME validation on both rules and client rendering/download. | Medium | Fixed | Restricted attachment uploads to PDF/PNG/JPG/WebP under 450 KB, enforced strict base64 image/PDF regexes in Firestore rules, and sanitized data URLs before rendering or downloading. |
| Legacy Role-Switch Route | `server.ts`, `src/lib/firebaseDb.ts` | 61, 962 | A leftover `/api/session/profile` route allowed authenticated test sessions to toggle roles locally. | Medium | Fixed | Removed `/api/session/profile` from `firebaseDb.ts` and locked the Express fallback route to HTTP 403. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase Web Config & Keys | `firebase-applet-config.json`, `src/lib/firebase.ts` | Contains only standard public Firebase web client configuration; access is enforced server-side by Firebase Authentication and Cloud Firestore Security Rules. |
| PII Isolation | `firestore.rules`, `src/lib/firebaseDb.ts` | Staff phone numbers and email addresses are separated into `employeeContacts`, readable only by reviewers, staff managers, or the linked staff member themselves. |
| Admin Escalation Protection | `firestore.rules` | Admin privileges require either the verified bootstrap email (`pong088078@gmail.com`) or an explicit server-checked marker document in `/admins/{uid}` writable only by existing admins. |
| XSS & Safe Rendering | `src/components/*` | All user-provided text (reasons, names, comments) renders strictly through React JSX text bindings with no raw HTML injection. |
| Dependency Audit | `package.json`, `bun.lock` | Checked via `bun audit`; only 1 moderate dev-server-only advisory exists in `esbuild` (`drizzle-kit` / `tsx` / `vite` dev chain), which is not bundled into production static builds. |

## PoC Verification

### Self-Registration Employee Impersonation Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Field Constraint on Account Creation |
| Impact | High |
| Affected File | `firestore.rules:421` |
| Test Scenario | Newly registered user signs in via Firebase Auth and writes `/userAccounts/{uid}` with `role: "staff"`, `employeeId: 1`, `departmentId: 1` to access employee #1's `employeeContacts` and `leaveRequests`. |

#### How It Was Fixed
Added explicit null checks for `employeeId` and `departmentId` inside the non-admin `allow create` branch of `userAccounts` in `firestore.rules`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Self-registered user sends a `setDoc` to `/userAccounts/{uid}` containing `employeeId: 1`. | Request enters Firestore Security Rules |
| 2 | `firestore.rules:421` evaluates non-admin creation rules; `(!('employeeId' in incoming()) || incoming().employeeId == null)` evaluates to `false`. | Rule rejects document write |
| 3 | Account remains unlinked until an Admin explicitly updates it via `/api/users` (`UserPermissionsView`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Newly registered users cannot bind themselves to existing staff records or read other employees' private contact data.

### Forged Approval Entry via Direct Firestore Write

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Step-Level & Action Restriction |
| Impact | Medium |
| Affected File | `firestore.rules:611` |
| Test Scenario | Authenticated staff user sends a `setDoc` to `/leaveApprovals/{id}` with `ownerUid: auth.uid`, `stepLevel: 2`, and `action: "approved"`. |

#### How It Was Fixed
Restricted non-reviewer `leaveApprovals` creation to `stepLevel == 0` and only owner lifecycle actions (`'submitted'`, `'cancelled'`, `'edited'`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Staff user submits `stepLevel: 2, action: "approved"` to `/leaveApprovals/{id}`. | Request enters Firestore Security Rules |
| 2 | `isReviewer()` is `false`; the fallback owner check at `firestore.rules:613` checks `incoming().stepLevel == 0 && incoming().action in ['submitted', 'cancelled', 'edited']`, which evaluates to `false`. | Rule rejects forged approval log |
| 3 | Only verified Head/Approver/Admin accounts can write Step 1 and Step 2 approval entries. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Regular staff users cannot forge Step 1 or Step 2 approval records in the audit trail.

### Unsafe Attachment MIME Type & URL Handling

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Attachment MIME & Oversized Upload |
| Impact | Medium |
| Affected File | `firestore.rules:336`, `src/components/ApprovalsView.tsx:145`, `src/components/LeaveRequestFormView.tsx:191` |
| Test Scenario | User attempts to upload an HTML/SVG payload (`data:text/html;base64,...`) or an oversized 1.8 MB attachment. |

#### How It Was Fixed
Enforced an explicit image/PDF allowlist and 450 KB cap in `LeaveRequestFormView.tsx`, added strict MIME and base64 regex validation in `firestore.rules`, and validated the data URL prefix in `ApprovalsView.tsx` and `StaffAvatar.tsx` before rendering or downloading.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User selects an `.html` file or 1.8 MB file in the leave form. | Rejected at `LeaveRequestFormView.tsx:191` |
| 2 | Even if sent directly to Firestore, `firestore.rules:336` rejects any `mimeType` outside PDF/PNG/JPG/WebP or `fileData` not matching the base64 regex. | Rejected by Firestore Rules |
| 3 | `ApprovalsView.tsx:145` re-validates the base64 prefix before triggering `<a download>`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only safe PDF or raster image attachments within Firestore size limits can be uploaded, stored, or downloaded.
