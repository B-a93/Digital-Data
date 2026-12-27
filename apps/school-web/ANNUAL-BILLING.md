# Annual billing and fee presets

The public product page advertises custom annual pricing and does not publish the internal rate. Platform owners can save an accepted quotation using D100/student/year, an agreed enrollment snapshot and a fixed dalasi discount. A quote covers 12 months starting no earlier than the current day, current paid coverage or active trial end. Payment can be annual or split into two installments, with the second due six months from the coverage start. An odd butut is assigned to installment two. A school that has migrated to annual quotes must use the quote receipt workflow, not the legacy free-form payment route.

Record actual receipts manually, with a unique reference for each installment. Confirm the amount matches the accepted installment. Writes lock the school/quote and enforce unique receipts. Paid periods are extended only to their agreed coverage boundary; recording a receipt does not unsuspend a school. An unpaid mistaken quote can be cancelled with a reason; paid quotes cannot be edited or cancelled. Discounts and enrollment changes require the next accepted quote rather than rewriting existing receipts. Late receipts do not restart the coverage period. Agreements with old outstanding installments remain visible.

Administrators and finance staff can save a fee type and per-school or class-specific amount for the current academic period. Class-specific presets take priority; amounts are suggested when creating charges but past charges and payments are never rewritten. Audit entries are written in the same transaction as the rate. Backups include fee presets. The existing student-wide receipt, adjustment and credit ledger is unchanged. Dedicated per-charge settlement, scholarships and marketer commissions are follow-up work; no commission payouts or scholarship accounting are automated by this change.

## Before production rollout
- Back up the database and deploy to a staging database first. Startup runs the additive migration; check database health.
- Sign in as platform owner, school administrator, finance and teacher. Confirm billing quotations remain owner-only, rate writes are admin/finance only, and one school's rates never appear for another.
- Create a trial school and confirm a quote preserves its trial. Test both schedules, discount rounding, repeated receipt submission, cancellation without receipts and a suspended school's payment.
- For a school with existing paid coverage, verify the new annual period starts after that coverage.
- Verify fee presets for two classes and the general rate, preserve older charges, and repeat under Arabic UI. Confirm the next academic term does not silently inherit old rates.
- Check the public page, product build and smoke tests.
