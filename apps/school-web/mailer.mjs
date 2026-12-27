import nodemailer from "nodemailer";

function config() {
  const host = process.env.SMTP_HOST?.trim(),
    user = process.env.SMTP_USER?.trim(),
    pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) throw new Error("SMTP is not configured");
  const port = Number(process.env.SMTP_PORT || 465);
  return { host, port, secure: port === 465, auth: { user, pass } };
}

export async function sendSchoolInvitation({
  to,
  name,
  school,
  link,
  expiresAt,
}) {
  const transporter = nodemailer.createTransport(config());
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  const date = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Banjul",
  }).format(expiresAt);
  await transporter.sendMail({
    from,
    to,
    subject: `Activate your ${school} school portal`,
    text: `Hello ${name},\n\nElegant Empire AI has created a School Management Portal for ${school}. Activate your administrator account using this secure link:\n\n${link}\n\nThe link expires on ${date} (Gambia time). If you were not expecting this invitation, ignore this email.`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>Elegant Empire AI has created a School Management Portal for <strong>${escapeHtml(school)}</strong>.</p><p><a href="${escapeHtml(link)}">Activate your administrator account</a></p><p>This secure link expires on ${escapeHtml(date)} (Gambia time). If you were not expecting this invitation, ignore this email.</p>`,
  });
}

export async function sendStaffInvitation({
  to,
  name,
  school,
  role,
  link,
  expiresAt,
}) {
  const transporter = nodemailer.createTransport(config());
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  const date = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Banjul",
  }).format(expiresAt);
  const roleName = role === "administrator" ? "Branch administrator" : role === "finance" ? "Finance" : "Teacher";
  await transporter.sendMail({
    from,
    to,
    subject: `Join ${school} as ${roleName}`,
    text: `Hello ${name},\n\nYou have been invited to the ${school} School Management Portal as ${roleName}. Create your account using this secure link:\n\n${link}\n\nThe link expires on ${date} (Gambia time).`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>You have been invited to the <strong>${escapeHtml(school)}</strong> School Management Portal as <strong>${roleName}</strong>.</p><p><a href="${escapeHtml(link)}">Create your staff account</a></p><p>This secure link expires on ${escapeHtml(date)} (Gambia time).</p>`,
  });
}

export function marketerInvitationMessage({name,link,expiresAt}) {
  const date = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long", timeStyle: "short", timeZone: "Africa/Banjul",
  }).format(new Date(expiresAt));
  const signInUrl=new URL("/",link);
  signInUrl.searchParams.set("workspace","marketer");
  const signIn=signInUrl.href;
  return {
    subject: "Activate your Elegant Empire AI marketer account",
    text: `Hello ${name},\n\nYou have been invited to join Elegant Empire AI's School Management Portal as a marketer. Use the secure link below to create your account or sign in with the invited email address. If you already have a school account with this email, use your existing login.\n\n${link}\n\nAfter activation, bookmark this private marketer sign-in page: ${signIn}\n\nYour private dashboard lets you record school referrals and track your commissions. The invitation is valid until ${date} (Gambia time) and can only be used once. If you were not expecting this invitation, please ignore this email.\n\nElegant Empire AI Studio`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>You have been invited to join Elegant Empire AI's School Management Portal as a marketer.</p><p><a href="${escapeHtml(link)}">Activate your marketer account</a></p><p>Create an account or sign in with the email address that received this invitation. If you already have a school account with this email, use your existing login. Your private dashboard lets you record school referrals and track your commissions.</p><p>After activation, bookmark the <a href="${escapeHtml(signIn)}">private marketer sign-in page</a>.</p><p>This secure, single-use link expires on ${escapeHtml(date)} (Gambia time). If you were not expecting this invitation, please ignore this email.</p><p>Elegant Empire AI Studio</p>`,
  };
}

// Accept only a single mailbox; never interpret marketer input as an address list.
export function validMarketerEmail(value) {
  const email=String(value||"");
  return email.length<=254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)
    && email.split("@")[0].length<=64;
}
export async function sendMarketerInvitation(details, transport=null) {
  if(!validMarketerEmail(details.to)) throw Object.assign(new Error("Invalid marketer email"),{code:"EENVELOPE"});
  const from=process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  let sender=transport;
  if(!sender) {
    let smtp;
    try { smtp=config(); }
    catch { throw Object.assign(new Error("SMTP is not configured"),{code:"SMTP_NOT_CONFIGURED"}); }
    sender=nodemailer.createTransport({...smtp,requireTLS:!smtp.secure,connectionTimeout:15000,greetingTimeout:10000,socketTimeout:30000});
  }
  // Use an address object to make the single-recipient contract unambiguous.
  const result=await sender.sendMail({from,to:{address:details.to},...marketerInvitationMessage(details)});
  if(!result.accepted?.some(address=>String(address).toLowerCase()===details.to.toLowerCase()) || result.rejected?.length)
    throw Object.assign(new Error("Marketer invitation recipient was not accepted"),{code:"EENVELOPE"});
  return result;
}

export async function sendOnboardingRequest(request) {
  const transporter = nodemailer.createTransport(config());
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  const to = process.env.ONBOARDING_EMAIL?.trim() || from;
  const lines = [
    `Onboarding route: ${request.onboardingMode === "self_service" ? "Self-service" : "Assisted"}`,
    `Organisation: ${request.organisationName}`,
    `Type: ${request.organisationType}`,
    `Region: ${request.region || "Not provided"}`,
    `Contact: ${request.contactName}`,
    `Email: ${request.email}`,
    `Phone / WhatsApp: ${request.phone || "Not provided"}`,
    `Estimated learners: ${request.studentCount || "Not provided"}`,
    `Preferred contact: ${request.preferredContact}`,
    `One-month trial: ${request.trialRequested ? "Requested" : "Not requested"}`,
    `Import support: ${request.importHelp}`,
    `Current data format: ${request.dataFormat}`,
    `Academic years to import: ${request.academicYears || "Not provided"}`,
    `Import scope: ${request.importScope.join(", ") || "Not provided"}`,
    "Retention policy: Acknowledged",
    "",
    "Additional information:",
    request.message || "None provided",
  ];
  await transporter.sendMail({
    from,
    to,
    replyTo: request.email,
    subject: `School portal onboarding request · ${request.organisationName}`,
    text: lines.join("\n"),
    html: `<h2>School portal onboarding request</h2><dl>${[
      [
        "Onboarding route",
        request.onboardingMode === "self_service" ? "Self-service" : "Assisted",
      ],
      ["Organisation", request.organisationName],
      ["Type", request.organisationType],
      ["Region", request.region || "Not provided"],
      ["Contact", request.contactName],
      ["Email", request.email],
      ["Phone / WhatsApp", request.phone || "Not provided"],
      ["Estimated learners", request.studentCount || "Not provided"],
      ["Preferred contact", request.preferredContact],
      [
        "One-month trial",
        request.trialRequested ? "Requested" : "Not requested",
      ],
      ["Import support", request.importHelp],
      ["Current data format", request.dataFormat],
      ["Academic years to import", request.academicYears || "Not provided"],
      ["Import scope", request.importScope.join(", ") || "Not provided"],
      ["Retention policy", "Acknowledged"],
    ]
      .map(
        ([label, value]) =>
          `<dt><strong>${escapeHtml(label)}</strong></dt><dd>${escapeHtml(value)}</dd>`,
      )
      .join(
        "",
      )}</dl><h3>Additional information</h3><p>${escapeHtml(request.message || "None provided")}</p>`,
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function schoolAccessMessage({ name, school, action, reason, link }) {
  const status = action === 'suspend' ? 'suspended' : 'reactivated';
  const nextStep = action === 'suspend'
    ? 'Please reply to this email to discuss the suspension with Elegant Empire AI.'
    : `You can sign in with your existing account at ${link}`;
  return {
    subject: `${school} — school portal access ${status}`,
    text: `Hello ${name || 'School administrator'},\n\nYour School Management Portal access for ${school} has been ${status} by the platform owner.\n\nReason: ${reason}\n\n${nextStep}\n\nElegant Empire AI`,
    html: `<p>Hello ${escapeHtml(name || 'School administrator')},</p><p>Your School Management Portal access for <strong>${escapeHtml(school)}</strong> has been <strong>${status}</strong> by the platform owner.</p><p><strong>Reason</strong><br>${escapeHtml(reason)}</p><p>${escapeHtml(nextStep)}</p><p>Elegant Empire AI</p>`,
  };
}
export async function sendSchoolAccessNotification(details) {
  if (!details.to) throw new Error('School administrator email is missing');
  const transporter = nodemailer.createTransport(config());
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  const result = await transporter.sendMail({ from, to: details.to, ...schoolAccessMessage(details) });
  if (!result.accepted?.length || result.rejected?.length) throw new Error('School administrator email was rejected');
}
