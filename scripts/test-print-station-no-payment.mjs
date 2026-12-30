/* Print Station no-payment regression checks (2026-12-30 direction):
   no amount/Cash/Google Pay anywhere in Print Station UI or customer
   API, Mini per-photo crop wired. Source-level + payload-shape checks. */
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
let fail = 0;
const check = (name, ok) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fail++; };

const customer = read("app/print-station/customer/page.tsx");
const admin = read("app/dashboard/print-station/PrintStationAdmin.tsx");
const core = read("lib/print-station-core.ts");
const config = read("app/api/print-station/customer/config/route.ts");
const upload = read("app/api/print-station/customer/upload/route.ts");
const settings = read("app/api/print-station/settings/route.ts");
const jobs = read("app/api/print-station/jobs/route.ts");

for (const [name, src] of [["customer", customer], ["admin", admin]]) {
  check(name + ": no rupee amount", !src.includes("₹"));
  check(name + ": no Cash/Google Pay/UPI", !/Google Pay|gpay|UPI ID/.test(src));
  check(name + ": no payment state", !/paymentSettings|setPayment|payment_status/.test(src));
}
check("customer: no price label", !/servicePriceLabel|\.price/.test(customer));
check("admin: no Payment tab", !admin.includes('"payment", "Payment"'));
check("admin: no price/rate inputs", !/sheet rate|page rate|x\.price/.test(admin));
check("admin: Mark done kept", admin.includes("Mark done"));
check("core: payment/pricing computation removed",
  !/PaymentSettings|servicePrice|pvcAmount|passportAmount|miniAmount|a4Amount|idCopyAmount/.test(core));
check("config: sends no payment/prices",
  !/payment:|price:/.test(config) && config.includes("services:"));
check("upload: accepts no paymentMethod (ignored, not required)",
  !upload.includes('form.get("paymentMethod")') && !upload.includes("Choose a valid payment"));
check("upload: stores amount 0 + null payment fields",
  upload.includes("const amount = 0") && upload.includes("payment_method: null"));
check("upload: response has no amount/payment", !/amount: Math|paymentMethod: payment/.test(upload));
check("settings: strips legacy payment/prices",
  !/normalizePaymentSettings|price: Number/.test(settings));
check("jobs: strips legacy amount/payment + status-only PATCH",
  jobs.includes("payment_method, payment_status, ...rest") && !jobs.includes("update.payment_status"));
check("mini: crop button + double-click + Add to collage",
  customer.includes("Crop · മുറിക്കൂ") && customer.includes("onDoubleClick") &&
  customer.includes("Add to collage") && customer.includes('variant="mini"'));
console.log(fail ? fail + " FAILURES" : "ALL PASS");
process.exit(fail ? 1 : 0);
