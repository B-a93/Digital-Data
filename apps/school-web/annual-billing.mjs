// Pricing is a private platform-owner policy; never expose this module via public/.
export const ANNUAL_BASE_RATE_BUTUTS = 10000;
export const billingError = (message, status = 400) => Object.assign(new Error(message), { status });

export function quoteAmounts(studentCount, discountBututs, installments) {
  if (!Number.isSafeInteger(studentCount) || studentCount < 1 || studentCount > 1000000)
    throw billingError("Enter a valid enrolled student count.");
  const subtotal = studentCount * ANNUAL_BASE_RATE_BUTUTS;
  if (!Number.isSafeInteger(discountBututs) || discountBututs < 0 || discountBututs >= subtotal)
    throw billingError("Discount must be less than the annual base amount.");
  const total = subtotal - discountBututs;
  if (![1, 2].includes(installments) || total < installments)
    throw billingError("Choose annual payment or two positive installments.");
  const first = installments === 2 ? Math.floor(total / 2) : total;
  return { subtotal, total, first, second: total - first };
}
export function validBillingDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}

export async function createAnnualQuote(client, data, owner) {
  const schoolId = String(data.schoolId || "");
  const studentCount = Number(data.studentCount), discount = Number(data.discountBututs),
    installments = Number(data.installments), reference = String(data.reference || "").trim();
  if (!/^[0-9a-f-]{36}$/.test(schoolId) || !reference || reference.length > 200 || data.accepted !== true)
    throw billingError("Select a school and confirm its accepted quotation reference.");
  const amounts = quoteAmounts(studentCount, discount, installments);
  // Serialize quote creation, manual legacy payments and installment receipt recording per school.
  const school = (await client.query("SELECT id,status FROM schools WHERE id=$1 FOR UPDATE", [schoolId])).rows[0];
  if (!school || !["active","suspended"].includes(school.status)) throw billingError("School is not eligible for billing.",404);
  const overlapping = (await client.query(
    "SELECT id FROM platform_subscription_quotes WHERE school_id=$1 AND ends_on>=CURRENT_DATE AND cancelled_at IS NULL",
    [schoolId]
  )).rows[0];
  if (overlapping) throw billingError("This school already has an accepted annual quote for the current or upcoming period.",409);
  return (await client.query(`
    WITH dates AS (
      SELECT GREATEST(CURRENT_DATE,COALESCE(subscription_paid_until,CURRENT_DATE),
        COALESCE(CASE WHEN trial_status='active' THEN trial_ends_at::date END,CURRENT_DATE)) AS starts_on
      FROM schools WHERE id=$1
    )
    INSERT INTO platform_subscription_quotes
      (school_id,student_count,base_rate_bututs,discount_bututs,annual_amount_bututs,installments,
       starts_on,ends_on,accepted_reference,recorded_by)
    SELECT $1,$2,$3,$4,$5,$6,starts_on,(starts_on+interval '12 months')::date,$7,$8 FROM dates
    RETURNING *
  `, [schoolId,studentCount,ANNUAL_BASE_RATE_BUTUTS,discount,amounts.total,installments,reference,owner.email])).rows[0];
}

export async function recordAnnualInstallment(client, data, owner) {
  const quoteId = String(data.quoteId || ""), paidOn = String(data.paidOn || ""),
    installment = Number(data.installment), amount = Number(data.amountBututs),
    method = String(data.paymentMethod || ""), reference = String(data.reference || "").trim();
  if (!/^[0-9a-f-]{36}$/.test(quoteId) || ![1,2].includes(installment) ||
      !Number.isSafeInteger(amount) || amount <= 0 ||
      !["cash","wave","bank_transfer","card","other"].includes(method) ||
      !reference || reference.length > 100 || !validBillingDate(paidOn) || data.confirmed !== true)
    throw billingError("Confirm the actual amount, payment date, method and receipt reference.");
  const quote = (await client.query(`
    SELECT q.*,s.status AS school_status,
      (q.starts_on+interval '6 months')::date AS midpoint,
      ($2::date<=CURRENT_DATE) AS valid_paid_on
    FROM platform_subscription_quotes q JOIN schools s ON s.id=q.school_id
    WHERE q.id=$1 FOR UPDATE OF s,q
  `, [quoteId,paidOn])).rows[0];
  if (!quote || quote.cancelled_at || !["active","suspended"].includes(quote.school_status))
    throw billingError("Accepted quote not found.",404);
  if (!quote.valid_paid_on) throw billingError("Payment date cannot be in the future.");
  if (installment > quote.installments) throw billingError("Invalid installment.");
  const existing = (await client.query(
    "SELECT * FROM platform_subscription_payments WHERE quote_id=$1 ORDER BY installment_number", [quoteId]
  )).rows;
  if (existing.some(p => p.installment_number === installment))
    throw billingError("This installment already has a recorded receipt. Refresh the page.",409);
  if (existing.length !== installment-1) throw billingError("Record the first installment before the second.",409);
  const total = Number(quote.annual_amount_bututs), first = quote.installments === 2 ? Math.floor(total/2) : total;
  if (amount !== (installment === 1 ? first : total-first))
    throw billingError("Amount received must match the agreed installment.");
  if ((await client.query("SELECT id FROM platform_subscription_payments WHERE school_id=$1 AND quote_id IS NOT NULL AND payment_method=$2 AND payment_reference=$3",[quote.school_id,method,reference])).rowCount)
    throw billingError("This receipt reference has already been used for this school.",409);
  const months = quote.installments === 1 ? 12 : 6;
  return (await client.query(`
    WITH inserted AS (
      INSERT INTO platform_subscription_payments
        (school_id,quote_id,installment_number,amount_bututs,payment_method,payment_reference,
         paid_on,coverage_months,coverage_ends_on,recorded_by)
      SELECT school_id,id,$2,$3,$4,$5,$6,$7,
        CASE WHEN installments=2 AND $2=1 THEN (starts_on+interval '6 months')::date ELSE ends_on END,$8
      FROM platform_subscription_quotes WHERE id=$1 RETURNING *
    )
    UPDATE schools SET subscription_paid_until=GREATEST(COALESCE(subscription_paid_until,inserted.coverage_ends_on),inserted.coverage_ends_on),
      billing_status=CASE WHEN status='suspended' THEN 'suspended' WHEN inserted.coverage_ends_on>=CURRENT_DATE THEN 'paid' ELSE billing_status END,
      updated_at=now()
    FROM inserted WHERE schools.id=inserted.school_id RETURNING inserted.*
  `, [quoteId,installment,amount,method,reference,paidOn,months,owner.email])).rows[0];
}
