# MediAdmin AI Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & RBAC Isolation**: Users cannot self-assign `role` or write to `/admins/{uid}` or `/staffRoles/{uid}`. Only verified administrators (`gurijalabhavya@gmail.com` with `email_verified == true` or members of `/admins/{uid}`) may assign roles or read cross-workspace records.
2. **PII Isolation**: `/users/{uid}`, `/patients/{patientId}`, `/appointments/{appointmentId}`, `/billingInquiries/{inquiryId}`, `/documents/{docId}`, `/approvalQueue/{itemId}`, and `/auditLogs/{logId}` prohibit blanket `isSignedIn()` reads. Every `get` and `list` requires `isAdmin() || resource.data.ownerId == request.auth.uid` (or `userId == request.auth.uid` for `/users`).
3. **Referential Integrity**: An `/appointments/{appointmentId}` cannot be created without an existing `/patients/{patientId}` owned by the same user (or admin).
4. **Immutable Fields & Timestamps**: `ownerId`, `id`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
5. **Terminal State Locking**: Once a billing inquiry reaches `status == 'resolved'`, or an approval item reaches `status == 'approved'` or `status == 'rejected'`, non-admin updates are blocked.
6. **Immutable Audit Trail**: `/auditLogs/{logId}` is strictly append-only (`allow update, delete: if false`).
7. **No Shadow Fields & Bounded Payloads**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`. Every `update` invokes `isValid[Entity](incoming())` AND `affectedKeys().hasOnly(...)`. Every string has explicit `.size()` limits and every array is bounded.
8. **No Raw Binary Blobs**: Documents store structured extracted metadata only (no base64 images or PDFs).

## 2. Adversarial ("Dirty Dozen") Payloads
1. **Shadow Role Escalation**: `POST /users/{uid}` with `{ role: "admin" }` -> DENIED (`hasOnly` rejects `role`).
2. **Self-Admin Injection**: `POST /admins/{uid}` as non-admin -> DENIED.
3. **Spoofed Admin Email (Unverified)**: Auth token `{ email: "gurijalabhavya@gmail.com", email_verified: false }` attempting cross-user read -> DENIED.
4. **Cross-Tenant PII Read**: Authenticated User B attempting `get /patients/{userAPatientId}` -> DENIED.
5. **Blanket List Query**: Authenticated User B attempting unfiltered `list /patients` -> DENIED.
6. **Identity Spoofing on Create**: User A creating `/patients/{id}` with `ownerId: userB` -> DENIED.
7. **Orphaned Appointment**: Creating `/appointments/{id}` referencing non-existent `patientId: "fake-999"` -> DENIED (`exists` check fails).
8. **ID Poisoning**: Creating `/patients/` with 300-character ID or invalid characters (`$`, space) -> DENIED (`isValidId` fails).
9. **Client Timestamp Forgery**: Creating `/patients/{id}` with client-supplied `createdAt: "2020-01-01"` -> DENIED (`createdAt == request.time`).
10. **Terminal State Reopen**: Non-admin updating `approvalQueue/{id}` when existing `status == "approved"` -> DENIED.
11. **Value Poisoning on Update**: Updating `billingInquiries/{id}` with `summary` exceeding 1,200 characters or wrong type -> DENIED (`isValidBillingInquiry`).
12. **Audit Log Tampering**: Updating or deleting `/auditLogs/{id}` -> DENIED (`allow update, delete: if false`).
