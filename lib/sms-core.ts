/* SMS Notifications core — pure, dummy-testable logic (2027-01-01).
 *
 * Irfan's intent: NO SMS for every daily bill (too costly). SMS is
 * only for selected notifications staff choose: work/document
 * ready, bulk announcements, and (optional, default OFF) credit
 * reminders. Everything ships OFF: no real SMS can be sent until
 * admin saves a Fast2SMS key + DLT details and switches the
 * master toggle ON in Settings.
 *
 * India rules baked in: business SMS needs DLT registration
 * (~Rs 5,900/year incl GST), a sender ID (header) and approved
 * templates; the sent text must match the approved template.
 * Fast2SMS ~Rs 0.25/SMS on small recharges + 18% GST.
 *
 * No env reads, no DB, no keys here — callers pass values in. */

export type SmsTemplateType = "work_ready" | "announcement" | "credit_reminder" | "travel_update" | "custom";

export interface SmsTemplate {
  type: SmsTemplateType;
  /** Editable message text with {#var#} / {name} style variables. */
  text: string;
  /** DLT-approved template id for this type (admin enters). */
  dltTemplateId: string;
}

export interface SmsSettings {
  /** Master switch. Default OFF — nothing sends while OFF. */
  enabled: boolean;
  /** DLT sender ID / header, e.g. "AKSHYA". */
  senderId: string;
  /** DLT Principal Entity id. */
  dltEntityId: string;
  /** Per-event toggles. Bill SMS is deliberately NOT an event:
   *  Irfan said no SMS for every daily bill. */
  events: {
    workReady: boolean;
    bulkAnnouncement: boolean;
    creditReminder: boolean;
    /** Travel Desk quote/booked/ticket-sent updates (also gated by
     *  the Travel Desk settings SMS toggle). */
    travelUpdate: boolean;
  };
  /** Rupees per SMS part, for cost preview (Fast2SMS small slab). */
  ratePerSms: number;
  /** Admin monthly cap in SMS parts; sends beyond it are blocked. */
  monthlyCap: number;
  /** Warn admin when Fast2SMS wallet balance falls below this (₹). */
  lowBalanceThreshold: number;
  templates: Record<SmsTemplateType, SmsTemplate>;
}

export const SMS_DEFAULT_RATE = 0.25;
export const SMS_DEFAULT_MONTHLY_CAP = 1000;
export const SMS_DEFAULT_LOW_BALANCE = 100;
/** Hard bulk ceiling per send, whatever the cap says. */
export const SMS_MAX_BULK_RECIPIENTS = 500;

export const SMS_TEMPLATE_LABEL: Record<SmsTemplateType, string> = {
  work_ready: "Work Ready (ജോലി ready ആയി)",
  announcement: "Announcement (അറിയിപ്പ്)",
  credit_reminder: "Credit Reminder (ബാക്കി ഓർമ്മപ്പെടുത്തൽ)",
  travel_update: "Travel Update (ടിക്കറ്റ് അറിയിപ്പ്)",
  custom: "Custom (സ്വന്തം message)",
};

/* Short English/Manglish defaults: one SMS part each (<=160 GSM
 * chars) even after variables, so cost stays 1 part per customer.
 * Malayalam script would be Unicode (70 chars/part) and cost
 * 2-3x — the UI warns about that when admin edits templates. */
export const SMS_DEFAULT_TEMPLATES: Record<SmsTemplateType, SmsTemplate> = {
  work_ready: {
    type: "work_ready",
    text: "Dear {name}, your {service} is ready at AKSHAYA POOKIPARAMB. Please collect it. Ph: 9447906582",
    dltTemplateId: "",
  },
  announcement: {
    type: "announcement",
    text: "AKSHAYA POOKIPARAMB: {message} Ph: 9447906582",
    dltTemplateId: "",
  },
  credit_reminder: {
    type: "credit_reminder",
    text: "Dear {name}, Rs {amount} is pending at AKSHAYA POOKIPARAMB. Please pay at your convenience. Ph: 9447906582",
    dltTemplateId: "",
  },
  travel_update: {
    type: "travel_update",
    text: "Dear {name}, AKSHAYA POOKIPARAMB ticket update ({service}): {message} Ph: 9447906582",
    dltTemplateId: "",
  },
  custom: {
    type: "custom",
    text: "{message} - AKSHAYA POOKIPARAMB, Ph: 9447906582",
    dltTemplateId: "",
  },
};

export function defaultSmsSettings(): SmsSettings {
  return {
    enabled: false,
    senderId: "",
    dltEntityId: "",
    events: { workReady: true, bulkAnnouncement: true, creditReminder: false, travelUpdate: true },
    ratePerSms: SMS_DEFAULT_RATE,
    monthlyCap: SMS_DEFAULT_MONTHLY_CAP,
    lowBalanceThreshold: SMS_DEFAULT_LOW_BALANCE,
    templates: structuredClone(SMS_DEFAULT_TEMPLATES),
  };
}

/** Merge stored (possibly partial/old) settings onto defaults so
 *  missing fields never crash and new fields get safe defaults.
 *  Master switch only ever ON when explicitly stored true. */
export function normalizeSmsSettings(raw: unknown): SmsSettings {
  const base = defaultSmsSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;
  const events = (r.events && typeof r.events === "object" ? r.events : {}) as Record<string, unknown>;
  const templatesRaw =
    r.templates && typeof r.templates === "object" && !Array.isArray(r.templates)
      ? (r.templates as Record<string, unknown>)
      : {};
  const templates = { ...base.templates };
  (Object.keys(templates) as SmsTemplateType[]).forEach((type) => {
    const t = templatesRaw[type];
    if (t && typeof t === "object" && !Array.isArray(t)) {
      const row = t as Record<string, unknown>;
      templates[type] = {
        type,
        text:
          typeof row.text === "string" && row.text.trim()
            ? row.text.slice(0, 1000)
            : base.templates[type].text,
        dltTemplateId:
          typeof row.dltTemplateId === "string" ? row.dltTemplateId.trim().slice(0, 80) : "",
      };
    }
  });
  const rate = Number(r.ratePerSms);
  const cap = Number(r.monthlyCap);
  const lowBalance = Number(r.lowBalanceThreshold);
  return {
    enabled: r.enabled === true,
    senderId: typeof r.senderId === "string" ? r.senderId.trim().toUpperCase().slice(0, 20) : "",
    dltEntityId: typeof r.dltEntityId === "string" ? r.dltEntityId.trim().slice(0, 40) : "",
    events: {
      workReady: events.workReady !== false,
      bulkAnnouncement: events.bulkAnnouncement !== false,
      creditReminder: events.creditReminder === true,
      travelUpdate: events.travelUpdate !== false,
    },
    ratePerSms: Number.isFinite(rate) && rate > 0 && rate <= 10 ? rate : SMS_DEFAULT_RATE,
    monthlyCap:
      Number.isFinite(cap) && cap >= 0 && cap <= 100000
        ? Math.floor(cap)
        : SMS_DEFAULT_MONTHLY_CAP,
    lowBalanceThreshold:
      Number.isFinite(lowBalance) && lowBalance >= 0 && lowBalance <= 100000
        ? Math.round(lowBalance)
        : SMS_DEFAULT_LOW_BALANCE,
    templates,
  };
}

/** Fill {name} {service} {amount} {message} variables. Unknown
 *  variables are left visible so staff notice them in preview. */
export function fillSmsTemplate(
  text: string,
  vars: Record<string, string | number | undefined>,
): string {
  return String(text || "").replace(/\{(\w+)\}/g, (whole, key: string) => {
    const value = vars[key];
    return value === undefined || value === null || value === "" ? whole : String(value);
  });
}

/** GSM-7 basic charset check: anything outside it (Malayalam etc.)
 *  makes the SMS Unicode — 70 chars/part instead of 160. */
const GSM7_RE =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[\]~|€]*$/;

export function isUnicodeSms(text: string): boolean {
  return !GSM7_RE.test(String(text || ""));
}

export interface SmsParts {
  chars: number;
  unicode: boolean;
  parts: number;
  /** Chars that fit in the current part count. */
  capacity: number;
}

/** SMS part count: GSM 160 single / 153 concatenated;
 *  Unicode 70 single / 67 concatenated. Empty text = 0 parts. */
export function smsParts(text: string): SmsParts {
  const value = String(text || "");
  const chars = [...value].length;
  const unicode = isUnicodeSms(value);
  if (chars === 0) return { chars: 0, unicode, parts: 0, capacity: unicode ? 70 : 160 };
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const parts = chars <= single ? 1 : Math.ceil(chars / multi);
  return { chars, unicode, parts, capacity: parts === 1 ? single : parts * multi };
}

/** Normalize an Indian mobile to 10 digits, or null if invalid.
 *  Accepts +91 / 91 / 0 prefixes and spaces/dashes. Mobile series
 *  starts 6-9. */
export function normalizeIndianMobile(raw: unknown): string | null {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return digits;
}

export interface RecipientInput {
  name?: string;
  mobile?: string;
}

export interface CleanRecipients {
  valid: { name: string; mobile: string }[];
  skippedInvalid: number;
  skippedDuplicate: number;
}

/** Validate + dedupe recipients by mobile (first name wins). */
export function cleanRecipients(input: RecipientInput[]): CleanRecipients {
  const seen = new Set<string>();
  const valid: { name: string; mobile: string }[] = [];
  let skippedInvalid = 0;
  let skippedDuplicate = 0;
  for (const row of input || []) {
    const mobile = normalizeIndianMobile(row?.mobile);
    if (!mobile) {
      skippedInvalid += 1;
      continue;
    }
    if (seen.has(mobile)) {
      skippedDuplicate += 1;
      continue;
    }
    seen.add(mobile);
    valid.push({ name: String(row?.name || "").trim(), mobile });
  }
  return { valid, skippedInvalid, skippedDuplicate };
}

export interface SmsCostEstimate {
  recipients: number;
  partsPerMessage: number;
  totalParts: number;
  ratePerSms: number;
  /** Estimated rupees, rounded to paise. */
  estimatedCost: number;
}

export function estimateSmsCost(
  recipientCount: number,
  partsPerMessage: number,
  ratePerSms: number,
): SmsCostEstimate {
  const recipients = Math.max(0, Math.floor(recipientCount) || 0);
  const parts = Math.max(0, Math.floor(partsPerMessage) || 0);
  const rate = Number.isFinite(ratePerSms) && ratePerSms > 0 ? ratePerSms : SMS_DEFAULT_RATE;
  const totalParts = recipients * parts;
  return {
    recipients,
    partsPerMessage: parts,
    totalParts,
    ratePerSms: rate,
    estimatedCost: Math.round(totalParts * rate * 100) / 100,
  };
}

/** Monthly cap check. cap 0 = no SMS allowed this month. */
export function checkMonthlyCap(
  usedPartsThisMonth: number,
  newParts: number,
  monthlyCap: number,
): { ok: boolean; remaining: number } {
  const used = Math.max(0, Math.floor(usedPartsThisMonth) || 0);
  const cap = Math.max(0, Math.floor(monthlyCap) || 0);
  const remaining = Math.max(0, cap - used);
  return { ok: newParts <= remaining, remaining };
}

export type SmsBlockReason =
  | "master_off"
  | "event_off"
  | "no_key"
  | "no_sender"
  | "no_template_id"
  | "cap_reached"
  | "too_many"
  | "no_recipients"
  | "empty_message";

/** Plain Malayalam explanation for every block — never just a code
 *  (Irfan's standing rule for setup failures). */
export const SMS_BLOCK_MESSAGE: Record<SmsBlockReason, string> = {
  master_off:
    "SMS ഇപ്പോൾ OFF ആണ്. Settings → SMS Notifications-ൽ master switch ON ആക്കിയ ശേഷം മാത്രമേ SMS പോകൂ.",
  event_off:
    "ഈ തരം SMS Settings-ൽ OFF ആണ്. വേണമെങ്കിൽ admin Settings → SMS Notifications-ൽ അത് ON ആക്കണം.",
  no_key:
    "Fast2SMS API key save ചെയ്തിട്ടില്ല. Settings → Connections → Fast2SMS card-ൽ key save ചെയ്യൂ.",
  no_sender:
    "DLT Sender ID (ഉദാ: AKSHYA) Settings-ൽ കൊടുത്തിട്ടില്ല. DLT registration കഴിഞ്ഞ് കിട്ടുന്ന Sender ID അവിടെ ചേർക്കൂ.",
  no_template_id:
    "ഈ message-ന്റെ DLT Template ID Settings-ൽ കൊടുത്തിട്ടില്ല. DLT-യിൽ approve ആയ template-ന്റെ ID ചേർക്കൂ.",
  cap_reached:
    "ഈ മാസത്തെ SMS limit കഴിഞ്ഞു. Admin Settings-ൽ monthly cap കൂട്ടിയാൽ മാത്രമേ ഇനി SMS അയക്കാൻ പറ്റൂ.",
  too_many: `ഒരു തവണ ${SMS_MAX_BULK_RECIPIENTS} പേരിൽ കൂടുതൽ SMS അയക്കാൻ പറ്റില്ല. കുറച്ച് പേരെ വീതം അയക്കൂ.`,
  no_recipients: "ശരിയായ mobile number ഉള്ള ആരെയും തിരഞ്ഞെടുത്തിട്ടില്ല.",
  empty_message: "Message ഒഴിഞ്ഞിരിക്കുന്നു. എന്തെങ്കിലും എഴുതൂ.",
};

export function eventEnabled(settings: SmsSettings, type: SmsTemplateType): boolean {
  if (type === "work_ready") return settings.events.workReady;
  if (type === "announcement") return settings.events.bulkAnnouncement;
  if (type === "credit_reminder") return settings.events.creditReminder;
  if (type === "travel_update") return settings.events.travelUpdate;
  return true; // custom: master switch + confirm is the guard
}

/** All pre-send guardrails in one pure check (server re-runs this;
 *  UI uses it for preview). Order matters: most basic first. */
export function smsSendBlock(input: {
  settings: SmsSettings;
  type: SmsTemplateType;
  hasApiKey: boolean;
  recipientCount: number;
  partsPerMessage: number;
  usedPartsThisMonth: number;
  /** Mock/test sends skip key/sender/template-id requirements. */
  mock?: boolean;
}): SmsBlockReason | null {
  const { settings, type } = input;
  if (!settings.enabled) return "master_off";
  if (!eventEnabled(settings, type)) return "event_off";
  if (input.recipientCount <= 0) return "no_recipients";
  if (input.recipientCount > SMS_MAX_BULK_RECIPIENTS) return "too_many";
  if (input.partsPerMessage <= 0) return "empty_message";
  if (!input.mock) {
    if (!input.hasApiKey) return "no_key";
    if (!settings.senderId) return "no_sender";
    if (!settings.templates[type]?.dltTemplateId) return "no_template_id";
  }
  const totalParts = input.recipientCount * input.partsPerMessage;
  if (!checkMonthlyCap(input.usedPartsThisMonth, totalParts, settings.monthlyCap).ok)
    return "cap_reached";
  return null;
}

/** Loose Fast2SMS key format check — real proof is Test. */
export function validateFast2SmsKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim();
  if (key.length < 20 || key.length > 300) return null;
  if (!/^[A-Za-z0-9._-]+$/.test(key)) return null;
  return key;
}

/** Fast2SMS recharge helper: amount entered in their panel gets
 *  18% GST added on top; wallet credit = the amount entered.
 *  Balance never expires; small recharge (₹100-₹3,999) rate
 *  ₹0.25/SMS has unlimited validity. Min recharge ₹100. */
export interface RechargeEstimate {
  amount: number;
  gst: number;
  totalToPay: number;
  approxSms: number;
  belowMinimum: boolean;
}

export function rechargeEstimate(amount: number, ratePerSms: number): RechargeEstimate {
  const clean = Math.max(0, Math.round(Number(amount) || 0));
  const rate = Number.isFinite(ratePerSms) && ratePerSms > 0 ? ratePerSms : SMS_DEFAULT_RATE;
  const gst = Math.round(clean * 0.18 * 100) / 100;
  return {
    amount: clean,
    gst,
    totalToPay: Math.round((clean + gst) * 100) / 100,
    approxSms: Math.floor(clean / rate),
    belowMinimum: clean < 100,
  };
}

export function isLowBalance(balanceRupees: number, threshold: number): boolean {
  return Number.isFinite(balanceRupees) && balanceRupees < Math.max(0, threshold || 0);
}

/** Staff/admin settings split (Irfan 2027-01-01): staff must reach
 *  SMS + wallet recharge when he is not in office, but the money
 *  guardrails stay admin-only. Staff may change ONLY the
 *  low-balance warning threshold. Everything else — master switch,
 *  event toggles, Sender/Entity/Template IDs, templates text,
 *  rate, monthly cap — is preserved from current settings whatever
 *  a staff request contains (server-enforced, not just hidden UI).
 *  Templates are staff-view + admin-edit on purpose: sent text must
 *  match the DLT-approved template, and a staff typo would make
 *  every SMS fail (failed DLT SMS are not refunded). */
export const SMS_ADMIN_ONLY_MESSAGE =
  "ഇത് admin-ന് മാത്രമേ മാറ്റാൻ പറ്റൂ (API key, master switch, DLT details, monthly cap, നിരക്ക്). Staff-ന് SMS അയക്കാനും wallet balance നോക്കാനും Recharge (UPI) helper ഉപയോഗിക്കാനും low-balance warning തുക മാറ്റാനും പറ്റും.";

export function applyStaffSmsSettings(
  current: SmsSettings,
  raw: unknown,
): SmsSettings {
  const base = normalizeSmsSettings(current);
  const r =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const lowBalance = Number(r.lowBalanceThreshold);
  return {
    ...base,
    lowBalanceThreshold:
      Number.isFinite(lowBalance) && lowBalance >= 0 && lowBalance <= 100000
        ? Math.round(lowBalance)
        : base.lowBalanceThreshold,
  };
}
