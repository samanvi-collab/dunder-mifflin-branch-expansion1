# BranchConnect Security Specification

## 1. Data Invariants

1. **Authenticated & Email-Verified Access Only**: Unauthenticated requests and unverified email accounts must be denied all read and write access across `branches`, `branchCounters`, and `system`.
2. **Branch Identity Integrity**: Every document in `branches/{branchId}` must have `branchId` matching the document ID and conforming to `^[A-Z]{3}-[0-9]{2}$`.
3. **Registration-Only Status**: `status` must always equal `"active"`. Connectivity states (`"online"`, `"offline"`, etc.) are forbidden in `status`.
4. **Strict Schema & No Shadow Fields**: Only declared keys (`branchId`, `name`, `city`, `status`, `createdAt`, `lastSeen`, `createdBy`) are allowed on `branches/{branchId}`.
5. **Temporal & Creator Immutability**: `createdAt` and `createdBy` must equal `request.time` and `request.auth.uid` on creation and can never be modified on update. `lastSeen` must equal `request.time` on creation and every update.
6. **Monotonic Transaction Counters**: `branchCounters/{prefix}` documents must use 3-letter uppercase prefixes (`^[A-Z]{3}$`), allow `get` only (no `list`, no `delete`), and only increment `lastNumber` strictly monotonically (`incoming.lastNumber > existing.lastNumber`) up to `99`.

## 2. The "Dirty Dozen" Attack Payloads

1. **Unauthenticated Branch Read**: Anonymous client queries `branches` -> `PERMISSION_DENIED`.
2. **Unverified Email Create**: Authenticated user with `email_verified: false` attempts to create `branches/HYD-01` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Verified user sends `{ branchId: "HYD-01", name: "Hyderabad", city: "Hyderabad", status: "active", isAdmin: true, ... }` -> `PERMISSION_DENIED`.
4. **Connectivity Status Poisoning**: Verified user sends `status: "offline"` or `status: "online"` on create or update -> `PERMISSION_DENIED`.
5. **Mismatched Document ID & Field**: Creating `branches/HYD-01` with `branchId: "CHE-01"` -> `PERMISSION_DENIED`.
6. **Malformed Branch ID Injection**: Creating `branches/hyderabad-999-poison` -> `PERMISSION_DENIED`.
7. **Spoofed Creator UID**: Creating `branches/HYD-01` with `createdBy: "other-user-uid"` -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Spoofing**: Creating `branches/HYD-01` with client-supplied `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Mutation**: Updating `createdAt`, `createdBy`, `branchId`, or `city` on an existing branch -> `PERMISSION_DENIED`.
10. **Unauthorized Rename**: Non-creator attempts to update `name` on `branches/BLR-01` -> `PERMISSION_DENIED`.
11. **Counter Rollback Attack**: Updating `branchCounters/MUM` to decrement `lastNumber` from `2` to `1` -> `PERMISSION_DENIED`.
12. **Blanket Unfiltered List / Counter Scraping**: Listing `branchCounters` or `system`, or listing `branches` without matching `status == "active"` -> `PERMISSION_DENIED`.
