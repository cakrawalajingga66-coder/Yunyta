# Security Specification — SIMULASI UJIAN MATEMATIKA XI

## 1. Data Invariants
1. **No Answer Keys on Client**: Answer keys and step-by-step solutions (pages 5–11 of source PDF) are stored exclusively on the Express backend and never serialized into student responses or Firestore student-readable paths.
2. **Strict Admin Ownership on Firestore**: Only the verified administrator (`request.auth.token.email == 'cakrawalajingga66@gmail.com'` with `email_verified == true`, or documented in `/admins/{uid}`) may read or write `/exam_config`, `/exam_students`, and `/exam_audit_logs`.
3. **Zero Blanket Reads / List Scraping**: Every `read` (`get` and `list`) rule explicitly verifies `isAdmin()` (or `isOwner(uid)` for `/admins/{uid}`), preventing unauthorized Firestore queries.
4. **Strict Payload & Size Bounds**: Every string field enforces `.size() <= max`, IDs match `^[a-zA-Z0-9_\-]+$`, timestamps match `request.time`, and `keys().hasOnly(...)` blocks shadow fields.
5. **Immutable Audit Logs**: `/exam_audit_logs/{logId}` documents cannot be updated or deleted once created.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/exam_students/XI01` -> DENIED.
2. Unauthenticated write on `/exam_config/main` -> DENIED.
3. Unverified email spoofing admin email (`email_verified: false`) -> DENIED.
4. Non-admin authenticated user creating `/admins/{uid}` with `role: "admin"` -> DENIED.
5. Shadow field injection `{ ...validStudent, isHacked: true }` -> DENIED via `keys().hasOnly(...)`.
6. Oversized document ID (`XI01` + 200 chars) -> DENIED via `isValidId()`.
7. Oversized string in `name` (> 120 chars) -> DENIED via `.size() <= 120`.
8. Invalid status enum (`status: "cheated_bypass"`) -> DENIED.
9. Client-forged timestamp (`updatedAt != request.time`) -> DENIED.
10. Modifying immutable `createdAt` or `ownerUid` on update -> DENIED.
11. Updating or deleting `/exam_audit_logs/{logId}` -> DENIED (`allow update, delete: if false`).
12. `list` query on `/exam_students` by non-admin -> DENIED.
