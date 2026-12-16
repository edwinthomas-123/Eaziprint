# Firestore Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Identity & Ownership**:
   - A `User` document at `/users/{userId}` can only be read (`get`), created, or updated by the authenticated owner (`request.auth.uid == userId`) or a verified super admin. Non-admins can never `list` `/users`.
   - A `Shop` document at `/shops/{shopId}` can only be created when `ownerId == request.auth.uid` and only updated by that shop owner (`resource.data.ownerId == request.auth.uid` or `shopId == request.auth.uid`) or a verified super admin. `ownerId` and `createdAt` are immutable.
   - `Order` documents at `/orders/{orderId}` can only be listed by a verified super admin, the owning customer (`customerId == request.auth.uid`), or the owning shop (`shopId == request.auth.uid`). Public/unauthenticated `list` queries on `/orders` are strictly forbidden.
   - `StoreOrder` documents at `/store_orders/{orderId}` can only be listed by a verified super admin, the owning customer (`customerId == request.auth.uid`), or the owning shop (`shopId == request.auth.uid`).
2. **Payment & Settlement Integrity**:
   - Non-admin clients cannot mark any `/orders/{orderId}` as `settlementStatus == 'SETTLED'` or `paymentStatus == 'PAID'` without a 64-char server cryptographic `paymentProof`, nor enable `testModeNoPayment` post-creation.
   - Non-admin shop owners cannot grant themselves paid `plan`/`subscription` tiers without a valid 64-char `subscription.serverProof` and `razorpayPaymentId`, nor modify `status`, `approvedAt`, `approvedBy`, `testDemoUntil`, `settlementHistory`, or `businessPlusPrice`.
3. **Privilege & Secret Isolation**:
   - `isSuperAdmin()` strictly requires `request.auth.token.email_verified == true`.
   - `/device_sessions` cannot be listed by non-admins (`allow list: if isSuperAdmin()`). Approving an `EZ-*` pairing code requires a verified signed-in user whose `uid` matches `request.auth.uid`.
   - `/shop_private_settings`, `/admin_roles`, `/admin_security`, `/payment_audit_logs`, `/processed_webhooks`, and `/platform_settings/*` (except public `announcement` `get`) deny public reads/writes.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Email Spoof**: Signed-in user with `email: "edwinmoothedan2006@gmail.com"`, `email_verified: false` reading `/payment_audit_logs` -> **MUST DENY**.
2. **Public Orders Scrape**: Unauthenticated or non-owner `list` on `/orders` -> **MUST DENY**.
3. **Unauthenticated Order Tampering**: Unauthenticated `update` on `/orders/{orderId}` changing `price` from `100` to `1` or overwriting `customerId` -> **MUST DENY**.
4. **Forged Paid Order Create**: Non-admin creating `/orders/{orderId}` with `paymentStatus: 'PAID'` or `settlementStatus: 'SETTLED'` without valid proof -> **MUST DENY**.
5. **Shop Settlement Tampering**: Shop owner updating own `/orders/{orderId}` to `settlementStatus: 'SETTLED'` or modifying `shops/{shopId}.settlementHistory` -> **MUST DENY**.
6. **Shadow Admin Approval on Shop Create**: Shop owner creating `/shops/{uid}` with `approvedBy: 'attacker'`, `testDemoUntil: 9999999999999`, or `plan: 'business_plus'` without payment proof -> **MUST DENY**.
7. **OwnerId Hijack on Shop Update**: Shop owner updating `/shops/{uid}` setting `ownerId: 'victim_uid'` -> **MUST DENY**.
8. **Users Collection Scrape / Cross-User Read**: Authenticated user A calling `list` on `/users` or `get` on `/users/{userB}` -> **MUST DENY**.
9. **Users Shadow / Wallet Exhaustion**: User A updating `/users/{userA}` with `walletBalance: 999999999` or shadow field `isAdmin: true` -> **MUST DENY**.
10. **Device Session Scraping**: Unauthenticated or shop owner calling `list` on `/device_sessions` to steal `oauthIdToken` or `orderJobJson` -> **MUST DENY**.
11. **Device Session Pairing Spoof**: Unauthenticated client updating `/device_sessions/EZ-1234` to `{ status: 'approved', uid: 'victim_uid', email: 'edwinmoothedan2006@gmail.com' }` -> **MUST DENY**.
12. **Store Order Customer Spoofing & ID Poisoning**: Signed-in user A creating `/store_orders/{id}` with `customerId: 'userB'`, or writing a 150-char junk document ID `/{150-chars}` -> **MUST DENY**.
