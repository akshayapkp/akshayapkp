/* Pure presentation logic for the Billed Services -> Centre Invoices rework.
   Money records are never rewritten here: these helpers only read the stored
   bill/item fields exactly as Service Entry wrote them.
   Item dept/service charges are stored per unit (walletChg / srvChg), so a
   line amount is charge x qty — the same math Service Entry print uses. */

export interface InvoiceItemLike {
  serviceName?: unknown;
  service?: unknown;
  wallet?: unknown;
  defaultWallet?: unknown;
  walletChg?: unknown;
  deptChg?: unknown;
  deptFee?: unknown;
  departmentFee?: unknown;
  srvChg?: unknown;
  srvCharge?: unknown;
  serviceCharge?: unknown;
  quantity?: unknown;
  qty?: unknown;
  totalAmount?: unknown;
  total?: unknown;
  status?: unknown;
  remark?: unknown;
  remarks?: unknown;
  followUp?: unknown;
  follow_up?: unknown;
  followUpDate?: unknown;
}

export interface InvoiceBillLike {
  totalAmount?: unknown;
  receivedAmount?: unknown;
  cashReceived?: unknown;
  gpayAmount?: unknown;
  pendingAmount?: unknown;
  previousBalance?: unknown;
  openingBalance?: unknown;
  originalData?: InvoiceItemLike[];
}

const num = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export const itemQty = (entry: InvoiceItemLike): number =>
  Number(entry?.quantity ?? entry?.qty ?? 1) || 1;

/** Per-unit department (wallet) fee as stored. */
export const itemDeptFeeUnit = (entry: InvoiceItemLike): number =>
  num(entry?.walletChg ?? entry?.deptChg ?? entry?.deptFee ?? entry?.departmentFee ?? 0);

/** Per-unit service charge as stored. */
export const itemServiceFeeUnit = (entry: InvoiceItemLike): number =>
  num(entry?.srvChg ?? entry?.srvCharge ?? entry?.serviceCharge ?? 0);

/** Line department fee (per-unit x qty). */
export const itemDeptFee = (entry: InvoiceItemLike): number =>
  round2(itemDeptFeeUnit(entry) * itemQty(entry));

/** Line service fee (per-unit x qty). */
export const itemServiceFee = (entry: InvoiceItemLike): number =>
  round2(itemServiceFeeUnit(entry) * itemQty(entry));

/** Stored line total; falls back to (dept + service) x qty for legacy rows. */
export const itemLineTotal = (entry: InvoiceItemLike): number => {
  const stored = entry?.totalAmount ?? entry?.total;
  if (stored !== undefined && stored !== null && String(stored).trim() !== '') {
    return round2(num(stored));
  }
  return round2(itemDeptFee(entry) + itemServiceFee(entry));
};

export interface BillTotals {
  deptFee: number;
  serviceCharge: number;
  itemsTotal: number;
  /** bill total minus (dept + service) from item lines; 0 when reconciled. */
  reconciliationDifference: number;
}

export const billTotals = (bill: InvoiceBillLike): BillTotals => {
  const entries = Array.isArray(bill?.originalData) ? bill.originalData : [];
  const deptFee = round2(entries.reduce((sum, e) => sum + itemDeptFee(e), 0));
  const serviceCharge = round2(entries.reduce((sum, e) => sum + itemServiceFee(e), 0));
  const itemsTotal = round2(entries.reduce((sum, e) => sum + itemLineTotal(e), 0));
  return {
    deptFee,
    serviceCharge,
    itemsTotal,
    reconciliationDifference: round2(num(bill?.totalAmount) - (deptFee + serviceCharge)),
  };
};

export interface InvoiceSummary {
  totalBills: number;
  deptFee: number;
  serviceCharge: number;
  collected: number;
  due: number;
  totalAmount: number;
}

/** Summary over the currently filtered bills — cards always follow filters. */
export const summarizeBills = (bills: InvoiceBillLike[]): InvoiceSummary => {
  let deptFee = 0;
  let serviceCharge = 0;
  let collected = 0;
  let due = 0;
  let totalAmount = 0;
  for (const bill of bills) {
    const totals = billTotals(bill);
    deptFee += totals.deptFee;
    serviceCharge += totals.serviceCharge;
    // Collected keeps the page's existing received-amount definition.
    collected += Math.abs(num(bill?.receivedAmount));
    due += num(bill?.pendingAmount);
    totalAmount += num(bill?.totalAmount);
  }
  return {
    totalBills: bills.length,
    deptFee: round2(deptFee),
    serviceCharge: round2(serviceCharge),
    collected: round2(collected),
    due: round2(due),
    totalAmount: round2(totalAmount),
  };
};

/* Edit/delete windows (Irfan's decision, 2026-12-29).
   Staff: 5 minutes from bill creation (existing rule, unchanged).
   Admin: unlimited — edit/delete always allowed regardless of bill age. */
export const STAFF_WINDOW_MS = 5 * 60 * 1000;

export interface WindowState {
  allowed: boolean;
  msLeft: number;
  /** e.g. "4m left", "Unlimited", "Locked" (not shown on the buttons) */
  label: string;
}

export const windowState = (
  isAdmin: boolean,
  action: 'edit' | 'delete',
  createdMs: number,
  nowMs: number,
): WindowState => {
  void action; // edit and delete share the same window rule
  if (isAdmin) {
    return { allowed: true, msLeft: Number.POSITIVE_INFINITY, label: 'Unlimited' };
  }
  if (!Number.isFinite(createdMs) || createdMs <= 0) {
    return { allowed: false, msLeft: 0, label: 'Locked' };
  }
  const msLeft = createdMs + STAFF_WINDOW_MS - nowMs;
  if (msLeft < 0) return { allowed: false, msLeft: 0, label: 'Locked' };
  const label = `${Math.max(1, Math.ceil(msLeft / (60 * 1000)))}m left`;
  return { allowed: true, msLeft, label };
};

export const PAGE_SIZE = 30;

export interface PageSlice<T> {
  pageItems: T[];
  page: number;
  pageCount: number;
  from: number;
  to: number;
}

export const paginate = <T,>(items: T[], requestedPage: number, pageSize: number = PAGE_SIZE): PageSlice<T> => {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const start = (page - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);
  return {
    pageItems,
    page,
    pageCount,
    from: items.length === 0 ? 0 : start + 1,
    to: start + pageItems.length,
  };
};

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export interface PrintBill {
  previousBalance?: unknown;
  openingBalance?: unknown;
  displayBillNumber?: unknown;
  billId?: unknown;
  id?: unknown;
  dateTime?: unknown;
  customerName?: unknown;
  customerPhone?: unknown;
  staffName?: unknown;
  totalAmount?: unknown;
  receivedAmount?: unknown;
  cashReceived?: unknown;
  gpayAmount?: unknown;
  pendingAmount?: unknown;
  originalData?: InvoiceItemLike[];
}

/**
 * Per-bill invoice print HTML. Layout/format replicates the existing
 * Service Entry bill print (app/dashboard/service-entry/page.tsx handlePrint)
 * so a reprint from Billed Services matches the original bill, with the
 * official Akshaya house logo added in the header.
 */
export const buildBillPrintHtml = (bill: PrintBill, printedBy: string): string => {
  const entries = Array.isArray(bill?.originalData) ? bill.originalData : [];
  const totals = billTotals(bill as InvoiceBillLike);
  const itemRows = entries
    .map((entry, index) => {
      const status = String(entry?.status ?? '').trim() || 'Completed';
      return `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHtml(entry?.serviceName || entry?.service || 'Service')}</td>
          <td>₹${itemDeptFeeUnit(entry).toFixed(2)}</td>
          <td>₹${itemServiceFeeUnit(entry).toFixed(2)}</td>
          <td>${itemQty(entry)}</td>
          <td>${escapeHtml(status)}</td>
          <td style="text-align:right">₹${itemLineTotal(entry).toFixed(2)}</td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Invoice</title>
        <style>
          *{margin:0;padding:0;box-sizing:border-box;font-family:Arial,Helvetica,sans-serif;}
          body{padding:25px;font-size:12px;color:#000;}
          .invoice{width:100%;border:2px solid #222;padding:12px;}
          .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;}
          .left{width:35%;}
          .center{width:30%;text-align:center;}
          .right{width:35%;}
          .logo{width:74px;height:auto;display:block;margin-bottom:4px;}
          .title{display:inline-block;background:#fff48a;border:1px solid #888;padding:4px 18px;font-size:22px;font-weight:bold;margin-bottom:10px;}
          .company{font-size:22px;font-weight:bold;line-height:30px;}
          .small{font-size:12px;line-height:18px;}
          .blue{background:#8eaaf8;color:white;padding:4px 8px;font-weight:bold;margin-bottom:6px;}
          table{width:100%;border-collapse:collapse;margin-top:10px;}
          th{background:#8eaaf8;color:white;padding:6px;border:1px solid #777;font-size:12px;}
          td{border:1px solid #777;padding:6px;font-size:12px;}
          .footer{margin-top:18px;text-align:center;font-size:11px;color:#555;}
          @media print{body{padding:0;}}
        </style>
      </head>
      <body>
        <div class="invoice">
          <div class="header">
            <div class="left">
              <img class="logo" src="/logo.png" alt="Akshaya">
              <div class="company">AKSHAYA<br>POOKIPARAMB</div>
              <div class="small">MPM250<br>Ph : 9447906582<br>WhatsApp : 9037296582<br>Email : akshayapkp@gmail.com</div>
            </div>
            <div class="center">
              <div class="title">INVOICE</div>
              <div style="text-align:left">
                <b>Bill No :</b> ${escapeHtml(bill?.displayBillNumber || bill?.billId || bill?.id || 'Not saved')}<br>
                <b>Date :</b> ${escapeHtml(bill?.dateTime || '')}<br>
                <b>Created By :</b> ${escapeHtml(bill?.staffName || printedBy || '')}
              </div>
            </div>
            <div class="right">
              <div class="blue">Customer</div>
              <div class="small">
                <b>Name :</b> ${escapeHtml(bill?.customerName || 'Walk-in')}<br>
                <b>Phone :</b> ${escapeHtml(bill?.customerPhone || '-')}
              </div>
            </div>
          </div>
          <div class="blue">Service Details</div>
          <table>
            <thead>
              <tr>
                <th>Sl</th>
                <th>Service</th>
                <th>Dept Fee</th>
                <th>Svc Charge</th>
                <th>Qty</th>
                <th>Status</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>${itemRows}</tbody>
          </table>
          <br>
          <div class="blue">Payment Summary</div>
          <table>
            <tr>
              <td><b>Total Dept Fee</b></td>
              <td style="text-align:right">₹${totals.deptFee.toFixed(2)}</td>
              <td><b>GPay</b></td>
              <td style="text-align:right">₹${num(bill?.gpayAmount).toFixed(2)}</td>
            </tr>
            <tr>
              <td><b>Total Service Charge</b></td>
              <td style="text-align:right">₹${totals.serviceCharge.toFixed(2)}</td>
              <td><b>Cash</b></td>
              <td style="text-align:right">₹${num(bill?.cashReceived).toFixed(2)}</td>
            </tr>
            ${num(bill?.previousBalance ?? bill?.openingBalance) > 0 ? `<tr><td><b>Previous Balance</b></td><td style="text-align:right">₹${num(bill?.previousBalance ?? bill?.openingBalance).toFixed(2)}</td><td colspan="2"></td></tr>` : ""}
            <tr>
              <td><b>Gross Total</b></td>
              <td style="text-align:right">₹${num(bill?.totalAmount).toFixed(2)}</td>
              <td><b>Total Paid</b></td>
              <td style="text-align:right">₹${num(bill?.receivedAmount).toFixed(2)}</td>
            </tr>
            <tr>
              <td colspan="2"></td>
              <td><b>Balance</b></td>
              <td style="text-align:right">₹${num(bill?.pendingAmount).toFixed(2)}</td>
            </tr>
          </table>
          <div class="footer">
            <hr style="margin:20px 0;">
            <h3 style="margin-bottom:8px;">Thank You!</h3>
            <p>We appreciate your visit to <b>AKSHAYA POOKIPARAMB</b>.</p>
            <p style="margin-top:8px;">This is a computer generated invoice.</p>
            <p style="margin-top:6px;">Generated on : ${escapeHtml(new Date().toLocaleString())}</p>
          </div>
        </div>
      </body>
      </html>`;
};
