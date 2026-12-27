CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  current_term text NOT NULL DEFAULT 'Term 1',
  pass_mark numeric(5,2) NOT NULL DEFAULT 50 CHECK (pass_mark BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS school_type text NOT NULL DEFAULT 'public';
ALTER TABLE schools ADD COLUMN IF NOT EXISTS region text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS district text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS contact_name text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS contact_email text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS contact_phone text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS principal_name text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS logo_data_url text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';
ALTER TABLE schools ADD COLUMN IF NOT EXISTS grade_scale jsonb NOT NULL DEFAULT '{"A":80,"B":70,"C":60}'::jsonb;
UPDATE schools SET grade_scale=jsonb_build_object('bands',jsonb_build_array(
  jsonb_build_object('label','A','min',COALESCE((grade_scale->>'A')::numeric,80),'passing',true),
  jsonb_build_object('label','B','min',COALESCE((grade_scale->>'B')::numeric,70),'passing',true),
  jsonb_build_object('label','C','min',COALESCE((grade_scale->>'C')::numeric,60),'passing',true),
  jsonb_build_object('label','D','min',pass_mark,'passing',true),
  jsonb_build_object('label','F','min',0,'passing',false)
)) WHERE NOT (grade_scale ? 'bands');
ALTER TABLE schools ALTER COLUMN grade_scale SET DEFAULT '{"bands":[{"label":"A","min":80,"passing":true},{"label":"B","min":70,"passing":true},{"label":"C","min":60,"passing":true},{"label":"D","min":50,"passing":true},{"label":"F","min":0,"passing":false}]}'::jsonb;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS cancellation_requested_at timestamptz;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS retention_until timestamptz;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS cancellation_reason text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS onboarding_mode text NOT NULL DEFAULT 'assisted';
ALTER TABLE schools ADD COLUMN IF NOT EXISTS trial_requested boolean NOT NULL DEFAULT false;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS trial_status text NOT NULL DEFAULT 'none';
ALTER TABLE schools ADD COLUMN IF NOT EXISTS trial_started_at timestamptz;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS estimated_student_count integer;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS billing_status text NOT NULL DEFAULT 'unpaid';
ALTER TABLE schools ADD COLUMN IF NOT EXISTS subscription_paid_until date;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS current_academic_year text;
UPDATE schools
SET current_academic_year = CASE
  WHEN EXTRACT(MONTH FROM CURRENT_DATE) >= 8
    THEN EXTRACT(YEAR FROM CURRENT_DATE)::integer || '/' || RIGHT((EXTRACT(YEAR FROM CURRENT_DATE)::integer + 1)::text, 2)
  ELSE (EXTRACT(YEAR FROM CURRENT_DATE)::integer - 1) || '/' || RIGHT(EXTRACT(YEAR FROM CURRENT_DATE)::integer::text, 2)
END
WHERE current_academic_year IS NULL;
ALTER TABLE schools ALTER COLUMN current_academic_year SET NOT NULL;
ALTER TABLE schools ALTER COLUMN current_academic_year SET DEFAULT
  (CASE
    WHEN EXTRACT(MONTH FROM CURRENT_DATE) >= 8
      THEN EXTRACT(YEAR FROM CURRENT_DATE)::integer || '/' || RIGHT((EXTRACT(YEAR FROM CURRENT_DATE)::integer + 1)::text, 2)
    ELSE (EXTRACT(YEAR FROM CURRENT_DATE)::integer - 1) || '/' || RIGHT(EXTRACT(YEAR FROM CURRENT_DATE)::integer::text, 2)
  END);

CREATE TABLE IF NOT EXISTS academic_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  term text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, academic_year, term)
);
CREATE UNIQUE INDEX IF NOT EXISTS academic_periods_one_active_idx
  ON academic_periods(school_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS academic_periods_school_idx
  ON academic_periods(school_id, created_at DESC);
INSERT INTO academic_periods(school_id,academic_year,term,status)
SELECT id,current_academic_year,current_term,'active' FROM schools
ON CONFLICT(school_id,academic_year,term) DO NOTHING;
CREATE OR REPLACE FUNCTION create_initial_academic_period()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO academic_periods(school_id,academic_year,term,status)
  VALUES(NEW.id,NEW.current_academic_year,NEW.current_term,'active')
  ON CONFLICT(school_id,academic_year,term) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS schools_initial_academic_period ON schools;
CREATE TRIGGER schools_initial_academic_period
AFTER INSERT ON schools FOR EACH ROW EXECUTE FUNCTION create_initial_academic_period();

CREATE TABLE IF NOT EXISTS platform_subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash','wave','bank_transfer','card','other')),
  payment_reference text,
  paid_on date NOT NULL DEFAULT CURRENT_DATE,
  coverage_months integer NOT NULL DEFAULT 1 CHECK (coverage_months BETWEEN 1 AND 24),
  coverage_ends_on date NOT NULL,
  recorded_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_subscription_payments_school_idx
  ON platform_subscription_payments(school_id,paid_on DESC);

-- Annual subscription agreements: snapshot the accepted price and enrollment.
CREATE TABLE IF NOT EXISTS platform_subscription_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_count integer NOT NULL CHECK (student_count BETWEEN 1 AND 1000000),
  base_rate_bututs bigint NOT NULL CHECK (base_rate_bututs > 0),
  discount_bututs bigint NOT NULL CHECK (discount_bututs >= 0),
  annual_amount_bututs bigint NOT NULL CHECK (annual_amount_bututs > 0),
  installments integer NOT NULL CHECK (installments IN (1,2)),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on > starts_on),
  accepted_reference text NOT NULL,
  recorded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancellation_reason text,
  cancelled_by text,
  CHECK (annual_amount_bututs = student_count * base_rate_bututs - discount_bututs),
  UNIQUE(id,school_id)
);
ALTER TABLE platform_subscription_payments ADD COLUMN IF NOT EXISTS quote_id uuid;
ALTER TABLE platform_subscription_payments ADD COLUMN IF NOT EXISTS installment_number integer;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='subscription_payment_quote_school_fk' AND conrelid='platform_subscription_payments'::regclass) THEN
    ALTER TABLE platform_subscription_payments ADD CONSTRAINT subscription_payment_quote_school_fk
      FOREIGN KEY (quote_id, school_id) REFERENCES platform_subscription_quotes(id,school_id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS platform_payment_quote_installment_idx
  ON platform_subscription_payments(quote_id,installment_number) WHERE quote_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS platform_annual_receipt_reference_idx
  ON platform_subscription_payments(school_id,payment_method,payment_reference) WHERE quote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS platform_quote_school_idx ON platform_subscription_quotes(school_id,ends_on DESC);

-- Marketer roles and school memberships are independent; they may share an authenticated user.
CREATE TABLE IF NOT EXISTS platform_marketers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email=lower(email)),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','disabled')),
  auth_user_id text UNIQUE,
  invite_hash text UNIQUE,
  invite_expires_at timestamptz,
  activated_at timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Email delivery is separate from account activation. Old manual links remain valid.
ALTER TABLE platform_marketers ADD COLUMN IF NOT EXISTS invite_delivery_status text NOT NULL DEFAULT 'not_sent';
ALTER TABLE platform_marketers ADD COLUMN IF NOT EXISTS invite_delivery_started_at timestamptz;
ALTER TABLE platform_marketers ADD COLUMN IF NOT EXISTS invite_delivery_finished_at timestamptz;
ALTER TABLE platform_marketers ADD COLUMN IF NOT EXISTS invite_delivery_error text;
ALTER TABLE platform_marketers ADD COLUMN IF NOT EXISTS invite_email_sent_at timestamptz;

CREATE TABLE IF NOT EXISTS marketer_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  marketer_id uuid NOT NULL REFERENCES platform_marketers(id) ON DELETE RESTRICT,
  school_name text NOT NULL,
  region text NOT NULL DEFAULT '',
  contact_name text,
  contact_email text,
  contact_phone text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  school_id uuid REFERENCES schools(id) ON DELETE SET NULL,
  official_school_name text,
  review_reason text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS marketer_one_school_idx ON marketer_referrals(school_id) WHERE status='approved' AND school_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS marketer_one_lead_idx ON marketer_referrals(marketer_id,lower(school_name),lower(region)) WHERE status IN ('pending','approved');
CREATE TABLE IF NOT EXISTS marketer_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  marketer_id uuid NOT NULL REFERENCES platform_marketers(id) ON DELETE RESTRICT,
  referral_id uuid NOT NULL REFERENCES marketer_referrals(id) ON DELETE RESTRICT,
  source_payment_id uuid NOT NULL UNIQUE,
  school_name text NOT NULL,
  payment_date date NOT NULL,
  received_bututs bigint NOT NULL CHECK (received_bututs > 0),
  rate_bps integer NOT NULL DEFAULT 1500 CHECK (rate_bps=1500),
  earned_bututs bigint NOT NULL CHECK (earned_bututs >= 0),
  payout_amount_bututs bigint CHECK (payout_amount_bututs > 0),
  payout_reference text,
  paid_at timestamptz,
  paid_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS marketer_commissions_marketer_idx ON marketer_commissions(marketer_id,created_at DESC);
CREATE TABLE IF NOT EXISTS marketer_commission_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_id uuid NOT NULL REFERENCES marketer_commissions(id) ON DELETE RESTRICT,
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  reference text NOT NULL,
  reason text NOT NULL,
  recorded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(commission_id,reference)
);
CREATE TABLE IF NOT EXISTS school_data_deletions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL,
  school_name text NOT NULL,
  requested_by text,
  requested_at timestamptz NOT NULL,
  deletion_reason text NOT NULL,
  completed_by text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS school_onboarding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  administrator_name text NOT NULL,
  administrator_email text NOT NULL,
  invitation_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE school_onboarding ADD COLUMN IF NOT EXISTS invitation_token_hash text;
ALTER TABLE school_onboarding ADD COLUMN IF NOT EXISTS invitation_expires_at timestamptz;
ALTER TABLE school_onboarding ADD COLUMN IF NOT EXISTS invited_at timestamptz;
ALTER TABLE school_onboarding ADD COLUMN IF NOT EXISTS accepted_at timestamptz;
ALTER TABLE school_onboarding ADD COLUMN IF NOT EXISTS auth_user_id text;
CREATE INDEX IF NOT EXISTS onboarding_token_idx ON school_onboarding(invitation_token_hash);

CREATE TABLE IF NOT EXISTS school_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  auth_user_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'administrator', 'teacher', 'finance')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, auth_user_id)
);

CREATE TABLE IF NOT EXISTS staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('teacher', 'finance')),
  invitation_status text NOT NULL DEFAULT 'sent',
  invitation_token_hash text,
  invitation_expires_at timestamptz,
  invited_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  auth_user_id text,
  UNIQUE (school_id, email)
);
CREATE INDEX IF NOT EXISTS staff_invitation_token_idx ON staff_invitations(invitation_token_hash);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  actor_user_id text NOT NULL,
  actor_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_school_created_idx ON audit_logs(school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS teacher_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_invitation_id uuid NOT NULL REFERENCES staff_invitations(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (staff_invitation_id, class_id, subject_id)
);
CREATE INDEX IF NOT EXISTS teacher_assignments_school_staff_idx
  ON teacher_assignments(school_id, staff_invitation_id);

CREATE TABLE IF NOT EXISTS programmes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  duration_months integer NOT NULL CHECK (duration_months BETWEEN 1 AND 120),
  qualification text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS timetable_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_time time NOT NULL,
  end_time time NOT NULL,
  teacher_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time),
  UNIQUE (school_id, class_id, weekday, start_time)
);

CREATE TABLE IF NOT EXISTS students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id uuid REFERENCES classes(id) ON DELETE SET NULL,
  student_number text NOT NULL,
  full_name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'graduated')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, student_number)
);

ALTER TABLE students DROP CONSTRAINT IF EXISTS students_status_check;
ALTER TABLE students ADD CONSTRAINT students_status_check
  CHECK (status IN ('active', 'inactive', 'withdrawn', 'transferred', 'graduated'));

ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_name text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_phone text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS date_of_birth date;
ALTER TABLE students ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_school text;
ALTER TABLE students ADD COLUMN IF NOT EXISTS admission_date date;

CREATE TABLE IF NOT EXISTS student_lifecycle_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('admitted','promoted','class_changed','transferred_out','withdrawn','graduated','re_enrolled','deactivated','reactivated')),
  previous_status text,
  new_status text,
  previous_class_id uuid REFERENCES classes(id) ON DELETE SET NULL,
  new_class_id uuid REFERENCES classes(id) ON DELETE SET NULL,
  event_date date NOT NULL DEFAULT CURRENT_DATE,
  reason text NOT NULL,
  related_school text,
  notes text,
  recorded_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_lifecycle_events_student_idx
  ON student_lifecycle_events(school_id,student_id,event_date DESC,created_at DESC);

CREATE TABLE IF NOT EXISTS guardian_follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  contact_method text NOT NULL CHECK (contact_method IN ('phone','whatsapp','meeting','email','other')),
  category text NOT NULL CHECK (category IN ('attendance','fees','academic','behaviour','welfare','general')),
  contacted_on date NOT NULL DEFAULT CURRENT_DATE,
  outcome text NOT NULL,
  follow_up_on date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed')),
  recorded_by text NOT NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guardian_follow_ups_school_due_idx
  ON guardian_follow_ups(school_id,status,follow_up_on,created_at DESC);

INSERT INTO student_lifecycle_events(
  school_id,student_id,event_type,new_status,new_class_id,event_date,reason
)
SELECT s.school_id,s.id,'admitted',s.status,s.class_id,
       COALESCE(s.admission_date,s.created_at::date),'Initial student record'
FROM students s
WHERE NOT EXISTS (
  SELECT 1 FROM student_lifecycle_events e
  WHERE e.student_id=s.id AND e.event_type='admitted'
);

CREATE TABLE IF NOT EXISTS student_admission_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  date_of_birth date,
  gender text,
  address text,
  guardian_name text NOT NULL,
  guardian_phone text NOT NULL,
  guardian_email text,
  previous_school text,
  preferred_class text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admission_applications_school_status_idx
  ON student_admission_applications(school_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'late', 'absent', 'excused')),
  recorded_by text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, attendance_date)
);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS academic_year text;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS term text;
UPDATE attendance a SET academic_year=s.current_academic_year,term=s.current_term
FROM schools s WHERE a.school_id=s.id AND (a.academic_year IS NULL OR a.term IS NULL);

CREATE TABLE IF NOT EXISTS fee_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, name)
);

-- Reusable fee amounts are term-specific; a class preset overrides a school-wide preset.
CREATE TABLE IF NOT EXISTS school_fee_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  fee_type_id uuid NOT NULL REFERENCES fee_types(id) ON DELETE CASCADE,
  class_id uuid REFERENCES classes(id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  term text NOT NULL,
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS school_fee_rate_general_idx
  ON school_fee_rates(school_id,fee_type_id,academic_year,term) WHERE class_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS school_fee_rate_class_idx
  ON school_fee_rates(school_id,fee_type_id,class_id,academic_year,term) WHERE class_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS fee_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  fee_type_id uuid REFERENCES fee_types(id) ON DELETE SET NULL,
  description text NOT NULL,
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE fee_charges ADD COLUMN IF NOT EXISTS academic_year text;
ALTER TABLE fee_charges ADD COLUMN IF NOT EXISTS term text;
ALTER TABLE fee_charges ADD COLUMN IF NOT EXISTS due_date date;
UPDATE fee_charges f SET academic_year=s.current_academic_year,term=s.current_term
FROM schools s WHERE f.school_id=s.id AND (f.academic_year IS NULL OR f.term IS NULL);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  receipt_number text NOT NULL,
  operation_key text NOT NULL,
  paid_on date NOT NULL DEFAULT CURRENT_DATE,
  recorded_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, receipt_number),
  UNIQUE (school_id, operation_key)
);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS academic_year text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS term text;
UPDATE payments p SET academic_year=s.current_academic_year,term=s.current_term
FROM schools s WHERE p.school_id=s.id AND (p.academic_year IS NULL OR p.term IS NULL);

CREATE TABLE IF NOT EXISTS payment_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('refund','void')),
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  reason text NOT NULL,
  recorded_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_adjustments_payment_idx
  ON payment_adjustments(school_id,payment_id,created_at);

CREATE TABLE IF NOT EXISTS fee_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES fee_charges(id) ON DELETE RESTRICT,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('waiver','discount')),
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  reason text NOT NULL,
  recorded_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_adjustments_charge_idx
  ON fee_adjustments(school_id,charge_id,created_at);

-- Link new fee receipts and explicit scholarship awards; prior receipts stay unallocated.
CREATE TABLE IF NOT EXISTS student_scholarships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL UNIQUE REFERENCES fee_charges(id) ON DELETE CASCADE,
  funding_type text NOT NULL CHECK (funding_type IN ('waiver','sponsor')),
  coverage text NOT NULL CHECK (coverage IN ('full','partial')),
  amount_bututs bigint NOT NULL CHECK (amount_bututs > 0),
  sponsor text,
  reason text NOT NULL,
  academic_year text NOT NULL,
  term text NOT NULL,
  approved_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (funding_type <> 'sponsor' OR sponsor IS NOT NULL)
);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS fee_charge_id uuid REFERENCES fee_charges(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS scholarship_id uuid REFERENCES student_scholarships(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS school_scholarship_idx ON student_scholarships(school_id,student_id,academic_year,term);
CREATE INDEX IF NOT EXISTS payment_fee_charge_idx ON payments(school_id,fee_charge_id) WHERE fee_charge_id IS NOT NULL;
-- Defense in depth: linked fee, scholarship and receipt must belong to the same student and school.
CREATE UNIQUE INDEX IF NOT EXISTS fee_charges_identity_idx ON fee_charges(id,school_id,student_id);
CREATE UNIQUE INDEX IF NOT EXISTS scholarship_identity_idx ON student_scholarships(id,school_id,student_id,charge_id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='scholarship_charge_school_student_fk' AND conrelid='student_scholarships'::regclass) THEN
    ALTER TABLE student_scholarships ADD CONSTRAINT scholarship_charge_school_student_fk
      FOREIGN KEY(charge_id,school_id,student_id) REFERENCES fee_charges(id,school_id,student_id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='payment_charge_school_student_fk' AND conrelid='payments'::regclass) THEN
    ALTER TABLE payments ADD CONSTRAINT payment_charge_school_student_fk
      FOREIGN KEY(fee_charge_id,school_id,student_id) REFERENCES fee_charges(id,school_id,student_id) DEFERRABLE INITIALLY DEFERRED;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='payment_scholarship_school_student_fk' AND conrelid='payments'::regclass) THEN
    ALTER TABLE payments ADD CONSTRAINT payment_scholarship_school_student_fk
      FOREIGN KEY(scholarship_id,school_id,student_id,fee_charge_id) REFERENCES student_scholarships(id,school_id,student_id,charge_id) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;


CREATE TABLE IF NOT EXISTS assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title text NOT NULL,
  term text NOT NULL,
  maximum_score numeric(7,2) NOT NULL DEFAULT 100 CHECK (maximum_score > 0),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assessment_marks (
  assessment_id uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  score numeric(7,2) NOT NULL CHECK (score >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (assessment_id, student_id)
);
ALTER TABLE assessment_marks ADD COLUMN IF NOT EXISTS remark text;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES subjects(id) ON DELETE SET NULL;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS academic_year text;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS grade_scale jsonb;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS pass_mark_snapshot numeric(5,2);
UPDATE assessments a SET academic_year=s.current_academic_year
FROM schools s WHERE a.school_id=s.id AND a.academic_year IS NULL;
UPDATE assessments a SET grade_scale=s.grade_scale,pass_mark_snapshot=s.pass_mark
FROM schools s WHERE a.school_id=s.id AND (a.grade_scale IS NULL OR a.pass_mark_snapshot IS NULL);

ALTER TABLE timetable_entries ADD COLUMN IF NOT EXISTS academic_year text;
ALTER TABLE timetable_entries ADD COLUMN IF NOT EXISTS term text;
UPDATE timetable_entries t SET academic_year=s.current_academic_year,term=s.current_term
FROM schools s WHERE t.school_id=s.id AND (t.academic_year IS NULL OR t.term IS NULL);
ALTER TABLE timetable_entries
  DROP CONSTRAINT IF EXISTS timetable_entries_school_id_class_id_weekday_start_time_key;
CREATE UNIQUE INDEX IF NOT EXISTS timetable_entries_period_slot_idx
  ON timetable_entries(school_id,class_id,academic_year,term,weekday,start_time);

CREATE INDEX IF NOT EXISTS students_school_class_idx ON students(school_id, class_id);
CREATE INDEX IF NOT EXISTS attendance_school_date_idx ON attendance(school_id, attendance_date);
CREATE INDEX IF NOT EXISTS charges_school_student_idx ON fee_charges(school_id, student_id);
CREATE INDEX IF NOT EXISTS payments_school_student_idx ON payments(school_id, student_id);


-- Approved pilot exception: six calendar months TOTAL from the original trial
-- start, not six additional months from each deployment. Match both identifiers
-- and apply once; subsequent owner changes must not be overwritten on restart.
CREATE TABLE IF NOT EXISTS platform_data_migrations (
  migration_key text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
DO $pilot_trial$
DECLARE
  target_school uuid;
  matches integer;
  previous_end timestamptz;
  new_end timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('gayenjorro-six-month-pilot-20261030'));
  IF NOT EXISTS (SELECT 1 FROM platform_data_migrations
    WHERE migration_key='gayenjorro-six-month-pilot-20261030') THEN
    SELECT count(*) INTO matches FROM schools s JOIN school_onboarding o ON o.school_id=s.id
      WHERE lower(trim(s.name))='gayenjorro skills academy'
        AND lower(trim(o.administrator_email))='ceo@gayenjorroskillsacademy.com';
    IF matches=1 THEN
      SELECT s.id,s.trial_ends_at,GREATEST(s.trial_ends_at,s.trial_started_at + interval '6 months')
        INTO target_school,previous_end,new_end
        FROM schools s JOIN school_onboarding o ON o.school_id=s.id
        WHERE lower(trim(s.name))='gayenjorro skills academy'
          AND lower(trim(o.administrator_email))='ceo@gayenjorroskillsacademy.com'
          AND s.status='active' AND s.trial_started_at IS NOT NULL
        FOR UPDATE OF s;
      IF target_school IS NOT NULL AND new_end>now() THEN
        UPDATE schools SET trial_ends_at=new_end,trial_status='active',updated_at=now()
          WHERE id=target_school;
        INSERT INTO platform_data_migrations(migration_key,details)
          VALUES('gayenjorro-six-month-pilot-20261030',jsonb_build_object(
            'school_id',target_school,'reason','Pilot school: six-month total trial approved by platform owner',
            'previous_trial_ends_at',previous_end,'trial_ends_at',new_end));
      END IF;
    ELSE
      RAISE NOTICE 'Gayenjorro pilot trial not applied: expected one matching school, found %',matches;
    END IF;
  END IF;
END;
$pilot_trial$;

ALTER TABLE schools ADD COLUMN IF NOT EXISTS access_change_reason text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS access_changed_by text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS access_notification_status text;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS access_notification_id uuid;

ALTER TABLE schools ADD COLUMN IF NOT EXISTS access_notification_started_at timestamptz;

CREATE TABLE IF NOT EXISTS school_branch_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_school_id uuid NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS school_branch_members (
  school_id uuid PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES school_branch_groups(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS school_branch_comparisons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES school_branch_groups(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assessment_id uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  course text NOT NULL,
  level text NOT NULL,
  component text NOT NULL,
  basis text NOT NULL,
  note text NOT NULL DEFAULT '',
  note_updated_at timestamptz,
  UNIQUE(group_id,school_id,assessment_id)
);
CREATE INDEX IF NOT EXISTS branch_comparison_group_idx ON school_branch_comparisons(group_id);

-- Branch administrators use the existing verified staff invitation flow.
ALTER TABLE staff_invitations DROP CONSTRAINT IF EXISTS staff_invitations_role_check;
ALTER TABLE staff_invitations ADD CONSTRAINT staff_invitations_role_check CHECK (role IN ('teacher','finance','administrator'));

-- A valid marketer can also have a school membership, but not earn commissions
-- on any school (or linked branch) with which their account is affiliated.
-- Check at approval AND receipt time, including pending school administrator invitations.
CREATE OR REPLACE FUNCTION marketer_has_school_affiliation(p_marketer_id uuid,p_school_id uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
  WITH related_schools AS (
    SELECT p_school_id AS school_id WHERE p_school_id IS NOT NULL
    UNION
    SELECT sibling.school_id FROM school_branch_members member
      JOIN school_branch_members sibling ON sibling.group_id=member.group_id
      WHERE member.school_id=p_school_id
  )
  SELECT EXISTS (
    SELECT 1 FROM platform_marketers m
    WHERE m.id=p_marketer_id AND (
      EXISTS (SELECT 1 FROM school_users u JOIN related_schools r ON r.school_id=u.school_id
        WHERE u.auth_user_id=m.auth_user_id)
      OR EXISTS (SELECT 1 FROM school_onboarding o JOIN related_schools r ON r.school_id=o.school_id
        WHERE lower(trim(o.administrator_email))=m.email)
      OR EXISTS (SELECT 1 FROM staff_invitations i JOIN related_schools r ON r.school_id=i.school_id
        WHERE lower(trim(i.email))=m.email AND i.role='administrator'
          AND i.invitation_status IN ('sent','email_failed','accepted'))
    )
  );
$$;

-- Receipt insertion, not a quotation or tuition payment, creates exactly one earning.
-- No backfill: approved referrals accrue from future confirmed subscription receipts.
CREATE OR REPLACE FUNCTION accrue_marketer_commission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO marketer_commissions(marketer_id,referral_id,source_payment_id,school_name,payment_date,received_bututs,rate_bps,earned_bututs)
  SELECT r.marketer_id,r.id,NEW.id,COALESCE(r.official_school_name,r.school_name),NEW.paid_on,NEW.amount_bututs,1500,
    round(NEW.amount_bututs::numeric * 1500 / 10000)::bigint
  FROM marketer_referrals r
  WHERE NEW.quote_id IS NOT NULL AND r.school_id=NEW.school_id AND r.status='approved'
    AND r.reviewed_at<=clock_timestamp() AND NEW.paid_on>=r.reviewed_at::date
    AND NOT marketer_has_school_affiliation(r.marketer_id,NEW.school_id)
  ON CONFLICT(source_payment_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS accrue_marketer_commission_on_receipt ON platform_subscription_payments;
CREATE TRIGGER accrue_marketer_commission_on_receipt AFTER INSERT ON platform_subscription_payments
  FOR EACH ROW EXECUTE FUNCTION accrue_marketer_commission();
