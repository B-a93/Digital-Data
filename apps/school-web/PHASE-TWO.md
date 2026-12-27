# Fee settlement, scholarships, marketer referrals and recurring commissions

## School finance workflow

1. In **Fees & payments**, an administrator or finance manager chooses the student. Their assigned fees display the actual receipt allocation and unpaid balance. Fee presets continue to autofill new charges.
2. Select **Mark paid** only after money is received. The server recalculates the exact unpaid amount under a school-level ledger lock. The receipt is linked to the selected charge and operation key; a retry cannot duplicate it. A stale amount is rejected. Prior receipts without a fee link are projected oldest-first, after explicit linked receipts, for display only. Refunds and waivers are included, and existing financial records are not rewritten.
3. An administrator approves a full or partial scholarship against a specific outstanding fee. A school-funded award creates a waiver, not income. An external sponsor award creates an unpaid commitment, with separate family and sponsor receipt actions. Sponsor commitments remain unpaid until actual receipts arrive. The student register identifies scholarships in the current term. Scholarships and linked receipts are included in a school backup.
4. Existing payment and fee correction controls remain available; no automatic bank transfer, charge or refund occurs. Scholarship awards are immutable, one per fee. Award reversal and bulk scholarship assignment are future enhancements; do not overwrite historical records. Teachers do not gain finance access.

## Marketer workflow

1. Owner opens **Marketers & commissions** and selects **Send activation email**. The existing SMTP service sends the secure invitation to the marketer's email. The owner sees the email attempt status; if it failed or was never sent, select **Resend invitation email** or share the copyable private link. It expires after seven days; reissue invalidates an unused link. Signup or sign-in must match the invited email and consume the single-use link. The account is then bound to its authenticated user ID.
2. Marketers open their dedicated dashboard and enter a school's name, region and contact details. They have no school workspace access or access to other marketers' records.
3. Owner verifies the introduction, links it to the correct school workspace, and approves or rejects it. A workspace can only be credited to one marketer. Approval must precede paid subscription receipts. Approved referrals are retained for recurring earnings; suspending marketer access does not confiscate past or ongoing approved referral earnings.
4. Save the accepted annual quote in **Billing & subscriptions** and record each actual installment. A database trigger creates exactly one 15% earnings entry per confirmed annual subscription receipt, after the quotation discount. No commission on quotes, free trials, student tuition or past receipts. Referred schools must use the annual quote workflow, not the former open-ended legacy receipts form.
5. Owner records an external commission payout only after it is actually made, with a transaction reference. The system records but does not transfer money. Record verified subscription refunds in the commission ledger to reduce earnings proportionally. Refund after payout shows recovery due; recovery and subscription coverage changes remain manual. School deletion detaches the referral from the workspace but preserves financial commission history; no student details are included.

## Staging checklist, mandatory before production
- Apply the additive migration to a staging database first; back up production before rollout.
- Check school owner/admin, finance and teacher permissions, including a school A/B cross-tenant test. Test a pending, suspended and accepted marketer account; ensure its browser and API cannot access school records or other marketers' dashboards.
- Check private invite signup/sign-in, expiration, reuse, account mismatch, reissue and disable/re-enable. Approve a referral, attempt duplicate approval, and verify the rate and payout ledger.
- Test prior unallocated receipts, part payments, one-click retry, a refund, a school-funded full and partial award, and sponsor commitments and receipt corrections. Verify backup and original receipts.
- Test both payment schedules, discounted quotes, trial preservation, second installment, duplicate receipt attempts, subscription refund accounting and payout confirmation. Test English and Arabic on desktop and mobile.
- Confirm that the public site still says custom pricing and the D100 base remains owner-only.

## Tests
Run `npm test` and `npm run build`. The optional `tests/phase-two.test.mjs` embedded PostgreSQL test runs with `PGLITE_TEST_MODULE` set to the path of a separately installed PGlite `dist/index.js` (with pgcrypto support); it uses an in-memory database and creates no production data. No new runtime or paid service is required.
