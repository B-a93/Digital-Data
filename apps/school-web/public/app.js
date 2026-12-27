import { mountBranches } from "./branches.js";
import {
  classes,
  seed,
  cents,
  balance,
  recordPayment,
  attendanceSummary,
  csv,
  publishResults,
} from "./domain.js";
import { createAuthClient } from "@neondatabase/auth";
const auth = createAuthClient(location.origin + "/api/auth");
const $ = (s) => document.querySelector(s),
  key = "digital-data-school-demo-v1";
let deferredInstallPrompt = null;

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value;
}

function initialisePasswordToggles() {
  document.querySelectorAll('input[type="password"]').forEach((input) => {
    if (input.parentElement?.classList.contains("password-control")) return;
    const wrapper = document.createElement("div"),
      button = document.createElement("button");
    wrapper.className = "password-control";
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    button.type = "button";
    button.className = "password-toggle";
    button.textContent = "Show";
    button.setAttribute("aria-label", "Show password");
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => {
      const visible = input.type === "text";
      input.type = visible ? "password" : "text";
      button.textContent = visible ? "Show" : "Hide";
      button.setAttribute("aria-label", visible ? "Show password" : "Hide password");
      button.setAttribute("aria-pressed", String(!visible));
    };
    wrapper.appendChild(button);
  });
}
initialisePasswordToggles();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/service-worker.js", { updateViaCache: "none" })
      .then((registration) => registration.update())
      .catch(() => {});
  });
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const button = $("#install-app");
  if (button) button.hidden = false;
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  const button = $("#install-app");
  if (button) button.hidden = true;
});
let state;
let storageWarning = false;
try {
  state = JSON.parse(localStorage.getItem(key));
  if (!state || state.version !== 1) state = seed();
} catch {
  state = seed();
  storageWarning = true;
}
state.settings.classes ||= [
  ...new Set([
    ...classes,
    ...state.students.map((s) => s.class).filter(Boolean),
  ]),
];
state.settings.feeTypes ||= [
  ...new Set([
    "Term tuition",
    ...state.charges.map((c) => c.label).filter(Boolean),
  ]),
];
state.settings.subjects ||= [];
state.settings.gradeScale ||= { bands: [
  { label: "A", min: 80, passing: true }, { label: "B", min: 70, passing: true },
  { label: "C", min: 60, passing: true }, { label: "D", min: 50, passing: true },
  { label: "F", min: 0, passing: false },
] };
state.settings.academicYear ||= "2026/27";
state.settings.address ||= "";
state.settings.contactEmail ||= "";
state.settings.contactPhone ||= "";
state.settings.principalName ||= "";
state.settings.logoDataUrl ||= "";
state.remarks ||= {};
let view = "dashboard",
  selectedClass = state.settings.classes[0],
  selectedSubject = state.settings.subjects?.[0] || "General",
  selectedResultTerm = state.settings.term,
  selectedDate = localDate(),
  search = "",
  studentClass = "",
  studentStatus = "active",
  promotionFrom = state.settings.classes[0],
  promotionTo = state.settings.classes[1] || state.settings.classes[0],
  communicationClass = "",
  communicationTemplate = "announcement",
  communicationMessage = "",
  timetableClass = state.settings.classes[0],
  operation = crypto.randomUUID(),
  role = "Administrator",
  editingStudentId = null,
  accessToken = "",
  isPlatformOwner = false,
  isMarketer = false,
  availableWorkspaces = [],
  marketerData = null,
  ownerMarketerData = null,
  marketerInviteLink = "",
  marketerInviteMessage = "",
  activeSchool = null,
  schoolDataLive = false,
  schoolClassIds = new Map(),
  schoolFeeTypeIds = new Map(),
  schoolFeeRates = [],
  feeBalances = new Map(),
  scholarships = [],
  feeLedgerStudent = "",
  schoolSubjectIds = new Map(),
  teacherAssignments = [],
  platformSchools = [],
  schoolStaff = [],
  schoolActivity = [],
  schoolProgrammes = [],
  admissionApplications = [],
  studentLifecycle = [],
  guardianFollowUps = [],
  academicPeriods = [],
  platformBilling = { schools: [], payments: [], quotes: [] },
  billingFilter = "all",
  activitySearch = "",
  activityAction = "",
  activityActor = "",
  activityFrom = "",
  activityTo = "";
let resultTerms = [state.settings.term];
let timetableEntries = [];
let attendanceDraft = null;
function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const money = (n) =>
  "D" +
  (n / 100).toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const schoolClasses = () => state.settings.classes;
const schoolSubjects = (className = selectedClass) => {
  const assigned = role === "Teacher"
    ? teacherAssignments.filter((item) => item.class_name === className).map((item) => item.subject_name)
    : state.settings.subjects;
  return assigned.length ? assigned : ["General"];
};
const gradeBands = (scale = state.settings.gradeScale, passMark = state.settings.pass) =>
  Array.isArray(scale?.bands) && scale.bands.length
    ? scale.bands
        .map((band) => ({ label: String(band.label), min: Number(band.min), passing: Boolean(band.passing) }))
        .sort((a, b) => b.min - a.min)
    : [
        { label: "A", min: Number(scale?.A ?? 80), passing: true },
        { label: "B", min: Number(scale?.B ?? 70), passing: true },
        { label: "C", min: Number(scale?.C ?? 60), passing: true },
        { label: "D", min: Number(passMark ?? 50), passing: true },
        { label: "F", min: 0, passing: false },
      ];
const gradeBand = (score, scale = state.settings.gradeScale, passMark = state.settings.pass) =>
  gradeBands(scale,passMark).find((band) => Number(score) >= band.min) || gradeBands(scale,passMark).at(-1);
const resultGrade = (score, passMark = state.settings.pass, scale = state.settings.gradeScale) => gradeBand(score,scale,passMark)?.label || "—";
const resultOutcome = (score, passMark = state.settings.pass, scale = state.settings.gradeScale) => gradeBand(score,scale,passMark)?.passing ? "Pass" : "Below threshold";
const schoolLogo = (className = "print-logo") =>
  state.settings.logoDataUrl
    ? `<img class="${className}" style="width:48px;height:48px;object-fit:contain;border-radius:10px" src="${esc(state.settings.logoDataUrl)}" alt="">`
    : `<span class="${className} school-logo-fallback" style="display:grid;place-items:center;width:48px;height:48px;border-radius:10px;background:#146a56;color:#fff;font-size:24px;font-weight:700">${esc(state.settings.name.charAt(0).toUpperCase() || "S")}</span>`;
const schoolPrintIdentity = (subtitle) => {
  const contacts = [state.settings.address,state.settings.contactPhone,state.settings.contactEmail].filter(Boolean);
  return `<div style="display:flex;align-items:center;gap:12px">${schoolLogo()}<div><h1>${esc(state.settings.name)}</h1><div>${subtitle}</div>${contacts.length ? `<small style="display:block;margin-top:4px;color:#60736d">${contacts.map(esc).join(" · ")}</small>` : ""}</div></div>`;
};
const imageFileDataUrl = (file) =>
  new Promise((resolve, reject) => {
    if (!file?.size) {
      resolve("");
      return;
    }
    if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 280000) {
      reject(Error("Choose a PNG, JPG or WebP school logo smaller than 280 KB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(Error("The school logo could not be read."));
    reader.readAsDataURL(file);
  });
const activeStudents = () =>
  state.students.filter((student) => (student.status || "active") === "active");
const options = (items, current) =>
  items
    .map(
      (x) =>
        `<option ${x === current ? "selected" : ""} value="${esc(x)}">${esc(x)}</option>`,
    )
    .join("");
function toast(message) {
  $("#toast").textContent = message;
  $("#toast").classList.add("visible");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("#toast").classList.remove("visible"), 5000);
}
$("#install-app").onclick = async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  $("#install-app").hidden = true;
};
$("#mobile-menu").onclick = () =>
  setMobileMenu(!document.body.classList.contains("menu-open"));
$("#menu-overlay").onclick = () => setMobileMenu(false);
window.addEventListener("resize", () => {
  if (window.innerWidth > 700) setMobileMenu(false);
});
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    toast(
      "Browser storage unavailable. Changes are in memory only; export before leaving.",
    );
    return false;
  }
}
const navItems = [
  ["dashboard", "◫", "Overview"],
  ["analytics", "▥", "Data Analytics"],
  ["branches", "▦", "Branches & comparison"],
  ["students", "♙", "Students"],
  ["admissions", "◇", "Admissions"],
  ["attendance", "✓", "Attendance"],
  ["fees", "◈", "Fees & payments"],
  ["results", "▤", "Results"],
  ["timetable", "▦", "Timetable"],
  ["communications", "✉", "Parent messages"],
  ["reports", "↗", "Reports"],
  ["staff", "♧", "Staff"],
  ["activity", "◷", "Activity"],
  ["settings", "⚙", "Settings"],
];
const visibleNav = () =>
  isMarketer ? [["marketer","◆","My referrals & commissions"]] : isPlatformOwner
    ? [
        ["platform", "◆", "School onboarding"],
        ["platform-billing", "◈", "Billing & subscriptions"],
        ["platform-marketers","◆","Marketers & commissions"],
        ["platform-analytics", "▥", "Platform Analytics"],
        ...navItems.filter(([id]) => !["analytics", "branches"].includes(id)),
      ]
    : !schoolDataLive || role === "Administrator"
      ? navItems
      : role === "Teacher"
        ? navItems.filter(([id]) =>
            [
              "dashboard",
              "students",
              "attendance",
              "results",
              "timetable",
              "communications",
            ].includes(id),
          )
        : navItems.filter(([id]) =>
            ["dashboard", "students", "fees", "reports"].includes(id),
          );
function heading(title, subtitle, action = "") {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}
function table(heads, rows) {
  return `<div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan="${heads.length}" class="empty">No matching records.</td></tr>`}</tbody></table></div>`;
}
function studentCell(s) {
  const scholarship=schoolDataLive&&role!=="Teacher"&&scholarships.some(a=>a.student_id===s.id&&a.academic_year===state.settings.academicYear&&a.term===state.settings.term);
  return `<span class="student-name">${esc(s.name)}</span>${scholarship?'<span class="badge gray">Scholarship</span>':""}<span class="sub">${esc(s.admission)}</span>${s.guardianName || s.guardianPhone ? `<span class="sub">Guardian: ${esc(s.guardianName || "—")}${s.guardianPhone ? ` · ${esc(s.guardianPhone)}` : ""}</span>` : ""}`;
}
function badge(n) {
  return n > 0
    ? '<span class="badge amber">Outstanding</span>'
    : n < 0
      ? '<span class="badge">Credit</span>'
      : '<span class="badge">Paid</span>';
}
function parseCsvText(text) {
  const rows = [];
  let row = [],
    value = "",
    quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) {
      row.push(value.trim());
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
    } else value += character;
  }
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}
function downloadStudentTemplate() {
  const content = csv([
      [
        "Student number",
        "Full name",
        "Class",
        "Guardian name",
        "Guardian phone",
      ],
      [
        "STU-2026-001",
        "Example Student",
        "Grade 7 A",
        "Example Guardian",
        "+220 000 0000",
      ],
    ]),
    blob = new Blob(["\ufeff" + content], { type: "text/csv;charset=utf-8" }),
    url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "student-import-template.csv";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function navigate(next) {
  if (
    attendanceDraft &&
    view === "attendance" &&
    !confirm("Leave unsaved attendance changes?")
  )
    return;
  attendanceDraft = null;
  location.hash = next;
  render();
}
function setMobileMenu(open) {
  document.body.classList.toggle("menu-open", open);
  $("#mobile-menu")?.setAttribute("aria-expanded", String(open));
}
function render() {
  view = location.hash.slice(1) || "dashboard";
  if (!visibleNav().some((n) => n[0] === view)) view = isMarketer?"marketer":"dashboard";
  $("#nav").innerHTML = visibleNav()
    .map(
      ([id, icon, label]) =>
        `<a href="#${id}" data-nav="${id}" class="${view === id ? "active" : ""}" ${view === id ? 'aria-current="page"' : ""}><span class="nav-icon" aria-hidden="true">${icon}</span>${label}</a>`,
    )
    .join("");
  setText(
    "#term",
    isMarketer?"Marketer workspace":`${state.settings.academicYear} · ${state.settings.term}`,
  );
  setText(
    "#school-name",
    isMarketer?(marketerData?.marketer?.name||"Marketer"):isPlatformOwner ? "Elegant Empire AI" : state.settings.name,
  );
  $("#content").innerHTML = {
    dashboard,
    branches: () => heading("Manage branches", "Add school outlets, open their records and compare equivalent courses.") + '<div id="branch-page"></div>',
    analytics,
    students,
    admissions,
    attendance,
    fees,
    results,
    timetable,
    reports,
    communications,
    staff,
    activity,
    settings,
    platform,
    "platform-billing": platformBillingPage,
    "platform-marketers": ownerMarketerPage,
    marketer: marketerPage,
    "platform-analytics": platformAnalyticsPage,
  }[view]();
  wire();
  if(view==="marketer"&&!marketerData) loadMarketerWorkspace();
  if(view==="platform-marketers"&&!ownerMarketerData) loadOwnerMarketers();
  if (view === "branches") mountBranches($("#branch-page"), schoolApi, activeSchool);
  if (view === "platform-analytics" && isPlatformOwner) loadPlatformAnalytics();
  if (view === "analytics" && schoolDataLive && role === "Administrator") loadAnalytics();
}
function analytics() {
  if (!schoolDataLive || role !== "Administrator") return heading("Data Analytics", "Sign in as a school administrator to see your school’s analytics.");
  const today = localDate();
  return heading("Data Analytics", `${esc(state.settings.name)} · Turn school records into informed decisions.`) + `
    <section class="panel"><form id="analytics-filter" class="analytics-filter">
      <label>From <input type="date" name="from" value="${today.slice(0,7)}-01" required></label>
      <label>To <input type="date" name="to" value="${today}" required></label>
      <button class="button">Update analytics</button></form>
      <p class="note">Dates filter payment activity, recorded attendance, applications received and result publication dates. Student counts and balances show the current position; enrolment history covers all recorded terms.</p>
    </section><div id="analytics-output" aria-live="polite">Loading your school’s analytics…</div>`;
}
async function loadAnalytics() {
  const form = $("#analytics-filter"), output = $("#analytics-output");
  if (!form || !output) return;
  const button = form.querySelector("button");
  button.disabled = true;
  output.textContent = "Loading your school’s analytics…";
  try {
    const values = new FormData(form);
    const data = await schoolApi(`/api/school/analytics?${new URLSearchParams(values)}`);
    if (!output.isConnected) return;
    const total = rows => rows.reduce((sum,row)=>sum+Number(row.count),0);
    const active = total(data.students.filter(row=>row.status === "active"));
    const marks = total(data.attendance);
    const attended = total(data.attendance.filter(row=>["present","late"].includes(row.status)));
    const cards = [["Active students",active],["Fee collection rate",data.collectionRate === null ? "No charges" : `${data.collectionRate.toFixed(1)}%`],["Exam pass rate",data.exams.passRate === null ? "No classified marks" : `${data.exams.passRate.toFixed(1)}%`],["Outstanding fees",money(Number(data.balances.outstanding))],
      ["Students with a balance",data.balances.owing],["Net payments in range",money(data.payments.reduce((sum,row)=>sum+Number(row.amount),0))],
      ["Attendance in recorded marks",marks ? `${(100*attended/marks).toFixed(1)}%` : "No marks"],
      ["Applications received",total(data.admissions)]];
    const monthly = new Map();
    for (const row of data.attendance) {
      if (!monthly.has(row.month)) monthly.set(row.month,{total:0,present:0});
      const item = monthly.get(row.month); item.total += Number(row.count);
      if (["present","late"].includes(row.status)) item.present += Number(row.count);
    }
    output.innerHTML = `<p class="note">${esc(data.from)} to ${esc(data.to)} · Updated ${esc(new Date(data.generatedAt).toLocaleString())}</p>
      <div class="analytics-cards">${cards.map(([label,value])=>`<section class="panel"><p>${esc(label)}</p><strong>${esc(value)}</strong></section>`).join("")}</div>
      <section class="panel"><h2>Student numbers and class sizes</h2><p class="note">Active rows show current class sizes; other statuses are listed separately.</p>${table(["Class","Status","Students"],data.students.map(row=>`<tr><td>${esc(row.class_name)}</td><td>${esc(row.status)}</td><td>${row.count}</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Monthly income from fee payments</h2><p class="note">Net payments by payment month, after all recorded refunds and voids. Months without payments are omitted. This is not a profit report.</p>${table(["Month","Net payments"],data.payments.map(row=>`<tr><td>${esc(row.month)}</td><td>${money(Number(row.amount))}</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Attendance trend</h2><p class="note">Present plus late divided by all recorded marks, including absent and excused. Missing registers are excluded; this does not measure register completion.</p>${table(["Month","Recorded marks","Present or late","Rate"],[...monthly].map(([month,row])=>`<tr><td>${esc(month)}</td><td>${row.total}</td><td>${row.present}</td><td>${(100*row.present/row.total).toFixed(1)}%</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Repeated absences</h2><p class="note">Students with three or more recorded absent days in the selected dates. Late, excused and missing marks are excluded. Class shown is the current class.</p>${table(["Student","Number","Class","Absent days"],data.absences.map(row=>`<tr><td>${esc(row.full_name)}</td><td>${esc(row.student_number)}</td><td>${esc(row.class_name)}</td><td>${row.absent_days}</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Exam results by subject</h2><p class="note">Latest published version per class, subject and term as of the end date, published within the selected dates. Pass rates count student-subject marks using the saved grading rules; averages are percentages. ${data.exams.unclassified} marks lack saved pass rules and are excluded from pass rates.</p>${table(["Year / term","Class","Subject","Marks","Average","Pass rate"],data.exams.subjects.map(row=>`<tr><td>${esc(row.academic_year)} / ${esc(row.term)}</td><td>${esc(row.class_name)}</td><td>${esc(row.subject_name)}</td><td>${row.marks}</td><td>${row.average.toFixed(1)}%</td><td>${row.passRate === null ? "—" : row.passRate.toFixed(1)+"%"}</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Students needing academic support</h2><p class="note">Published marks below the saved passing threshold. A student may appear once for each subject and term needing follow-up.</p>${table(["Student","Number","Year / term","Class","Subject","Score"],data.exams.support.map(row=>`<tr><td>${esc(row.full_name)}</td><td>${esc(row.student_number)}</td><td>${esc(row.academic_year)} / ${esc(row.term)}</td><td>${esc(row.class_name)}</td><td>${esc(row.subject_name)}</td><td>${row.percentage.toFixed(1)}%</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Enrolment changes by term</h2><p class="note">Active student counts reconstructed from lifecycle events recorded by each term’s closure, or now for the active term. Changes compare consecutive recorded terms. Imports and missing historical events can leave earlier counts incomplete; the first term has no comparison.</p>${table(["Year / term","Position","Active students","Change"],data.enrolment.map(row=>`<tr><td>${esc(row.academic_year)} / ${esc(row.term)}</td><td>${row.status === "closed" ? "At closure" : "Current"}</td><td>${row.active_students}</td><td>${row.change === null ? "—" : (row.change>0 ? "+" : "")+row.change}</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Admission applications</h2><p class="note">Current status of applications received within the selected dates.</p>${table(["Status","Applications"],data.admissions.map(row=>`<tr><td>${esc(row.status)}</td><td>${row.count}</td></tr>`).join(""))}</section>
      <p class="note">Collection rate is the share of all adjusted charges covered by net payments, capped per student so overpayments cannot inflate the rate. No charges means no rate. Outstanding fees are calculated per student after discounts, waivers, refunds and voids. One student’s credit does not reduce another student’s balance. All student statuses are included.</p>`;
  } catch (error) { if (output.isConnected) output.textContent = `Analytics could not load: ${error.message}. Use Update analytics to retry.`; }
  finally { button.disabled = false; }
}
function platformAnalyticsPage() {
  const today=localDate();
  return heading("Platform Analytics", "Your school management business at a glance.") + `
    <section class="panel"><form id="platform-analytics-filter" class="analytics-filter">
      <label>From <input type="date" name="from" value="${today.slice(0,4)}-01-01" required></label>
      <label>To <input type="date" name="to" value="${today}" required></label>
      <button class="button">Update analytics</button></form>
      <p class="note">Dates filter school registrations and subscription payments. School and subscription statuses show the current position.</p>
    </section><div id="platform-analytics-output" aria-live="polite">Loading platform analytics…</div>`;
}
async function loadPlatformAnalytics() {
  if(!isPlatformOwner) return;
  const form=$("#platform-analytics-filter"),output=$("#platform-analytics-output");
  if(!form || !output) return;
  const button=form.querySelector("button"); button.disabled=true;
  output.textContent="Loading platform analytics…";
  try {
    const data=await platformApi(`/api/platform/analytics?${new URLSearchParams(new FormData(form))}`);
    if(!output.isConnected) return;
    const labels={paid:"Paid subscription",trial:"Free trial",uncovered:"No current paid or trial coverage",
      pending:"Pending onboarding",suspended:"Suspended",cancelled:"Cancelled",pending_deletion:"Data retention"};
    const income=data.payments.reduce((sum,row)=>sum+Number(row.amount),0);
    const newSchools=data.growth.reduce((sum,row)=>sum+Number(row.count),0);
    const cards=[["Registered schools",data.totalSchools],["Active schools",data.activeSchools],
      ["Active trials",data.counts.trial],["Paid subscriptions",data.counts.paid],
      ["No current coverage",data.counts.uncovered],["New registrations in range",newSchools],
      ["Subscription income in range",money(income)]];
    const months=new Map();
    for(const row of data.growth) months.set(row.month,{registrations:Number(row.count),amount:0,count:0});
    for(const row of data.payments) {
      if(!months.has(row.month)) months.set(row.month,{registrations:0,amount:0,count:0});
      Object.assign(months.get(row.month),{amount:Number(row.amount),count:Number(row.payment_count)});
    }
    output.innerHTML=`<p class="note">${esc(data.from)} to ${esc(data.to)} · Updated ${esc(new Date(data.generatedAt).toLocaleString())}</p>
      <div class="analytics-cards">${cards.map(([label,value])=>`<section class="panel"><p>${esc(label)}</p><strong>${esc(value)}</strong></section>`).join("")}</div>
      <section class="panel"><h2>School growth and subscription income</h2><p class="note">Payments recorded for your platform, not student fee payments. Includes every payment in the range. Months without activity are omitted. Income is cash recorded, not profit or recurring revenue.</p>${table(["Month","New schools","Payments","Income"],[...months].sort(([a],[b])=>a.localeCompare(b)).map(([month,row])=>`<tr><td>${esc(month)}</td><td>${row.registrations}</td><td>${row.count}</td><td>${money(row.amount)}</td></tr>`).join(""))}</section>
      <section class="panel"><h2>Subscription status</h2>${table(["Status","Schools"],Object.entries(labels).map(([key,label])=>`<tr><td>${esc(label)}</td><td>${data.counts[key]}</td></tr>`).join(""))}<p class="note">No current coverage means no valid paid period or active trial is recorded; it does not establish an unpaid invoice. Pending, suspended and cancelled schools are counted separately.</p></section>
      <section class="panel"><h2>School overview</h2>${table(["School","Access status","Subscription","Trial ends","Paid until"],data.schools.map(row=>`<tr><td>${esc(row.name)}</td><td>${esc(row.status)}</td><td>${esc(labels[row.subscription_state] || row.subscription_state)}</td><td>${platformDate(row.trial_ends_at)}</td><td>${platformDate(row.subscription_paid_until)}</td></tr>`).join(""))}<p class="note">Registration history reflects schools still retained in the platform; permanently deleted schools are not included. <a href="#platform-billing">Manage billing and subscriptions</a></p></section>`;
  } catch(error) { if(output.isConnected) output.textContent=`Platform analytics could not load: ${error.message}. Use Update analytics to retry.`; }
  finally {button.disabled=false;}
}
function schoolAccessButton(school) {
  if (!["active", "suspended"].includes(school.status)) return "—";
  const suspended = school.status === "suspended" || school.billing_status === "suspended";
  return `${["failed", "sending"].includes(school.access_notification_status) ? `<span class="sub">${school.access_notification_status === "sending" ? "Email processing. Retry after 5 minutes if still pending." : "Email failed to send"}</span><button class="text-button retry-access-email" data-id="${esc(school.id)}">Retry email</button>` : ""}<button class="text-button billing-access" data-id="${esc(school.id)}" data-name="${esc(school.name)}" data-action="${suspended ? "reactivate" : "suspend"}">${suspended ? "Reactivate" : "Suspend"}</button>`;
}
function platform() {
  const organisationTypes = [
    ["public", "Public school"],
    ["private", "Private school"],
    ["mission", "Mission school"],
    ["community", "Community school"],
    ["vocational", "Vocational school"],
    ["training_centre", "Skills-training centre"],
    ["college", "College or specialised institute"],
  ];
  const typeLabel = (value) =>
    organisationTypes.find(([key]) => key === value)?.[1] || value;
  const lifecycleAction = (school) => {
    if (["active", "suspended"].includes(school.status)) return schoolAccessButton(school);
    if (school.status === "pending")
      return `<div class="quick-actions"><button class="text-button resend-invitation" data-id="${esc(school.id)}">Resend invitation</button><button class="text-button delete-school" data-id="${esc(school.id)}" data-name="${esc(school.name)}" data-pending="true">Delete pending workspace</button></div>`;
    const eligible =
      Boolean(school.deletion_requested_at) ||
      (school.retention_until && new Date(school.retention_until) <= new Date());
    return `<div class="quick-actions"><button class="text-button restore-school" data-id="${esc(school.id)}" data-name="${esc(school.name)}">Restore</button>${eligible ? `<button class="text-button delete-school" data-id="${esc(school.id)}" data-name="${esc(school.name)}">Permanently delete</button>` : ""}</div>`;
  };
  const lifecycleNote = (school) =>
    school.deletion_requested_at
      ? "Immediate deletion requested"
      : school.retention_until
        ? `Retain until ${new Date(school.retention_until).toLocaleDateString("en-GB")}`
        : school.trial_status === "active" && school.trial_ends_at
          ? `Free trial ends ${new Date(school.trial_ends_at).toLocaleDateString("en-GB")}`
          : `Invitation: ${school.invitation_status || "not sent"}`;
  return (
    heading(
      "School and training-centre onboarding",
      "Create and monitor protected education workspaces.",
    ) +
    `<div class="stack"><section class="panel"><div class="panel-heading"><h2>Create an education workspace</h2><span class="badge gray">Platform Owner</span></div><form id="school-onboarding-form"><div class="form-grid"><div class="field"><label>Organisation name</label><input name="name" maxlength="100" required></div><div class="field"><label>Organisation code</label><input name="slug" maxlength="60" pattern="[-a-z0-9]{3,60}" placeholder="e.g. brikama-skills-centre" required></div><div class="field"><label>Organisation type</label><select name="schoolType">${organisationTypes.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></div><div class="field"><label>Region</label><input name="region" maxlength="80"></div><div class="field"><label>District</label><input name="district" maxlength="80"></div><div class="field"><label>Administrator name</label><input name="administratorName" maxlength="100" required></div><div class="field"><label>Administrator email</label><input name="administratorEmail" type="email" required></div></div><div class="form-actions"><button class="button">Create workspace and send invitation</button></div><div id="platform-error" class="error" role="alert"></div></form></section><section class="panel"><div class="panel-heading"><h2>Education workspaces</h2><button id="refresh-schools" class="text-button">Refresh</button></div>${table(["Organisation", "Type", "Administrator", "Status", "Action"], platformSchools.map((s) => `<tr><td>${esc(s.name)}<span class="sub">${esc(s.slug)}</span></td><td>${esc(typeLabel(s.school_type))}</td><td>${esc(s.administrator_name || "—")}<span class="sub">${esc(s.administrator_email || "")}</span></td><td><span class="badge ${s.status === "active" ? "" : "amber"}">${esc(s.status)}</span><span class="sub">${esc(lifecycleNote(s))}</span></td><td>${lifecycleAction(s)}</td></tr>`).join(""))}</section></div>`
  );
}
const platformSchoolCount = (school) =>
  Number(school.student_count || school.estimated_student_count || 0);
function platformPlan(school) {
  const count = platformSchoolCount(school);
  return { name: "Custom quote", range: `${count} student${count === 1 ? "" : "s"}`, amount: null, custom: true };
}
const platformPlanPrice = () => "Agreed per school";
function platformBillingStatus(school) {
  if (["cancelled", "pending_deletion"].includes(school.status))
    return school.status;
  if (school.status === "pending") return "pending";
  if (school.billing_status === "suspended" || school.status === "suspended")
    return "suspended";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (
    school.subscription_paid_until &&
    new Date(school.subscription_paid_until) >= today
  )
    return "paid";
  if (
    school.trial_status === "active" &&
    school.trial_ends_at &&
    new Date(school.trial_ends_at) >= today
  )
    return "trial";
  return "overdue";
}
const billingStatusLabel = (status) =>
  ({
    trial: "Free trial",
    paid: "Paid & active",
    overdue: "Payment overdue",
    suspended: "Suspended",
    pending: "Pending onboarding",
    cancelled: "Cancelled",
    pending_deletion: "Data retention",
  })[status] || status;
const platformDate = (value) =>
  value ? new Date(value).toLocaleDateString("en-GB") : "—";
function annualQuotePanel(schools) {
  const quotes = platformBilling.quotes || [], rate = Number(platformBilling.baseRateBututs || 0),
    eligible = schools.filter(s => !quotes.some(q=>q.school_id===s.id && !q.cancelled_at && String(q.ends_on).slice(0,10)>=localDate())),
    payable = quotes.filter(q=>!q.cancelled_at && q.paid_installments<q.installments && schools.some(s=>s.id===q.school_id));
  if (!rate) return "";
  return `<section class="panel"><div class="panel-heading"><div><h2>Annual school quotations</h2><p>Private base rate: ${money(rate)} per enrolled student per year. Record only a quotation accepted by the school.</p></div></div>
    <form id="annual-quote-form"><div class="form-grid">
    <div class="field"><label for="quote-school">School</label><select id="quote-school" name="schoolId" required>${eligible.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></div>
    <div class="field"><label for="quote-count">Agreed enrolled student count</label><input id="quote-count" name="studentCount" type="number" min="1" max="1000000" required></div>
    <div class="field"><label for="quote-discount">Discount (dalasi)</label><input id="quote-discount" name="discount" type="number" min="0" step="0.01" value="0" required></div>
    <div class="field"><label for="quote-installments">Payment schedule</label><select id="quote-installments" name="installments"><option value="1">Annual payment</option><option value="2">Two installments, six months apart</option></select></div>
    <div class="field"><label for="quote-reference">Accepted quote reference</label><input id="quote-reference" name="reference" maxlength="200" required></div></div>
    <div class="note" id="quote-preview" aria-live="polite"></div><label class="check"><input type="checkbox" name="accepted" required> The school has accepted this annual quote.</label>
    <div class="form-actions"><button class="button" ${eligible.length?"":"disabled"}>Save accepted quote</button></div><div id="quote-error" class="error" role="alert"></div></form></section>
    <section class="panel"><div class="panel-heading"><div><h2>Record annual installment</h2><p>Record cash actually received; no automatic charges.</p></div></div>
    <form id="quote-payment-form"><div class="form-grid">
    <div class="field"><label for="quote-payment">Accepted quotation</label><select id="quote-payment" name="quoteId" required>${payable.map(q=>`<option value="${esc(q.id)}">${esc(q.school_name)} · ${esc(q.accepted_reference)} · ${q.paid_installments+1}/${q.installments}</option>`).join("")}</select></div>
    <div class="field"><label for="quote-payment-amount">Amount received (dalasi)</label><input id="quote-payment-amount" name="amount" type="number" min="0.01" step="0.01" required></div>
    <div class="field"><label for="quote-payment-method">Payment method</label><select id="quote-payment-method" name="paymentMethod"><option value="cash">Cash</option><option value="wave">Wave</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></div>
    <div class="field"><label for="quote-payment-reference">Receipt reference</label><input id="quote-payment-reference" name="reference" maxlength="100" required></div>
    <div class="field"><label for="quote-payment-date">Payment date</label><input id="quote-payment-date" name="paidOn" type="date" value="${localDate()}" max="${localDate()}" required></div></div>
    <div class="note" id="quote-payment-due"></div><label class="check"><input type="checkbox" name="confirmed" required> I confirm this payment has been received.</label>
    <div class="form-actions"><button class="button" ${payable.length?"":"disabled"}>Record installment</button></div><div id="quote-payment-error" class="error" role="alert"></div></form></section>
    <section class="panel"><div class="panel-heading"><h2>Annual quote history</h2></div>${table(["School","Annual amount","Coverage period","Installments received","Action"],quotes.map(q=>`<tr><td>${esc(q.school_name)}<span class="sub">${q.student_count} students · ${esc(q.accepted_reference)}</span></td><td>${money(Number(q.annual_amount_bututs))}<span class="sub">Discount: ${money(Number(q.discount_bututs))}</span></td><td>${platformDate(q.starts_on)} – ${platformDate(q.ends_on)}</td><td>${q.cancelled_at?"Cancelled":q.paid_installments+" / "+q.installments}</td><td>${!q.cancelled_at && !q.paid_installments?`<button class="text-button cancel-annual-quote" data-id="${esc(q.id)}">Cancel unpaid quote</button>`:"—"}</td></tr>`).join(""))}</section>`;
}
function wireAnnualQuotes() {
  if (!$("#annual-quote-form")) return;
  const rate = Number(platformBilling.baseRateBututs), quotes = platformBilling.quotes || [];
  const updateQuote = () => {
    const count=Number($("#quote-count").value), discount=Math.round(Number($("#quote-discount").value)*100), total=count*rate-discount;
    const installments=Number($("#quote-installments").value);
    setText("#quote-preview", count>0 && total>=installments && discount>=0
      ? "Annual total: "+money(total)+(installments===2?" · First: "+money(Math.floor(total/2))+" · Second: "+money(total-Math.floor(total/2)):"")
      : "Enter a student count and a valid discount.");
  };
  const selectSchool = () => {
    const school=platformBilling.schools.find(s=>s.id===$("#quote-school").value);
    $("#quote-count").value=school?platformSchoolCount(school):"";
    updateQuote();
  };
  $("#quote-school").onchange=selectSchool;
  for(const id of ["#quote-count","#quote-discount","#quote-installments"]) $(id).oninput=updateQuote;
  selectSchool();
  const updatePayment = () => {
    const q=quotes.find(q=>q.id===$("#quote-payment").value);
    const total=Number(q?.annual_amount_bututs||0), first=q?.installments===2?Math.floor(total/2):total;
    $("#quote-payment-amount").value=q?((q.paid_installments===0?first:total-first)/100).toFixed(2):"";
    setText("#quote-payment-due",q?"Due: "+platformDate(q.paid_installments===0?q.starts_on:q.midpoint):"No outstanding installments.");
  };
  $("#quote-payment").onchange=updatePayment;
  updatePayment();
  const submit = (selector,url,errorSelector,transform,message) => {
    $(selector).onsubmit=async e=>{
      e.preventDefault();
      const button=e.currentTarget.querySelector(".button");
      button.disabled=true; setText(errorSelector,"");
      try {
        const data=transform(Object.fromEntries(new FormData(e.currentTarget)));
        await platformApi(url,{method:"POST",body:JSON.stringify(data)});
        await loadPlatformBilling(); toast(message);
      } catch(err) {setText(errorSelector,err.message);button.disabled=false;}
    };
  };
  submit("#annual-quote-form","/api/platform/billing/quotes","#quote-error",d=>({...d,discountBututs:Math.round(Number(d.discount)*100),accepted:d.accepted==="on"}),"Accepted annual quote saved.");
  submit("#quote-payment-form","/api/platform/billing/quote-payments","#quote-payment-error",d=>({...d,installment:quotes.find(q=>q.id===d.quoteId)?.paid_installments+1,amountBututs:Math.round(Number(d.amount)*100),confirmed:d.confirmed==="on"}),"Installment receipt recorded.");
  document.querySelectorAll(".cancel-annual-quote").forEach(button=>button.onclick=async()=>{
    const reason=prompt("Reason for cancelling this unpaid quote:");
    if (!reason?.trim()) return;
    button.disabled=true;
    try {await platformApi("/api/platform/billing/quotes/cancel",{method:"POST",body:JSON.stringify({quoteId:button.dataset.id,reason})});await loadPlatformBilling();toast("Unpaid quote cancelled.");}
    catch(err){toast(err.message);button.disabled=false;}
  });
}
function platformBillingPage() {
  const schools = platformBilling.schools.map((school) => ({
      ...school,
      billingState: platformBillingStatus(school),
    })),
    shown = schools.filter(
      (school) => billingFilter === "all" || school.billingState === billingFilter,
    ),
    totals = Object.fromEntries(
      ["trial", "paid", "overdue", "suspended"].map((status) => [
        status,
        schools.filter((school) => school.billingState === status).length,
      ]),
    ),
    payable = schools.filter((school) =>
      ["active", "suspended"].includes(school.status),
    );
  return (
    heading(
      "Billing and subscriptions",
      "Monitor trials, record payments and control school access.",
    ) +
    `<div class="cards billing-summary"><div class="card"><div class="card-label">Free trials</div><div class="number">${totals.trial}</div></div><div class="card"><div class="card-label">Paid & active</div><div class="number">${totals.paid}</div></div><div class="card"><div class="card-label">Payment overdue</div><div class="number">${totals.overdue}</div></div><div class="card"><div class="card-label">Suspended</div><div class="number">${totals.suspended}</div></div></div>
    <div class="stack">${annualQuotePanel(payable)}<section class="panel"><div class="panel-heading"><div><h2>Record a legacy school payment</h2><p>For earlier agreements only. Use annual quotes for new subscriptions.</p></div><span class="badge gray">Platform owner only</span></div><form id="subscription-payment-form"><div class="form-grid"><div class="field"><label for="billing-school">School</label><select id="billing-school" name="schoolId" required>${payable.filter(s=>!(platformBilling.quotes||[]).some(q=>q.school_id===s.id&&!q.cancelled_at)).map((school) => { const plan = platformPlan(school); return `<option value="${esc(school.id)}">${esc(school.name)} · ${platformSchoolCount(school)} students · ${esc(plan.name)}</option>`; }).join("")}</select></div><div class="field"><label for="billing-amount">Amount received (dalasi)</label><input id="billing-amount" name="amount" inputmode="decimal" placeholder="Enter the agreed amount" required></div><div class="field"><label for="billing-method">Payment method</label><select id="billing-method" name="paymentMethod"><option value="cash">Cash</option><option value="wave">Wave</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></div><div class="field"><label for="billing-reference">Payment or quote reference (optional)</label><input id="billing-reference" name="reference" maxlength="100" placeholder="Quotation, Wave or bank reference"></div><div class="field"><label for="billing-date">Payment date</label><input id="billing-date" name="paidOn" type="date" value="${localDate()}" required></div><div class="field"><label for="billing-months">Months covered</label><input id="billing-months" name="coverageMonths" type="number" min="1" max="24" value="1" required></div></div><div class="form-actions"><button class="button" ${payable.length ? "" : "disabled"}>Record payment</button></div><div id="billing-error" class="error" role="alert"></div></form></section>
    <section class="panel"><div class="panel-heading"><div><h2>School subscription status</h2><p>${shown.length} of ${schools.length} schools shown</p></div><div class="toolbar"><label for="billing-filter">Filter</label><select id="billing-filter"><option value="all">All schools</option>${["trial", "paid", "overdue", "suspended", "pending", "cancelled", "pending_deletion"].map((status) => `<option value="${status}" ${billingFilter === status ? "selected" : ""}>${billingStatusLabel(status)}</option>`).join("")}</select><button id="refresh-billing" class="text-button">Refresh</button></div></div>${table(["School", "Pricing", "Trial / paid until", "Last payment", "Status", "Action"], shown.map((school) => { const plan = platformPlan(school), status = school.billingState; return `<tr><td><span class="student-name">${esc(school.name)}</span><span class="sub">${platformSchoolCount(school)} students · ${esc(school.administrator_email || "")}</span></td><td>${esc(plan.name)}<span class="sub">${esc(platformPlanPrice(plan))}</span></td><td>${status === "trial" ? `Trial: ${platformDate(school.trial_ends_at)}` : `Paid: ${platformDate(school.subscription_paid_until)}`}</td><td>${school.last_payment_date ? `${money(Number(school.last_payment_amount))}<span class="sub">${platformDate(school.last_payment_date)} · ${esc(String(school.last_payment_method || "").replaceAll("_", " "))}</span>` : "—"}</td><td><span class="badge ${["overdue", "suspended", "cancelled", "pending_deletion"].includes(status) ? "amber" : ""}">${esc(billingStatusLabel(status))}</span></td><td>${schoolAccessButton(school)}</td></tr>`; }).join(""))}</section>
    <section class="panel"><div class="panel-heading"><h2>Recent subscription payments</h2><small>Latest ${platformBilling.payments.length}</small></div>${table(["Date", "School", "Amount", "Method / reference", "Coverage"], platformBilling.payments.map((payment) => `<tr><td>${platformDate(payment.paid_on)}</td><td>${esc(payment.school_name)}</td><td>${money(Number(payment.amount_bututs))}</td><td>${esc(String(payment.payment_method).replaceAll("_", " "))}<span class="sub">${esc(payment.payment_reference || "No reference")}</span></td><td>${payment.coverage_months} month${payment.coverage_months === 1 ? "" : "s"}<span class="sub">Until ${platformDate(payment.coverage_ends_on)}</span></td></tr>`).join(""))}</section></div>`
  );
}
const commissionSum=(rows,key)=>rows.reduce((sum,r)=>sum+Number(r[key]||0),0);
function referralBilling(r) {
  if(r.status!=="approved") return r.status;
  if(r.own_school_conflict) return "Own school — no commission";
  if(!r.school_status) return "Archived";
  if(r.school_status==="pending") return "Pending onboarding";
  if(r.school_status==="suspended") return "Suspended";
  if(r.school_status==="cancelled"||r.school_status==="pending_deletion") return "Inactive";
  if(r.subscription_paid_until&&String(r.subscription_paid_until).slice(0,10)>=localDate()) return "Paying customer";
  if(r.trial_status==="active"&&r.trial_ends_at&&String(r.trial_ends_at).slice(0,10)>=localDate()) return "Free trial";
  return "Awaiting payment";
}
function commissionCards(rows){
  return `<div class="cards billing-summary"><div class="card"><div class="card-label">Net commission earned</div><div class="number">${money(commissionSum(rows,"effective_bututs"))}</div></div><div class="card"><div class="card-label">Awaiting payout</div><div class="number">${money(commissionSum(rows,"pending_bututs"))}</div></div><div class="card"><div class="card-label">Paid to marketer</div><div class="number">${money(commissionSum(rows,"payout_amount_bututs"))}</div></div><div class="card"><div class="card-label">Refund recovery due</div><div class="number">${money(commissionSum(rows,"recovery_bututs"))}</div></div></div>`;
}
function commissionTable(rows,owner=false){
  const people=ownerMarketerData?.marketers||[];
  return table([...(owner?["Marketer"]:[]),"School","Payment date","Subscription received","Commission (15%)","Payout status",...(owner?["Action"]:[])],rows.map(r=>`<tr>${owner?`<td>${esc(people.find(m=>m.id===r.marketer_id)?.full_name||"Marketer")}</td>`:""}<td>${esc(r.school_name)}</td><td>${platformDate(r.payment_date)}</td><td>${money(Number(r.received_bututs))}${Number(r.refunded_bututs)>0?`<span class="sub">Refund: ${money(Number(r.refunded_bututs))}</span>`:""}</td><td>${money(r.effective_bututs)}</td><td>${r.recovery_bututs>0?`Recovery due: ${money(r.recovery_bututs)}`:r.paid_at?`Paid · ${money(Number(r.payout_amount_bututs))}`:r.pending_bututs>0?"Awaiting payout":"Reversed"}${r.paid_at?`<span class="sub">${platformDate(r.paid_at)}</span>`:""}</td>${owner?`<td>${r.pending_bututs>0?`<button class="text-button commission-action" data-id="${esc(r.id)}" data-action="payout">Record payout</button>`:""} ${Number(r.received_bututs)>Number(r.refunded_bututs)?`<button class="text-button commission-action" data-id="${esc(r.id)}" data-action="refund">Record refund</button>`:""}</td>`:""}</tr>`).join(""));
}
function marketerPage(){
  const data=marketerData||{referrals:[],commissions:[]};
  return heading("My referrals & commissions","Track the schools you introduce and your recurring earnings from confirmed subscription payments.",'<button class="button secondary" id="refresh-marketer">Refresh</button>')+commissionCards(data.commissions)+`<div class="stack"><section class="panel"><div class="panel-heading"><div><h2>Introduce a school</h2><p>Submit the school's contact details for owner review. Do not enter student information.</p></div></div><form id="marketer-referral-form"><div class="form-grid">
    <div class="field"><label for="ref-school">School name</label><input id="ref-school" name="schoolName" maxlength="160" required></div><div class="field"><label for="ref-region">Region or town</label><input id="ref-region" name="region" maxlength="80"></div><div class="field"><label for="ref-contact">Contact name</label><input id="ref-contact" name="contactName" maxlength="120"></div><div class="field"><label for="ref-email">Contact email</label><input id="ref-email" name="contactEmail" type="email" maxlength="254"></div><div class="field"><label for="ref-phone">Contact phone</label><input id="ref-phone" name="contactPhone" maxlength="50"></div><div class="field"><label for="ref-notes">Notes</label><input id="ref-notes" name="notes" maxlength="500"></div></div><div class="form-actions"><button class="button" ${marketerData?"":"disabled"}>Submit referral</button></div><div id="marketer-error" class="error" role="alert"></div></form></section>
    <section class="panel"><h2>My schools</h2>${table(["School","Region","Review status","Subscription status"],data.referrals.map(r=>`<tr><td>${esc(r.official_school_name||r.school_name)}</td><td>${esc(r.region||"—")}</td><td>${esc(r.status)}${r.status==="rejected"?`<span class="sub">${esc(r.review_reason||"")}</span>`:""}</td><td>${esc(referralBilling(r))}</td></tr>`).join(""))}</section>
    <section class="panel"><h2>Commission history</h2><p>15% of each confirmed annual subscription receipt after discounts and refunds. Free trials and unpaid quotes do not earn commission. Your own school and its linked branches are excluded.</p>${commissionTable(data.commissions)}</section></div>`;
}
function marketerEmailLabel(m){
  if(m.status!=="invited") return m.status==="active"?"Activated":"Access disabled";
  return ({not_sent:"Email not sent",sending:"Sending email",sent:"Email sent",failed:"Email failed"})[m.invite_delivery_status]||"Email not sent";
}
function marketerEmailError(code){
  return ({smtp_not_configured:"Email service is not configured.",smtp_auth_failed:"Email service sign-in failed.",smtp_connection_failed:"Cannot connect to the email server.",recipient_rejected:"The email server rejected the recipient.",portal_url_invalid:"The portal email link is not configured correctly.",email_failed:"The invitation email could not be sent."})[code]||"";
}
function marketerEmailSending(m){
  return m.invite_delivery_status==="sending"&&m.invite_delivery_started_at&&Date.now()-new Date(m.invite_delivery_started_at).getTime()<120000;
}
function ownerMarketerPage(){
  const data=ownerMarketerData||{marketers:[],referrals:[],commissions:[],schools:[]};
  const available=data.schools.filter(s=>!data.referrals.some(r=>r.school_id===s.id&&r.status==="approved"));
  return heading("Marketers & commissions","Invite marketers, approve one referral per school and record confirmed commission payouts.",'<button class="button secondary" id="refresh-owner-marketers">Refresh</button>')+commissionCards(data.commissions)+`<div class="stack">
    <section class="panel"><h2>Invite marketer</h2><p>Access is invitation-only. Activated marketers sign in through the <a href="/?workspace=marketer" target="_blank" rel="noopener">private marketer portal</a>, not the school dashboard.</p><form id="marketer-invite-form"><div class="form-grid"><div class="field"><label for="marketer-name">Full name</label><input id="marketer-name" name="name" maxlength="120" required></div><div class="field"><label for="marketer-email">Email address</label><input id="marketer-email" name="email" type="email" maxlength="254" required></div></div><div class="form-actions"><button class="button" ${ownerMarketerData?"":"disabled"}>Send activation email</button></div><div id="marketer-owner-error" class="error" role="alert"></div></form>${marketerInviteMessage?`<div class="note" role="status">${esc(marketerInviteMessage)}</div>`:""}${marketerInviteLink?`<div class="note"><label for="marketer-invite-link">Private invitation link (expires in 7 days)</label><input id="marketer-invite-link" readonly value="${esc(marketerInviteLink)}"><button class="button secondary" id="copy-marketer-invite">Copy invitation link</button><p>You can also share this link privately with the invited marketer if needed.</p></div>`:""}</section>
    <section class="panel"><h2>Marketer accounts</h2>${table(["Name","Email","Status","Invitation email","Action"],data.marketers.map(m=>`<tr><td>${esc(m.full_name)}</td><td>${esc(m.email)}</td><td>${esc(m.status)}</td><td><span class="badge ${m.status==="invited"&&m.invite_delivery_status!=="sent"?"amber":""}">${esc(marketerEmailLabel(m))}</span>${m.status==="invited"&&m.invite_email_sent_at?`<span class="sub">${platformDate(m.invite_email_sent_at)}</span>`:""}${m.status==="invited"&&m.invite_delivery_status==="failed"?`<span class="sub">${esc(marketerEmailError(m.invite_delivery_error))}</span>`:""}${m.status==="invited"&&m.invite_delivery_status==="sending"&&!marketerEmailSending(m)?'<span class="sub">Delivery status unavailable. Resend if needed.</span>':""}</td><td>${m.status==="invited"?`<button class="text-button marketer-reissue" data-id="${esc(m.id)}" ${marketerEmailSending(m)?"disabled":""}>Resend invitation email</button>`:`<button class="text-button marketer-access" data-id="${esc(m.id)}" data-status="${m.status==="active"?"disabled":"active"}">${m.status==="active"?"Disable access":"Enable access"}</button>`}</td></tr>`).join(""))}</section>
    <section class="panel"><h2>Pending referrals</h2><p>Match a referral to the correct school workspace before its first paid subscription. A school can belong to only one marketer. A marketer cannot earn commission from their own school or its linked branches.</p>${data.referrals.filter(r=>r.status==="pending").map(r=>`<article class="admission-card"><div><h3>${esc(r.school_name)}</h3><p>${esc(r.marketer_name)} · ${esc(r.region||"Unspecified region")}</p><p>${esc(r.contact_name||"")} · ${esc(r.contact_email||"")} · ${esc(r.contact_phone||"")}</p><p>${esc(r.notes||"")}</p></div><form class="referral-review" data-id="${esc(r.id)}"><div class="form-grid"><div class="field"><label>School workspace</label><select name="schoolId"><option value="">Choose the verified school</option>${available.map(s=>`<option value="${esc(s.id)}">${esc(s.name)} · ${esc(s.status)}</option>`).join("")}</select></div><div class="field"><label>Review reason</label><input name="reason" maxlength="300" required></div></div><div class="form-actions"><button class="button" name="action" value="approve">Approve referral</button><button class="button secondary" name="action" value="reject">Reject referral</button></div><div class="error" role="alert"></div></form></article>`).join("")||"<p>No pending referrals.</p>"}</section>
    <section class="panel"><h2>Referral history</h2>${table(["Marketer","School","Status","Review reason"],data.referrals.filter(r=>r.status!=="pending").map(r=>`<tr><td>${esc(r.marketer_name)}</td><td>${esc(r.official_school_name||r.school_name)}</td><td>${esc(r.status)}${r.own_school_conflict?'<span class="sub">Own school — no commission</span>':""}</td><td>${esc(r.review_reason||"—")}</td></tr>`).join(""))}</section>
    <section class="panel"><h2>Commission ledger</h2><p>Record external payouts and confirmed subscription refunds here. No money is sent automatically. Refunds after payout show an amount to recover.</p>${commissionTable(data.commissions,true)}</section></div>`;
}
async function loadMarketerWorkspace(){
  try{marketerData=await platformApi("/api/marketer/dashboard");if(view==="marketer"&&isMarketer)render();}
  catch(err){setText("#marketer-error",err.message);}
}
async function loadOwnerMarketers(){
  try{ownerMarketerData=await platformApi("/api/platform/marketers");if(view==="platform-marketers"&&isPlatformOwner)render();}
  catch(err){setText("#marketer-owner-error",err.message);}
}
function wireMarketers(){
  if(view==="marketer"){
    $("#refresh-marketer").onclick=loadMarketerWorkspace;
    $("#marketer-referral-form").onsubmit=async e=>{
      e.preventDefault();const button=e.currentTarget.querySelector(".button"),data=Object.fromEntries(new FormData(e.currentTarget));button.disabled=true;
      try{await platformApi("/api/marketer/referrals",{method:"POST",body:JSON.stringify(data)});await loadMarketerWorkspace();toast("Referral submitted.");}
      catch(err){setText("#marketer-error",err.message);button.disabled=false;}
    };
    return;
  }
  if(view!=="platform-marketers")return;
  $("#refresh-owner-marketers").onclick=loadOwnerMarketers;
  const post=(path,data)=>platformApi("/api/platform/marketers"+path,{method:"POST",body:JSON.stringify(data)});
  const invitation=async result=>{
    marketerInviteLink=result.link||(result.token?new URL("/?marketerInvite="+encodeURIComponent(result.token),location.origin).href:"");
    marketerInviteMessage=result.deliveryStatus==="sent"?"Activation email accepted by the email server. The marketer should check their inbox and spam folder."
      :result.deliveryStatus==="failed"?"Invitation saved, but email sending failed. "+marketerEmailError(result.deliveryError)+" Resend the email or share the private link."
      :result.deliveryStatus==="superseded"?"The invitation has changed or already been activated. Refresh the account list."
      :"Invitation saved. Email delivery status is unavailable. Refresh the account list or share the private link if shown.";
    await loadOwnerMarketers();
    if(view==="platform-marketers"&&isPlatformOwner) render();
    toast(marketerInviteMessage);
  };
  $("#marketer-invite-form").onsubmit=async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector(".button"),d=Object.fromEntries(new FormData(e.currentTarget));button.disabled=true;button.textContent="Sending…";
    try{await invitation(await post("",d));}
    catch(err){setText("#marketer-owner-error",err.message);button.disabled=false;button.textContent="Send activation email";}
  };
  if($("#copy-marketer-invite"))$("#copy-marketer-invite").onclick=async()=>{try{await navigator.clipboard.writeText(marketerInviteLink);toast("Invitation link copied.");}catch{ $("#marketer-invite-link").select();toast("Select and copy the link.");}};
  document.querySelectorAll(".marketer-reissue").forEach(b=>b.onclick=async()=>{if(!confirm("Resend the activation email? The old link will stop working."))return;b.disabled=true;try{await invitation(await post("/invite",{marketerId:b.dataset.id}));}catch(err){toast(err.message);b.disabled=false;}});
  document.querySelectorAll(".marketer-access").forEach(b=>b.onclick=async()=>{if(!confirm("Change marketer access? Existing earned commissions are preserved."))return;b.disabled=true;try{await post("/access",{marketerId:b.dataset.id,status:b.dataset.status});await loadOwnerMarketers();}catch(err){toast(err.message);b.disabled=false;}});
  document.querySelectorAll(".referral-review").forEach(form=>form.onsubmit=async e=>{
    e.preventDefault();const button=e.submitter,d=Object.fromEntries(new FormData(form));if(!button)return;
    button.disabled=true;
    try{await post("/review",{...d,referralId:form.dataset.id,action:button.value});await loadOwnerMarketers();toast("Referral reviewed.");}
    catch(err){form.querySelector(".error").textContent=err.message;button.disabled=false;}
  });
  document.querySelectorAll(".commission-action").forEach(b=>b.onclick=async()=>{
    const row=ownerMarketerData.commissions.find(r=>r.id===b.dataset.id),action=b.dataset.action;
    let amount=row.pending_bututs,reason="";
    if(action==="refund"){
      const value=prompt("Actual subscription refund received by the school (dalasi):");if(value===null)return;
      try{amount=cents(value);}catch(err){toast(err.message);return;}
      reason=prompt("Reason for refund:")||"";if(!reason.trim())return;
    }
    const reference=prompt(action==="payout"?"External payout transaction reference:":"Confirmed subscription refund reference:");if(!reference?.trim())return;
    if(!confirm("Confirm "+(action==="payout"?"actual payout of ":"actual refund of ")+money(amount)+"? This records the transaction; no money is transferred."))return;
    b.disabled=true;
    try{await post("/commission",{commissionId:row.id,action,amountBututs:amount,reference,reason,confirmed:true});await loadOwnerMarketers();toast("Commission ledger updated.");}
    catch(err){toast(err.message);b.disabled=false;}
  });
}
async function platformApi(path, options = {}) {
  accessToken = await authenticatedToken();
  let response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + accessToken,
      ...options.headers,
      "X-Workspace": isMarketer?"marketer":"platform",
    },
  });
  if (response.status === 401) {
    accessToken = await authenticatedToken(true);
    response = await fetch(path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + accessToken,
        ...options.headers,
        "X-Workspace": isMarketer?"marketer":"platform",
      },
    });
  }
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Request failed");
  return data;
}
async function loadSchools() {
  try {
    platformSchools = (await platformApi("/api/platform/schools")).schools;
    if (view === "platform") render();
  } catch (err) {
    if (view === "platform") $("#platform-error").textContent = err.message;
  }
}
async function loadPlatformBilling() {
  try {
    platformBilling = await platformApi("/api/platform/billing");
    if (view === "platform-billing") render();
  } catch (err) {
    if (view === "platform-billing") setText("#billing-error", err.message);
  }
}
const isTrainingOrganisation = () =>
  ["vocational", "training_centre", "college"].includes(
    activeSchool?.schoolType,
  );
async function loadProgrammes() {
  if (!schoolDataLive || !isTrainingOrganisation()) return;
  schoolProgrammes = (await schoolApi("/api/school/programmes")).programmes;
}
async function schoolApi(path, options = {}) {
  if(isMarketer) throw Error("Switch to an authorized school workspace first.");
  accessToken = await authenticatedToken();
  let response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + accessToken,
      ...options.headers,
      "X-Workspace": "school",
      "X-School-Id": activeSchool?.id || "",
    },
  });
  if (response.status === 401) {
    accessToken = await authenticatedToken(true);
    response = await fetch(path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + accessToken,
        ...options.headers,
        "X-Workspace": "school",
        "X-School-Id": activeSchool?.id || "",
      },
    });
  }
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Request failed");
  return data;
}
async function loadSchoolStudents() {
  const data = await schoolApi("/api/school/students");
  schoolClassIds = new Map(data.classes.map((item) => [item.name, item.id]));
  schoolSubjectIds = new Map(data.subjects.map((item) => [item.name, item.id]));
  state.settings.classes = data.classes.map((item) => item.name);
  state.settings.subjects = data.subjects.map((item) => item.name);
  teacherAssignments = data.assignments || [];
  state.students = data.students.map((student) => ({
    id: student.id,
    admission: student.student_number,
    name: student.full_name,
    class: student.class_name || "Unassigned",
    guardianName: student.guardian_name || "",
    guardianPhone: student.guardian_phone || "",
    dateOfBirth: student.date_of_birth?.slice(0, 10) || "",
    gender: student.gender || "",
    address: student.address || "",
    previousSchool: student.previous_school || "",
    admissionDate: student.admission_date?.slice(0, 10) || "",
    status: student.status || "active",
  }));
  state.attendance = {};
  state.marks = {};
  state.remarks = {};
  state.published = [];
  selectedClass = state.settings.classes[0];
  if (!schoolSubjects(selectedClass).includes(selectedSubject))
    selectedSubject = schoolSubjects(selectedClass)[0];
  if (!schoolClasses().includes(promotionFrom))
    promotionFrom = schoolClasses()[0];
  if (!schoolClasses().includes(promotionTo) || promotionTo === promotionFrom)
    promotionTo =
      schoolClasses().find((name) => name !== promotionFrom) || promotionFrom;
  if (!schoolClasses().includes(timetableClass))
    timetableClass = schoolClasses()[0];
  schoolDataLive = true;
}
async function loadStudentLifecycle(studentId) {
  if (!schoolDataLive || !studentId) {
    studentLifecycle = [];
    return;
  }
  const data = await schoolApi(`/api/school/students/${studentId}/lifecycle`);
  studentLifecycle = data.events || [];
}
async function loadGuardianFollowUps() {
  if (!schoolDataLive) {
    guardianFollowUps = [];
    return;
  }
  const data = await schoolApi("/api/school/guardian-follow-ups");
  guardianFollowUps = data.followUps || [];
}
async function loadAdmissions() {
  const data = await schoolApi("/api/school/admissions");
  admissionApplications = data.applications || [];
}
async function loadSchoolFinance() {
  const data = await schoolApi("/api/school/finance");
  schoolFeeTypeIds = new Map(data.feeTypes.map((item) => [item.name, item.id]));
  schoolFeeRates = data.feeRates || [];
  feeBalances = new Map((data.chargeBalances||[]).map(row=>[row.id,row]));
  scholarships = data.scholarships || [];
  state.settings.feeTypes = data.feeTypes.map((item) => item.name);
  state.charges = data.charges.map((charge) => ({
    id: charge.id,
    studentId: charge.student_id,
    label: charge.description,
    amount: Number(charge.amount_bututs),
    originalAmount: Number(charge.original_amount_bututs),
    dueDate: charge.due_date ? String(charge.due_date).slice(0, 10) : "",
    academicYear: charge.academic_year,
    term: charge.term,
    createdAt: charge.created_at,
  }));
  state.payments = data.payments.map((payment) => ({
    id: payment.id,
    studentId: payment.student_id,
    amount: Number(payment.amount_bututs),
    originalAmount: Number(payment.original_amount_bututs),
    reference: payment.receipt_number,
    date: String(payment.paid_on).slice(0, 10),
    status: payment.status || "recorded",
    feeChargeId: payment.fee_charge_id,
    scholarshipId: payment.scholarship_id,
    academicYear: payment.academic_year,
    term: payment.term,
  }));
  state.paymentAdjustments = data.paymentAdjustments || [];
  state.feeAdjustments = data.feeAdjustments || [];
}
async function loadSchoolStaff() {
  schoolStaff = (await schoolApi("/api/school/staff")).staff;
}
async function loadSchoolActivity() {
  schoolActivity = (await schoolApi("/api/school/activity")).activity;
}
async function loadAcademicPeriods() {
  if (!schoolDataLive || role !== "Administrator") return;
  const data = await schoolApi("/api/school/academic-periods");
  academicPeriods = data.periods || [];
  if (data.current) {
    state.settings.academicYear = data.current.current_academic_year;
    state.settings.term = data.current.current_term;
  }
}
async function loadSchoolAttendance(
  date = selectedDate,
  className = selectedClass,
) {
  if (!schoolDataLive || !className) return;
  const data = await schoolApi(
      `/api/school/attendance?date=${encodeURIComponent(date)}&class=${encodeURIComponent(className)}`,
    ),
    classIds = new Set(
      state.students
        .filter((student) => student.class === className)
        .map((student) => student.id),
    ),
    existing = { ...(state.attendance[date]?.marks || {}) };
  for (const studentId of classIds) delete existing[studentId];
  state.attendance[date] = {
    marks: { ...existing, ...data.marks },
    saved: data.saved,
  };
}
async function loadSchoolResults(
  className = selectedClass,
  subjectName = selectedSubject,
  term = selectedResultTerm,
) {
  if (!schoolDataLive || !className) return;
  const data = await schoolApi(
    `/api/school/results?class=${encodeURIComponent(className)}&subject=${encodeURIComponent(subjectName)}&term=${encodeURIComponent(term)}`,
  );
  const classStudentIds = new Set(
    state.students
      .filter((student) => student.class === className)
      .map((student) => student.id),
  );
  for (const studentId of classStudentIds) delete state.marks[studentId];
  for (const studentId of classStudentIds) delete state.remarks[studentId];
  state.published = state.published.filter(
    (item) =>
      !(
        item.class === className &&
        item.subject === subjectName &&
        item.term === term
      ),
  );
  if (!data.assessment) return;
  for (const mark of data.marks) {
    state.marks[mark.student_id] = Number(mark.score);
    state.remarks[mark.student_id] = mark.remark || "";
  }
  state.published.push({
    class: className,
    subject: data.assessment.subject_name || subjectName,
    term: data.assessment.term,
    version: Number(data.assessment.version),
    pass: Number(data.assessment.pass_mark_snapshot ?? state.settings.pass),
    gradeScale: data.assessment.grade_scale || state.settings.gradeScale,
    entries: data.marks.map((mark) => ({
      id: mark.student_id,
      admission: mark.student_number,
      name: mark.full_name,
      score: Number(mark.score),
      remark: mark.remark || "",
    })),
  });
}
async function loadResultTerms() {
  if (!schoolDataLive) {
    resultTerms = [
      ...new Set([
        state.settings.term,
        ...state.published.map((item) => item.term).filter(Boolean),
      ]),
    ];
    return;
  }
  resultTerms = (await schoolApi("/api/school/result-terms")).terms;
  if (!resultTerms.includes(selectedResultTerm))
    selectedResultTerm = state.settings.term;
}
async function loadTimetable(className = timetableClass) {
  if (!schoolDataLive || !className) return;
  timetableEntries = (
    await schoolApi(
      `/api/school/timetable?class=${encodeURIComponent(className)}`,
    )
  ).entries;
}
function schoolSetupChecklist() {
  if (!schoolDataLive || role !== "Administrator") return "";
  const steps = [
      {
        label: "Confirm school settings",
        help: "Check the school name, term and pass mark.",
        complete: Boolean(state.settings.name && state.settings.term && Number.isFinite(Number(state.settings.pass))),
        page: "settings",
      },
      {
        label: "Add classes",
        help: "Create the classes or grade levels used by the school.",
        complete: schoolClasses().length > 0,
        page: "settings",
      },
      {
        label: "Add subjects",
        help: "Add subjects before teachers begin entering results.",
        complete: state.settings.subjects.length > 0,
        page: "settings",
      },
      {
        label: "Register students",
        help: "Add one student or import the existing register.",
        complete: state.students.length > 0,
        page: "students",
      },
      {
        label: "Configure fee types",
        help: "Add tuition and any other school charges.",
        complete: state.settings.feeTypes.length > 0,
        page: "settings",
      },
      {
        label: "Invite staff",
        help: "Give teachers or finance staff the correct access.",
        complete: schoolStaff.length > 0,
        page: "staff",
      },
    ],
    completed = steps.filter((step) => step.complete).length,
    percent = Math.round((completed / steps.length) * 100);
  return `<section class="setup-checklist"><div class="setup-heading"><div><span class="eyebrow">GETTING STARTED</span><h2>${completed === steps.length ? "Your school setup is complete" : "Finish setting up your school"}</h2><p>${completed} of ${steps.length} steps completed</p></div><strong>${percent}%</strong></div><div class="setup-progress" role="progressbar" aria-label="School setup progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div><div class="setup-steps">${steps.map((step, index) => `<a href="#${step.page}" class="setup-step ${step.complete ? "complete" : ""}"><span class="setup-status" aria-hidden="true">${step.complete ? "✓" : index + 1}</span><span><strong>${esc(step.label)}</strong><small>${esc(step.help)}</small></span><span class="setup-action">${step.complete ? "Review" : "Start"} →</span></a>`).join("")}</div></section>`;
}
function dashboard() {
  const charges = state.charges.reduce((s, c) => s + c.amount, 0),
    paid = state.payments.reduce((s, p) => s + p.amount, 0),
    outstanding = state.students.reduce(
      (sum, s) => sum + Math.max(0, balance(state, s.id)),
      0,
    );
  const summary = attendanceSummary(
    state.attendance[selectedDate]?.marks || {},
  );
  const commonActions =
    role === "Teacher"
      ? [
          ["attendance", "✓", "Take attendance", "Mark today’s class attendance"],
          ["results", "▤", "Enter results", "Record marks and remarks"],
          ["students", "♙", "Find a student", "Open the student register"],
        ]
      : role === "Finance"
        ? [
            ["fees", "◈", "Record payment", "Add a fee payment or charge"],
            ["reports", "↗", "Payment reports", "Print or download balances"],
            ["students", "♙", "Find a student", "Open the student register"],
          ]
        : [
            ["students", "＋", "Register student", "Add one student or import a list"],
            ["attendance", "✓", "Take attendance", "Mark today’s attendance"],
            ["fees", "◈", "Record payment", "Update fees and balances"],
            ["results", "▤", "Enter results", "Prepare and publish marks"],
            ["communications", "✉", "Message parents", "Prepare WhatsApp messages"],
          ];
  const stats = [
    [
      "Total students",
      state.students.length,
      "Across " +
        schoolClasses().length +
        (schoolDataLive ? " classes" : " demo classes"),
      "♙",
    ],
    [
      "Recorded payments",
      money(paid),
      schoolDataLive
        ? "Recorded school transactions"
        : "Demo transactions · not actual collections",
      "◈",
    ],
    [
      "Outstanding fees",
      money(outstanding),
      "Credits are shown separately in fees",
      "↗",
    ],
    [
      "Attendance",
      summary.rate === null ? "—" : summary.rate + "%",
      summary.marked + " of " + state.students.length + " marked today",
      "✓",
    ],
  ];
  return (
    heading(
      "A clearer view of your school",
      schoolDataLive
        ? "Welcome back. Here’s your school workspace."
        : "Welcome back. Here’s your fictional school workspace.",
      `<a class="button" href="#students">＋ Add a student</a>`,
    ) +
    `<section class="dashboard-shortcuts" aria-labelledby="quick-actions-title"><div class="panel-heading"><div><h2 id="quick-actions-title">What would you like to do?</h2><p>Choose a common task to get started.</p></div></div><div class="shortcut-grid">${commonActions.map(([id, icon, label, help]) => `<a class="shortcut-card" href="#${id}"><span class="shortcut-icon" aria-hidden="true">${icon}</span><span><strong>${label}</strong><small>${help}</small></span><span aria-hidden="true">→</span></a>`).join("")}</div></section>${operationsActionCentre()}${schoolSetupChecklist()}<div class="cards">${stats.map(([label, n, sub, icon]) => `<div class="card"><div class="card-label">${label}<span class="stat-icon" aria-hidden="true">${icon}</span></div><div class="number">${n}</div><small>${sub}</small></div>`).join("")}</div><div class="grid"><section class="panel"><div class="panel-heading"><h2>Student overview</h2><a class="text-button" href="#students">View all students →</a></div>${table(
      ["Student", "Class", "Fee status"],
      state.students
        .slice(0, 5)
        .map(
          (s) =>
            `<tr><td>${studentCell(s)}</td><td>${esc(s.class)}</td><td>${badge(balance(state, s.id))}</td></tr>`,
        )
        .join(""),
    )}</section><section class="panel"><div class="panel-heading"><h2>Fees at a glance</h2><small>${schoolDataLive ? "Current ledger" : "Current demo ledger"}</small></div><div class="number">${money(paid)}</div><p>recorded against ${money(charges)} in charges</p><div class="bar" role="meter" aria-label="Payments relative to charges" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${charges ? Math.min(100, Math.round((paid / charges) * 100)) : 0}"><div class="bar-fill" id="fee-bar"></div></div><div class="bar-row"><div class="bar-label"><span>Total charges</span><strong>${money(charges)}</strong></div><div class="bar-label"><span>Unpaid student balances</span><strong>${money(outstanding)}</strong></div></div><div class="quick-actions"><a class="button secondary" href="#fees">Record payment</a><a class="button secondary" href="#reports">Export report</a></div><div class="note">${schoolDataLive ? "Student and financial records are securely stored in the school database." : "This prototype uses fictional records stored only in this browser."}</div></section><section class="panel wide"><div class="panel-heading"><h2>Your next tasks</h2><span class="badge gray">${esc(role)} ${schoolDataLive ? "workspace" : "demo view"}</span></div><div class="quick-actions">${(role ===
    "Teacher"
      ? [
          ["attendance", "Take class attendance"],
          ["results", "Enter draft marks"],
        ]
      : role === "Finance"
        ? [
            ["fees", "Review fee balances"],
            [
              "reports",
              schoolDataLive ? "Download ledger" : "Download demo ledger",
            ],
          ]
        : [
            ["students", "Review student register"],
            ["attendance", "Take class attendance"],
            ["results", "Prepare results"],
          ]
    )
      .map(
        ([id, label]) =>
          `<a class="button secondary" href="#${id}">${label} →</a>`,
      )
      .join(
        "",
      )}</div><p class="note">Demo view changes these shortcuts only. It does not enforce permissions.</p></section></div>`
  );
}
// Run independent reads together without flooding the school API. Wait for every
// started read to settle before reporting an error, so retries cannot race them.
async function runSchoolLoads(tasks, concurrency = 4) {
  let next = 0;
  const errors = [];
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (next < tasks.length) {
      const index = next++;
      try { await tasks[index](); }
      catch (error) { errors.push(error); }
    }
  }));
  if (errors.length) throw errors[0];
}
async function loadSchoolWorkspace() {
  // Student loading initializes classes and clears attendance/results caches.
  await loadSchoolStudents();
  const tasks = [loadGuardianFollowUps];
  if (role === "Administrator" || role === "Finance") tasks.push(loadSchoolFinance);
  else { state.charges = []; state.payments = []; }
  if (role === "Administrator" || role === "Teacher") {
    tasks.push(loadAttentionAttendance, loadTimetable, async () => {
      // Keep academic-period and result-term dependencies in order.
      if (role === "Administrator") await loadAcademicPeriods();
      await loadResultTerms();
      await loadSchoolResults();
    });
  }
  if (role === "Administrator") {
    tasks.push(loadSchoolStaff, loadSchoolActivity, loadProgrammes, loadAdmissions);
  }
  await runSchoolLoads(tasks);
}
const attentionAttendanceLoaded = new Set();
async function loadAttentionAttendance() {
  if (!schoolDataLive || !["Administrator", "Teacher"].includes(role)) return;
  const today = localDate();
  await runSchoolLoads(schoolClasses().map((className) => async () => {
    await loadSchoolAttendance(today, className);
    attentionAttendanceLoaded.add(JSON.stringify([today, className]));
  }), 3);
}
function operationsActionCentre() {
  if (!schoolDataLive) return "";
  const today = localDate(), actions = [],
    dueFollowUps = guardianFollowUps.filter((item) => item.status === "open" && item.follow_up_on && String(item.follow_up_on).slice(0,10) <= today).length,
    todayMarks = state.attendance[today]?.marks || {};
  if (dueFollowUps)
    actions.push(["communications",dueFollowUps,"Guardian follow-ups due",`${dueFollowUps} open follow-ups are due today or overdue.`,"urgent"]);
  if (role === "Administrator" || role === "Teacher") {
    for (const className of schoolClasses()) {
      if (!attentionAttendanceLoaded.has(JSON.stringify([today, className]))) {
        actions.push(["attendance","—",`Check attendance for ${className}`,"Today’s attendance has not been checked. Open the register to review it.","normal",className]);
        continue;
      }
      const unmarked = activeStudents().filter((student) => student.class === className && (!todayMarks[student.id] || todayMarks[student.id] === "unmarked")).length;
      if (unmarked) actions.push(["attendance",unmarked,`Attendance incomplete for ${className}`,`${unmarked} active students still unmarked for today.`,"urgent",className]);
    }
  }
  if (role === "Administrator") {
    const pending = admissionApplications.filter((item) => item.status === "pending").length,
      incomplete = studentDataQuality().missing.length;
    if (pending) actions.push(["admissions",pending,"Admissions awaiting review",`${pending} application${pending === 1 ? "" : "s"} need approval or rejection.`,"normal"]);
    if (incomplete) actions.push(["students",incomplete,"Student records need information",`${incomplete} record${incomplete === 1 ? "" : "s"} are missing important identity or guardian details.`,"normal"]);
  }
  if (role === "Administrator" || role === "Finance") {
    const owing = state.students.filter((student) => balance(state,student.id) > 0);
    if (owing.length)
      actions.push(["fees",owing.length,"Outstanding student balances",`${money(owing.reduce((total, student) => total + balance(state,student.id), 0))} outstanding across ${owing.length} students. Review balances and payment history before following up.`,"normal"]);
  }
  return `<section class="action-centre" aria-labelledby="action-centre-title"><div class="panel-heading"><div><span class="eyebrow">Operations action centre</span><h2 id="action-centre-title">Needs your attention today</h2><p>${actions.length ? `Based on saved records · ${today} · your permitted classes and tasks.` : `No pending items in the records checked for ${today}.`}</p></div><span class="badge ${actions.some((item) => item[4] === "urgent") ? "amber" : "gray"}">${actions.length} task group${actions.length === 1 ? "" : "s"}</span><button class="button secondary" id="refresh-attention">Refresh priorities</button></div>${actions.length ? `<div class="action-list">${actions.map(([page,count,title,description,priority,className]) => `<a ${className ? `data-attention-class="${esc(className)}"` : ""} href="#${page}" class="action-item ${priority}"><span class="action-count">${count}</span><span><strong>${esc(title)}</strong><small>${esc(description)}</small></span><span class="action-open">Open →</span></a>`).join("")}</div>` : '<div class="action-clear"><span aria-hidden="true">✓</span><strong>You’re up to date</strong><small>Refresh priorities to check for updates from your team.</small></div>'}</section>`;
}
function printStudentIdCards() {
  const students = activeStudents().filter(
    (student) => !studentClass || student.class === studentClass,
  );
  if (!students.length) {
    toast("No active students are available for this class.");
    return;
  }
  const popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the printable ID cards.");
    return;
  }
  const cards = students
    .map(
      (student) =>
        `<article class="id-card"><div class="id-head">${schoolLogo("school-mark")}<div><strong>${esc(state.settings.name)}</strong><small>STUDENT IDENTIFICATION CARD</small></div></div><div class="id-body"><div class="photo">${esc(student.name.charAt(0).toUpperCase())}</div><div class="details"><h2>${esc(student.name)}</h2><p><span>Student number</span><strong>${esc(student.admission)}</strong></p><p><span>Class</span><strong>${esc(student.class)}</strong></p><p><span>Term</span><strong>${esc(state.settings.term)}</strong></p></div></div><div class="guardian"><span>Guardian</span><strong>${esc(student.guardianName || "Not recorded")}</strong><span>${esc(student.guardianPhone || "No phone number")}</span></div><footer>Generated by School Management Portal · Elegant Empire AI</footer></article>`,
    )
    .join("");
  popup.document.write(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(studentClass || "All students")} ID Cards</title><style>@page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font:11px Arial;color:#17322b;margin:0}.sheet{display:grid;grid-template-columns:repeat(2,1fr);gap:8mm 7mm}.id-card{height:59mm;border:1px solid #aec7bd;border-radius:10px;overflow:hidden;break-inside:avoid;background:#fff;position:relative}.id-head{height:17mm;background:#146a56;color:white;display:flex;align-items:center;gap:10px;padding:8px 12px}.id-head strong{display:block;font-size:14px}.id-head small{display:block;font-size:7px;letter-spacing:1px;margin-top:3px}.school-mark{width:33px;height:33px;border-radius:50%;background:white;color:#146a56;display:grid;place-items:center;font-size:19px;font-weight:bold}.id-body{display:flex;gap:12px;padding:10px 12px 7px}.photo{width:48px;height:55px;background:#eaf4ef;border:1px solid #c6dacf;border-radius:7px;display:grid;place-items:center;color:#146a56;font-size:25px;font-weight:bold}.details{flex:1}.details h2{font-size:14px;margin:0 0 5px}.details p{display:flex;justify-content:space-between;gap:8px;margin:3px 0;font-size:9px}.details span,.guardian span{color:#60736d}.guardian{border-top:1px solid #e3ece8;margin:0 12px;padding:6px 0;display:flex;gap:6px;align-items:center;font-size:8px}.guardian strong{margin-right:auto}footer{position:absolute;bottom:0;left:0;right:0;background:#f2f6f3;padding:4px 12px;font-size:6px;color:#60736d}.print{margin:0 0 12px;padding:9px 14px;background:#146a56;color:white;border:0;border-radius:6px}@media(max-width:650px){.sheet{grid-template-columns:1fr}.id-card{height:62mm}}@media print{.print{display:none}}</style></head><body><button class="print" onclick="window.print()">Print or save as PDF</button><main class="sheet">${cards}</main></body></html>`,
  );
  popup.document.close();
}
async function openStudentProfile(studentId) {
  const popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the student profile.");
    return;
  }
  popup.document.write(
    "<p style='font-family:Arial;padding:24px'>Preparing student profile…</p>",
  );
  try {
    let student, attendance, finance, academicResults, permissions;
    if (schoolDataLive) {
      const data = await schoolApi(`/api/school/students/${studentId}/profile`);
      student = {
        id: data.student.id,
        admission: data.student.student_number,
        name: data.student.full_name,
        class: data.student.class_name || "Unassigned",
        guardianName: data.student.guardian_name || "",
        guardianPhone: data.student.guardian_phone || "",
        status: data.student.status,
        joined: data.student.created_at,
      };
      attendance = data.attendance;
      finance = data.finance
        ? {
            charges: Number(data.finance.charges),
            payments: Number(data.finance.payments),
          }
        : null;
      academicResults = data.results.map((result) => ({
        subject: result.subject_name,
        score: Number(result.score),
        maximum: Number(result.maximum_score),
        remark: result.remark || "",
        gradeScale: result.grade_scale || state.settings.gradeScale,
        pass: Number(result.pass_mark_snapshot ?? state.settings.pass),
      }));
      permissions = data.permissions;
    } else {
      student = state.students.find((item) => item.id === studentId);
      const values = Object.values(state.attendance)
        .map((record) => record.marks?.[studentId])
        .filter(Boolean);
      attendance = {
        marked: values.length,
        present: values.filter((value) => value === "present").length,
        late: values.filter((value) => value === "late").length,
        absent: values.filter((value) => value === "absent").length,
        excused: values.filter((value) => value === "excused").length,
      };
      finance = {
        charges: state.charges
          .filter((item) => item.studentId === studentId)
          .reduce((sum, item) => sum + item.amount, 0),
        payments: state.payments
          .filter((item) => item.studentId === studentId)
          .reduce((sum, item) => sum + item.amount, 0),
      };
      const latest = new Map();
      state.published
        .filter((item) => item.term === state.settings.term)
        .forEach((item) => latest.set(item.subject || "General", item));
      academicResults = [...latest.values()]
        .map((snapshot) => {
          const entry = snapshot.entries.find(
            (item) => (item.studentId || item.id) === studentId,
          );
          return entry
            ? {
                subject: snapshot.subject || "General",
                score: Number(entry.score),
                maximum: 100,
                remark: entry.remark || "",
              }
            : null;
        })
        .filter(Boolean);
      permissions = { academic: true, finance: true };
    }
    if (!student) throw Error("Student not found.");
    const eligible = attendance
        ? Number(attendance.present) +
          Number(attendance.late) +
          Number(attendance.absent)
        : 0,
      attendanceRate = eligible
        ? Math.round(
            ((Number(attendance.present) + Number(attendance.late)) /
              eligible) *
              100,
          )
        : null,
      financeBalance = finance ? finance.charges - finance.payments : 0,
      academicSection = permissions.academic
        ? `<section><h2>Current-term results</h2>${table(
            ["Subject", "Score", "Grade", "Outcome", "Remark"],
            academicResults
              .map((result) => {
                const percentage = (result.score / result.maximum) * 100;
                return `<tr><td>${esc(result.subject)}</td><td>${result.score} / ${result.maximum}</td><td>${esc(resultGrade(percentage,result.pass,result.gradeScale))}</td><td>${resultOutcome(percentage,result.pass,result.gradeScale)}</td><td>${esc(result.remark || "—")}</td></tr>`;
              })
              .join(""),
          )}</section><section><h2>Attendance summary</h2><div class="summary"><span>Marked: <strong>${Number(attendance?.marked || 0)}</strong></span><span>Present: <strong>${Number(attendance?.present || 0)}</strong></span><span>Late: <strong>${Number(attendance?.late || 0)}</strong></span><span>Absent: <strong>${Number(attendance?.absent || 0)}</strong></span><span>Excused: <strong>${Number(attendance?.excused || 0)}</strong></span><span>Rate: <strong>${attendanceRate === null ? "—" : attendanceRate + "%"}</strong></span></div></section>`
        : "",
      financeSection = permissions.finance
        ? `<section><h2>Financial summary</h2><div class="summary"><span>Total charges: <strong>${money(finance.charges)}</strong></span><span>Total paid: <strong>${money(finance.payments)}</strong></span><span>Balance: <strong>${money(financeBalance)}</strong></span></div></section>`
        : "";
    popup.document.open();
    popup.document.write(
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(student.admission)} Student Profile</title><style>@page{size:A4 portrait;margin:14mm}body{font:12px Arial;color:#203330;margin:0;padding:16px}header{border-bottom:3px solid #146a56;padding-bottom:14px;margin-bottom:20px}h1{margin:0 0 6px}h2{font-size:16px;margin:24px 0 10px}.details{display:grid;grid-template-columns:1fr 1fr;gap:9px 24px}.summary{display:flex;gap:10px;flex-wrap:wrap}.summary span{padding:8px 11px;background:#edf5ef;border-radius:5px}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #dce6e1;text-align:left}th{background:#eaf4ef}.print{margin:20px 0;padding:10px 15px;background:#146a56;color:white;border:0;border-radius:6px}@media(max-width:600px){.details{grid-template-columns:1fr}table{min-width:650px}}@media print{.print{display:none}body{padding:0}}</style></head><body><header>${schoolPrintIdentity(`Complete Student Profile · ${esc(state.settings.term)}`)}</header><div class="details"><div><strong>Student:</strong> ${esc(student.name)}</div><div><strong>Student number:</strong> ${esc(student.admission)}</div><div><strong>Class:</strong> ${esc(student.class)}</div><div><strong>Status:</strong> ${esc(student.status || "active")}</div><div><strong>Guardian:</strong> ${esc(student.guardianName || "—")}</div><div><strong>Guardian phone:</strong> ${esc(student.guardianPhone || "—")}</div></div>${academicSection}${financeSection}<button class="print" onclick="window.print()">Print or save as PDF</button></body></html>`,
    );
    popup.document.close();
  } catch (error) {
    popup.close();
    toast(error.message);
  }
}
function promotionPanel() {
  const promotionStudents = activeStudents().filter(
    (student) => student.class === promotionFrom,
  );
  return `<section class="panel" id="promotion-panel"><div class="panel-heading"><div><h2>Promote students</h2><p>Move selected active students to their next class without losing their records.</p></div><span class="badge gray">Administrator only</span></div><form id="promotion-form"><div class="toolbar"><label for="promotion-from">Current class</label><select id="promotion-from">${options(schoolClasses(), promotionFrom)}</select><label for="promotion-to">Next class</label><select id="promotion-to">${options(schoolClasses(), promotionTo)}</select><button type="button" class="text-button" id="promotion-select-all">Select all</button></div>${table(["Select", "Student", "Current class"], promotionStudents.map((student) => `<tr><td><input type="checkbox" class="promotion-student" value="${esc(student.id)}" aria-label="Select ${esc(student.name)}"></td><td>${studentCell(student)}</td><td>${esc(student.class)}</td></tr>`).join(""))}<div class="form-actions"><button type="submit" class="button" ${schoolClasses().length < 2 || !promotionStudents.length ? "disabled" : ""}>Promote selected students</button><span class="status-text">Only active students in the current class can be promoted.</span></div><div id="promotion-error" class="error" role="alert"></div></form></section>`;
}
const lifecycleLabel = (type) => ({
  admitted: "Admitted", promoted: "Promoted", class_changed: "Class changed",
  transferred_out: "Transferred out", withdrawn: "Withdrawn", graduated: "Graduated",
  re_enrolled: "Re-enrolled", deactivated: "Deactivated", reactivated: "Reactivated",
})[type] || String(type || "").replaceAll("_", " ");
function lifecyclePanel(student) {
  const active = (student.status || "active") === "active";
  return `<section class="panel" id="student-lifecycle-panel"><div class="panel-heading"><div><h2>Student lifecycle history</h2><p>Record official enrolment changes without deleting previous records.</p></div><span class="badge gray">${studentLifecycle.length} events</span></div><form id="student-lifecycle-form"><div class="form-grid"><div class="field"><label for="lifecycle-action">Action</label><select id="lifecycle-action" name="action">${active ? '<option value="transfer">Transfer to another school</option><option value="withdraw">Withdraw</option><option value="graduate">Graduate</option><option value="deactivate">Deactivate</option>' : '<option value="re_enrol">Re-enrol</option><option value="reactivate">Reactivate</option>'}</select></div><div class="field"><label for="lifecycle-date">Effective date</label><input id="lifecycle-date" name="eventDate" type="date" value="${localDate()}" required></div><div class="field"><label for="lifecycle-class">Class after re-enrolment</label><select id="lifecycle-class" name="className"><option value="">Keep current class</option>${options(schoolClasses(), "")}</select></div><div class="field"><label for="related-school">Receiving school (for transfer)</label><input id="related-school" name="relatedSchool" maxlength="160" placeholder="School name"></div><div class="field"><label for="lifecycle-reason">Reason</label><textarea id="lifecycle-reason" name="reason" maxlength="300" required placeholder="Why is this change being recorded?"></textarea></div></div><div class="form-actions"><button class="button">Save lifecycle event</button><span class="status-text">History entries cannot overwrite earlier events.</span></div><div id="lifecycle-error" class="error" role="alert"></div></form>${table(["Date","Event","Status / class","Reason"],studentLifecycle.map((event) => `<tr><td>${esc(String(event.event_date).slice(0,10))}</td><td>${esc(lifecycleLabel(event.event_type))}</td><td>${esc(event.previous_status || "—")} → ${esc(event.new_status || "—")}<span class="sub">${esc(event.previous_class || "—")} → ${esc(event.new_class || "—")}</span></td><td>${esc(event.reason)}${event.related_school ? `<span class="sub">School: ${esc(event.related_school)}</span>` : ""}</td></tr>`).join(""))}</section>`;
}
function studentDataQuality() {
  const missing = state.students.map((student) => {
      const fields = [];
      if (!student.guardianName) fields.push("guardian name");
      if (!student.guardianPhone) fields.push("guardian phone");
      if (!student.dateOfBirth) fields.push("date of birth");
      if (!student.admissionDate) fields.push("admission date");
      if (!student.class || student.class === "Unassigned") fields.push("class");
      return { student, fields };
    }).filter((item) => item.fields.length),
    nameGroups = new Map();
  for (const student of state.students) {
    const key = student.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!nameGroups.has(key)) nameGroups.set(key, []);
    nameGroups.get(key).push(student);
  }
  const duplicates = [...nameGroups.values()].filter((group) => group.length > 1);
  return { missing, duplicates };
}
function studentDataQualityPanel() {
  const { missing, duplicates } = studentDataQuality(),
    complete = state.students.length - missing.length;
  return `<section class="panel" id="student-quality-panel"><div class="panel-heading"><div><h2>Student record quality</h2><p>Review incomplete records and possible duplicates before they affect reports.</p></div><button class="button secondary" id="student-quality-csv">Download review list</button></div><div class="cards"><div class="card"><div class="card-label">Complete records</div><div class="number">${complete}</div><small>All key identity and guardian fields present</small></div><div class="card"><div class="card-label">Need information</div><div class="number">${missing.length}</div><small>One or more important fields are missing</small></div><div class="card"><div class="card-label">Possible duplicate groups</div><div class="number">${duplicates.length}</div><small>Same normalized full name; review before editing</small></div></div>${missing.length ? `<h3>Incomplete records</h3>${table(["Student","Missing information","Action"],missing.map(({ student,fields }) => `<tr><td>${studentCell(student)}</td><td>${esc(fields.join(", "))}</td><td><button class="text-button edit-student" data-id="${esc(student.id)}">Complete record</button></td></tr>`).join(""))}` : '<div class="note">All student records contain the key information checked here.</div>'}${duplicates.length ? `<h3>Possible duplicates</h3><div class="note">These are review warnings only. No student is deleted or merged automatically.</div>${table(["Name","Student numbers","Classes","Action"],duplicates.map((group) => `<tr><td>${esc(group[0].name)}</td><td>${group.map((student) => esc(student.admission)).join("<br>")}</td><td>${group.map((student) => esc(student.class)).join("<br>")}</td><td>${group.map((student) => `<button class="text-button edit-student" data-id="${esc(student.id)}">Review ${esc(student.admission)}</button>`).join("<br>")}</td></tr>`).join(""))}` : ""}</section>`;
}
function downloadStudentQualityCsv() {
  const { missing, duplicates } = studentDataQuality(), duplicateIds = new Set(duplicates.flat().map((student) => student.id)),
    content = csv([
      ["Student number","Student name","Class","Status","Missing information","Possible duplicate"],
      ...state.students.filter((student) => duplicateIds.has(student.id) || missing.some((item) => item.student.id === student.id)).map((student) => [
        student.admission,student.name,student.class,student.status || "active",
        missing.find((item) => item.student.id === student.id)?.fields.join("; ") || "",
        duplicateIds.has(student.id) ? "Review same-name records" : "",
      ]),
    ]), blob = new Blob(["\ufeff" + content],{ type: "text/csv;charset=utf-8" }),
    url = URL.createObjectURL(blob), anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `student-data-quality-${localDate()}.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  toast("Student data quality review downloaded.");
}
function students() {
  const list = state.students.filter(
      (s) =>
        (!studentClass || s.class === studentClass) &&
        (!studentStatus || (s.status || "active") === studentStatus) &&
        `${s.name} ${s.admission}`.toLowerCase().includes(search.toLowerCase()),
    ),
    editing = state.students.find((s) => s.id === editingStudentId);
  return (
    heading(
      "Students",
      "Keep a clear register of enrolment and class assignments.",
      '<button class="button secondary" id="print-id-cards">Print student ID cards</button>',
    ) +
    `<div class="stack"><section class="panel"><div class="panel-heading"><h2>${editing ? "Edit student" : schoolDataLive ? "Register a student" : "Register a fictional student"}</h2><span class="badge gray">${schoolDataLive ? "School record" : "Demo record"}</span></div><form id="student-form"><div class="form-grid"><div class="field"><label for="student-number">Student number</label><input id="student-number" name="studentNumber" maxlength="30" required autocomplete="off" placeholder="e.g. STU-2026-001" value="${esc(editing?.admission || "")}"></div><div class="field"><label for="name">Student full name</label><input id="name" name="name" maxlength="80" required placeholder="e.g. Awa Example" value="${esc(editing?.name || "")}"></div><div class="field"><label for="new-class">Class</label><select id="new-class" name="class">${options(schoolClasses(), editing?.class || schoolClasses()[0])}</select></div></div><div class="form-actions"><button class="button">${editing ? "Save changes" : "Add student"}</button>${editing ? '<button type="button" class="button secondary" id="cancel-edit">Cancel</button>' : ""}<span class="status-text">Each student number must be unique within this school.</span></div><div class="error" id="form-error" role="alert"></div></form></section>${editing && schoolDataLive ? lifecyclePanel(editing) : ""}${studentDataQualityPanel()}<section class="panel" id="student-import-panel"><div class="panel-heading"><div><h2>Import students from Excel</h2><p>Download the CSV template, complete it in Excel, then upload the saved CSV file.</p></div></div><form id="student-import-form"><div class="form-grid"><div class="field"><label for="student-import-file">Completed CSV file</label><input id="student-import-file" name="file" type="file" accept=".csv,text/csv" required></div></div><div class="form-actions"><button type="button" class="button secondary" id="student-template">Download template</button><button class="button">Import students</button><span class="status-text">Maximum 1,000 students per file.</span></div><div id="student-import-error" class="error" role="alert"></div></form></section><section class="panel"><div class="panel-heading"><h2>Student register</h2><small>${list.length} students</small></div><div class="toolbar"><input id="search" type="search" aria-label="Search students" value="${esc(search)}" placeholder="Search name or student number"><select id="student-class" aria-label="Filter students by class"><option value="">All classes</option>${options(schoolClasses(), studentClass)}</select><select id="student-status" aria-label="Filter students by status"><option value="">All statuses</option>${options(["active", "inactive", "withdrawn", "transferred", "graduated"], studentStatus)}</select></div>${table(["Student", "Class", "Status", "Balance", "Action"], list.map((s) => `<tr><td>${studentCell(s)}</td><td>${esc(s.class)}</td><td><span class="badge ${(s.status || "active") === "active" ? "" : "gray"}">${esc(s.status || "active")}</span></td><td>${money(balance(state, s.id))}</td><td><button class="text-button edit-student" data-id="${s.id}">${schoolDataLive ? "Edit / lifecycle" : "Edit"}</button>${schoolDataLive ? "" : ` · <button class="text-button student-status-action" data-id="${s.id}" data-status="${(s.status || "active") === "active" ? "inactive" : "active"}">${(s.status || "active") === "active" ? "Deactivate" : "Reactivate"}</button>`}</td></tr>`).join(""))}</section></div>`
  );
}
function schoolAdmissionLink() {
  return new URL(`/admissions?school=${encodeURIComponent(activeSchool?.slug || "")}`, location.origin).href;
}
function admissions() {
  const pending = admissionApplications.filter((item) => item.status === "pending");
  return (
    heading(
      "Student admissions",
      "Review public applications before creating official student records.",
      `<a class="button secondary" href="/admissions?school=${encodeURIComponent(activeSchool?.slug || "")}" target="_blank" rel="noopener">Open public application form</a>`,
    ) +
    `<div class="stack"><section class="panel"><h2>Your school’s online admission link</h2><p>Share this link with parents and applicants. Your school is selected automatically; applicants do not need a school code. Applications appear below for your review.</p><label for="school-admission-link">Shareable application link</label><input class="search" id="school-admission-link" readonly value="${esc(schoolAdmissionLink())}"><div class="quick-actions"><button class="button" id="copy-admission-link">Copy admission link</button><a class="button secondary" href="${esc(schoolAdmissionLink())}" target="_blank" rel="noopener">Preview application form</a></div><p id="admission-link-message" role="status" aria-live="polite"></p></section><section class="panel"><div class="panel-heading"><div><h2>Pending applications</h2><p>Approval requires a unique student number and class.</p></div><span class="badge amber">${pending.length} pending</span></div>${pending.length ? pending.map((item) => `<article class="admission-card"><div><h3>${esc(item.full_name)}</h3><p>${esc(item.preferred_class || "No preferred class")} · Applied ${new Date(item.created_at).toLocaleDateString("en-GB")}</p><p>Guardian: ${esc(item.guardian_name)} · ${esc(item.guardian_phone)}${item.guardian_email ? ` · ${esc(item.guardian_email)}` : ""}</p>${item.date_of_birth ? `<p>Date of birth: ${esc(String(item.date_of_birth).slice(0, 10))}</p>` : ""}${item.previous_school ? `<p>Previous school: ${esc(item.previous_school)}</p>` : ""}${item.address ? `<p>Address: ${esc(item.address)}</p>` : ""}${item.notes ? `<p>Notes: ${esc(item.notes)}</p>` : ""}</div><form class="admission-review" data-id="${esc(item.id)}"><div class="form-grid"><div class="field"><label>Student number</label><input name="studentNumber" maxlength="30" required placeholder="STU-2026-001"></div><div class="field"><label>Class</label><select name="className">${options(schoolClasses(), item.preferred_class || schoolClasses()[0])}</select></div></div><div class="form-actions"><button class="button" name="action" value="approve">Approve and register</button><button class="button secondary" name="action" value="reject">Reject</button></div><div class="error" role="alert"></div></form></article>`).join("") : '<div class="empty-state">No pending admission applications.</div>'}</section><section class="panel"><div class="panel-heading"><h2>Application history</h2><small>${admissionApplications.length} total</small></div>${table(["Student","Guardian","Status","Submitted"], admissionApplications.map((item) => `<tr><td>${esc(item.full_name)}</td><td>${esc(item.guardian_name)}<span class="sub">${esc(item.guardian_phone)}</span></td><td><span class="badge ${item.status === "pending" ? "amber" : item.status === "approved" ? "" : "gray"}">${esc(item.status)}</span></td><td>${new Date(item.created_at).toLocaleDateString("en-GB")}</td></tr>`).join(""))}</section></div>`
  );
}
function attendance() {
  const list = activeStudents().filter((s) => s.class === selectedClass),
    record = state.attendance[selectedDate] || { marks: {}, saved: null };
  const marks = attendanceDraft || record.marks;
  const count = list.filter(
    (s) => marks[s.id] && marks[s.id] !== "unmarked",
  ).length;
  return (
    heading(
      "Attendance",
      "Record daily attendance. Unmarked is never treated as absent.",
    ) +
    `<section class="panel"><div class="toolbar"><label for="att-class">Class</label><select id="att-class">${options(schoolClasses(), selectedClass)}</select><label for="att-date">Date</label><input id="att-date" type="date" value="${selectedDate}" required><span class="badge ${count === list.length ? "" : "amber"}">${count}/${list.length} marked</span></div>${table(["Student", "Attendance"], list.map((s) => `<tr><td>${studentCell(s)}</td><td><select class="attendance-select" data-student="${s.id}" aria-label="Attendance for ${esc(s.name)}">${options(["unmarked", "present", "late", "absent", "excused"], marks[s.id] || "unmarked")}</select></td></tr>`).join(""))}<div class="form-actions"><button class="button" id="save-attendance">Save attendance</button><button class="button secondary" id="present-all">Mark class present</button><button class="button secondary" id="print-attendance">Print report</button><button class="button secondary" id="attendance-csv">Download CSV</button><span class="status-text" id="attendance-status">${attendanceDraft ? "Unsaved changes" : record.saved ? `${schoolDataLive ? "Saved" : "Saved in browser"} · ${count === list.length ? "class complete" : "class incomplete"}` : "Not saved yet"}</span></div><div class="note">Attendance rate = present + late divided by present + late + absent. Excused and unmarked are excluded. Save changes before printing or downloading.</div></section>`
  );
}
function attendanceReportData() {
  const marks = state.attendance[selectedDate]?.marks || {},
    students = activeStudents()
      .filter((student) => student.class === selectedClass)
      .map((student) => ({
        ...student,
        attendanceStatus: marks[student.id] || "unmarked",
      })),
    summary = attendanceSummary(marks);
  for (const status of ["present", "late", "absent", "excused"])
    summary[status] = students.filter(
      (student) => student.attendanceStatus === status,
    ).length;
  return { students, summary };
}
function printAttendanceReport() {
  if (attendanceDraft) {
    toast("Save the attendance changes before printing.");
    return;
  }
  const { students, summary } = attendanceReportData(),
    popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the printable attendance report.");
    return;
  }
  popup.document.write(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Attendance ${esc(selectedDate)}</title><style>@page{size:A4 portrait;margin:14mm}body{font:12px Arial;color:#203330;margin:0;padding:16px}header{border-bottom:3px solid #146a56;padding-bottom:12px;margin-bottom:20px}h1{margin:0 0 6px}.summary{display:flex;gap:18px;flex-wrap:wrap;margin:14px 0}.summary span{padding:7px 10px;background:#edf5ef;border-radius:5px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #dce6e1;text-align:left}th{background:#eaf4ef}button{margin:18px 0;padding:10px 15px;background:#146a56;color:#fff;border:0;border-radius:6px}@media print{button{display:none}body{padding:0}}</style></head><body><header>${schoolPrintIdentity(`Attendance report · ${esc(selectedClass)} · ${esc(selectedDate)}`)}</header><div class="summary"><span>Present: ${summary.present}</span><span>Late: ${summary.late}</span><span>Absent: ${summary.absent}</span><span>Excused: ${summary.excused}</span><span>Attendance rate: ${summary.rate === null ? "—" : summary.rate + "%"}</span></div><table><thead><tr><th>Student number</th><th>Student name</th><th>Status</th></tr></thead><tbody>${students.map((student) => `<tr><td>${esc(student.admission)}</td><td>${esc(student.name)}</td><td>${esc(student.attendanceStatus)}</td></tr>`).join("") || '<tr><td colspan="3">No active students in this class.</td></tr>'}</tbody></table><button onclick="window.print()">Print or save as PDF</button></body></html>`,
  );
  popup.document.close();
}
function downloadAttendanceCsv() {
  if (attendanceDraft) {
    toast("Save the attendance changes before downloading.");
    return;
  }
  const { students } = attendanceReportData(),
    content = csv([
      ["Date", "Class", "Student number", "Student name", "Status"],
      ...students.map((student) => [
        selectedDate,
        selectedClass,
        student.admission,
        student.name,
        student.attendanceStatus,
      ]),
    ]),
    blob = new Blob(["\ufeff" + content], { type: "text/csv;charset=utf-8" }),
    url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${selectedClass.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${selectedDate}-attendance.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Attendance CSV downloaded.");
}
function financeAdjustmentPanels() {
  if (!schoolDataLive) return "";
  const refundable = state.payments.filter((payment) => payment.amount > 0),
    adjustableCharges = state.charges.filter((charge) => charge.amount > 0);
  return `<section class="panel wide"><div class="panel-heading"><div><h2>Payment corrections and refunds</h2><p>Original receipts remain in the audit trail. A correction reduces their effective value without deleting them.</p></div><span class="badge gray">Audited</span></div><form id="payment-adjustment-form"><div class="form-grid"><div class="field"><label for="adjustment-payment">Receipt</label><select id="adjustment-payment" name="paymentId" required>${refundable.map((payment) => `<option value="${esc(payment.id)}">${esc(payment.reference)} · ${esc(state.students.find((student) => student.id === payment.studentId)?.name || "Student")} · ${money(payment.amount)} available</option>`).join("")}</select></div><div class="field"><label for="payment-adjustment-type">Action</label><select id="payment-adjustment-type" name="adjustmentType"><option value="refund">Record full or partial refund</option><option value="void">Void remaining payment</option></select></div><div class="field"><label for="refund-amount">Refund amount in dalasi</label><input id="refund-amount" name="amount" inputmode="decimal" placeholder="Required for refund"></div><div class="field"><label for="payment-adjustment-reason">Reason</label><input id="payment-adjustment-reason" name="reason" minlength="3" maxlength="300" required placeholder="e.g. Duplicate receipt corrected"></div></div><div class="form-actions"><button class="button secondary" ${refundable.length ? "" : "disabled"}>Save payment correction</button></div><div class="note">To correct the amount or student on a receipt, void the incorrect receipt and record a new payment.</div><div id="payment-adjustment-error" class="error" role="alert"></div></form></section><section class="panel wide"><div class="panel-heading"><div><h2>Fee waivers and discounts</h2><p>Reduce an individual charge while keeping the original amount and reason visible in the audit trail.</p></div><span class="badge gray">Audited</span></div><form id="fee-adjustment-form"><div class="form-grid"><div class="field"><label for="adjustment-charge">Charge</label><select id="adjustment-charge" name="chargeId" required>${adjustableCharges.map((charge) => `<option value="${esc(charge.id)}">${esc(state.students.find((student) => student.id === charge.studentId)?.name || "Student")} · ${esc(charge.label)} · ${money(charge.amount)} remaining</option>`).join("")}</select></div><div class="field"><label for="fee-adjustment-type">Adjustment</label><select id="fee-adjustment-type" name="adjustmentType"><option value="waiver">Waiver</option><option value="discount">Discount</option></select></div><div class="field"><label for="fee-adjustment-amount">Amount in dalasi</label><input id="fee-adjustment-amount" name="amount" inputmode="decimal" required placeholder="Enter reduction"></div><div class="field"><label for="fee-adjustment-reason">Reason</label><input id="fee-adjustment-reason" name="reason" minlength="3" maxlength="300" required placeholder="e.g. Approved hardship support"></div></div><div class="form-actions"><button class="button secondary" ${adjustableCharges.length ? "" : "disabled"}>Apply adjustment</button></div><div id="fee-adjustment-error" class="error" role="alert"></div></form></section>`;
}
function scholarshipAmounts(charge) {
  const award=scholarships.find(s=>s.charge_id===charge.id), allocation=feeBalances.get(charge.id), outstanding=allocation?.outstanding||0;
  const sponsorPaid=award?.funding_type==="sponsor"?state.payments.filter(p=>p.scholarshipId===award.id).reduce((sum,p)=>sum+p.amount,0):0;
  const sponsorDue=award?.funding_type==="sponsor"?Math.min(outstanding,Math.max(0,Number(award.amount_bututs)-sponsorPaid)):0;
  return {award,allocation,outstanding,sponsorPaid,sponsorDue,familyDue:outstanding-sponsorDue};
}
function chargeLedgerPanel() {
  if(!schoolDataLive) return `<section class="panel wide"><h2>Charge ledger and due dates</h2>${table(["Student","Fee","Amount"],state.charges.slice().reverse().slice(0,25).map(c=>`<tr><td>${esc(state.students.find(s=>s.id===c.studentId)?.name)}</td><td>${esc(c.label)}</td><td>${money(c.amount)}</td></tr>`).join(""))}</section>`;
  const candidates=state.students.filter(s=>state.charges.some(c=>c.studentId===s.id));
  if(!candidates.some(s=>s.id===feeLedgerStudent)) feeLedgerStudent=candidates[0]?.id||"";
  const charges=state.charges.filter(c=>c.studentId===feeLedgerStudent).slice().reverse();
  const rows=charges.map(c=>{
    const {award,allocation,outstanding,sponsorPaid,sponsorDue,familyDue}=scholarshipAmounts(c);
    const status=outstanding===0?c.amount===0?"Waived":"Paid":allocation?.paid>0?"Part paid":c.dueDate&&c.dueDate<localDate()?"Overdue":"Unpaid";
    return `<tr><td>${esc(c.label)}<span class="sub">${esc(c.academicYear)} · ${esc(c.term)}${c.dueDate?" · Due "+esc(c.dueDate):""}</span></td><td>${money(c.originalAmount)}${c.amount!==c.originalAmount?`<span class="sub">Adjusted: ${money(c.amount)}</span>`:""}</td><td>${money(allocation?.paid||0)}</td><td>${money(outstanding)}<span class="sub">${esc(status)}</span></td><td>${award?`<span class="badge gray">${award.coverage==="full"?"Full scholarship":"Partial scholarship"}</span><span class="sub">${award.funding_type==="waiver"?"School-funded waiver":"Sponsor: "+esc(award.sponsor)} · ${money(Number(award.amount_bututs))}</span>${award.funding_type==="sponsor"?`<span class="sub">Sponsor received: ${money(sponsorPaid)} · Outstanding pledge: ${money(Math.max(0,Number(award.amount_bututs)-sponsorPaid))}</span>`:""}`:"—"}</td><td>${familyDue>0?`<button class="button secondary settle-fee" data-id="${esc(c.id)}" data-amount="${familyDue}"><span>${sponsorDue?"Record family payment":"Mark paid"}</span> · ${money(familyDue)}</button>`:""}${sponsorDue>0?`<button class="button secondary settle-fee" data-id="${esc(c.id)}" data-scholarship="${esc(award.id)}" data-amount="${sponsorDue}"><span>Record sponsor payment</span> · ${money(sponsorDue)}</button>`:""}</td></tr>`;
  }).join("");
  const available=charges.filter(c=>!scholarships.some(a=>a.charge_id===c.id)&&(feeBalances.get(c.id)?.outstanding||0)>0);
  const awardRows=scholarships.map(a=>`<tr><td>${esc(state.students.find(s=>s.id===a.student_id)?.name||"Student")}</td><td>${esc(state.charges.find(c=>c.id===a.charge_id)?.label||"Fee")}</td><td>${esc(a.academic_year)} · ${esc(a.term)}</td><td>${a.coverage==="full"?"Full scholarship":"Partial scholarship"}</td><td>${a.funding_type==="waiver"?"School-funded waiver":esc(a.sponsor)}</td><td>${money(Number(a.amount_bututs))}</td></tr>`).join("");
  return `<section class="panel wide"><div class="panel-heading"><div><h2>Student fee payments</h2><p>Select a student, then confirm payment received for the fee shown. Previous unallocated receipts are applied to the oldest outstanding fees for display.</p></div></div><div class="field"><label for="fee-ledger-student">Student</label><select id="fee-ledger-student">${candidates.map(s=>`<option value="${esc(s.id)}" ${s.id===feeLedgerStudent?"selected":""}>${esc(s.name)} · ${esc(s.admission)}</option>`).join("")}</select></div>${table(["Fee","Original fee","Received","Outstanding","Scholarship","Action"],rows)}<div id="fee-settlement-error" class="error" role="alert"></div><div id="fee-settlement-message" role="status"></div></section>
  <section class="panel wide"><div class="panel-heading"><div><h2>Scholarships</h2><p>School-funded scholarships reduce fees. A sponsor's commitment is not treated as payment until cash is received.</p></div></div>
  ${role==="Administrator"?`<form id="scholarship-form"><div class="form-grid"><div class="field"><label for="scholarship-charge">Fee for selected student</label><select id="scholarship-charge" name="chargeId" required>${available.map(c=>`<option value="${esc(c.id)}">${esc(c.label)} · ${money(feeBalances.get(c.id).outstanding)}</option>`).join("")}</select></div><div class="field"><label for="scholarship-type">Funding type</label><select id="scholarship-type" name="fundingType"><option value="waiver">School-funded waiver</option><option value="sponsor">External sponsor</option></select></div><div class="field"><label for="scholarship-coverage">Coverage</label><select id="scholarship-coverage" name="coverage"><option value="full">Full remaining fee</option><option value="partial">Partial remaining fee</option></select></div><div class="field"><label for="scholarship-amount">Amount in dalasi</label><input id="scholarship-amount" name="amount" type="number" min="0.01" step="0.01" required></div><div class="field" id="scholarship-sponsor-field" hidden><label for="scholarship-sponsor">Sponsor name</label><input id="scholarship-sponsor" name="sponsor" maxlength="160"></div><div class="field"><label for="scholarship-reason">Approval reason or reference</label><input id="scholarship-reason" name="reason" maxlength="300" required></div></div><label class="check"><input type="checkbox" name="confirmed" required> I confirm this scholarship is approved.</label><div class="form-actions"><button class="button" ${available.length?"":"disabled"}>Approve scholarship</button></div><div id="scholarship-error" class="error" role="alert"></div></form>`:""}
  ${table(["Student","Fee","Period","Coverage","Funding","Amount"],awardRows)}</section>`;
}
function wireFeeSettlement(){
  if(!$("#fee-ledger-student")) return;
  $("#fee-ledger-student").onchange=e=>{feeLedgerStudent=e.target.value;render();};
  document.querySelectorAll(".settle-fee").forEach(button=>button.onclick=async()=>{
    const c=state.charges.find(c=>c.id===button.dataset.id), amount=Number(button.dataset.amount);
    if(!confirm("Confirm receipt of "+money(amount)+" for "+c.label+"? This creates a real receipt.")) return;
    button.disabled=true;
    // Keep the operation key on the button if the network response is lost.
    button.dataset.operation ||= crypto.randomUUID();
    try{
      const result=await schoolApi("/api/school/settle-fee",{method:"POST",body:JSON.stringify({chargeId:c.id,amountBututs:amount,scholarshipId:button.dataset.scholarship||null,operationKey:button.dataset.operation,confirmed:true})});
      await loadSchoolFinance();render();
      setText("#fee-settlement-message","Receipt recorded: "+result.payment.receipt_number);
      toast("Fee receipt recorded.");
    }catch(err){setText("#fee-settlement-error",err.message);button.disabled=false;}
  });
  if(!$("#scholarship-form")) return;
  const update=()=>{
    const outstanding=feeBalances.get($("#scholarship-charge").value)?.outstanding||0,
      full=$("#scholarship-coverage").value==="full", sponsor=$("#scholarship-type").value==="sponsor";
    $("#scholarship-amount").max=(outstanding/100).toFixed(2);
    $("#scholarship-amount").readOnly=full;
    $("#scholarship-amount").value=full&&outstanding?(outstanding/100).toFixed(2):"";
    $("#scholarship-sponsor-field").hidden=!sponsor;
    $("#scholarship-sponsor").required=sponsor;
  };
  ["#scholarship-charge","#scholarship-type","#scholarship-coverage"].forEach(id=>$(id).onchange=update);update();
  $("#scholarship-form").onsubmit=async e=>{
    e.preventDefault();const form=e.currentTarget,button=form.querySelector(".button"),d=Object.fromEntries(new FormData(form));
    button.disabled=true;
    try{
      await schoolApi("/api/school/scholarships",{method:"POST",body:JSON.stringify({...d,amountBututs:cents(d.amount),confirmed:d.confirmed==="on"})});
      await loadSchoolFinance();render();toast("Scholarship approved.");
    }catch(err){setText("#scholarship-error",err.message);button.disabled=false;}
  };
}
function feeRatePanel() {
  if (!schoolDataLive) return "";
  return `<section class="panel wide"><div class="panel-heading"><div><h2>Set fee amounts</h2><p>Save a fee amount once for the current term. A class amount takes priority over the school-wide amount.</p></div></div>
    <form id="fee-rate-form"><div class="form-grid">
    <div class="field"><label for="rate-name">Fee type</label><input id="rate-name" name="name" list="fee-rate-names" maxlength="60" required><datalist id="fee-rate-names">${state.settings.feeTypes.map(name=>`<option value="${esc(name)}"></option>`).join("")}</datalist></div>
    <div class="field"><label for="rate-class">Class</label><select id="rate-class" name="className"><option value="">All classes</option>${options(schoolClasses(),"")}</select></div>
    <div class="field"><label for="rate-amount">Amount in dalasi</label><input id="rate-amount" name="amount" type="number" min="0.01" step="0.01" required></div></div>
    <div class="form-actions"><button class="button">Save fee amount</button></div><div class="error" id="fee-rate-error" role="alert"></div></form>
    ${table(["Fee type","Class","Amount"],schoolFeeRates.map(rate=>`<tr><td>${esc(rate.name)}</td><td>${esc(rate.class_name||"All classes")}</td><td>${money(Number(rate.amount_bututs))}</td></tr>`).join(""))}
    <div class="note">Saved amounts fill new charges. Previous charges and receipts are unchanged.</div></section>`;
}
function wireFeeRates() {
  if (!$("#fee-rate-form")) return;
  const getRate = (name,className) => schoolFeeRates.find(r=>r.name===name&&r.class_name===className) || schoolFeeRates.find(r=>r.name===name&&!r.class_name);
  const fill = (label,className,input) => {
    const rate=getRate(label,className);
    $(input).value=rate?(Number(rate.amount_bututs)/100).toFixed(2):"";
  };
  const single=()=>fill($("#charge-label").value,state.students.find(s=>s.id===$("#charge-student").value)?.class,"#charge-amount");
  const group=()=>fill($("#class-charge-label").value,$("#class-charge-class").value,"#class-charge-amount");
  $("#charge-label").onchange=single; $("#charge-student").onchange=single;
  $("#class-charge-label").onchange=group; $("#class-charge-class").onchange=group;
  single();group();
  $("#fee-rate-form").onsubmit=async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector(".button"), data=Object.fromEntries(new FormData(e.currentTarget));
    button.disabled=true;
    try {
      await schoolApi("/api/school/fee-rates",{method:"POST",body:JSON.stringify({name:data.name,className:data.className,amountBututs:cents(data.amount)})});
      await loadSchoolFinance();render();toast("Fee amount saved.");
    } catch(err){setText("#fee-rate-error",err.message);button.disabled=false;}
  };
}
function fees() {
  return (
    heading(
      "Fees & payments",
      schoolDataLive
        ? "Review charges, record receipts and see outstanding balances."
        : "Review charges, record demo receipts and see outstanding balances.",
    ) +
    `<div class="grid">${chargeLedgerPanel()}${feeRatePanel()}<section class="panel"><div class="panel-heading"><h2>Record ${schoolDataLive ? "a" : "a demo"} payment</h2></div><form id="payment-form"><div class="field"><label for="pay-student">Student</label><select id="pay-student" name="student">${state.students.map((s) => `<option value="${s.id}">${esc(s.name)} · ${esc(s.admission)}</option>`).join("")}</select></div><div class="field"><label for="amount">Amount in dalasi</label><input id="amount" name="amount" type="text" inputmode="decimal" required placeholder="1500.00"></div><div class="note">Overpayment becomes a displayed credit, not an automatic refund.</div><div class="form-actions"><button class="button">Record payment</button></div><div id="form-error" class="error" role="alert"></div><div id="receipt" role="status"></div></form></section><section class="panel"><div class="panel-heading"><h2>Add ${schoolDataLive ? "a" : "a demo"} charge</h2></div><form id="charge-form"><div class="field"><label for="charge-student">Student</label><select id="charge-student" name="student">${state.students.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></div><div class="field"><label for="charge-label">Fee type</label><select id="charge-label" name="label">${options(state.settings.feeTypes, state.settings.feeTypes[0])}</select></div><div class="field"><label for="charge-amount">Amount in dalasi</label><input id="charge-amount" name="amount" inputmode="decimal" required placeholder="1500.00"></div><div class="field"><label for="charge-due-date">Due date (optional)</label><input id="charge-due-date" name="dueDate" type="date"></div><div class="form-actions"><button class="button secondary">Add charge</button></div><div id="charge-error" class="error" role="alert"></div></form></section><section class="panel wide"><div class="panel-heading"><div><h2>Charge an entire class</h2><p>Apply the same fee to every active student in a class.</p></div></div><form id="class-charge-form"><div class="form-grid"><div class="field"><label for="class-charge-class">Class</label><select id="class-charge-class" name="className">${options(schoolClasses(), schoolClasses()[0])}</select></div><div class="field"><label for="class-charge-label">Fee type</label><select id="class-charge-label" name="label">${options(state.settings.feeTypes, state.settings.feeTypes[0])}</select></div><div class="field"><label for="class-charge-amount">Amount per student in dalasi</label><input id="class-charge-amount" name="amount" inputmode="decimal" required placeholder="1500.00"></div><div class="field"><label for="class-charge-due-date">Due date (optional)</label><input id="class-charge-due-date" name="dueDate" type="date"></div></div><div class="form-actions"><button class="button secondary">Apply class charge</button><span class="status-text">Only active students will be charged.</span></div><div id="class-charge-error" class="error" role="alert"></div></form></section>${financeAdjustmentPanels()}<section class="panel wide"><div class="panel-heading"><h2>Student balances</h2><small>Negative balance = credit</small></div>${table(["Student", "Class", "Balance", "Status", "Action"], state.students.map((s) => `<tr><td>${studentCell(s)}</td><td>${esc(s.class)}</td><td>${money(balance(state, s.id))}</td><td>${badge(balance(state, s.id))}</td><td><button class="text-button print-statement" data-id="${esc(s.id)}">Print statement</button>${balance(state, s.id) > 0 && s.guardianPhone ? ` · <button class="text-button whatsapp-reminder" data-id="${esc(s.id)}">WhatsApp reminder</button>` : ""}</td></tr>`).join(""))}</section><section class="panel wide"><div class="panel-heading"><h2>Recent ${schoolDataLive ? "" : "demo "}receipts</h2></div>${table(
      ["Receipt", "Student", "Date", "Amount", "Action"],
      state.payments
        .slice()
        .reverse()
        .slice(0, 10)
        .map(
          (p) =>
            `<tr><td>${esc(p.reference)}${p.status && p.status !== "recorded" ? `<span class="sub">${esc(p.status.replaceAll("_", " "))}</span>` : ""}</td><td>${esc(state.students.find((s) => s.id === p.studentId)?.name)}</td><td>${esc(p.date)}</td><td>${money(p.amount)}${p.originalAmount !== p.amount ? `<span class="sub">Original: ${money(p.originalAmount)}</span>` : ""}</td><td><button class="text-button print-receipt" data-id="${esc(p.id)}">Print receipt</button></td></tr>`,
        )
        .join(""),
    )}</section><section class="panel wide"><div class="panel-heading"><div><h2>Payment Status Report</h2><p>Print students with outstanding payments separately from students who are fully paid.</p></div><span class="badge gray">${esc(state.settings.term)}</span></div><div class="quick-actions"><button class="button" id="outstanding-print">Print outstanding students</button><button class="button secondary" id="paid-print">Print fully-paid students</button><button class="button secondary" id="payment-print">Print complete report</button><button class="button secondary" id="payment-excel">Download Excel</button></div><div class="note">Each report includes student name, student number, class, charges, amount paid and balance.</div></section></div>`
  );
}
function printReceipt(paymentId) {
  const payment = state.payments.find((item) => item.id === paymentId),
    student =
      payment && state.students.find((item) => item.id === payment.studentId);
  if (!payment || !student) {
    toast("Receipt record could not be found.");
    return;
  }
  const popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the printable receipt.");
    return;
  }
  popup.document.write(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(payment.reference)}</title><style>@page{size:A5 portrait;margin:14mm}body{font:14px Arial;color:#203330;margin:0;padding:24px}.receipt{max-width:620px;margin:auto;border:1px solid #dce6e1;border-radius:12px;padding:30px}header{border-bottom:3px solid #146a56;padding-bottom:16px;margin-bottom:22px}h1{margin:0 0 6px;font-size:24px}.brand{color:#146a56;font-weight:bold}.row{display:flex;justify-content:space-between;gap:20px;padding:10px 0;border-bottom:1px solid #edf1ef}.amount{font-size:26px;font-weight:bold;color:#146a56}.foot{margin-top:24px;color:#60736d;font-size:11px;line-height:1.5}button{margin-top:20px;padding:10px 15px;background:#146a56;color:white;border:0;border-radius:6px}@media print{button{display:none}body{padding:0}.receipt{border:0}}</style></head><body><div class="receipt"><header>${schoolPrintIdentity(`Payment receipt · ${esc(payment.academicYear || state.settings.academicYear)} · ${esc(payment.term || state.settings.term)}`)}</header><div class="row"><span>Receipt number</span><strong>${esc(payment.reference)}</strong></div><div class="row"><span>Date</span><strong>${esc(payment.date)}</strong></div><div class="row"><span>Student</span><strong>${esc(student.name)}</strong></div><div class="row"><span>Student number</span><strong>${esc(student.admission)}</strong></div><div class="row"><span>Class</span><strong>${esc(student.class)}</strong></div>${payment.feeChargeId?`<div class="row"><span>Fee</span><strong>${esc(state.charges.find(c=>c.id===payment.feeChargeId)?.label||"Fee")}</strong></div>`:""}<div class="row"><span>Amount originally received</span><strong class="amount">${money(payment.originalAmount ?? payment.amount)}</strong></div>${payment.originalAmount !== payment.amount ? `<div class="row"><span>Adjusted status</span><strong>${esc((payment.status || "adjusted").replaceAll("_", " "))} · ${money(payment.amount)} effective</strong></div>` : ""}<div class="row"><span>Current balance</span><strong>${money(balance(state, student.id))}</strong></div><p class="foot">Generated by the School Management Portal by Elegant Empire AI. Corrections and refunds do not delete the original receipt and remain in the school audit log.</p><button onclick="window.print()">Print or save as PDF</button></div></body></html>`,
  );
  popup.document.close();
}
function printStudentStatement(studentId) {
  const student = state.students.find((item) => item.id === studentId);
  if (!student) {
    toast("Student record could not be found.");
    return;
  }
  const charges = state.charges.filter((item) => item.studentId === studentId),
    payments = state.payments.filter((item) => item.studentId === studentId),
    totalCharges = charges.reduce((sum, item) => sum + item.amount, 0),
    totalPayments = payments.reduce((sum, item) => sum + item.amount, 0),
    currentBalance = totalCharges - totalPayments,
    popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the printable statement.");
    return;
  }
  const rows = [
    ...charges.map((item) => ({
      date: item.createdAt ? String(item.createdAt).slice(0, 10) : "—",
      type: "Charge",
      reference: `${item.label}${item.dueDate ? ` · Due ${item.dueDate}` : ""}${item.originalAmount !== item.amount ? ` · Adjusted from ${money(item.originalAmount)}` : ""}`,
      charge: item.amount,
      payment: 0,
    })),
    ...payments.map((item) => ({
      date: item.date || "—",
      type: "Payment",
      reference: `${item.reference}${item.status && item.status !== "recorded" ? ` · ${item.status.replaceAll("_", " ")}` : ""}`,
      charge: 0,
      payment: item.amount,
    })),
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  popup.document.write(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(student.admission)} Fee Statement</title><style>@page{size:A4 portrait;margin:14mm}body{font:12px Arial;color:#203330;margin:0;padding:16px}header{border-bottom:3px solid #146a56;padding-bottom:12px;margin-bottom:20px}h1{margin:0 0 6px}.details{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;margin-bottom:20px}.summary{display:flex;gap:14px;flex-wrap:wrap;margin:16px 0}.summary span{padding:8px 11px;background:#edf5ef;border-radius:5px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #dce6e1;text-align:left}th{background:#eaf4ef}td:nth-child(n+4),th:nth-child(n+4){text-align:right}.balance{font-weight:bold;color:${currentBalance > 0 ? "#956f22" : "#146a56"}}button{margin:18px 0;padding:10px 15px;background:#146a56;color:#fff;border:0;border-radius:6px}@media(max-width:600px){.details{grid-template-columns:1fr}body{overflow-x:auto}table{min-width:650px}}@media print{button{display:none}body{padding:0}}</style></head><body><header>${schoolPrintIdentity(`Student fee statement · ${esc(state.settings.academicYear)} · ${esc(state.settings.term)}`)}</header><div class="details"><div><strong>Student:</strong> ${esc(student.name)}</div><div><strong>Student number:</strong> ${esc(student.admission)}</div><div><strong>Class:</strong> ${esc(student.class)}</div><div><strong>Status:</strong> ${esc(student.status || "active")}</div><div><strong>Guardian:</strong> ${esc(student.guardianName || "—")}</div><div><strong>Guardian phone:</strong> ${esc(student.guardianPhone || "—")}</div></div><div class="summary"><span>Total adjusted charges: ${money(totalCharges)}</span><span>Effective payments: ${money(totalPayments)}</span><span class="balance">${currentBalance > 0 ? "Outstanding" : currentBalance < 0 ? "Credit" : "Balance"}: ${money(Math.abs(currentBalance))}</span></div><table><thead><tr><th>Date</th><th>Type</th><th>Description or receipt</th><th>Charge</th><th>Payment</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(row.date)}</td><td>${esc(row.type)}</td><td>${esc(row.reference)}</td><td>${row.charge ? money(row.charge) : "—"}</td><td>${row.payment ? money(row.payment) : "—"}</td></tr>`).join("") || '<tr><td colspan="5">No financial transactions recorded.</td></tr>'}</tbody><tfoot><tr><th colspan="3">Totals after adjustments</th><th>${money(totalCharges)}</th><th>${money(totalPayments)}</th></tr></tfoot></table><button onclick="window.print()">Print or save as PDF</button></body></html>`,
  );
  popup.document.close();
}
function openWhatsAppReminder(studentId) {
  const student = state.students.find((item) => item.id === studentId),
    outstanding = student ? balance(state, student.id) : 0;
  if (!student || !student.guardianPhone || outstanding <= 0) {
    toast("Add a guardian phone number and an outstanding balance first.");
    return;
  }
  let phone = student.guardianPhone.replace(/\D/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (phone.length === 7) phone = "220" + phone;
  if (phone.length < 10) {
    toast("Check the guardian phone number and include the country code.");
    return;
  }
  const guardian = student.guardianName ? ` ${student.guardianName}` : "",
    message = `Hello${guardian}, this is a fee reminder from ${state.settings.name}. ${student.name} (${student.admission}) has an outstanding school balance of ${money(outstanding)} for ${state.settings.term}. Please contact the school if you need any clarification. Thank you.`;
  window.open(
    `https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(message)}`,
    "_blank",
    "noopener,noreferrer",
  );
}
function whatsappPhone(value) {
  let phone = String(value || "").replace(/\D/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (phone.length === 7) phone = "220" + phone;
  return phone.length >= 10 ? phone : "";
}
function suggestedParentMessage(template) {
  return (
    {
      announcement:
        "We have an important school announcement for you. Please contact the school if you need any clarification.",
      attendance:
        "We are contacting you regarding your child’s attendance. Please contact the school so we can discuss it together.",
      results:
        "Your child’s results are now available. Please contact the school to arrange collection or discuss the results.",
      meeting:
        "You are invited to a parent or guardian meeting. Please contact the school to confirm your availability.",
    }[template] || ""
  );
}
function guardianFollowUpPanel() {
  if (!schoolDataLive) return "";
  const open = guardianFollowUps.filter((item) => item.status === "open"),
    today = localDate(), due = open.filter((item) => item.follow_up_on && String(item.follow_up_on).slice(0,10) <= today);
  return `<section class="panel"><div class="panel-heading"><div><h2>Record guardian contact</h2><p>Keep a private staff record of calls, messages and meetings.</p></div><span class="badge ${due.length ? "amber" : "gray"}">${open.length} open · ${due.length} due</span></div><form id="guardian-follow-up-form"><div class="form-grid"><div class="field"><label for="follow-up-student">Student</label><select id="follow-up-student" name="studentId" required>${state.students.map((student) => `<option value="${esc(student.id)}">${esc(student.name)} · ${esc(student.admission)}</option>`).join("")}</select></div><div class="field"><label for="contact-method">Contact method</label><select id="contact-method" name="contactMethod"><option value="phone">Phone call</option><option value="whatsapp">WhatsApp</option><option value="meeting">In-person meeting</option><option value="email">Email</option><option value="other">Other</option></select></div><div class="field"><label for="contact-category">Reason</label><select id="contact-category" name="category"><option value="attendance">Attendance</option><option value="fees">Fees</option><option value="academic">Academic progress</option><option value="behaviour">Behaviour</option><option value="welfare">Welfare</option><option value="general">General</option></select></div><div class="field"><label for="contact-date">Contact date</label><input id="contact-date" name="contactedOn" type="date" value="${today}" required></div><div class="field"><label for="next-follow-up">Next follow-up date (optional)</label><input id="next-follow-up" name="followUpOn" type="date"></div><div class="field"><label for="contact-outcome">Outcome or notes</label><textarea id="contact-outcome" name="outcome" maxlength="500" required placeholder="What was discussed or agreed?"></textarea></div></div><div class="form-actions"><button class="button">Save contact record</button><span class="status-text">Visible only to authorised school staff.</span></div><div id="follow-up-error" class="error" role="alert"></div></form></section><section class="panel"><div class="panel-heading"><div><h2>Guardian follow-up history</h2><p>Open actions appear first, followed by completed records.</p></div><small>${guardianFollowUps.length} records</small></div>${table(["Student","Contact","Outcome","Next action","Status"],guardianFollowUps.map((item) => { const followDate = item.follow_up_on ? String(item.follow_up_on).slice(0,10) : ""; return `<tr><td>${esc(item.full_name)}<span class="sub">${esc(item.student_number)} · ${esc(item.class_name || "Unassigned")}</span></td><td>${esc(String(item.contact_method).replaceAll("_"," "))}<span class="sub">${esc(item.category)} · ${esc(String(item.contacted_on).slice(0,10))}</span></td><td>${esc(item.outcome)}</td><td>${followDate ? `<span class="badge ${item.status === "open" && followDate <= today ? "amber" : "gray"}">${esc(followDate)}</span>` : "—"}</td><td>${item.status === "open" ? `<button class="text-button complete-follow-up" data-id="${esc(item.id)}">Mark completed</button>` : '<span class="badge gray">Completed</span>'}</td></tr>`; }).join(""))}</section>`;
}
function communications() {
  const recipients = activeStudents().filter(
      (student) => !communicationClass || student.class === communicationClass,
    ),
    withPhone = recipients.filter((student) =>
      whatsappPhone(student.guardianPhone),
    );
  if (!communicationMessage)
    communicationMessage = suggestedParentMessage(communicationTemplate);
  return (
    heading(
      "Parent & guardian messages",
      "Prepare personalized WhatsApp drafts using guardian phone numbers in the student register.",
    ) +
    `<div class="stack"><section class="panel"><div class="panel-heading"><div><h2>Prepare a message</h2><p>Messages open in WhatsApp for review. The portal does not send them automatically.</p></div><span class="badge gray">${withPhone.length} reachable</span></div><div class="form-grid"><div class="field"><label for="communication-class">Class</label><select id="communication-class"><option value="">All classes</option>${options(schoolClasses(), communicationClass)}</select></div><div class="field"><label for="communication-template">Message type</label><select id="communication-template"><option value="announcement" ${communicationTemplate === "announcement" ? "selected" : ""}>School announcement</option><option value="attendance" ${communicationTemplate === "attendance" ? "selected" : ""}>Attendance follow-up</option><option value="results" ${communicationTemplate === "results" ? "selected" : ""}>Results available</option><option value="meeting" ${communicationTemplate === "meeting" ? "selected" : ""}>Parent meeting</option></select></div></div><div class="field"><label for="communication-message">Message</label><textarea id="communication-message" rows="5" maxlength="800">${esc(communicationMessage)}</textarea></div><div class="note">Review every draft in WhatsApp before sending. Guardian details and messages are not shared with other parents.</div></section>${guardianFollowUpPanel()}<section class="panel"><div class="panel-heading"><h2>Guardian contact list</h2><small>${recipients.length} active students</small></div>${table(["Student", "Class", "Guardian", "WhatsApp"], recipients.map((student) => `<tr><td>${studentCell(student)}</td><td>${esc(student.class)}</td><td>${esc(student.guardianName || "Not recorded")}<span class="sub">${esc(student.guardianPhone || "No phone number")}</span></td><td>${whatsappPhone(student.guardianPhone) ? `<button class="text-button guardian-whatsapp" data-id="${esc(student.id)}">Open message</button>` : '<span class="status-text">Add phone number</span>'}</td></tr>`).join(""))}</section></div>`
  );
}
function openGuardianWhatsApp(studentId) {
  const student = state.students.find((item) => item.id === studentId),
    phone = whatsappPhone(student?.guardianPhone),
    message = communicationMessage.trim();
  if (!student || !phone) {
    toast("Add a valid guardian phone number first.");
    return;
  }
  if (!message) {
    toast("Write a message before opening WhatsApp.");
    return;
  }
  const guardian = student.guardianName || "Parent/Guardian",
    personalized = `Hello ${guardian}, ${message}\n\nStudent: ${student.name} (${student.admission})\nClass: ${student.class}\n— ${state.settings.name}`;
  window.open(
    `https://wa.me/${phone}?text=${encodeURIComponent(personalized)}`,
    "_blank",
    "noopener,noreferrer",
  );
}
function openAttendanceWhatsApp(studentId, status) {
  const student = state.students.find((item) => item.id === studentId),
    phone = whatsappPhone(student?.guardianPhone);
  if (!student || !phone) {
    toast("Add a valid guardian phone number first.");
    return;
  }
  if (!["absent", "late"].includes(status)) return;
  const guardian = student.guardianName || "Parent/Guardian",
    description = status === "absent" ? "was marked absent" : "was marked late",
    message = `Hello ${guardian}, this is an attendance follow-up from ${state.settings.name}. ${student.name} (${student.admission}) ${description} on ${selectedDate}. Please contact the school if you need any clarification. Thank you.`;
  window.open(
    `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
    "_blank",
    "noopener,noreferrer",
  );
}
const timetableDays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
function timetable() {
  const displayedTimetableEntries = schoolDataLive
      ? timetableEntries
      : timetableEntries.filter((entry) => entry.class_name === timetableClass),
    rows = displayedTimetableEntries.map(
      (entry) =>
        `<tr><td>${esc(timetableDays[Number(entry.weekday) - 1])}</td><td>${esc(entry.start_time)}–${esc(entry.end_time)}</td><td>${esc(entry.subject_name)}</td><td>${esc(entry.teacher_name)}</td><td>${role === "Administrator" ? `<button class="text-button remove-timetable" data-id="${esc(entry.id)}">Remove</button>` : "—"}</td></tr>`,
    );
  return (
    heading(
      "Class timetable",
      "Organise weekly lesson times by class, subject and teacher.",
      '<button class="button secondary" id="print-timetable">Print timetable</button>',
    ) +
    `<div class="stack"><section class="panel" id="timetable-form-panel"><div class="panel-heading"><h2>Add a lesson</h2><span class="badge gray">Administrator only</span></div><form id="timetable-form"><div class="form-grid"><div class="field"><label for="timetable-class">Class</label><select id="timetable-class" name="className">${options(schoolClasses(), timetableClass)}</select></div><div class="field"><label for="timetable-subject">Subject</label><select id="timetable-subject" name="subjectName">${options(state.settings.subjects, state.settings.subjects[0])}</select></div><div class="field"><label for="timetable-day">Day</label><select id="timetable-day" name="weekday">${timetableDays.map((day, index) => `<option value="${index + 1}">${day}</option>`).join("")}</select></div><div class="field"><label for="timetable-teacher">Teacher name</label><input id="timetable-teacher" name="teacherName" maxlength="100" required placeholder="e.g. Mr Lamin Bojang"></div><div class="field"><label for="timetable-start">Start time</label><input id="timetable-start" name="startTime" type="time" required></div><div class="field"><label for="timetable-end">End time</label><input id="timetable-end" name="endTime" type="time" required></div></div><div class="form-actions"><button class="button" ${state.settings.subjects.length ? "" : "disabled"}>Add lesson</button><span class="status-text">${state.settings.subjects.length ? "Overlapping lessons for the same class are blocked." : "Add subjects under Settings before creating a timetable."}</span></div><div id="timetable-error" class="error" role="alert"></div></form></section><section class="panel"><div class="panel-heading"><h2>${esc(timetableClass)} weekly timetable</h2><small>${timetableEntries.length} lessons</small></div><div class="toolbar"><label for="timetable-view-class">View class</label><select id="timetable-view-class">${options(schoolClasses(), timetableClass)}</select></div>${table(["Day", "Time", "Subject", "Teacher", "Action"], rows.join(""))}</section></div>`
  );
}
function printTimetable() {
  const popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the printable timetable.");
    return;
  }
  popup.document.write(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(timetableClass)} Timetable</title><style>@page{size:A4 landscape;margin:14mm}body{font:12px Arial;color:#203330;margin:0;padding:16px}header{border-bottom:3px solid #146a56;padding-bottom:12px;margin-bottom:20px}h1{margin:0 0 6px}table{width:100%;border-collapse:collapse}th,td{padding:9px;border:1px solid #dce6e1;text-align:left}th{background:#eaf4ef}button{margin:18px 0;padding:10px 15px;background:#146a56;color:white;border:0;border-radius:6px}@media print{button{display:none}body{padding:0}}</style></head><body><header>${schoolPrintIdentity(`${esc(timetableClass)} Weekly Timetable · ${esc(state.settings.term)}`)}</header><table><thead><tr><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th></tr></thead><tbody>${timetableEntries.map((entry) => `<tr><td>${esc(timetableDays[Number(entry.weekday) - 1])}</td><td>${esc(entry.start_time)}–${esc(entry.end_time)}</td><td>${esc(entry.subject_name)}</td><td>${esc(entry.teacher_name)}</td></tr>`).join("") || '<tr><td colspan="4">No lessons scheduled.</td></tr>'}</tbody></table><button onclick="window.print()">Print or save as PDF</button></body></html>`,
  );
  popup.document.close();
}
function results() {
  const list = activeStudents().filter((s) => s.class === selectedClass),
    historical = selectedResultTerm !== state.settings.term,
    snap = state.published
      .filter(
        (p) =>
          p.class === selectedClass &&
          (p.subject || "General") === selectedSubject &&
          p.term === selectedResultTerm,
      )
      .at(-1);
  return (
    heading(
      "Results",
      schoolDataLive
        ? "Prepare an assessment, then publish a versioned snapshot."
        : "Prepare a single demo assessment, then publish a versioned snapshot.",
      '<button class="button secondary" id="print-report-cards">Print class report cards</button>',
    ) +
    `<section class="panel"><div class="toolbar"><label for="res-term">Term</label><select id="res-term">${options(resultTerms, selectedResultTerm)}</select><label for="res-class">Class</label><select id="res-class">${options(schoolClasses(), selectedClass)}</select><label for="res-subject">Subject</label><select id="res-subject">${options(schoolSubjects(), selectedSubject)}</select><span class="badge ${historical ? "amber" : "gray"}">${historical ? "Historical · read only" : "Current term · /100"}</span><span class="status-text">Pass threshold: ${state.settings.pass}</span></div>${table(["Student", historical ? "Published mark /100" : "Draft mark /100", "Teacher remark"], list.map((s) => `<tr><td>${studentCell(s)}</td><td><input class="money-input mark-input" type="number" min="0" max="100" step="0.01" data-student="${s.id}" aria-label="Mark for ${esc(s.name)}" value="${state.marks[s.id] ?? ""}" ${historical ? "disabled" : ""}></td><td><input class="remark-input" maxlength="160" data-student="${s.id}" aria-label="Remark for ${esc(s.name)}" placeholder="Optional remark" value="${esc(state.remarks[s.id] || "")}" ${historical ? "disabled" : ""}></td></tr>`).join(""))}<div class="form-actions"><button class="button" id="publish" ${historical ? "disabled" : ""}>Approve & publish ${schoolDataLive ? "results" : "demo results"}</button><span class="status-text">${historical ? "Historical results cannot be changed." : schoolDataLive ? "Draft marks are stored securely." : "Draft marks save on change in this browser."}</span></div><div class="error" id="form-error" role="alert"></div><div class="note">Published results snapshot the school’s grading scale, class, subject and term. Later grading changes cannot alter historical grades.</div></section>${snap ? `<section class="panel"><div class="panel-heading"><div><h2>${esc(snap.subject || "General")} · published version ${snap.version}</h2><small>${esc(snap.term)}</small></div><div class="quick-actions"><button class="button secondary" id="print-results">Print report</button><button class="button secondary" id="results-csv">Download CSV</button></div></div>${table(["Student", "Published score", "Grade", "Outcome", "Remark"], snap.entries.map((e) => { const outcome=resultOutcome(e.score,snap.pass,snap.gradeScale); return `<tr><td>${esc(e.name)}</td><td>${e.score}</td><td>${esc(resultGrade(e.score,snap.pass,snap.gradeScale))}</td><td><span class="badge ${outcome === "Pass" ? "" : "amber"}">${outcome}</span></td><td>${esc(e.remark || "—")}</td></tr>`; }).join(""))}</section>` : ""}`
  );
}
async function printClassReportCards() {
  const popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the printable report cards.");
    return;
  }
  popup.document.write(
    "<p style='font-family:Arial;padding:24px'>Preparing report cards…</p>",
  );
  try {
    let students, publishedResults;
    const attendanceByStudent = new Map();
    if (schoolDataLive) {
      const data = await schoolApi(
        `/api/school/report-cards?class=${encodeURIComponent(selectedClass)}&term=${encodeURIComponent(selectedResultTerm)}`,
      );
      (data.attendance || []).forEach((item) =>
        attendanceByStudent.set(item.student_id, {
          present: Number(item.present),
          late: Number(item.late),
          absent: Number(item.absent),
          excused: Number(item.excused),
        }),
      );
      students = data.students.map((student) => ({
        id: student.id,
        admission: student.student_number,
        name: student.full_name,
      }));
      publishedResults = data.results.map((result) => ({
        studentId: result.student_id,
        subject: result.subject_name,
        score: Number(result.score),
        maximum: Number(result.maximum_score),
        remark: result.remark || "",
        gradeScale: result.grade_scale || state.settings.gradeScale,
        pass: Number(result.pass_mark_snapshot ?? state.settings.pass),
      }));
      students = [
        ...new Map(
          [
            ...students,
            ...data.results.map((result) => ({
              id: result.student_id,
              admission: result.student_number,
              name: result.full_name,
            })),
          ].map((student) => [student.id, student]),
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name));
    } else {
      students = activeStudents()
        .filter((student) => student.class === selectedClass)
        .map((student) => ({
          id: student.id,
          admission: student.admission,
          name: student.name,
        }));
      const latest = new Map();
      state.published
        .filter(
          (item) =>
            item.class === selectedClass && item.term === selectedResultTerm,
        )
        .forEach((item) => latest.set(item.subject || "General", item));
      publishedResults = [...latest.values()].flatMap((snapshot) =>
        snapshot.entries.map((entry) => ({
          studentId: entry.studentId || entry.id,
          subject: snapshot.subject || "General",
          score: Number(entry.score),
          maximum: 100,
          remark: entry.remark || "",
          gradeScale: snapshot.gradeScale || state.settings.gradeScale,
          pass: Number(snapshot.pass ?? state.settings.pass),
        })),
      );
      for (const student of students) {
        const counts = { present: 0, late: 0, absent: 0, excused: 0 };
        Object.values(state.attendance).forEach((record) => {
          const status = record?.marks?.[student.id];
          if (status && status in counts) counts[status] += 1;
        });
        attendanceByStudent.set(student.id, counts);
      }
    }
    if (!publishedResults.length)
      throw Error("Publish at least one subject before printing report cards.");
    const cards = students
      .map((student) => {
        const marks = publishedResults.filter(
            (result) => result.studentId === student.id,
          ),
          average = marks.length
            ? marks.reduce(
                (sum, mark) => sum + (mark.score / mark.maximum) * 100,
                0,
              ) / marks.length
            : 0,
          passed = marks.filter(
            (mark) => resultOutcome((mark.score / mark.maximum) * 100,mark.pass,mark.gradeScale) === "Pass",
          ).length,
          scale = marks[0]?.gradeScale || state.settings.gradeScale,
          passMark = marks[0]?.pass ?? state.settings.pass,
          overallGrade = resultGrade(average, passMark, scale),
          overallOutcome = marks.length ? resultOutcome(average, passMark, scale) : "Below threshold",
          attendance = attendanceByStudent.get(student.id) || { present: 0, late: 0, absent: 0, excused: 0 },
          attendanceDays = attendance.present + attendance.late + attendance.absent,
          attendanceRate = attendanceDays ? Math.round(((attendance.present + attendance.late) / attendanceDays) * 100) : null,
          gradeLegend = gradeBands(scale, passMark).map((band, index, bands) => {
            const upper = index ? bands[index - 1].min - 0.01 : 100;
            return `${esc(band.label)}: ${band.min}–${upper.toFixed(upper % 1 ? 2 : 0)}${band.passing ? "" : " (below threshold)"}`;
          }).join(" · ");
        return `<section class="report-card"><header>${schoolPrintIdentity(`Student Report Card · ${esc(state.settings.academicYear)} · ${esc(selectedResultTerm)}`)}</header><div class="details"><div><strong>Student:</strong> ${esc(student.name)}</div><div><strong>Student number:</strong> ${esc(student.admission)}</div><div><strong>Class:</strong> ${esc(selectedClass)}</div><div><strong>Subjects published:</strong> ${marks.length}</div></div><table><thead><tr><th>Subject</th><th>Score</th><th>Grade</th><th>Outcome</th><th>Teacher remark</th></tr></thead><tbody>${marks
          .map((mark) => {
            const percentage = (mark.score / mark.maximum) * 100;
            return `<tr><td>${esc(mark.subject)}</td><td>${mark.score} / ${mark.maximum}</td><td>${esc(resultGrade(percentage,mark.pass,mark.gradeScale))}</td><td>${resultOutcome(percentage,mark.pass,mark.gradeScale)}</td><td>${esc(mark.remark || "—")}</td></tr>`;
          })
          .join(
            "",
          )}</tbody></table><div class="summary"><span>Average: <strong>${average.toFixed(1)}%</strong></span><span>Overall grade: <strong>${esc(overallGrade)}</strong></span><span>Subjects passed: <strong>${passed} of ${marks.length}</strong></span><span>Overall: <strong>${esc(overallOutcome)}</strong></span></div><section class="attendance-summary"><h2>Attendance summary</h2><div class="summary"><span>Present: <strong>${attendance.present}</strong></span><span>Late: <strong>${attendance.late}</strong></span><span>Absent: <strong>${attendance.absent}</strong></span><span>Excused: <strong>${attendance.excused}</strong></span><span>Rate: <strong>${attendanceRate === null ? "—" : attendanceRate + "%"}</strong></span></div></section><div class="grade-legend"><strong>Grading scale:</strong> ${gradeLegend}</div><div class="signatures"><span>Class teacher</span><span>${esc(state.settings.principalName || "Head teacher / Principal")}</span><span>School stamp</span></div></section>`;
      })
      .join("");
    popup.document.open();
    popup.document.write(
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(selectedClass)} Report Cards</title><style>@page{size:A4 portrait;margin:12mm}body{font:12px Arial;color:#203330;margin:0}.print-logo{width:48px;height:48px;object-fit:contain;border-radius:10px}.school-logo-fallback{display:grid;place-items:center;background:#146a56;color:#fff;font-size:24px;font-weight:700}.report-card{min-height:255mm;page-break-after:always;box-sizing:border-box;padding:10px}.report-card:last-of-type{page-break-after:auto}header{border-bottom:3px solid #146a56;padding-bottom:12px;margin-bottom:18px}.school-identity{display:flex;align-items:center;gap:12px}.school-emblem{display:grid;place-items:center;width:48px;height:48px;border-radius:12px;background:#146a56;color:#fff;font-size:24px;font-weight:700}h1{margin:0 0 5px}h2{font-size:13px;margin:16px 0 4px}.details{display:grid;grid-template-columns:1fr 1fr;gap:9px 24px;margin-bottom:18px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #dce6e1;text-align:left}th{background:#eaf4ef}.summary{display:flex;gap:9px;flex-wrap:wrap;margin:14px 0}.summary span{padding:7px 10px;background:#edf5ef;border-radius:5px}.attendance-summary{break-inside:avoid}.grade-legend{font-size:10px;color:#536760;padding:9px;border:1px solid #dce6e1;border-radius:5px}.signatures{display:flex;justify-content:space-between;gap:24px;margin-top:48px}.signatures span{flex:1;border-top:1px solid #61706c;padding-top:7px;text-align:center}.print{position:fixed;right:18px;top:18px;padding:10px 15px;background:#146a56;color:#fff;border:0;border-radius:6px}@media(max-width:600px){.details{grid-template-columns:1fr}.report-card{overflow-x:auto}table{min-width:520px}}@media print{.print{display:none}.report-card{padding:0}}</style></head><body><button class="print" onclick="window.print()">Print or save as PDF</button>${cards}</body></html>`,
    );
    popup.document.close();
  } catch (error) {
    popup.close();
    toast(error.message);
  }
}
function currentPublishedResult() {
  return state.published
    .filter(
      (item) =>
        item.class === selectedClass &&
        (item.subject || "General") === selectedSubject &&
        item.term === selectedResultTerm,
    )
    .at(-1);
}
function printResultsReport() {
  const result = currentPublishedResult();
  if (!result) {
    toast("Publish the class results before printing.");
    return;
  }
  const popup = window.open("", "_blank"),
    passed = result.entries.filter(
      (entry) => resultOutcome(entry.score,result.pass,result.gradeScale) === "Pass",
    ).length,
    average = result.entries.length
      ? result.entries.reduce((sum, entry) => sum + entry.score, 0) /
        result.entries.length
      : 0;
  if (!popup) {
    toast("Allow pop-ups to open the printable results report.");
    return;
  }
  popup.document.write(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Results ${esc(selectedClass)}</title><style>@page{size:A4 portrait;margin:14mm}body{font:12px Arial;color:#203330;margin:0;padding:16px}header{border-bottom:3px solid #146a56;padding-bottom:12px;margin-bottom:20px}h1{margin:0 0 6px}.summary{display:flex;gap:18px;flex-wrap:wrap;margin:14px 0}.summary span{padding:7px 10px;background:#edf5ef;border-radius:5px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #dce6e1;text-align:left}th{background:#eaf4ef}button{margin:18px 0;padding:10px 15px;background:#146a56;color:#fff;border:0;border-radius:6px}@media print{button{display:none}body{padding:0}}</style></head><body><header>${schoolPrintIdentity(`Published results · ${esc(selectedClass)} · ${esc(result.subject || "General")} · ${esc(result.term)} · Version ${result.version}`)}</header><div class="summary"><span>Students: ${result.entries.length}</span><span>Class average: ${average.toFixed(1)}%</span><span>Passed: ${passed}</span><span>Below threshold: ${result.entries.length - passed}</span><span>Pass mark: ${result.pass}%</span></div><table><thead><tr><th>Student number</th><th>Student name</th><th>Score /100</th><th>Grade</th><th>Outcome</th><th>Remark</th></tr></thead><tbody>${result.entries.map((entry) => `<tr><td>${esc(entry.admission)}</td><td>${esc(entry.name)}</td><td>${esc(entry.score)}</td><td>${esc(resultGrade(entry.score,result.pass,result.gradeScale))}</td><td>${resultOutcome(entry.score,result.pass,result.gradeScale)}</td><td>${esc(entry.remark || "—")}</td></tr>`).join("")}</tbody></table><button onclick="window.print()">Print or save as PDF</button></body></html>`,
  );
  popup.document.close();
}
function downloadResultsCsv() {
  const result = currentPublishedResult();
  if (!result) {
    toast("Publish the class results before downloading.");
    return;
  }
  const content = csv([
      [
        "Student number",
        "Student name",
        "Class",
        "Subject",
        "Term",
        "Version",
        "Score /100",
        "Grade",
        "Pass mark",
        "Outcome",
        "Teacher remark",
      ],
      ...result.entries.map((entry) => [
        entry.admission,
        entry.name,
        result.class,
        result.subject || "General",
        result.term,
        result.version,
        entry.score,
        resultGrade(entry.score, result.pass, result.gradeScale),
        result.pass,
        resultOutcome(entry.score, result.pass, result.gradeScale),
        entry.remark || "",
      ]),
    ]),
    blob = new Blob(["\ufeff" + content], { type: "text/csv;charset=utf-8" }),
    url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${selectedClass.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${(result.subject || "general").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${result.term.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-results.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Published results CSV downloaded.");
}
function reports() {
  return (
    heading(
      "Reports",
      schoolDataLive
        ? "Download school records for review and administration."
        : "Download fictional records for review—not official school documents.",
      role === "Administrator"
        ? '<button class="button" id="school-backup">Download complete backup</button>'
        : "",
    ) +
    `<div class="stack"><section class="panel"><div class="panel-heading"><div><h2>Payment status report</h2><p>Separate students with outstanding balances from students who are fully paid.</p></div><span class="badge gray">${esc(state.settings.term)}</span></div><div class="quick-actions"><button class="button" id="payment-excel">Download Excel</button><button class="button secondary" id="payment-print">Print or save as PDF</button></div><div class="note">Credit balances are included with fully paid students and clearly marked as credit.</div></section><section class="panel">${[
      [
        "students",
        "Student register",
        "Student numbers, names and class assignments.",
      ],
      [
        "fees",
        "Fee ledger",
        `${schoolDataLive ? "Individual" : "Individual demo"} charges and receipts with signed amounts.`,
      ],
      [
        "results",
        "Published results",
        "Latest published version per class for the current term. Draft marks excluded.",
      ],
    ]
      .map(
        ([id, title, description]) =>
          `<div class="report-card"><div><h3>${title}</h3><p>${description}</p></div><button class="button secondary export" data-report="${id}">Download CSV</button></div>`,
      )
      .join(
        "",
      )}<div class="note">${schoolDataLive ? "Exports contain the current school records." : "Exports contain this browser’s fictional demonstration records."}</div></section></div>`
  );
}
async function downloadSchoolBackup() {
  try {
    let backup;
    if (schoolDataLive) backup = (await schoolApi("/api/school/backup")).backup;
    else
      backup = {
        format: "digital-data-school-demo-backup",
        version: 1,
        generatedAt: new Date().toISOString(),
        school: state.settings,
        students: state.students,
        attendance: state.attendance,
        charges: state.charges,
        payments: state.payments,
        publishedResults: state.published,
      };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json;charset=utf-8",
      }),
      url = URL.createObjectURL(blob),
      anchor = document.createElement("a"),
      date = new Date().toISOString().slice(0, 10),
      school = state.settings.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    anchor.href = url;
    anchor.download = `${school || "school"}-backup-${date}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Complete school backup downloaded.");
    if (schoolDataLive && role === "Administrator") await loadSchoolActivity();
  } catch (error) {
    toast(error.message);
  }
}
function activityDescription(item) {
  const details = item.details || {};
  return (
    {
      "student.created": `Registered ${details.fullName || "a student"} (${details.studentNumber || ""})`,
      "student.updated": `Updated ${details.fullName || "a student"}`,
      "student.lifecycle_changed": `Recorded ${String(details.action || "student lifecycle change").replaceAll("_", " ")}`,
      "student.status_changed": `Changed student status to ${details.status || "unknown"}`,
      "students.imported": `Imported ${details.count || 0} students`,
      "students.promoted": `Promoted ${details.count || 0} students from ${details.fromClass || "a class"} to ${details.toClass || "another class"}`,
      "backup.downloaded": `Downloaded a complete school data backup`,
      "timetable.created": `Scheduled ${details.subjectName || "a lesson"} for ${details.className || "a class"}`,
      "timetable.removed": `Removed a lesson from the timetable`,
      "payment.recorded": `Recorded payment ${details.receiptNumber || ""} for ${money(Number(details.amountBututs || 0))}`,
      "payment.refunded": `Recorded a refund of ${money(Number(details.amountBututs || 0))} for receipt ${details.receiptNumber || ""}`,
      "payment.voided": `Voided the remaining payment on receipt ${details.receiptNumber || ""}`,
      "charge.created": `Added ${details.description || "fee"} charge of ${money(Number(details.amountBututs || 0))}`,
      "charge.waiver": `Applied a waiver of ${money(Number(details.amountBututs || 0))} to ${details.description || "a fee"}`,
      "charge.discount": `Applied a discount of ${money(Number(details.amountBututs || 0))} to ${details.description || "a fee"}`,
      "class_charge.created": `Charged ${details.students || 0} students in ${details.className || "a class"}`,
      "attendance.saved": `Saved attendance for ${details.className || "a class"} on ${details.date || ""}`,
      "results.published": `Published ${details.className || "class"} results, version ${details.version || ""}`,
      "settings.updated": `Updated school settings for ${details.term || "the current term"}`,
      "academic_period.closed": `Closed ${details.previousAcademicYear || "the previous year"} · ${details.previousTerm || "term"} and opened ${details.academicYear || "the new year"} · ${details.term || "term"}`,
      "guardian_follow_up.created": `Recorded a ${String(details.contactMethod || "guardian").replaceAll("_", " ")} follow-up about ${details.category || "a school matter"}`,
      "guardian_follow_up.completed": `Completed a guardian follow-up`,
    }[item.action] || item.action.replaceAll(".", " ")
  );
}
function filteredActivity() {
  const query = activitySearch.trim().toLowerCase();
  return schoolActivity.filter((item) => {
    const date = String(item.created_at).slice(0,10), actor = item.actor_email || "School user",
      description = activityDescription(item);
    return (!activityAction || item.action === activityAction) &&
      (!activityActor || actor === activityActor) &&
      (!activityFrom || date >= activityFrom) && (!activityTo || date <= activityTo) &&
      (!query || `${actor} ${description} ${item.entity_type || ""} ${item.entity_id || ""}`.toLowerCase().includes(query));
  });
}
function downloadActivityCsv() {
  const content = csv([
      ["Date and time","User","Action code","Description","Record type","Record ID"],
      ...filteredActivity().map((item) => [
        new Date(item.created_at).toLocaleString("en-GB"),item.actor_email || "School user",
        item.action,activityDescription(item),item.entity_type || "",item.entity_id || "",
      ]),
    ]), blob = new Blob(["\ufeff" + content],{ type: "text/csv;charset=utf-8" }),
    url = URL.createObjectURL(blob), anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `school-audit-log-${localDate()}.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  toast("Filtered audit log downloaded.");
}
function activity() {
  const shown = filteredActivity(), actions = [...new Set(schoolActivity.map((item) => item.action))].sort(),
    actors = [...new Set(schoolActivity.map((item) => item.actor_email || "School user"))].sort(),
    today = localDate(), todayCount = schoolActivity.filter((item) => String(item.created_at).slice(0,10) === today).length;
  return (
    heading(
      "Audit & activity centre",
      "Search, review and export important changes made in this school workspace.",
      '<div class="quick-actions"><button class="button secondary" id="activity-csv">Download CSV</button><button class="button secondary" id="refresh-activity">Refresh</button></div>',
    ) +
    `<div class="cards"><div class="card"><div class="card-label">Events loaded</div><div class="number">${schoolActivity.length}</div><small>Latest auditable changes</small></div><div class="card"><div class="card-label">Today</div><div class="number">${todayCount}</div><small>Events recorded today</small></div><div class="card"><div class="card-label">Staff accounts</div><div class="number">${actors.length}</div><small>Users represented in this log</small></div><div class="card"><div class="card-label">Filtered results</div><div class="number">${shown.length}</div><small>Matching the current filters</small></div></div><section class="panel"><form id="activity-filters" class="form-grid"><div class="field"><label for="activity-search">Search</label><input id="activity-search" name="search" value="${esc(activitySearch)}" placeholder="Student, payment, user or record ID"></div><div class="field"><label for="activity-action">Action</label><select id="activity-action" name="action"><option value="">All actions</option>${actions.map((action) => `<option value="${esc(action)}" ${activityAction === action ? "selected" : ""}>${esc(action.replaceAll(".", " "))}</option>`).join("")}</select></div><div class="field"><label for="activity-actor">Staff member</label><select id="activity-actor" name="actor"><option value="">All users</option>${actors.map((actor) => `<option value="${esc(actor)}" ${activityActor === actor ? "selected" : ""}>${esc(actor)}</option>`).join("")}</select></div><div class="field"><label for="activity-from">From date</label><input id="activity-from" name="from" type="date" value="${esc(activityFrom)}"></div><div class="field"><label for="activity-to">To date</label><input id="activity-to" name="to" type="date" value="${esc(activityTo)}"></div><div class="form-actions"><button class="button">Apply filters</button><button class="button secondary" type="button" id="clear-activity-filters">Clear</button></div></form></section><section class="panel"><div class="panel-heading"><h2>Audit records</h2><small>${shown.length} of ${schoolActivity.length} events</small></div>${table(["Date and time", "User", "Activity", "Record"], shown.map((item) => `<tr><td>${esc(new Date(item.created_at).toLocaleString("en-GB"))}</td><td>${esc(item.actor_email || "School user")}</td><td>${esc(activityDescription(item))}<span class="sub">${esc(item.action)}</span></td><td>${esc(item.entity_type || "—")}<span class="sub">${esc(item.entity_id || "")}</span></td></tr>`).join(""))}<div class="note">Audit records are append-only in the portal. Filtering and exporting do not alter them.</div></section>`
  );
}
function staff() {
  const teachers = schoolStaff.filter((member) => member.role === "teacher"),
    assignmentPanels = teachers.map((member) => {
      const assigned = member.assignments || [],
        classOptions = [...schoolClassIds.entries()].map(([name,id]) =>
          `<option value="${esc(id)}">${esc(name)}</option>`).join(""),
        subjectOptions = [...schoolSubjectIds.entries()].map(([name,id]) =>
          `<option value="${esc(id)}">${esc(name)}</option>`).join("");
      return `<section class="panel teacher-assignment-card"><div class="panel-heading"><div><h2>${esc(member.full_name)}</h2><p>${esc(member.email)}</p></div><span class="badge ${assigned.length ? "" : "amber"}">${assigned.length} assignment${assigned.length === 1 ? "" : "s"}</span></div><form class="teacher-assignment-form" data-id="${esc(member.id)}"><div class="form-grid"><div class="field"><label>Class</label><select name="classId" required>${classOptions}</select></div><div class="field"><label>Subject</label><select name="subjectId" required>${subjectOptions}</select></div></div><div class="form-actions"><button class="button secondary" ${classOptions && subjectOptions ? "" : "disabled"}>Add assignment</button><span class="status-text">The teacher will only access assigned classes and subjects.</span></div></form>${table(["Class","Subject","Action"],assigned.map((item,index) => `<tr><td>${esc(item.className)}</td><td>${esc(item.subjectName)}</td><td><button class="text-button remove-teacher-assignment" data-staff="${esc(member.id)}" data-index="${index}">Remove</button></td></tr>`).join(""))}</section>`;
    }).join("");
  return (
    heading(
      "Staff management",
      "Invite teachers and finance staff to this school workspace.",
    ) +
    `<div class="stack"><section class="panel"><div class="panel-heading"><h2>Invite a staff member</h2><span class="badge gray">Administrator only</span></div><form id="staff-form"><div class="form-grid"><div class="field"><label for="staff-name">Full name</label><input id="staff-name" name="fullName" maxlength="100" required></div><div class="field"><label for="staff-email">Email address</label><input id="staff-email" name="email" type="email" required></div><div class="field"><label for="staff-role">Role</label><select id="staff-role" name="role"><option value="teacher">Teacher</option><option value="finance">Finance</option></select></div></div><div class="form-actions"><button class="button">Send invitation</button><span class="status-text">Personal email addresses can be used.</span></div><div id="staff-error" class="error" role="alert"></div></form></section><section class="panel"><div class="panel-heading"><h2>Staff access</h2><small>${schoolStaff.length} staff</small></div>${table(["Staff member", "Role", "Status", "Invited", "Actions"], schoolStaff.map((member) => `<tr><td><span class="student-name">${esc(member.full_name)}</span><span class="sub">${esc(member.email)}</span></td><td><select class="staff-role-select" data-id="${esc(member.id)}" aria-label="Role for ${esc(member.full_name)}"><option value="administrator" ${member.role === "administrator" ? "selected" : ""} disabled>Branch administrator</option><option value="teacher" ${member.role === "teacher" ? "selected" : ""}>Teacher</option><option value="finance" ${member.role === "finance" ? "selected" : ""}>Finance</option></select></td><td><span class="badge ${member.invitation_status === "accepted" ? "" : "amber"}">${esc(member.invitation_status)}</span></td><td>${esc(new Date(member.invited_at).toLocaleDateString("en-GB"))}</td><td><div class="quick-actions">${member.invitation_status !== "accepted" ? `<button class="text-button resend-staff" data-id="${esc(member.id)}">Resend</button>` : ""}<button class="text-button revoke-staff" data-id="${esc(member.id)}" data-name="${esc(member.full_name)}">${member.invitation_status === "accepted" ? "Deactivate" : "Cancel"}</button></div></td></tr>`).join(""))}</section><div class="panel-heading"><div><h2>Teacher assignments</h2><p>Connect each teacher to the exact classes and subjects they teach.</p></div></div>${assignmentPanels || '<section class="panel"><p class="empty">Invite a teacher before creating assignments.</p></section>'}</div>`
  );
}
function gradingBandRow(band = { label: "", min: 0, passing: true }) {
  return `<tr class="grade-band-row"><td><input class="grade-label" maxlength="12" required value="${esc(band.label)}" aria-label="Grade label"></td><td><input class="grade-min" type="number" min="0" max="100" step="0.01" required value="${Number(band.min)}" aria-label="Minimum score"></td><td><select class="grade-outcome" aria-label="Grade outcome"><option value="pass" ${band.passing ? "selected" : ""}>Pass</option><option value="fail" ${band.passing ? "" : "selected"}>Below threshold</option></select></td><td><button type="button" class="text-button remove-grade-band">Remove</button></td></tr>`;
}
function gradingScaleEditor() {
  return `<div class="field wide grading-scale-editor"><div class="panel-heading"><div><label>Custom grading scale</label><p>Enter bands from the highest minimum score to the lowest. The final band must begin at 0.</p></div><button type="button" class="button secondary" id="add-grade-band">Add grade band</button></div><div class="table-wrap"><table><thead><tr><th>Grade label</th><th>Minimum score (%)</th><th>Outcome</th><th>Action</th></tr></thead><tbody id="grade-bands">${gradeBands().map((band) => gradingBandRow(band)).join("")}</tbody></table></div><div class="note">Examples: A–F, Distinction/Pass/Fail, or another scale chosen by the school. Published results keep the scale used at publication.</div></div>`;
}
function settings() {
  const academicPeriodSection = schoolDataLive
    ? `<section class="panel"><div class="panel-heading"><div><h2>Academic year and term</h2><p>Close the current period before opening the next one. Existing attendance, fees and results remain attached to their original period.</p></div><span class="badge">${esc(state.settings.academicYear)} · ${esc(state.settings.term)}</span></div><form id="academic-period-form"><div class="form-grid"><div class="field"><label for="next-academic-year">Next academic year</label><input id="next-academic-year" name="academicYear" required pattern="[0-9]{4}/[0-9]{2}" placeholder="e.g. 2027/28"></div><div class="field"><label for="next-term">Next term</label><input id="next-term" name="term" required maxlength="60" placeholder="e.g. Term 2"></div><div class="field"><label for="period-confirmation">Type the school name to confirm</label><input id="period-confirmation" name="confirmation" required autocomplete="off" placeholder="${esc(state.settings.name)}"></div></div><div class="note">Closing a period cannot erase its records. Teachers and finance staff will begin recording new work under the next period.</div><div class="form-actions"><button class="button secondary">Close current period and start next</button></div><div id="academic-period-error" class="error" role="alert"></div></form>${table(["Academic year", "Term", "Status", "Closed"], academicPeriods.map((period) => `<tr><td>${esc(period.academic_year)}</td><td>${esc(period.term)}</td><td><span class="badge ${period.status === "closed" ? "gray" : ""}">${esc(period.status)}</span></td><td>${period.closed_at ? esc(new Date(period.closed_at).toLocaleDateString("en-GB")) : "—"}</td></tr>`).join(""))}</section>`
    : "";
  const programmesSection = isTrainingOrganisation()
    ? `<section class="panel"><div class="panel-heading"><div><h2>Courses and programmes</h2><p>Configure the qualifications offered by this training centre.</p></div><small>${schoolProgrammes.length} configured</small></div><form id="programme-form"><div class="form-grid"><div class="field"><label for="programme-name">Programme name</label><input id="programme-name" name="name" maxlength="100" required placeholder="e.g. Commercial Cookery"></div><div class="field"><label for="programme-duration">Duration in months</label><input id="programme-duration" name="durationMonths" type="number" min="1" max="120" required placeholder="12"></div><div class="field"><label for="programme-qualification">Certificate or qualification</label><input id="programme-qualification" name="qualification" maxlength="100" required placeholder="e.g. Level 2 Certificate"></div></div><div class="form-actions"><button class="button">Add programme</button></div><div id="programme-error" class="error" role="alert"></div></form>${table(["Programme", "Duration", "Qualification", "Status", "Action"], schoolProgrammes.map((programme) => `<tr><td>${esc(programme.name)}</td><td>${programme.duration_months} months</td><td>${esc(programme.qualification)}</td><td><span class="badge">${esc(programme.status)}</span></td><td><button class="text-button remove-programme" data-id="${esc(programme.id)}" data-name="${esc(programme.name)}">Remove</button></td></tr>`).join(""))}</section>`
    : "";
  const cancellationSection = schoolDataLive
    ? `<section class="panel danger-zone"><div class="panel-heading"><div><h2>Cancel portal service</h2><p>Cancellation stops access to this school workspace.</p></div><span class="badge amber">Administrator only</span></div><form id="cancellation-form"><div class="field"><label for="cancellation-data">What should happen to the school data?</label><select id="cancellation-data" name="deletionChoice" required><option value="retain_three_months">Retain securely for three months, then delete</option><option value="delete_immediately">Request immediate permanent deletion</option></select></div><div class="field"><label for="cancellation-reason">Reason for cancellation (optional)</label><textarea id="cancellation-reason" name="reason" rows="3" maxlength="500"></textarea></div><div class="field"><label for="cancellation-confirmation">Type <strong>${esc(state.settings.name)}</strong> to confirm</label><input id="cancellation-confirmation" name="confirmation" autocomplete="off" required></div><div class="note">During the three-month recovery period, portal access is disabled. Contact Elegant Empire AI to restore the workspace. Immediate deletion cannot be reversed after final platform-owner confirmation.</div><div class="form-actions"><button class="button secondary" type="submit">Request cancellation</button></div><div id="cancellation-error" class="error" role="alert"></div></form></section>`
    : "";
  return (
    heading(
      "School settings",
      schoolDataLive
        ? "Manage the school details, classes and fee types."
        : "Manage the school details, classes and fee types used in this demo.",
    ) +
    `<div class="stack"><section class="panel"><form id="settings-form"><div class="panel-heading"><div><h2>School identity and branding</h2><p>These details appear on official school documents.</p></div>${schoolLogo("settings-school-logo")}</div><div class="form-grid"><div class="field"><label for="school-logo">School logo</label><input id="school-logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp"><small>PNG, JPG or WebP. Maximum 280 KB.</small>${state.settings.logoDataUrl ? `<label class="check"><input name="removeLogo" type="checkbox"> Remove current logo</label>` : ""}</div><div class="field"><label for="school-address">School address</label><input id="school-address" name="address" maxlength="200" value="${esc(state.settings.address)}" placeholder="Town, district or full address"></div><div class="field"><label for="school-contact-phone">Contact phone</label><input id="school-contact-phone" name="contactPhone" maxlength="50" value="${esc(state.settings.contactPhone)}" placeholder="e.g. +220 000 0000"></div><div class="field"><label for="school-contact-email">Contact email</label><input id="school-contact-email" name="contactEmail" type="email" maxlength="120" value="${esc(state.settings.contactEmail)}" placeholder="school@example.com"></div><div class="field"><label for="principal-name">Principal or head teacher</label><input id="principal-name" name="principalName" maxlength="100" value="${esc(state.settings.principalName)}" placeholder="Full name"></div></div><div class="form-grid"><div class="field"><label for="school">School display name</label><input name="school" id="school" value="${esc(state.settings.name)}" maxlength="80" required></div><div class="field"><label for="term-label">Current academic period</label><input name="term" id="term-label" value="${esc(state.settings.academicYear)} · ${esc(state.settings.term)}" readonly><input type="hidden" name="currentTerm" value="${esc(state.settings.term)}"></div>${gradingScaleEditor()}</div><div class="form-actions"><button class="button">Save settings</button></div><div class="error" id="form-error" role="alert"></div><div class="note">The pass threshold is calculated from the lowest grade band marked as Pass. Use the academic-period section to change terms.</div></form></section>${academicPeriodSection}<section class="panel"><div class="panel-heading"><h2>Classes and grade levels</h2><small>${schoolClasses().length} configured</small></div><form id="class-form" class="toolbar"><input name="className" maxlength="60" required placeholder="e.g. Grade 10 · A" aria-label="New class name"><button class="button">Add class</button></form><div class="error" id="class-error" role="alert"></div>${table(
      ["Class", "Students", "Action"],
      schoolClasses()
        .map((name) => {
          const count = state.students.filter((s) => s.class === name).length;
          return `<tr><td>${esc(name)}</td><td>${count}</td><td><button class="text-button remove-class" data-name="${esc(name)}" ${count || schoolClasses().length === 1 ? "disabled" : ""}>Remove</button></td></tr>`;
        })
        .join(""),
    )}<div class="note">A class cannot be removed while students are assigned to it.</div></section><section class="panel"><div class="panel-heading"><h2>Fee types</h2><small>${state.settings.feeTypes.length} configured</small></div><form id="fee-type-form" class="toolbar"><input name="feeType" maxlength="60" required placeholder="e.g. Transport fee" aria-label="New fee type"><button class="button">Add fee type</button></form><div class="error" id="fee-type-error" role="alert"></div>${table(
      ["Fee type", "Used charges", "Action"],
      state.settings.feeTypes
        .map((name) => {
          const count = state.charges.filter((c) => c.label === name).length;
          return `<tr><td>${esc(name)}</td><td>${count}</td><td><button class="text-button remove-fee-type" data-name="${esc(name)}" ${count || state.settings.feeTypes.length === 1 ? "disabled" : ""}>Remove</button></td></tr>`;
        })
        .join(""),
    )}<div class="note">A fee type cannot be removed after it has been used for a charge.</div></section>${programmesSection}<section class="panel"><div class="panel-heading"><h2>School subjects</h2><small>${state.settings.subjects.length} configured</small></div><form id="subject-form" class="toolbar"><input name="subjectName" maxlength="80" required placeholder="e.g. Mathematics" aria-label="New subject name"><button class="button">Add subject</button></form><div id="subject-error" class="error" role="alert"></div>${table(["Subject", "Action"], state.settings.subjects.map((name) => `<tr><td>${esc(name)}</td><td><button class="text-button remove-subject" data-name="${esc(name)}">Remove</button></td></tr>`).join(""))}<div class="note">Subjects will be used for assessments and student report cards.</div></section><div class="note">Published results retain their original term and threshold. ${schoolDataLive ? "These settings are stored securely." : "These prototype settings are stored only in this browser."}</div>${cancellationSection}</div>`
  );
}
function wire() {
  if(view==="marketer"||view==="platform-marketers"){wireMarketers();return;}
  const refreshAttention = $("#refresh-attention");
  if (refreshAttention) refreshAttention.onclick = async () => {
    refreshAttention.disabled = true;
    refreshAttention.textContent = "Refreshing…";
    try {
      await loadSchoolStudents();
      await loadGuardianFollowUps();
      if (role !== "Teacher") await loadSchoolFinance();
      if (role === "Administrator") await loadAdmissions();
      attentionAttendanceLoaded.clear();
      await loadAttentionAttendance();
      render();
    } catch (error) {
      render();
      toast(`Could not refresh all priorities: ${error.message}`);
    }
  };
  document.querySelectorAll("[data-attention-class]").forEach((link) => {
    link.onclick = async (event) => {
      event.preventDefault();
      selectedClass = link.dataset.attentionClass;
      selectedDate = localDate();
      try {
        await loadSchoolAttendance(selectedDate, selectedClass);
        attentionAttendanceLoaded.add(JSON.stringify([selectedDate, selectedClass]));
        navigate("attendance");
      } catch (error) { toast(error.message); }
    };
  });
  document.querySelectorAll("[data-nav]").forEach(
    (a) =>
      (a.onclick = (e) => {
        e.preventDefault();
        setMobileMenu(false);
        navigate(a.dataset.nav);
      }),
  );
  if (view === "platform-analytics" && $("#platform-analytics-filter")) {
    $("#platform-analytics-filter").onsubmit = event => { event.preventDefault(); loadPlatformAnalytics(); };
  }
  if (view === "analytics" && $("#analytics-filter")) {
    $("#analytics-filter").onsubmit = event => { event.preventDefault(); loadAnalytics(); };
  }
  if (view === "admissions") {
    $("#copy-admission-link").onclick = async () => {
      try {
        await navigator.clipboard.writeText(schoolAdmissionLink());
        $("#admission-link-message").textContent = "Admission link copied. Share it by WhatsApp, email or on your school website.";
      } catch {
        $("#school-admission-link").focus();
        $("#school-admission-link").select();
        $("#admission-link-message").textContent = "Select and copy the admission link above.";
      }
    };

    document.querySelectorAll(".admission-review").forEach((form) => {
      form.querySelector('button[value="reject"]').onclick = () =>
        form.querySelectorAll("[required]").forEach((field) => (field.required = false));
      form.onsubmit = async (event) => {
        event.preventDefault();
        const action = event.submitter?.value;
        if (action === "reject" && !confirm("Reject this student application?")) return;
        const data = new FormData(form), error = form.querySelector(".error");
        error.textContent = "";
        try {
          await schoolApi(`/api/school/admissions/${form.dataset.id}`, {
            method: "PATCH",
            body: JSON.stringify({
              action,
              studentNumber: data.get("studentNumber"),
              className: data.get("className"),
            }),
          });
          await Promise.all([loadAdmissions(), loadSchoolStudents()]);
          render();
          toast(action === "approve" ? "Application approved and student registered." : "Application rejected.");
        } catch (err) {
          error.textContent = err.message;
        }
      };
    });
  }
  if (view === "dashboard") {
    const charges = state.charges.reduce((s, c) => s + c.amount, 0),
      paid = state.payments.reduce((s, p) => s + p.amount, 0);
    $("#fee-bar").style.width =
      (charges ? Math.min(100, (paid / charges) * 100) : 0) + "%";
  }
  if (view === "platform" || view === "platform-billing") {
    document.querySelectorAll(".retry-access-email").forEach(button => {
      button.onclick = async () => {
        button.disabled = true;
        try {
          const result = await platformApi(`/api/platform/billing/schools/${button.dataset.id}`, {
            method: "PATCH", body: JSON.stringify({action:"retry_notification"}),
          });
          await Promise.all([loadSchools(), loadPlatformBilling()]);
          toast(result.notificationStatus === "sent" ? "Notification accepted by the email server." : "Email still failed. Check the server email settings and try again.");
        } catch (error) { toast(error.message); button.disabled = false; }
      };
    });
    document.querySelectorAll(".billing-access").forEach(
      (button) =>
        (button.onclick = async () => {
          const action = button.dataset.action;
          const reason = prompt(`Enter the reason for ${action === "suspend" ? "suspending" : "reactivating"} ${button.dataset.name}. This will be emailed to the school administrator.`);
          if (reason === null) return;
          if (!reason.trim() || reason.trim().length > 1000) {
            toast("Enter a reason of 1 to 1,000 characters.");
            return;
          }
          if (!confirm(`${action === "suspend" ? "Suspend" : "Reactivate"} ${button.dataset.name} and email this reason?\n\n${reason.trim()}`)) return;
          button.disabled = true;
          try {
            const result = await platformApi(`/api/platform/billing/schools/${button.dataset.id}`, {
              method: "PATCH",
              body: JSON.stringify({ action, reason: reason.trim() }),
            });
            await Promise.all([loadSchools(), loadPlatformBilling()]);
            toast(`School access ${action === "suspend" ? "suspended" : "reactivated"}. ${result.notificationStatus === "sent" ? "Notification accepted by the email server." : "Email failed. Use Retry email beside the school."}`);
          } catch (err) {
            toast(err.message);
            button.disabled = false;
          }
        }),
    );
  }
  if (view === "platform-billing") {
    $("#refresh-billing").onclick = loadPlatformBilling;
    wireAnnualQuotes();
    if (!$("#billing-school").options.length) $("#subscription-payment-form").querySelector(".button").disabled=true;
    $("#billing-filter").onchange = (event) => {
      billingFilter = event.target.value;
      render();
    };
    $("#billing-school").onchange = (event) => {
      $("#billing-amount").value = "";
      $("#billing-amount").placeholder = "Enter the agreed custom amount";
    };
    $("#subscription-payment-form").onsubmit = async (event) => {
      event.preventDefault();
      const form = event.currentTarget,
        button = form.querySelector(".button"),
        data = Object.fromEntries(new FormData(form));
      setText("#billing-error", "");
      button.disabled = true;
      button.textContent = "Recording payment…";
      try {
        await platformApi("/api/platform/billing/payments", {
          method: "POST",
          body: JSON.stringify(data),
        });
        await loadPlatformBilling();
        toast("Subscription payment recorded and school access updated.");
      } catch (err) {
        setText("#billing-error", err.message);
        button.disabled = false;
        button.textContent = "Record payment";
      }
    };
    if (!$("#billing-amount").value)
      $("#billing-amount").placeholder = "Enter the agreed custom amount";
  }
  if (view === "platform") {
    $("#refresh-schools").onclick = loadSchools;
    $("#school-onboarding-form").onsubmit = async (e) => {
      e.preventDefault();
      const button = e.target.querySelector(".button"),
        data = Object.fromEntries(new FormData(e.target));
      button.disabled = true;
      try {
        const result = await platformApi("/api/platform/schools", {
          method: "POST",
          body: JSON.stringify(data),
        });
        e.target.reset();
        toast(result.warning || "School created and invitation email sent.");
        await loadSchools();
      } catch (err) {
        $("#platform-error").textContent = err.message;
      } finally {
        button.disabled = false;
      }
    };
    document.querySelectorAll(".resend-invitation").forEach(
      (button) =>
        (button.onclick = async () => {
          button.disabled = true;
          try {
            await platformApi(
              `/api/platform/schools/${button.dataset.id}/resend-invitation`,
              { method: "POST" },
            );
            toast("A new invitation email was sent.");
            await loadSchools();
          } catch (err) {
            $("#platform-error").textContent = err.message;
          } finally {
            button.disabled = false;
          }
        }),
    );
    document.querySelectorAll(".restore-school").forEach(
      (button) =>
        (button.onclick = async () => {
          if (!confirm(`Restore portal access for ${button.dataset.name}?`)) return;
          try {
            await platformApi(`/api/platform/schools/${button.dataset.id}`, {
              method: "PATCH",
              body: JSON.stringify({ action: "restore" }),
            });
            await loadSchools();
            toast("School workspace restored.");
          } catch (err) {
            $("#platform-error").textContent = err.message;
          }
        }),
    );
    document.querySelectorAll(".delete-school").forEach(
      (button) =>
        (button.onclick = async () => {
          const confirmation = prompt(
            button.dataset.pending === "true"
              ? `This will remove the unused school workspace and its pending invitation. Type ${button.dataset.name} to continue.`
              : `Permanent deletion cannot be undone. Type ${button.dataset.name} to continue.`,
          );
          if (confirmation !== button.dataset.name) return;
          try {
            await platformApi(`/api/platform/schools/${button.dataset.id}`, {
              method: "DELETE",
              body: JSON.stringify({ confirmation }),
            });
            await loadSchools();
            toast(button.dataset.pending === "true" ? "Pending workspace and invitation deleted." : "School workspace and its records were permanently deleted.");
          } catch (err) {
            $("#platform-error").textContent = err.message;
          }
        }),
    );
  }
  if (view === "students") {
    $("#print-id-cards").onclick = printStudentIdCards;
    document
      .querySelectorAll(".edit-student")
      .forEach((button) =>
        button.insertAdjacentHTML(
          "beforebegin",
          `<button class="text-button student-profile" data-id="${esc(button.dataset.id)}">Profile</button> · `,
        ),
      );
    document
      .querySelectorAll(".student-profile")
      .forEach(
        (button) =>
          (button.onclick = () => openStudentProfile(button.dataset.id)),
      );
    $("#student-import-panel").insertAdjacentHTML("afterend", promotionPanel());
    $("#promotion-from").onchange = (e) => {
      promotionFrom = e.target.value;
      if (promotionTo === promotionFrom)
        promotionTo =
          schoolClasses().find((name) => name !== promotionFrom) ||
          promotionFrom;
      render();
    };
    $("#promotion-to").onchange = (e) => {
      promotionTo = e.target.value;
    };
    $("#promotion-select-all").onclick = () => {
      const boxes = [...document.querySelectorAll(".promotion-student")],
        select = boxes.some((box) => !box.checked);
      boxes.forEach((box) => (box.checked = select));
      $("#promotion-select-all").textContent = select
        ? "Clear selection"
        : "Select all";
    };
    $("#promotion-form").onsubmit = async (e) => {
      e.preventDefault();
      const studentIds = [
        ...document.querySelectorAll(".promotion-student:checked"),
      ].map((input) => input.value);
      if (promotionFrom === promotionTo) {
        $("#promotion-error").textContent =
          "Choose a different destination class.";
        return;
      }
      if (!studentIds.length) {
        $("#promotion-error").textContent =
          "Select at least one student to promote.";
        return;
      }
      if (
        !confirm(
          `Move ${studentIds.length} selected student${studentIds.length === 1 ? "" : "s"} from ${promotionFrom} to ${promotionTo}?`,
        )
      )
        return;
      const button = e.target.querySelector("button[type=submit]");
      button.disabled = true;
      try {
        if (schoolDataLive) {
          const result = await schoolApi("/api/school/students/promote", {
            method: "POST",
            body: JSON.stringify({
              fromClass: promotionFrom,
              toClass: promotionTo,
              studentIds,
            }),
          });
          await loadSchoolStudents();
          await loadSchoolFinance();
          render();
          toast(`${result.promoted} students promoted successfully.`);
          return;
        }
        state.students
          .filter((student) => studentIds.includes(student.id))
          .forEach((student) => (student.class = promotionTo));
        save();
        render();
        toast(`${studentIds.length} demo students promoted.`);
      } catch (err) {
        $("#promotion-error").textContent = err.message;
        button.disabled = false;
      }
    };
    $("#student-form .form-grid").insertAdjacentHTML(
      "beforeend",
      `<div class="field"><label for="date-of-birth">Date of birth</label><input id="date-of-birth" name="dateOfBirth" type="date" value="${esc(state.students.find((student) => student.id === editingStudentId)?.dateOfBirth || "")}"></div><div class="field"><label for="gender">Gender</label><select id="gender" name="gender">${options(["", "Female", "Male", "Other"], state.students.find((student) => student.id === editingStudentId)?.gender || "")}</select></div><div class="field"><label for="guardian-name">Parent or guardian name</label><input id="guardian-name" name="guardianName" maxlength="100" value="${esc(state.students.find((student) => student.id === editingStudentId)?.guardianName || "")}" placeholder="Optional"></div><div class="field"><label for="guardian-phone">Parent or guardian phone</label><input id="guardian-phone" name="guardianPhone" type="tel" maxlength="40" value="${esc(state.students.find((student) => student.id === editingStudentId)?.guardianPhone || "")}" placeholder="Optional"></div><div class="field"><label for="address">Home address</label><input id="address" name="address" maxlength="300" value="${esc(state.students.find((student) => student.id === editingStudentId)?.address || "")}"></div><div class="field"><label for="previous-school">Previous school</label><input id="previous-school" name="previousSchool" maxlength="160" value="${esc(state.students.find((student) => student.id === editingStudentId)?.previousSchool || "")}"></div><div class="field"><label for="admission-date">Admission date</label><input id="admission-date" name="admissionDate" type="date" value="${esc(state.students.find((student) => student.id === editingStudentId)?.admissionDate || "")}"></div>`,
    );
    $("#student-form").onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target),
        name = f.get("name").trim(),
        studentNumber = f.get("studentNumber").trim().toUpperCase();
      if (!studentNumber) {
        $("#form-error").textContent = "Enter a student number.";
        return;
      }
      if (!/^[A-Z0-9][A-Z0-9\-/]{1,29}$/.test(studentNumber)) {
        $("#form-error").textContent =
          "Use 2–30 letters, numbers, hyphens or slashes for the student number.";
        return;
      }
      if (
        state.students.some(
          (s) =>
            s.id !== editingStudentId &&
            s.admission.toUpperCase() === studentNumber,
        )
      ) {
        $("#form-error").textContent = "That student number is already in use.";
        return;
      }
      if (!name) {
        $("#form-error").textContent = "Enter the student’s full name.";
        return;
      }
      const editing = state.students.find((s) => s.id === editingStudentId);
      if (schoolDataLive) {
        const button = e.target.querySelector(".button");
        button.disabled = true;
        try {
          await schoolApi(
            editing
              ? `/api/school/students/${editing.id}`
              : "/api/school/students",
            {
              method: editing ? "PATCH" : "POST",
              body: JSON.stringify({
                studentNumber,
                fullName: name,
                className: f.get("class"),
                guardianName: f.get("guardianName"),
                guardianPhone: f.get("guardianPhone"),
                dateOfBirth: f.get("dateOfBirth"),
                gender: f.get("gender"),
                address: f.get("address"),
                previousSchool: f.get("previousSchool"),
                admissionDate: f.get("admissionDate"),
              }),
            },
          );
          editingStudentId = null;
          await loadSchoolStudents();
          await loadSchoolFinance();
          render();
          toast(
            editing ? "Student details updated." : "Student saved.",
          );
        } catch (err) {
          $("#form-error").textContent = err.message;
          button.disabled = false;
        }
        return;
      }
      if (editing) {
        editing.admission = studentNumber;
        editing.name = name;
        editing.class = f.get("class");
        editing.guardianName = f.get("guardianName");
        editing.guardianPhone = f.get("guardianPhone");
        editingStudentId = null;
      } else
        state.students.push({
          id: crypto.randomUUID(),
          admission: studentNumber,
          name,
          class: f.get("class"),
          guardianName: f.get("guardianName"),
          guardianPhone: f.get("guardianPhone"),
        });
      save();
      render();
      toast(
        editing
          ? "Student details updated."
          : "Fictional student added. No fee charge created automatically.",
      );
    };
    $("#student-quality-csv").onclick = downloadStudentQualityCsv;
    const importPanel = $("#student-import-panel"),
      templateButton = $("#student-template"),
      importButton = $("#student-import-form button[type=submit]");
    importPanel.querySelector(".panel-heading").insertAdjacentHTML(
      "afterend",
      '<ol class="import-steps"><li><strong>Download the template</strong><span>Open it in Excel or Google Sheets and add the students.</span></li><li><strong>Save it as a CSV file</strong><span>Choose CSV, not XLSX, when saving.</span></li><li><strong>Select and import</strong><span>Choose the saved file below, then import the students.</span></li></ol>',
    );
    templateButton.textContent = "1. Download CSV template";
    templateButton.onclick = downloadStudentTemplate;
    importButton.textContent = "3. Import selected students";
    importButton.disabled = true;
    const importInput = $("#student-import-file");
    importInput.removeAttribute("accept");
    importInput.classList.add("mobile-file-native");
    importInput.insertAdjacentHTML(
      "beforebegin",
      '<button class="button secondary file-picker-button" id="student-file-picker" type="button">2. Select CSV from phone</button>',
    );
    importInput.insertAdjacentHTML(
      "afterend",
      '<span class="selected-file-name" id="student-import-file-name" aria-live="polite">No file selected</span>',
    );
    importInput.onchange = () => {
      const selectedFile = importInput.files?.[0],
        fileName = selectedFile?.name || "";
      $("#student-import-file-name").textContent = selectedFile
        ? `Ready to import: ${fileName}`
        : "No file selected";
      $("#student-import-file-name").classList.toggle("ready", Boolean(selectedFile));
      $("#student-import-error").textContent =
        selectedFile && !/\.csv$/i.test(fileName)
          ? "This does not look like a CSV file. In Excel, choose Save As → CSV, then select it again."
          : "";
      importButton.disabled = !selectedFile || !/\.csv$/i.test(fileName);
    };
    $("#student-file-picker").onclick = () => {
      try {
        if (typeof importInput.showPicker === "function") importInput.showPicker();
        else importInput.click();
      } catch {
        importInput.click();
      }
    };
    $("#student-import-form").onsubmit = async (e) => {
      e.preventDefault();
      const button = e.target.querySelector("button[type=submit]"),
        error = $("#student-import-error"),
        file = new FormData(e.target).get("file");
      error.textContent = "";
      if (!(file instanceof File) || !file.size) {
        error.textContent = "Choose a completed CSV file first.";
        importInput.focus();
        return;
      }
      button.disabled = true;
      button.textContent = "Importing students…";
      try {
        const rows = parseCsvText(await file.text());
        if (rows.length < 2)
          throw Error("The CSV file does not contain student rows.");
        const headers = rows[0].map((value) =>
          value.replace(/^\ufeff/, "").toLowerCase(),
        );
        if (
          headers[0] !== "student number" ||
          headers[1] !== "full name" ||
          headers[2] !== "class"
        )
          throw Error(
            "Use the template columns: Student number, Full name, Class.",
          );
        const importedStudents = rows.slice(1).map((row) => ({
          studentNumber: row[0] || "",
          fullName: row[1] || "",
          className: row[2] || "",
          guardianName: row[3] || "",
          guardianPhone: row[4] || "",
        }));
        if (schoolDataLive) {
          const result = await schoolApi("/api/school/students/import", {
            method: "POST",
            body: JSON.stringify({ students: importedStudents }),
          });
          await loadSchoolStudents();
          await loadSchoolFinance();
          render();
          toast(`${result.imported} students imported successfully.`);
        } else {
          for (const student of importedStudents)
            state.students.push({
              id: crypto.randomUUID(),
              admission: student.studentNumber.toUpperCase(),
              name: student.fullName,
              class: student.className,
              guardianName: student.guardianName,
              guardianPhone: student.guardianPhone,
              status: "active",
            });
          save();
          render();
          toast(`${importedStudents.length} demo students imported.`);
        }
      } catch (err) {
        error.textContent = err.message;
        button.disabled = false;
        button.textContent = "3. Import selected students";
      }
    };
    document.querySelectorAll(".edit-student").forEach(
      (button) =>
        (button.onclick = async () => {
          editingStudentId = button.dataset.id;
          try {
            await loadStudentLifecycle(editingStudentId);
          } catch (err) {
            toast(err.message);
          }
          render();
          $("#student-number").focus();
        }),
    );
    if ($("#student-lifecycle-form"))
      $("#student-lifecycle-form").onsubmit = async (e) => {
        e.preventDefault();
        const form = new FormData(e.target),
          action = form.get("action"),
          relatedSchool = form.get("relatedSchool").trim(),
          reason = form.get("reason").trim(),
          error = $("#lifecycle-error"),
          button = e.target.querySelector("button[type=submit]");
        if (action === "transfer" && !relatedSchool) {
          error.textContent = "Enter the receiving school for this transfer.";
          return;
        }
        if (reason.length < 3) {
          error.textContent = "Enter a clear reason for this change.";
          return;
        }
        if (!confirm("Save this official student lifecycle event?")) return;
        button.disabled = true;
        try {
          await schoolApi(`/api/school/students/${editingStudentId}/lifecycle`, {
            method: "POST",
            body: JSON.stringify({
              action,
              eventDate: form.get("eventDate"),
              className: form.get("className"),
              relatedSchool,
              reason,
            }),
          });
          await loadSchoolStudents();
          await loadStudentLifecycle(editingStudentId);
          render();
          toast("Student lifecycle event recorded.");
        } catch (err) {
          error.textContent = err.message;
          button.disabled = false;
        }
      };
    if ($("#cancel-edit"))
      $("#cancel-edit").onclick = () => {
        editingStudentId = null;
        studentLifecycle = [];
        render();
      };
    $("#search").oninput = (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      render();
      $("#search").focus();
      $("#search").setSelectionRange(pos, pos);
    };
    $("#student-class").onchange = (e) => {
      studentClass = e.target.value;
      render();
    };
    $("#student-status").onchange = (e) => {
      studentStatus = e.target.value;
      render();
    };
    document.querySelectorAll(".student-status-action").forEach(
      (button) =>
        (button.onclick = async () => {
          const student = state.students.find(
              (item) => item.id === button.dataset.id,
            ),
            nextStatus = button.dataset.status;
          if (!student || !confirm(`Mark ${student.name} as ${nextStatus}?`))
            return;
          try {
            if (schoolDataLive)
              await schoolApi(`/api/school/students/${student.id}`, {
                method: "PATCH",
                body: JSON.stringify({ status: nextStatus }),
              });
            else {
              student.status = nextStatus;
              save();
            }
            await (schoolDataLive ? loadSchoolStudents() : Promise.resolve());
            render();
            toast(`Student marked as ${nextStatus}.`);
          } catch (err) {
            toast(err.message);
          }
        }),
    );
    if (schoolDataLive && role !== "Administrator") {
      $("#student-form").closest("section").hidden = true;
      $("#student-import-panel").hidden = true;
      $("#promotion-panel").hidden = true;
      document
        .querySelectorAll(".edit-student,.student-status-action")
        .forEach((button) => (button.hidden = true));
    }
  }
  if (view === "attendance") {
    $("#print-attendance").onclick = printAttendanceReport;
    $("#attendance-csv").onclick = downloadAttendanceCsv;
    const attendanceTable = $("#content table");
    attendanceTable
      .querySelector("thead tr")
      .insertAdjacentHTML(
        "beforeend",
        "<th>Guardian contact</th><th>Follow-up</th>",
      );
    document.querySelectorAll(".attendance-select").forEach((select) => {
      const student = state.students.find(
          (item) => item.id === select.dataset.student,
        ),
        saved = !attendanceDraft && state.attendance[selectedDate]?.saved,
        needsFollowUp = ["absent", "late"].includes(select.value),
        validPhone = whatsappPhone(student?.guardianPhone);
      select
        .closest("tr")
        .insertAdjacentHTML(
          "beforeend",
          `<td>${esc(student?.guardianName || "Not recorded")}<span class="sub">${esc(student?.guardianPhone || "No phone number")}</span></td><td class="attendance-followup">${needsFollowUp && saved && validPhone ? `<button class="text-button attendance-whatsapp" data-id="${esc(student.id)}" data-status="${esc(select.value)}">WhatsApp guardian</button>` : needsFollowUp && !saved ? '<span class="status-text">Save attendance first</span>' : needsFollowUp ? '<span class="status-text">Add phone number</span>' : "—"}</td>`,
        );
    });
    document
      .querySelectorAll(".attendance-whatsapp")
      .forEach(
        (button) =>
          (button.onclick = () =>
            openAttendanceWhatsApp(button.dataset.id, button.dataset.status)),
      );
    const switchContext = async (name, value) => {
      if (attendanceDraft && !confirm("Discard unsaved attendance changes?")) {
        render();
        return;
      }
      if (name === "date" && !value) {
        render();
        return;
      }
      attendanceDraft = null;
      if (name === "date") selectedDate = value;
      else selectedClass = value;
      if (schoolDataLive)
        try {
          await loadSchoolAttendance(selectedDate, selectedClass);
        } catch (err) {
          toast(err.message);
        }
      render();
    };
    $("#att-class").onchange = (e) => switchContext("class", e.target.value);
    $("#att-date").onchange = (e) => switchContext("date", e.target.value);
    document.querySelectorAll("[data-student].attendance-select").forEach(
      (s) =>
        (s.onchange = () => {
          attendanceDraft = {
            ...(attendanceDraft || state.attendance[selectedDate]?.marks || {}),
          };
          if (s.value === "unmarked") delete attendanceDraft[s.dataset.student];
          else attendanceDraft[s.dataset.student] = s.value;
          $("#attendance-status").textContent = "Unsaved changes";
          s.closest("tr").querySelector(".attendance-followup").innerHTML = [
            "absent",
            "late",
          ].includes(s.value)
            ? '<span class="status-text">Save attendance first</span>'
            : "—";
        }),
    );
    $("#present-all").onclick = () => {
      attendanceDraft = {
        ...(attendanceDraft || state.attendance[selectedDate]?.marks || {}),
      };
      state.students
        .filter((s) => s.class === selectedClass)
        .forEach((s) => (attendanceDraft[s.id] = "present"));
      render();
    };
    $("#save-attendance").onclick = async () => {
      if (schoolDataLive) {
        const button = $("#save-attendance");
        button.disabled = true;
        try {
          const marks =
              attendanceDraft || state.attendance[selectedDate]?.marks || {},
            classStudentIds = new Set(
              state.students
                .filter((student) => student.class === selectedClass)
                .map((student) => student.id),
            ),
            classMarks = Object.fromEntries(
              Object.entries(marks).filter(([studentId]) =>
                classStudentIds.has(studentId),
              ),
            );
          await schoolApi("/api/school/attendance", {
            method: "POST",
            body: JSON.stringify({
              date: selectedDate,
              className: selectedClass,
              marks: classMarks,
            }),
          });
          attendanceDraft = null;
          await loadSchoolAttendance(selectedDate, selectedClass);
          render();
          toast("Attendance saved.");
        } catch (err) {
          button.disabled = false;
          toast(err.message);
        }
        return;
      }
      state.attendance[selectedDate] = {
        marks: {
          ...(attendanceDraft || state.attendance[selectedDate]?.marks || {}),
        },
        saved: new Date().toISOString(),
      };
      const persisted = save();
      attendanceDraft = null;
      render();
      if (persisted) toast("Attendance saved in this browser.");
    };
  }
  if (view === "fees") {
    wireFeeRates();
    wireFeeSettlement();
    $("#outstanding-print").onclick = () => printPaymentReport("outstanding");
    $("#paid-print").onclick = () => printPaymentReport("paid");
    $("#payment-print").onclick = () => printPaymentReport();
    $("#payment-excel").onclick = downloadPaymentReportExcel;
    document
      .querySelectorAll(".print-receipt")
      .forEach(
        (button) => (button.onclick = () => printReceipt(button.dataset.id)),
      );
    document
      .querySelectorAll(".print-statement")
      .forEach(
        (button) =>
          (button.onclick = () => printStudentStatement(button.dataset.id)),
      );
    document
      .querySelectorAll(".whatsapp-reminder")
      .forEach(
        (button) =>
          (button.onclick = () => openWhatsAppReminder(button.dataset.id)),
      );
    $("#payment-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const f = new FormData(e.target),
          studentId = f.get("student"),
          amount = cents(f.get("amount"));
        if (
          amount > Math.max(0, balance(state, studentId)) &&
          !confirm(
            "This payment creates or increases a credit. Record this overpayment?",
          )
        )
          return;
        if (schoolDataLive) {
          const button = e.target.querySelector(".button"),
            currentOperation = operation;
          button.disabled = true;
          const result = await schoolApi("/api/school/payments", {
            method: "POST",
            body: JSON.stringify({
              studentId,
              amountBututs: amount,
              operationKey: currentOperation,
            }),
          });
          operation = crypto.randomUUID();
          await loadSchoolFinance();
          render();
          $("#receipt").innerHTML =
            `<div class="note">Saved · Receipt <strong>${esc(result.payment.receipt_number)}</strong><br>${money(Number(result.payment.amount_bututs))} · ${esc(state.students.find((s) => s.id === studentId).name)}<br><button type="button" class="text-button" id="print-new-receipt">Print receipt</button></div>`;
          $("#print-new-receipt").onclick = () =>
            printReceipt(result.payment.id);
          return;
        }
        const receipt = recordPayment(state, {
          studentId,
          amount,
          operation,
          date: localDate(),
        });
        const persisted = save();
        operation = crypto.randomUUID();
        render();
        $("#receipt").innerHTML =
          `<div class="note">${persisted ? "Saved locally" : "In memory only"} · Receipt <strong>${esc(receipt.reference)}</strong><br>${money(receipt.amount)} · ${esc(state.students.find((s) => s.id === studentId).name)}<br><button type="button" class="text-button" id="print-new-receipt">Print receipt</button></div>`;
        $("#print-new-receipt").onclick = () => printReceipt(receipt.id);
      } catch (err) {
        $("#form-error").textContent = err.message;
        e.target.querySelector(".button").disabled = false;
      }
    };
    $("#charge-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const f = new FormData(e.target),
          label = f.get("label").trim(),
          amount = cents(f.get("amount"));
        if (!label) throw Error("Enter a charge description.");
        if (schoolDataLive) {
          const button = e.target.querySelector(".button");
          button.disabled = true;
          await schoolApi("/api/school/charges", {
            method: "POST",
            body: JSON.stringify({
              studentId: f.get("student"),
              description: label,
              amountBututs: amount,
              dueDate: f.get("dueDate"),
            }),
          });
          await loadSchoolFinance();
          render();
          toast("Charge saved.");
          return;
        }
        state.charges.push({
          id: crypto.randomUUID(),
          studentId: f.get("student"),
          label,
          amount,
          dueDate: f.get("dueDate"),
        });
        const persisted = save();
        render();
        if (persisted) toast("Demo charge saved.");
      } catch (err) {
        $("#charge-error").textContent = err.message;
        e.target.querySelector(".button").disabled = false;
      }
    };
    $("#class-charge-form").onsubmit = async (e) => {
      e.preventDefault();
      const form = new FormData(e.target),
        className = form.get("className"),
        label = form.get("label").trim(),
        classStudents = activeStudents().filter(
          (student) => student.class === className,
        );
      try {
        const amount = cents(form.get("amount"));
        if (!label || !classStudents.length)
          throw Error("Choose a class with active students and a fee type.");
        if (
          !confirm(
            `Charge ${money(amount)} to ${classStudents.length} active students in ${className}?`,
          )
        )
          return;
        const button = e.target.querySelector(".button");
        button.disabled = true;
        if (schoolDataLive) {
          const result = await schoolApi("/api/school/class-charges", {
            method: "POST",
            body: JSON.stringify({
              className,
              description: label,
              amountBututs: amount,
              dueDate: form.get("dueDate"),
            }),
          });
          await loadSchoolFinance();
          render();
          toast(`${result.charged} students charged successfully.`);
          return;
        }
        for (const student of classStudents)
          state.charges.push({
            id: crypto.randomUUID(),
            studentId: student.id,
            label,
            amount,
            dueDate: form.get("dueDate"),
          });
        save();
        render();
        toast(`${classStudents.length} demo students charged.`);
      } catch (err) {
        $("#class-charge-error").textContent = err.message;
        e.target.querySelector(".button").disabled = false;
      }
    };
    if ($("#payment-adjustment-form")) {
      $("#payment-adjustment-form").onsubmit = async (e) => {
        e.preventDefault();
        const form = new FormData(e.target),
          adjustmentType = form.get("adjustmentType"),
          reason = String(form.get("reason") || "").trim(),
          paymentId = form.get("paymentId"),
          button = e.target.querySelector("button");
        try {
          const amountBututs =
            adjustmentType === "refund" ? cents(form.get("amount")) : null;
          if (reason.length < 3) throw Error("Enter a clear correction reason.");
          const payment = state.payments.find((item) => item.id === paymentId);
          if (
            !confirm(
              adjustmentType === "void"
                ? `Void the remaining ${money(payment?.amount || 0)} on receipt ${payment?.reference || ""}?`
                : `Record a ${money(amountBututs)} refund against receipt ${payment?.reference || ""}?`,
            )
          )
            return;
          button.disabled = true;
          await schoolApi(`/api/school/payments/${paymentId}/adjustments`, {
            method: "POST",
            body: JSON.stringify({ adjustmentType, amountBututs, reason }),
          });
          await loadSchoolFinance();
          render();
          toast(adjustmentType === "void" ? "Payment voided with an audit record." : "Refund recorded with an audit record.");
        } catch (err) {
          $("#payment-adjustment-error").textContent = err.message;
          button.disabled = false;
        }
      };
    }
    if ($("#fee-adjustment-form")) {
      $("#fee-adjustment-form").onsubmit = async (e) => {
        e.preventDefault();
        const form = new FormData(e.target),
          adjustmentType = form.get("adjustmentType"),
          reason = String(form.get("reason") || "").trim(),
          chargeId = form.get("chargeId"),
          button = e.target.querySelector("button");
        try {
          const amountBututs = cents(form.get("amount"));
          if (reason.length < 3) throw Error("Enter a clear adjustment reason.");
          if (!confirm(`Apply this ${adjustmentType} of ${money(amountBututs)}?`)) return;
          button.disabled = true;
          await schoolApi(`/api/school/charges/${chargeId}/adjustments`, {
            method: "POST",
            body: JSON.stringify({ adjustmentType, amountBututs, reason }),
          });
          await loadSchoolFinance();
          render();
          toast(`${adjustmentType === "waiver" ? "Waiver" : "Discount"} recorded with an audit entry.`);
        } catch (err) {
          $("#fee-adjustment-error").textContent = err.message;
          button.disabled = false;
        }
      };
    }
  }
  if (view === "results") {
    $("#print-report-cards").onclick = printClassReportCards;
    if ($("#print-results")) $("#print-results").onclick = printResultsReport;
    if ($("#results-csv")) $("#results-csv").onclick = downloadResultsCsv;
    $("#res-term").onchange = async (e) => {
      selectedResultTerm = e.target.value;
      if (schoolDataLive)
        try {
          await loadSchoolResults(
            selectedClass,
            selectedSubject,
            selectedResultTerm,
          );
        } catch (err) {
          toast(err.message);
        }
      render();
    };
    $("#res-class").onchange = async (e) => {
      selectedClass = e.target.value;
      if (!schoolSubjects(selectedClass).includes(selectedSubject))
        selectedSubject = schoolSubjects(selectedClass)[0];
      if (schoolDataLive)
        try {
          await loadSchoolResults(
            selectedClass,
            selectedSubject,
            selectedResultTerm,
          );
        } catch (err) {
          toast(err.message);
        }
      render();
    };
    $("#res-subject").onchange = async (e) => {
      selectedSubject = e.target.value;
      if (schoolDataLive)
        try {
          await loadSchoolResults(
            selectedClass,
            selectedSubject,
            selectedResultTerm,
          );
        } catch (err) {
          toast(err.message);
        }
      render();
    };
    document.querySelectorAll(".mark-input").forEach(
      (input) =>
        (input.onchange = () => {
          const value = input.value;
          if (value === "") {
            delete state.marks[input.dataset.student];
            save();
            return;
          }
          const n = Number(value);
          if (
            !input.checkValidity() ||
            !Number.isFinite(n) ||
            n < 0 ||
            n > 100
          ) {
            input.reportValidity();
            $("#form-error").textContent = "Marks must be between 0 and 100.";
            return;
          }
          state.marks[input.dataset.student] = n;
          save();
          $("#form-error").textContent = "";
        }),
    );
    document.querySelectorAll(".remark-input").forEach(
      (input) =>
        (input.onchange = () => {
          state.remarks[input.dataset.student] = input.value.trim();
          save();
        }),
    );
    $("#publish").onclick = async () => {
      try {
        const inputs = [...document.querySelectorAll(".mark-input")];
        if (inputs.some((i) => !i.value || !i.checkValidity()))
          throw Error(
            "Enter a valid mark for every student before publishing.",
          );
        inputs.forEach(
          (i) => (state.marks[i.dataset.student] = Number(i.value)),
        );
        document
          .querySelectorAll(".remark-input")
          .forEach(
            (input) =>
              (state.remarks[input.dataset.student] = input.value.trim()),
          );
        if (
          !confirm(
            `Approve and publish a new ${schoolDataLive ? "" : "fictional "}result snapshot for this class?`,
          )
        )
          return;
        if (schoolDataLive) {
          const button = $("#publish");
          button.disabled = true;
          await schoolApi("/api/school/results", {
            method: "POST",
            body: JSON.stringify({
              className: selectedClass,
              subjectName: selectedSubject,
              term: state.settings.term,
              marks: inputs.map((input) => ({
                studentId: input.dataset.student,
                score: Number(input.value),
                remark:
                  document.querySelector(
                    `.remark-input[data-student="${input.dataset.student}"]`,
                  )?.value || "",
              })),
            }),
          });
          await loadSchoolResults(selectedClass, selectedSubject);
          await loadResultTerms();
          render();
          toast("Results published.");
          return;
        }
        const snap = publishResults(state, selectedClass, selectedSubject);
        await loadResultTerms();
        const persisted = save();
        render();
        if (persisted)
          toast(`Demo results version ${snap.version} published locally.`);
      } catch (err) {
        $("#form-error").textContent = err.message;
        $("#publish").disabled = false;
      }
    };
  }
  if (view === "communications") {
    $("#communication-class").onchange = (e) => {
      communicationClass = e.target.value;
      communicationMessage = $("#communication-message").value;
      render();
    };
    $("#communication-template").onchange = (e) => {
      communicationTemplate = e.target.value;
      communicationMessage = suggestedParentMessage(communicationTemplate);
      render();
    };
    $("#communication-message").oninput = (e) => {
      communicationMessage = e.target.value;
    };
    document.querySelectorAll(".guardian-whatsapp").forEach(
      (button) =>
        (button.onclick = () => {
          communicationMessage = $("#communication-message").value;
          openGuardianWhatsApp(button.dataset.id);
        }),
    );
    if ($("#guardian-follow-up-form"))
      $("#guardian-follow-up-form").onsubmit = async (e) => {
        e.preventDefault();
        const form = new FormData(e.target), button = e.target.querySelector("button"), error = $("#follow-up-error");
        button.disabled = true;
        try {
          await schoolApi("/api/school/guardian-follow-ups",{
            method: "POST",
            body: JSON.stringify({
              studentId: form.get("studentId"), contactMethod: form.get("contactMethod"),
              category: form.get("category"), contactedOn: form.get("contactedOn"),
              followUpOn: form.get("followUpOn"), outcome: form.get("outcome"),
            }),
          });
          await loadGuardianFollowUps();
          render();
          toast("Guardian contact record saved.");
        } catch (err) {
          error.textContent = err.message;
          button.disabled = false;
        }
      };
    document.querySelectorAll(".complete-follow-up").forEach((button) =>
      button.onclick = async () => {
        if (!confirm("Mark this guardian follow-up as completed?")) return;
        try {
          await schoolApi(`/api/school/guardian-follow-ups/${button.dataset.id}`,{ method: "PATCH", body: "{}" });
          await loadGuardianFollowUps();
          render();
          toast("Follow-up marked as completed.");
        } catch (err) { toast(err.message); }
      });
  }
  if (view === "timetable") {
    $("#print-timetable").onclick = printTimetable;
    $("#timetable-view-class").onchange = async (e) => {
      timetableClass = e.target.value;
      if (schoolDataLive)
        try {
          await loadTimetable(timetableClass);
        } catch (err) {
          toast(err.message);
        }
      render();
    };
    $("#timetable-form").onsubmit = async (e) => {
      e.preventDefault();
      const form = new FormData(e.target),
        data = {
          className: form.get("className"),
          subjectName: form.get("subjectName"),
          weekday: Number(form.get("weekday")),
          teacherName: form.get("teacherName").trim(),
          startTime: form.get("startTime"),
          endTime: form.get("endTime"),
        };
      if (
        !data.teacherName ||
        !data.startTime ||
        data.endTime <= data.startTime
      ) {
        $("#timetable-error").textContent =
          "Enter a teacher and a valid start and end time.";
        return;
      }
      const button = e.target.querySelector("button");
      button.disabled = true;
      try {
        if (schoolDataLive) {
          await schoolApi("/api/school/timetable", {
            method: "POST",
            body: JSON.stringify(data),
          });
          timetableClass = data.className;
          await loadTimetable(timetableClass);
        } else {
          const overlap = timetableEntries.some(
            (entry) =>
              entry.class_name === data.className &&
              Number(entry.weekday) === data.weekday &&
              entry.start_time < data.endTime &&
              entry.end_time > data.startTime,
          );
          if (overlap)
            throw Error("This class already has a lesson during that time.");
          timetableEntries.push({
            id: crypto.randomUUID(),
            class_name: data.className,
            subject_name: data.subjectName,
            weekday: data.weekday,
            teacher_name: data.teacherName,
            start_time: data.startTime,
            end_time: data.endTime,
          });
          timetableClass = data.className;
        }
        render();
        toast("Lesson added to the timetable.");
      } catch (err) {
        $("#timetable-error").textContent = err.message;
        button.disabled = false;
      }
    };
    document.querySelectorAll(".remove-timetable").forEach(
      (button) =>
        (button.onclick = async () => {
          if (!confirm("Remove this lesson from the timetable?")) return;
          try {
            if (schoolDataLive) {
              await schoolApi(`/api/school/timetable/${button.dataset.id}`, {
                method: "DELETE",
              });
              await loadTimetable(timetableClass);
            } else
              timetableEntries = timetableEntries.filter(
                (entry) => entry.id !== button.dataset.id,
              );
            render();
            toast("Lesson removed.");
          } catch (err) {
            toast(err.message);
          }
        }),
    );
    if (schoolDataLive && role !== "Administrator")
      $("#timetable-form-panel").hidden = true;
  }
  if (view === "reports") {
    if ($("#school-backup")) $("#school-backup").onclick = downloadSchoolBackup;
    document
      .querySelectorAll(".export")
      .forEach((b) => (b.onclick = () => download(b.dataset.report)));
    $("#payment-excel").onclick = downloadPaymentReportExcel;
    $("#payment-print").onclick = printPaymentReport;
  }
  if (view === "settings") {
    if ($("#academic-period-form")) {
      $("#academic-period-form").onsubmit = async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target)),
          button = e.target.querySelector("button[type='submit'], button:not([type])");
        $("#academic-period-error").textContent = "";
        if (
          !confirm(
            `Close ${state.settings.academicYear} · ${state.settings.term} and start ${data.academicYear} · ${data.term}?`,
          )
        )
          return;
        button.disabled = true;
        try {
          await schoolApi("/api/school/academic-periods", {
            method: "POST",
            body: JSON.stringify(data),
          });
          state.settings.academicYear = data.academicYear;
          state.settings.term = data.term;
          selectedResultTerm = data.term;
          activeSchool = {
            ...activeSchool,
            academicYear: data.academicYear,
            term: data.term,
          };
          await loadAcademicPeriods();
          await loadResultTerms();
          state.attendance = {};
          attendanceDraft = null;
          render();
          toast("The new academic period is active. Previous records were preserved.");
        } catch (err) {
          $("#academic-period-error").textContent = err.message;
          button.disabled = false;
        }
      };
    }
    if ($("#cancellation-form")) {
      $("#cancellation-form").onsubmit = async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target)),
          button = e.target.querySelector("button[type='submit']");
        if (
          !confirm(
            data.deletionChoice === "delete_immediately"
              ? "Request immediate permanent deletion of this school workspace?"
              : "Cancel access and begin the three-month recovery period?",
          )
        )
          return;
        button.disabled = true;
        $("#cancellation-error").textContent = "";
        try {
          const result = await schoolApi("/api/school/cancellation", {
            method: "POST",
            body: JSON.stringify(data),
          });
          await auth.signOut();
          const message = result.school.deletion_requested_at
            ? "Cancellation received. Immediate deletion is awaiting secure confirmation."
            : `Cancellation received. Data recovery is available until ${new Date(result.school.retention_until).toLocaleDateString("en-GB")}.`;
          showLogin(message);
        } catch (err) {
          $("#cancellation-error").textContent = err.message;
          button.disabled = false;
        }
      };
    }
    if ($("#programme-form")) {
      $("#programme-form").onsubmit = async (e) => {
        e.preventDefault();
        const form = new FormData(e.target),
          name = String(form.get("name") || "").trim(),
          durationMonths = Number(form.get("durationMonths")),
          qualification = String(form.get("qualification") || "").trim(),
          button = e.target.querySelector(".button");
        $("#programme-error").textContent = "";
        button.disabled = true;
        try {
          await schoolApi("/api/school/programmes", {
            method: "POST",
            body: JSON.stringify({ name, durationMonths, qualification }),
          });
          await loadProgrammes();
          render();
          toast("Programme added.");
        } catch (err) {
          $("#programme-error").textContent = err.message;
          button.disabled = false;
        }
      };
      document.querySelectorAll(".remove-programme").forEach(
        (button) =>
          (button.onclick = async () => {
            if (!confirm(`Remove ${button.dataset.name}?`)) return;
            try {
              await schoolApi(`/api/school/programmes/${button.dataset.id}`, {
                method: "DELETE",
              });
              await loadProgrammes();
              render();
              toast("Programme removed.");
            } catch (err) {
              toast(err.message);
            }
          }),
      );
    }
    const bindGradeBandRemoval = () => document.querySelectorAll(".remove-grade-band").forEach((button) =>
      button.onclick = () => {
        if (document.querySelectorAll(".grade-band-row").length <= 2) {
          toast("Keep at least two grade bands.");
          return;
        }
        button.closest("tr").remove();
      });
    bindGradeBandRemoval();
    $("#add-grade-band").onclick = () => {
      if (document.querySelectorAll(".grade-band-row").length >= 12) {
        toast("A grading scale can contain up to 12 bands.");
        return;
      }
      const rows = [...document.querySelectorAll(".grade-band-row")],
        finalRow = rows.at(-1),
        previousMinimum = Number(rows.at(-2)?.querySelector(".grade-min")?.value || 1),
        suggestedMinimum = Math.max(0.01, Number((previousMinimum / 2).toFixed(2)));
      finalRow.insertAdjacentHTML("beforebegin",gradingBandRow({ label: "", min: suggestedMinimum, passing: true }));
      bindGradeBandRemoval();
    };
    $("#settings-form").onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target),
        name = f.get("school").trim(),
        term = String(f.get("currentTerm") || f.get("term") || "").trim(),
        bands = [...document.querySelectorAll(".grade-band-row")].map((row) => ({
          label: row.querySelector(".grade-label").value.trim(),
          min: Number(row.querySelector(".grade-min").value),
          passing: row.querySelector(".grade-outcome").value === "pass",
        })),
        gradeScale = { bands },
        passingMinimums = bands.filter((band) => band.passing).map((band) => band.min),
        pass = passingMinimums.length ? Math.min(...passingMinimums) : NaN,
        labels = new Set(bands.map((band) => band.label.toLowerCase())),
        minimums = new Set(bands.map((band) => band.min)),
        address = String(f.get("address") || "").trim(),
        contactEmail = String(f.get("contactEmail") || "").trim(),
        contactPhone = String(f.get("contactPhone") || "").trim(),
        principalName = String(f.get("principalName") || "").trim(),
        removeLogo = f.get("removeLogo") === "on",
        logoFile = f.get("logo");
      let logoDataUrl = removeLogo ? "" : state.settings.logoDataUrl;
      try {
        if (logoFile?.size) logoDataUrl = await imageFileDataUrl(logoFile);
      } catch (error) {
        $("#form-error").textContent = error.message;
        return;
      }
      if (
        !name ||
        !term ||
        bands.length < 2 || bands.length > 12 || labels.size !== bands.length || minimums.size !== bands.length ||
        bands.some((band) => !band.label || !Number.isFinite(band.min) || band.min < 0 || band.min > 100) ||
        bands.some((band,index) => index && band.min >= bands[index - 1].min) || bands.at(-1)?.min !== 0 ||
        !bands.some((band) => band.passing) || !bands.some((band) => !band.passing)
      ) {
        $("#form-error").textContent =
          "Use 2–12 unique grade bands in descending order, include pass and fail outcomes, and start the final band at 0.";
        return;
      }
      if (schoolDataLive) {
        const button = e.target.querySelector(".button");
        button.disabled = true;
        try {
          await schoolApi("/api/school/settings", {
            method: "PATCH",
            body: JSON.stringify({ name, term, passMark: pass, gradeScale, address, contactEmail, contactPhone, principalName, logoDataUrl }),
          });
          activeSchool = {
            ...activeSchool,
            name,
            term,
            passMark: pass,
            gradeScale,
            address,
            contactEmail,
            contactPhone,
            principalName,
            logoDataUrl,
          };
          state.settings = { ...state.settings, name, term, pass, gradeScale, address, contactEmail, contactPhone, principalName, logoDataUrl };
          selectedResultTerm = term;
          await loadResultTerms();
          render();
          toast("School settings saved.");
        } catch (err) {
          $("#form-error").textContent = err.message;
          button.disabled = false;
        }
        return;
      }
      state.settings = { ...state.settings, name, term, pass, gradeScale, address, contactEmail, contactPhone, principalName, logoDataUrl };
      selectedResultTerm = term;
      await loadResultTerms();
      const persisted = save();
      render();
      if (persisted) toast("Demo settings saved.");
    };
    $("#class-form").onsubmit = async (e) => {
      e.preventDefault();
      const name = new FormData(e.target).get("className").trim();
      if (!name) {
        $("#class-error").textContent = "Enter a class name.";
        return;
      }
      if (
        schoolClasses().some(
          (item) => item.toLowerCase() === name.toLowerCase(),
        )
      ) {
        $("#class-error").textContent = "That class already exists.";
        return;
      }
      if (schoolDataLive) {
        const button = e.target.querySelector(".button");
        button.disabled = true;
        try {
          await schoolApi("/api/school/classes", {
            method: "POST",
            body: JSON.stringify({ name }),
          });
          await loadSchoolStudents();
          render();
          toast("Class saved.");
        } catch (err) {
          $("#class-error").textContent = err.message;
          button.disabled = false;
        }
        return;
      }
      state.settings.classes.push(name);
      save();
      render();
      toast("Class added.");
    };
    document.querySelectorAll(".remove-class").forEach(
      (button) =>
        (button.onclick = async () => {
          const name = button.dataset.name;
          if (state.students.some((s) => s.class === name)) {
            toast("Move students to another class before removing it.");
            return;
          }
          if (schoolDataLive) {
            try {
              await schoolApi(
                `/api/school/classes/${schoolClassIds.get(name)}`,
                { method: "DELETE" },
              );
              await loadSchoolStudents();
              render();
              toast("Class removed.");
            } catch (err) {
              toast(err.message);
            }
            return;
          }
          state.settings.classes = state.settings.classes.filter(
            (item) => item !== name,
          );
          if (selectedClass === name) selectedClass = schoolClasses()[0];
          if (studentClass === name) studentClass = "";
          save();
          render();
          toast("Class removed.");
        }),
    );
    $("#fee-type-form").onsubmit = async (e) => {
      e.preventDefault();
      const name = new FormData(e.target).get("feeType").trim();
      if (!name) {
        $("#fee-type-error").textContent = "Enter a fee type.";
        return;
      }
      if (
        state.settings.feeTypes.some(
          (item) => item.toLowerCase() === name.toLowerCase(),
        )
      ) {
        $("#fee-type-error").textContent = "That fee type already exists.";
        return;
      }
      if (schoolDataLive) {
        const button = e.target.querySelector(".button");
        button.disabled = true;
        try {
          await schoolApi("/api/school/fee-types", {
            method: "POST",
            body: JSON.stringify({ name }),
          });
          await loadSchoolFinance();
          render();
          toast("Fee type saved.");
        } catch (err) {
          $("#fee-type-error").textContent = err.message;
          button.disabled = false;
        }
        return;
      }
      state.settings.feeTypes.push(name);
      save();
      render();
      toast("Fee type added.");
    };
    document.querySelectorAll(".remove-fee-type").forEach(
      (button) =>
        (button.onclick = async () => {
          const name = button.dataset.name;
          if (state.charges.some((c) => c.label === name)) {
            toast("This fee type is already used by a charge.");
            return;
          }
          if (schoolDataLive) {
            try {
              await schoolApi(
                `/api/school/fee-types/${schoolFeeTypeIds.get(name)}`,
                { method: "DELETE" },
              );
              await loadSchoolFinance();
              render();
              toast("Fee type removed.");
            } catch (err) {
              toast(err.message);
            }
            return;
          }
          state.settings.feeTypes = state.settings.feeTypes.filter(
            (item) => item !== name,
          );
          save();
          render();
          toast("Fee type removed.");
        }),
    );
    $("#subject-form").onsubmit = async (e) => {
      e.preventDefault();
      const name = new FormData(e.target).get("subjectName").trim();
      if (!name) return;
      if (
        state.settings.subjects.some(
          (subject) => subject.toLowerCase() === name.toLowerCase(),
        )
      ) {
        $("#subject-error").textContent = "That subject already exists.";
        return;
      }
      const button = e.target.querySelector(".button");
      button.disabled = true;
      try {
        if (schoolDataLive) {
          await schoolApi("/api/school/subjects", {
            method: "POST",
            body: JSON.stringify({ name }),
          });
          await loadSchoolStudents();
        } else {
          state.settings.subjects.push(name);
          save();
        }
        render();
        toast("Subject added.");
      } catch (err) {
        $("#subject-error").textContent = err.message;
        button.disabled = false;
      }
    };
    document.querySelectorAll(".remove-subject").forEach(
      (button) =>
        (button.onclick = async () => {
          const name = button.dataset.name;
          if (!confirm(`Remove ${name} from the school subjects?`)) return;
          try {
            if (schoolDataLive) {
              await schoolApi(
                `/api/school/subjects/${schoolSubjectIds.get(name)}`,
                { method: "DELETE" },
              );
              await loadSchoolStudents();
            } else {
              state.settings.subjects = state.settings.subjects.filter(
                (subject) => subject !== name,
              );
              save();
            }
            render();
            toast("Subject removed.");
          } catch (err) {
            toast(err.message);
          }
        }),
    );
  }
  if (view === "staff") {
    const saveTeacherAssignments = async (staffId, assignments) => {
      await schoolApi(`/api/school/staff/${staffId}/assignments`, {
        method: "PUT",
        body: JSON.stringify({ assignments }),
      });
      await loadSchoolStaff();
      render();
    };
    $("#staff-form").onsubmit = async (e) => {
      e.preventDefault();
      const button = e.target.querySelector(".button");
      button.disabled = true;
      try {
        await schoolApi("/api/school/staff", {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
        });
        e.target.reset();
        await loadSchoolStaff();
        render();
        toast("Staff invitation email sent.");
      } catch (err) {
        $("#staff-error").textContent = err.message;
        button.disabled = false;
      }
    };
    document.querySelectorAll(".staff-role-select").forEach(
      (select) =>
        (select.onchange = async () => {
          try {
            await schoolApi(`/api/school/staff/${select.dataset.id}`, {
              method: "PATCH",
              body: JSON.stringify({ role: select.value }),
            });
            await loadSchoolStaff();
            render();
            toast("Staff role updated.");
          } catch (err) {
            toast(err.message);
            await loadSchoolStaff();
            render();
          }
        }),
    );
    document.querySelectorAll(".resend-staff").forEach(
      (button) =>
        (button.onclick = async () => {
          button.disabled = true;
          try {
            await schoolApi(`/api/school/staff/${button.dataset.id}/resend`, {
              method: "POST",
            });
            await loadSchoolStaff();
            render();
            toast("Staff invitation sent again.");
          } catch (err) {
            toast(err.message);
            button.disabled = false;
          }
        }),
    );
    document.querySelectorAll(".revoke-staff").forEach(
      (button) =>
        (button.onclick = async () => {
          if (!confirm(`Remove portal access for ${button.dataset.name}?`))
            return;
          try {
            await schoolApi(`/api/school/staff/${button.dataset.id}`, {
              method: "DELETE",
            });
            await loadSchoolStaff();
            render();
            toast("Staff access removed.");
          } catch (err) {
            toast(err.message);
          }
        }),
    );
    document.querySelectorAll(".teacher-assignment-form").forEach((form) =>
      (form.onsubmit = async (event) => {
        event.preventDefault();
        const member = schoolStaff.find((item) => item.id === form.dataset.id),
          data = new FormData(form),
          next = [...(member?.assignments || []), {
            classId: data.get("classId"), subjectId: data.get("subjectId"),
          }];
        try {
          await saveTeacherAssignments(form.dataset.id, next);
          toast("Teacher assignment saved.");
        } catch (err) { toast(err.message); }
      }),
    );
    document.querySelectorAll(".remove-teacher-assignment").forEach((button) =>
      (button.onclick = async () => {
        const member = schoolStaff.find((item) => item.id === button.dataset.staff),
          next = (member?.assignments || []).filter((_, index) => index !== Number(button.dataset.index));
        try {
          await saveTeacherAssignments(button.dataset.staff, next);
          toast("Teacher assignment removed.");
        } catch (err) { toast(err.message); }
      }),
    );
  }
  if (view === "activity") {
    $("#activity-filters").onsubmit = (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      activitySearch = form.get("search").trim(); activityAction = form.get("action");
      activityActor = form.get("actor"); activityFrom = form.get("from"); activityTo = form.get("to");
      render();
    };
    $("#clear-activity-filters").onclick = () => {
      activitySearch = activityAction = activityActor = activityFrom = activityTo = "";
      render();
    };
    $("#activity-csv").onclick = downloadActivityCsv;
    $("#refresh-activity").onclick = async () => {
      try {
        await loadSchoolActivity();
        render();
        toast("Activity log refreshed.");
      } catch (err) {
        toast(err.message);
      }
    };
  }
}
function download(type) {
  let rows;
  if (type === "students")
    rows = [
      ["Student number", "Name", "Class"],
      ...state.students.map((s) => [s.admission, s.name, s.class]),
    ];
  if (type === "fees")
    rows = [
      [
        "Type",
        "Reference",
        "Student number",
        "Student",
        "Description",
        "Date",
        "Amount GMD",
      ],
      ...state.charges.map((c) => {
        const s = state.students.find((s) => s.id === c.studentId);
        return [
          "Charge",
          c.id,
          s?.admission,
          s?.name,
          c.label,
          "",
          c.amount / 100,
        ];
      }),
      ...state.payments.map((p) => {
        const s = state.students.find((s) => s.id === p.studentId);
        return [
          "Payment",
          p.reference,
          s?.admission,
          s?.name,
          "Demo cash",
          p.date,
          -p.amount / 100,
        ];
      }),
    ];
  if (type === "results") {
    const latest = schoolClasses()
      .map((c) =>
        state.published
          .filter((p) => p.class === c && p.term === state.settings.term)
          .at(-1),
      )
      .filter(Boolean);
    if (!latest.length) {
      toast("Publish a class result snapshot before exporting.");
      return;
    }
    rows = [
      [
        "Student number",
        "Name",
        "Class",
        "Term",
        "Version",
        "Score",
        "Pass threshold",
        "Outcome",
      ],
      ...latest.flatMap((p) =>
        p.entries.map((e) => [
          e.admission,
          e.name,
          p.class,
          p.term,
          p.version,
          e.score,
          p.pass,
          e.score >= p.pass ? "Pass" : "Below threshold",
        ]),
      ),
    ];
  }
  const blob = new Blob(["\ufeff" + csv(rows)], {
      type: "text/csv;charset=utf-8",
    }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "demo-" + type + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Fictional-data CSV downloaded.");
}
function paymentReportRows() {
  return state.students
    .map((student) => {
      const charges = state.charges
          .filter((item) => item.studentId === student.id)
          .reduce((total, item) => total + item.amount, 0),
        payments = state.payments
          .filter((item) => item.studentId === student.id)
          .reduce((total, item) => total + item.amount, 0);
      return { ...student, charges, payments, due: charges - payments };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
function reportGroups() {
  const rows = paymentReportRows();
  return {
    outstanding: rows.filter((row) => row.due > 0),
    paid: rows.filter((row) => row.due <= 0),
  };
}
function xml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function excelSheet(name, rows) {
  const excelRow = (values) =>
      `<Row>${values.map((value, index) => `<Cell ss:StyleID="${index > 2 ? "Money" : "Text"}"><Data ss:Type="${index > 2 ? "Number" : "String"}">${xml(value)}</Data></Cell>`).join("")}</Row>`,
    totalCharges = rows.reduce((sum, row) => sum + row.charges, 0),
    totalPayments = rows.reduce((sum, row) => sum + row.payments, 0),
    totalDue = rows.reduce((sum, row) => sum + row.due, 0);
  return `<Worksheet ss:Name="${xml(name)}"><Table><Column ss:Width="95"/><Column ss:Width="180"/><Column ss:Width="90"/><Column ss:Width="85"/><Column ss:Width="85"/><Column ss:Width="85"/><Row ss:StyleID="Title"><Cell ss:MergeAcross="5"><Data ss:Type="String">${xml(state.settings.name)} - ${xml(name)} Students</Data></Cell></Row><Row><Cell ss:MergeAcross="5"><Data ss:Type="String">${xml(state.settings.term)} | Generated ${xml(new Date().toLocaleDateString("en-GB"))}</Data></Cell></Row>${excelRow(["Student number", "Student name", "Class", "Charges (GMD)", "Paid (GMD)", "Balance (GMD)"])}${rows.map((row) => excelRow([row.admission, row.name, row.class, row.charges / 100, row.payments / 100, row.due / 100])).join("")}${excelRow(["", "TOTAL", `${rows.length} students`, totalCharges / 100, totalPayments / 100, totalDue / 100])}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>3</SplitHorizontal><TopRowBottomPane>3</TopRowBottomPane></WorksheetOptions></Worksheet>`;
}
function downloadPaymentReportExcel() {
  const groups = reportGroups(),
    workbook = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Text"><Alignment ss:Vertical="Center"/></Style><Style ss:ID="Title"><Font ss:Bold="1" ss:Size="14"/><Interior ss:Color="#EAF4EF" ss:Pattern="Solid"/></Style><Style ss:ID="Money"><NumberFormat ss:Format="#,##0.00"/></Style></Styles>${excelSheet("Outstanding", groups.outstanding)}${excelSheet("Fully Paid", groups.paid)}</Workbook>`,
    blob = new Blob([workbook], { type: "application/vnd.ms-excel" }),
    url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${state.settings.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-payment-status.xls`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Payment status Excel report downloaded.");
}
function printPaymentReport(group = "all") {
  const popup = window.open("", "_blank");
  if (!popup) {
    toast("Allow pop-ups to open the printable report.");
    return;
  }
  const groups = reportGroups(),
    section = (title, rows) =>
      `<section><h2>${esc(title)} <small>${rows.length} students</small></h2><table><thead><tr><th>Student number</th><th>Name</th><th>Class</th><th>Charges</th><th>Paid</th><th>Balance</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(row.admission)}</td><td>${esc(row.name)}</td><td>${esc(row.class)}</td><td>${money(row.charges)}</td><td>${money(row.payments)}</td><td>${money(row.due)}</td></tr>`).join("") || '<tr><td colspan="6">No students in this category.</td></tr>'}</tbody><tfoot><tr><th colspan="3">Total</th><th>${money(rows.reduce((sum, row) => sum + row.charges, 0))}</th><th>${money(rows.reduce((sum, row) => sum + row.payments, 0))}</th><th>${money(rows.reduce((sum, row) => sum + row.due, 0))}</th></tr></tfoot></table></section>`;
  const content =
    group === "outstanding"
      ? section("Students with outstanding payments", groups.outstanding)
      : group === "paid"
        ? section("Students fully paid", groups.paid)
        : section("Students with outstanding payments", groups.outstanding) +
          section("Students fully paid", groups.paid);
  popup.document.write(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payment Status Report</title><style>@page{size:A4 landscape;margin:14mm}body{font:12px Arial;color:#203330;margin:0;padding:12px}header{border-bottom:3px solid #146a56;padding-bottom:12px;margin-bottom:22px}h1{margin:0 0 6px;font-size:24px}p,small{color:#60736d}section{break-inside:avoid;margin:0 0 28px}h2{font-size:16px;margin-bottom:10px}h2 small{float:right;font-weight:normal}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #dce6e1;text-align:left}thead th{background:#eaf4ef}td:nth-child(n+4),th:nth-child(n+4){text-align:right}tfoot th{background:#f5f7f6}@media(max-width:700px){body{overflow-x:auto}table{min-width:720px}}@media print{button{display:none}body{padding:0}}</style></head><body><header>${schoolPrintIdentity(`Payment Status Report · ${esc(state.settings.term)} · Generated ${esc(new Date().toLocaleDateString("en-GB"))}`)}<button onclick="window.print()">Print or save as PDF</button></header>${content}</body></html>`,
  );
  popup.document.close();
}
$("#reset").onclick = () => {
  if (
    !confirm(
      "Reset all demo records in this browser? This removes your prototype edits.",
    )
  )
    return;
  state = seed();
  attendanceDraft = null;
  operation = crypto.randomUUID();
  const persisted = save();
  render();
  if (persisted) toast("Fictional demo records restored.");
};
window.addEventListener("hashchange", () => {
  attendanceDraft = null;
  if (!$(".layout").hidden) render();
});
window.addEventListener("beforeunload", (e) => {
  if (attendanceDraft) {
    e.preventDefault();
    e.returnValue = "";
  }
});

function sessionData(result) {
  return result?.data ?? result;
}
function sessionFromResult(result) {
  const data = sessionData(result);
  if (data?.user && data?.session?.token) return data;
  if (data?.user && data?.token)
    return { user: data.user, session: { token: data.token } };
  return null;
}
async function resolvedSession(authResult) {
  const direct = sessionFromResult(authResult);
  if (direct) return direct;
  return sessionFromResult(await auth.getSession());
}
function tokenNeedsRefresh(token) {
  try {
    const encoded = token
        .split(".")[1]
        .replaceAll("-", "+")
        .replaceAll("_", "/"),
      payload = JSON.parse(
        atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")),
      );
    return !payload.exp || payload.exp * 1000 <= Date.now() + 60_000;
  } catch {
    return true;
  }
}
async function authenticatedToken(forceRefresh = false) {
  if (!forceRefresh && accessToken && !tokenNeedsRefresh(accessToken))
    return accessToken;
  const response = await fetch(
      `/api/auth/token${forceRefresh ? `?refresh=${Date.now()}` : ""}`,
      {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      },
    ),
    data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Error(
      data.message ||
        data.error ||
        `Secure token request failed (${response.status}).`,
    );
  const token = data.token;
  if (!token || token.split(".").length !== 3)
    throw Error(
      "The secure login token could not be created. Please sign in again.",
    );
  if (tokenNeedsRefresh(token))
    throw Error("Your session has expired. Please sign in again.");
  return token;
}
function showAuthPanel(id) {
  [
    "login-panel",
    "reset-request-panel",
    "reset-password-panel",
    "invitation-panel",
  ].forEach((panel) => {
    const element = $("#" + panel);
    element.hidden = panel !== id;
    element.style.display = panel === id ? "block" : "none";
  });
}
async function showPortal(session) {
  const authScreen = $("#auth-screen"),
    layout = $(".layout"),
    email = session?.user?.email || "";
  accessToken = await authenticatedToken(true);
  const params=new URLSearchParams(location.search);
  const workspace=params.get("workspace")||(params.has("school")?"school":"");
  const getAccount=(selected,school="")=>fetch("/api/me",{headers:{
    Authorization:"Bearer "+accessToken,"X-Workspace":selected,"X-School-Id":school
  }});
  let response=await getAccount(workspace,params.get("school")||"");
  // Do not fall back from a denied marketer login into the school portal.
  // A stale school selection may fall back to another authorized school.
  if(response.status===403&&workspace==="school") response=await getAccount("");
  const account=await response.json();
  if(!response.ok) throw Error(account.error||"Account access unavailable.");
  isPlatformOwner=account.user.role==="platform_owner";
  isMarketer=account.user.role==="marketer";
  availableWorkspaces=isMarketer?[]:(account.workspaces||[]).filter(w=>w.kind==="school");
  marketerData=null;ownerMarketerData=null;marketerInviteLink="";marketerInviteMessage="";
  activeSchool=account.school;
  if(isMarketer){
    schoolDataLive=false;state=seed();feeBalances=new Map();scholarships=[];schoolFeeRates=[];
    history.replaceState({}, "",location.pathname+"?workspace=marketer#marketer");
  }else if(activeSchool){
    const hash=location.hash==="#marketer"?"#dashboard":location.hash;
    history.replaceState({},"",location.pathname+"?workspace=school&school="+encodeURIComponent(activeSchool.id)+hash);
  }
  // School navigation contains only schools; marketers use the private sign-in link.
  const switcher=$("#workspace-switcher");
  switcher.hidden=isMarketer||availableWorkspaces.length<2;
  switcher.innerHTML=availableWorkspaces.map(w=>
    `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("");
  switcher.value=activeSchool?.id||"";
  switcher.onchange=()=>{
    const selected=availableWorkspaces.find(w=>switcher.value===w.id);
    if(!selected)return;
    const destination=new URL(location.pathname,location.origin);
    destination.searchParams.set("workspace","school");
    destination.searchParams.set("school",selected.id);
    destination.hash="dashboard";
    switcher.value=activeSchool?.id||"";
    location.assign(destination.href);
  };
  role =
    account.user.role === "teacher"
      ? "Teacher"
      : account.user.role === "finance"
        ? "Finance"
        : "Administrator";
  setText("#role", isMarketer?"Marketer":isPlatformOwner ? "Platform Owner" : role);
  if (activeSchool) {
    state.settings.name = activeSchool.name;
    state.settings.academicYear = activeSchool.academicYear;
    state.settings.term = activeSchool.term;
    selectedResultTerm = activeSchool.term;
    state.settings.pass = activeSchool.passMark;
    state.settings.address = activeSchool.address || "";
    state.settings.contactEmail = activeSchool.contactEmail || "";
    state.settings.contactPhone = activeSchool.contactPhone || "";
    state.settings.principalName = activeSchool.principalName || "";
    state.settings.logoDataUrl = activeSchool.logoDataUrl || "";
    state.settings.gradeScale = activeSchool.gradeScale || {
      A: 80,
      B: 70,
      C: 60,
    };
    await loadSchoolWorkspace();
  }
  const trialActive = activeSchool?.trialStatus === "active";
  $(".demo-banner").hidden = isMarketer || (Boolean(activeSchool) && !trialActive);
  setText("#workspace-status", trialActive ? "FREE TRIAL" : "DEMO");
  setText(
    "#workspace-message",
    trialActive
      ? `Your three-month free trial is active until ${new Date(activeSchool.trialEndsAt).toLocaleDateString("en-GB")}.`
      : "Secure login is active. This workspace contains demonstration records.",
  );
  const resetButton = $("#reset");
  if (resetButton) resetButton.hidden = isMarketer || Boolean(activeSchool);
  authScreen.hidden = true;
  authScreen.style.display = "none";
  layout.hidden = false;
  layout.style.display = "";
  setText("#signed-in-user", email || "Signed in");
  render();
  if (isPlatformOwner) {
    loadSchools();
    loadPlatformBilling();
  }
  if (storageWarning)
    toast("Stored demo data could not be read; fictional examples loaded.");
}
function isMarketerEntry(){
  const params=new URLSearchParams(location.search);
  return params.get("workspace")==="marketer"||params.has("marketerInvite");
}
function privateLoginPath(){
  return location.pathname+(isMarketerEntry()?"?workspace=marketer":"");
}
function showLogin(message = "") {
  const authScreen = $("#auth-screen"),
    layout = $(".layout");
  layout.hidden = true;
  layout.style.display = "none";
  authScreen.hidden = false;
  authScreen.style.display = "grid";
  showAuthPanel("login-panel");
  setText("#login-title",isMarketerEntry()?"Sign in to the marketer portal":"Sign in to your school");
  setText("#login-description",isMarketerEntry()?"Invitation-only access. Use the email address approved for your marketer account.":"Use the account created for your school portal.");
  setText("#login-error", message);
}
async function initializeAuth() {
  showLogin();
  const params = new URLSearchParams(location.search),
    resetToken = params.get("token"),
    inviteToken = params.get("marketerInvite") || params.get("invite"),
    marketerInvitation=Boolean(params.get("marketerInvite"));
  if (resetToken) {
    showLogin();
    showAuthPanel("reset-password-panel");
    return;
  }
  if (inviteToken) {
    showLogin();
    showAuthPanel("invitation-panel");
    const returnLogin=$("#marketer-return-login");
    returnLogin.hidden=!marketerInvitation;
    returnLogin.innerHTML=marketerInvitation?'<a href="/?workspace=marketer">Already activated? Sign in to the marketer portal</a>':"";
    try {
      const response = await fetch(
          `${marketerInvitation?"/api/marketer/invitations/":"/api/invitations/"}${encodeURIComponent(inviteToken)}`,
        ),
        data = await response.json();
      if (!response.ok) throw Error(data.error || "Invitation unavailable.");
      if(marketerInvitation){
        $("#invitation-title").textContent="Join as a marketer";
        $("#invitation-panel .eyebrow").textContent="MARKETER INVITATION";
        $("#invitation-details").textContent="Use your existing school account, or create an account if you are new. Sign in with the invited email.";
        $("#invitation-name").value=data.invitation.full_name;
        $("#invitation-email").value=data.invitation.email;
        const session=sessionFromResult(await auth.getSession());
        if(session?.user?.email?.toLowerCase()===data.invitation.email) await acceptInvitation(inviteToken,session,true);
        return;
      }
      $("#invitation-title").textContent = `Join ${data.invitation.name}`;
      $("#invitation-details").textContent = data.invitation.role
        ? `Create your ${data.invitation.role === "administrator" ? "Branch administrator" : data.invitation.role === "finance" ? "Finance" : "Teacher"} account to join this school workspace.`
        : "Create your administrator account to activate this school workspace.";
      $("#invitation-name").value = data.invitation.administrator_name;
      $("#invitation-email").value = data.invitation.administrator_email;
      const session = sessionFromResult(await auth.getSession());
      if (session?.user) await acceptInvitation(inviteToken, session);
    } catch (err) {
      $("#invitation-error").textContent = err.message;
    }
    return;
  }
  try {
    const session = sessionFromResult(await auth.getSession());
    if (session?.user) {
      await showPortal(session);
      return;
    }
  } catch(err) {
    showLogin(err.message||"Account access unavailable.");return;
  }
  showLogin();
}
$("#login-form").onsubmit = async (e) => {
  e.preventDefault();
  const button = e.target.querySelector('button[type="submit"], button:not([type])'),
    error = $("#login-error"),
    form = new FormData(e.target);
  error.textContent = "";
  button.disabled = true;
  button.textContent = "Signing in…";
  try {
    const result = await auth.signIn.email({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    if (result?.error) throw Error(result.error.message || "Sign-in failed.");
    const session = await resolvedSession(result);
    if (!session?.user) throw Error("The session could not be created.");
    const p=new URLSearchParams(location.search),inviteToken=p.get("marketerInvite")||p.get("invite");
    if (inviteToken) await acceptInvitation(inviteToken,session,Boolean(p.get("marketerInvite")));
    else await showPortal(session);
  } catch (err) {
    showLogin(
      err?.message || "Unable to sign in. Check your email and password.",
    );
  } finally {
    button.disabled = false;
    button.textContent = "Sign in";
  }
};
async function acceptInvitation(token, session, marketerInvitation=false) {
  const jwt = await authenticatedToken();
  const response = await fetch(
      `${marketerInvitation?"/api/marketer/invitations/":"/api/invitations/"}${encodeURIComponent(token)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}` },
      },
    ),
    data = await response.json();
  if (!response.ok)
    throw Error(data.error || "Unable to activate this school.");
  if(marketerInvitation){
    history.replaceState({},"",location.pathname+"?workspace=marketer#marketer");
    await showPortal(session);toast("Marketer account activated.");return;
  }
  history.replaceState({}, "", location.pathname + "?workspace=school&school=" + encodeURIComponent(data.schoolId));
  await showPortal(session);
  toast(
    data.trialGranted
      ? "School portal activated. Your three-month free trial has started."
      : "School portal activated successfully.",
  );
}
$("#invitation-form").onsubmit = async (e) => {
  e.preventDefault();
  const form = new FormData(e.target),
    password = String(form.get("password")),
    confirmation = String(form.get("confirmation")),
    button = e.target.querySelector(".button"),
    error = $("#invitation-error"),
    params = new URLSearchParams(location.search),
    token = params.get("marketerInvite")||params.get("invite");
  error.textContent = "";
  if (password !== confirmation) {
    error.textContent = "The passwords do not match.";
    return;
  }
  button.disabled = true;
  button.textContent = "Creating account…";
  try {
    const result = await auth.signUp.email({
      name: String(form.get("name")).trim(),
      email: String(form.get("email")).trim(),
      password,
    });
    if (result?.error)
      throw Error(result.error.message || "Account creation failed.");
    const session = await resolvedSession(result);
    if (!session?.user)
      throw Error("Account created. Please sign in to finish activation.");
    await acceptInvitation(token,session,Boolean(params.get("marketerInvite")));
  } catch (err) {
    error.textContent = err?.message || "Unable to activate the school.";
  } finally {
    button.disabled = false;
    button.textContent = "Create account and activate";
  }
};
$("#invitation-existing").onclick = () => {
  const email = $("#invitation-email").value;
  showLogin(new URLSearchParams(location.search).has("marketerInvite")?"Sign in to accept your marketer invitation.":"Sign in to accept your school invitation.");
  $("#login-email").value = email;
};
$("#sign-out").onclick = async () => {
  try {
    await auth.signOut();
  } finally {
    const loginPath=privateLoginPath();
    isMarketer=false;isPlatformOwner=false;availableWorkspaces=[];activeSchool=null;schoolDataLive=false;marketerData=null;ownerMarketerData=null;marketerInviteLink="";marketerInviteMessage="";accessToken="";
    $("#workspace-switcher").hidden=true;
    history.replaceState({},"",loginPath);
    // Reset in-memory records before a different account signs in.
    location.reload();
  }
};
$("#forgot-password").onclick = () => {
  const email = $("#login-email").value.trim();
  $("#reset-email").value = email;
  $("#reset-request-message").textContent = "";
  showAuthPanel("reset-request-panel");
};
document
  .querySelectorAll(".back-to-login")
  .forEach((button) => (button.onclick = () => showAuthPanel("login-panel")));
$("#reset-request-form").onsubmit = async (e) => {
  e.preventDefault();
  const button = e.target.querySelector(".button"),
    email = new FormData(e.target).get("email").trim(),
    message = $("#reset-request-message");
  button.disabled = true;
  button.textContent = "Sending…";
  message.textContent = "";
  try {
    const resetUrl=new URL(location.pathname,location.origin);
    resetUrl.searchParams.set("password-reset","1");
    if(isMarketerEntry()) resetUrl.searchParams.set("workspace","marketer");
    const result = await auth.requestPasswordReset({
      email,
      redirectTo: resetUrl.href,
      callbackURL: resetUrl.href,
    });
    if (result?.error)
      throw Error(result.error.message || "Unable to send the password email.");
    message.textContent =
      "If the account exists, a password link has been sent. Check the inbox and spam folder.";
  } catch (err) {
    message.textContent = err?.message || "Unable to send the password email.";
  } finally {
    button.disabled = false;
    button.textContent = "Email password link";
  }
};
$("#reset-password-form").onsubmit = async (e) => {
  e.preventDefault();
  const form = new FormData(e.target),
    password = String(form.get("password")),
    confirmation = String(form.get("confirmation")),
    error = $("#reset-password-error"),
    button = e.target.querySelector(".button"),
    token = new URLSearchParams(location.search).get("token");
  error.textContent = "";
  if (password !== confirmation) {
    error.textContent = "The passwords do not match.";
    return;
  }
  button.disabled = true;
  button.textContent = "Saving…";
  try {
    const result = await auth.resetPassword({ newPassword: password, token });
    if (result?.error)
      throw Error(result.error.message || "Unable to save the password.");
    history.replaceState({}, "", privateLoginPath());
    showLogin("Password saved. You can now sign in.");
  } catch (err) {
    error.textContent =
      err?.message || "This password link is invalid or expired.";
  } finally {
    button.disabled = false;
    button.textContent = "Save password";
  }
};
initializeAuth();

