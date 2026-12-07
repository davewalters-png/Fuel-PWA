import { randomUUID } from "node:crypto";
import type {
  ApprovalDecisionInput,
  CreateVendorOrderInput,
  DashboardSummary,
  EstimateLine,
  EstimateResult,
  InvoiceAuditResult,
  InvoiceScanResult,
  InvoiceUploadInput,
  OrderMessage,
  OrderMessageInput,
  RunInvoiceAuditInput,
  SubmitEstimateInput,
  TmtShop,
  VendorPerformanceRow,
  VendorRepairOrder,
  VendorRoStatus,
} from "./vendor-types.js";
import {
  maybeEnrichAuditNarrative,
  runDeterministicInvoiceAudit,
} from "./vendor-invoice-audit.js";

export const MOCK_SHOPS: TmtShop[] = [
  { shopId: "DAL-01", name: "Dallas Central Shop", region: "Southwest" },
  { shopId: "HOU-02", name: "Houston Bayou Shop", region: "Southwest" },
  { shopId: "ATL-03", name: "Atlanta Hub Shop", region: "Southeast" },
  { shopId: "CHI-04", name: "Chicago North Shop", region: "Midwest" },
];

const VENDOR = {
  vendorId: "VND-SPEEDCO",
  vendorName: "SpeedCo Fleet Services",
};

const VENDOR2 = {
  vendorId: "VND-FLEETNET",
  vendorName: "FleetNet Service Partners",
};

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function msg(
  orderId: string,
  kind: OrderMessage["kind"],
  authorRole: OrderMessage["authorRole"],
  authorName: string,
  body: string,
  days: number,
): OrderMessage {
  return {
    messageId: `MSG-${randomUUID().slice(0, 8)}`,
    orderId,
    kind,
    authorRole,
    authorName,
    body,
    createdAt: daysAgo(days),
  };
}

function withMeta(order: VendorRepairOrder): VendorRepairOrder {
  const messages = order.messages ?? [];
  const openQuestionCount = messages.filter(
    (m, idx, arr) =>
      m.kind === "question" &&
      !arr.slice(idx + 1).some(
        (later) =>
          later.kind === "answer" &&
          new Date(later.createdAt) > new Date(m.createdAt),
      ),
  ).length;
  return {
    ...order,
    messages: [...messages],
    openQuestionCount,
  };
}

const seedOrders: VendorRepairOrder[] = [
  {
    orderId: "VRO-10041",
    orderNumber: "VRO-10041",
    ...VENDOR,
    shopId: "DAL-01",
    shopName: "Dallas Central Shop",
    unitId: "TRK-1042",
    unitDescription: "Freightliner Cascadia",
    vin: "1FUJGLDR5CLBP1234",
    meter: 214880,
    status: "Assigned",
    complaint: "ABS warning lamp — diagnose and repair",
    assignedAt: daysAgo(1),
    dueDate: daysFromNow(3),
    poNumber: "PO-88921",
    authorizedAmount: 2500,
    standardRepairHours: 3.2,
    standardRepairSource: "Fleet SRT · ABS sensor replace (steer)",
    messages: [],
    lastUpdatedAt: daysAgo(1),
  },
  {
    orderId: "VRO-10038",
    orderNumber: "VRO-10038",
    ...VENDOR,
    shopId: "HOU-02",
    shopName: "Houston Bayou Shop",
    unitId: "TRK-2201",
    unitDescription: "Kenworth T680",
    vin: "1XKYDP9X5JJ123456",
    meter: 98720,
    status: "QuestionsOpen",
    complaint: "Replace steer tires and align",
    assignedAt: daysAgo(3),
    dueDate: daysFromNow(2),
    poNumber: "PO-88810",
    authorizedAmount: 1800,
    standardRepairHours: 2.5,
    standardRepairSource: "Fleet SRT · Steer tire R&R + align",
    messages: [
      msg(
        "VRO-10038",
        "question",
        "vendor",
        "SpeedCo Fleet Services",
        "Confirm preferred brand for steer tires — Michelin or Bridgestone? Also, is a road test after alignment required before release?",
        2,
      ),
    ],
    lastUpdatedAt: daysAgo(2),
  },
  {
    orderId: "VRO-10029",
    orderNumber: "VRO-10029",
    ...VENDOR,
    shopId: "DAL-01",
    shopName: "Dallas Central Shop",
    unitId: "EQ-088",
    unitDescription: "Yard Tractor",
    status: "EstimateSubmitted",
    complaint: "Hydraulic leak at lift cylinder",
    assignedAt: daysAgo(5),
    dueDate: daysFromNow(1),
    poNumber: "PO-88702",
    authorizedAmount: 3200,
    standardRepairHours: 5.0,
    standardRepairSource: "OEM guide · Lift cylinder reseal",
    vendorEstimate: 2745.5,
    estimatedLaborHours: 5.5,
    estimateSubmittedAt: daysAgo(2),
    approvalStatus: "Pending",
    estimateLines: [
      {
        description: "Diagnose hydraulic leak",
        lineType: "Labor",
        quantity: 1.5,
        unitPrice: 145,
        laborHours: 1.5,
      },
      {
        description: "Lift cylinder seal kit",
        lineType: "Parts",
        quantity: 1,
        unitPrice: 420,
      },
      {
        description: "Replace seals and pressure test",
        lineType: "Labor",
        quantity: 4,
        unitPrice: 145,
        laborHours: 4,
      },
      {
        description: "Shop supplies / tax",
        lineType: "Tax",
        quantity: 1,
        unitPrice: 128,
      },
    ],
    estimateNotes: "Cylinder bore is serviceable; seal kit OEM equivalent.",
    messages: [
      msg(
        "VRO-10029",
        "question",
        "vendor",
        "SpeedCo Fleet Services",
        "May we proceed with an aftermarket seal kit if OEM is 5 days out?",
        4,
      ),
      msg(
        "VRO-10029",
        "answer",
        "shop",
        "Dallas Central Shop",
        "Yes — aftermarket OEM-equivalent is approved. Submit the estimate with that option.",
        3,
      ),
    ],
    lastUpdatedAt: daysAgo(2),
  },
  {
    orderId: "VRO-10022",
    orderNumber: "VRO-10022",
    ...VENDOR,
    shopId: "ATL-03",
    shopName: "Atlanta Hub Shop",
    unitId: "TRK-1042",
    unitDescription: "Freightliner Cascadia",
    status: "EstimateApproved",
    complaint: "A/C not cooling — compressor suspect",
    assignedAt: daysAgo(8),
    dueDate: daysFromNow(0),
    poNumber: "PO-88555",
    authorizedAmount: 2100,
    standardRepairHours: 5.5,
    standardRepairSource: "OEM SRT · A/C compressor R&R",
    vendorEstimate: 1988,
    estimatedLaborHours: 5.5,
    estimateSubmittedAt: daysAgo(6),
    approvalStatus: "Approved",
    approvedAt: daysAgo(4),
    approvedBy: "J. Ramirez (ATL Shop)",
    approvalNotes: "Approved — proceed with OEM compressor.",
    estimateLines: [
      {
        description: "Recover refrigerant and diagnose",
        lineType: "Labor",
        quantity: 2,
        unitPrice: 145,
        laborHours: 2,
      },
      {
        description: "A/C compressor assembly",
        lineType: "Parts",
        quantity: 1,
        unitPrice: 980,
      },
      {
        description: "Install, evacuate, recharge",
        lineType: "Labor",
        quantity: 3.5,
        unitPrice: 145,
        laborHours: 3.5,
      },
    ],
    messages: [],
    lastUpdatedAt: daysAgo(4),
  },
  {
    orderId: "VRO-10015",
    orderNumber: "VRO-10015",
    ...VENDOR,
    shopId: "CHI-04",
    shopName: "Chicago North Shop",
    unitId: "GEN-014",
    unitDescription: "Portable Generator",
    status: "InProgress",
    complaint: "Won't hold idle — governor adjustment / repair",
    assignedAt: daysAgo(10),
    poNumber: "PO-88401",
    authorizedAmount: 900,
    standardRepairHours: 2.0,
    standardRepairSource: "Fleet SRT · Governor adjust",
    vendorEstimate: 765,
    estimatedLaborHours: 2.5,
    estimateSubmittedAt: daysAgo(9),
    approvalStatus: "Approved",
    approvedAt: daysAgo(8),
    approvedBy: "M. Chen (CHI Shop)",
    workStartedAt: daysAgo(1),
    messages: [
      msg(
        "VRO-10015",
        "note",
        "shop",
        "Chicago North Shop",
        "Unit needed back for weekend peak — please advise if parts delay past Friday.",
        2,
      ),
    ],
    lastUpdatedAt: daysAgo(1),
  },
  {
    orderId: "VRO-10008",
    orderNumber: "VRO-10008",
    ...VENDOR,
    shopId: "HOU-02",
    shopName: "Houston Bayou Shop",
    unitId: "TRK-2201",
    unitDescription: "Kenworth T680",
    status: "InvoicePending",
    complaint: "PM-B service completed — invoice required",
    assignedAt: daysAgo(14),
    dueDate: daysAgo(2),
    poNumber: "PO-88220",
    authorizedAmount: 650,
    standardRepairHours: 3.0,
    standardRepairSource: "Fleet PM-B standard",
    vendorEstimate: 612.4,
    estimatedLaborHours: 3.0,
    estimateSubmittedAt: daysAgo(13),
    approvalStatus: "Approved",
    approvedAt: daysAgo(12),
    approvedBy: "S. Patel (HOU Shop)",
    workStartedAt: daysAgo(11),
    actualLaborHours: 2.8,
    messages: [],
    lastUpdatedAt: daysAgo(1),
  },
  {
    orderId: "VRO-09991",
    orderNumber: "VRO-09991",
    ...VENDOR,
    shopId: "DAL-01",
    shopName: "Dallas Central Shop",
    unitId: "TRK-1042",
    unitDescription: "Freightliner Cascadia",
    status: "InvoiceScanning",
    complaint: "Fifth-wheel rebuild",
    assignedAt: daysAgo(18),
    poNumber: "PO-88001",
    authorizedAmount: 4500,
    standardRepairHours: 8.0,
    standardRepairSource: "OEM SRT · Fifth wheel rebuild",
    vendorEstimate: 4120,
    estimatedLaborHours: 9.0,
    estimateSubmittedAt: daysAgo(16),
    estimateLines: [
      {
        lineNumber: 1,
        description: "Fifth-wheel rebuild labor",
        lineType: "Labor",
        quantity: 9.5,
        unitPrice: 175,
        laborHours: 9.5,
      },
      {
        lineNumber: 2,
        description: "Fifth-wheel rebuild kit",
        lineType: "Parts",
        partNumber: "FW-KIT-450",
        quantity: 1,
        unitPrice: 820,
      },
      {
        lineNumber: 3,
        description: "King pin bushing set",
        lineType: "Parts",
        partNumber: "KP-BUSH-12",
        quantity: 1,
        unitPrice: 88,
      },
      {
        lineNumber: 4,
        description: "King pin bushing set (extra)",
        lineType: "Parts",
        partNumber: "KP-BUSH-12",
        quantity: 1,
        unitPrice: 88,
      },
      {
        lineNumber: 5,
        description: "Shop supplies",
        lineType: "Misc",
        quantity: 1,
        unitPrice: 45,
      },
    ] satisfies EstimateLine[],
    approvalStatus: "Approved",
    approvedAt: daysAgo(15),
    approvedBy: "J. Ramirez (DAL Shop)",
    workStartedAt: daysAgo(14),
    actualLaborHours: 9.5,
    invoiceNumber: "INV-55201",
    invoiceTotal: 4120,
    invoiceSubmittedAt: daysAgo(0),
    invoiceScanJobId: "SCAN-MOCK-001",
    invoiceScanStatus: "Processing",
    messages: [],
    lastUpdatedAt: daysAgo(0),
  },
  {
    orderId: "VRO-09950",
    orderNumber: "VRO-09950",
    ...VENDOR,
    shopId: "ATL-03",
    shopName: "Atlanta Hub Shop",
    unitId: "EQ-088",
    unitDescription: "Yard Tractor",
    status: "Closed",
    complaint: "Brake chamber replacement — completed",
    assignedAt: daysAgo(28),
    dueDate: daysAgo(20),
    poNumber: "PO-87800",
    authorizedAmount: 1100,
    standardRepairHours: 1.8,
    standardRepairSource: "Fleet SRT · Brake chamber R&R",
    vendorEstimate: 980,
    estimatedLaborHours: 2.0,
    estimateSubmittedAt: daysAgo(26),
    approvalStatus: "Approved",
    approvedAt: daysAgo(25),
    approvedBy: "L. Brooks (ATL Shop)",
    workStartedAt: daysAgo(24),
    actualLaborHours: 1.9,
    invoiceNumber: "INV-54880",
    invoiceTotal: 995,
    invoiceSubmittedAt: daysAgo(20),
    invoiceScanJobId: "SCAN-MOCK-000",
    invoiceScanStatus: "Completed",
    messages: [],
    lastUpdatedAt: daysAgo(19),
  },
  {
    orderId: "VRO-09940",
    orderNumber: "VRO-09940",
    ...VENDOR2,
    shopId: "DAL-01",
    shopName: "Dallas Central Shop",
    unitId: "TRK-2201",
    unitDescription: "Kenworth T680",
    status: "Closed",
    complaint: "Alternator replacement",
    assignedAt: daysAgo(35),
    dueDate: daysAgo(28),
    poNumber: "PO-87710",
    authorizedAmount: 1400,
    standardRepairHours: 2.2,
    standardRepairSource: "OEM SRT · Alternator R&R",
    vendorEstimate: 1180,
    estimatedLaborHours: 2.5,
    estimateSubmittedAt: daysAgo(33),
    estimateLines: [
      {
        lineNumber: 1,
        description: "Alternator R&R labor",
        lineType: "Labor",
        quantity: 3.1,
        unitPrice: 168,
        laborHours: 3.1,
      },
      {
        lineNumber: 2,
        description: "Alternator 24V",
        lineType: "Parts",
        partNumber: "ALT-24V-160",
        quantity: 1,
        unitPrice: 495,
      },
      {
        lineNumber: 3,
        description: "Belt / hardware",
        lineType: "Parts",
        quantity: 1,
        unitPrice: 42,
      },
    ] satisfies EstimateLine[],
    approvalStatus: "Approved",
    approvedAt: daysAgo(32),
    approvedBy: "J. Ramirez (DAL Shop)",
    workStartedAt: daysAgo(31),
    actualLaborHours: 3.1,
    invoiceNumber: "INV-54700",
    invoiceTotal: 1295,
    invoiceSubmittedAt: daysAgo(27),
    invoiceScanJobId: "SCAN-MOCK-FN1",
    invoiceScanStatus: "Completed",
    messages: [],
    lastUpdatedAt: daysAgo(26),
  },
];

const orders: VendorRepairOrder[] = seedOrders.map((o) => withMeta(o));

function findOrder(orderId: string): VendorRepairOrder {
  const order = orders.find((o) => o.orderId === orderId);
  if (!order) throw new Error(`Vendor repair order ${orderId} not found`);
  return order;
}

function touch(order: VendorRepairOrder): void {
  order.lastUpdatedAt = new Date().toISOString();
  Object.assign(order, withMeta(order));
}

export function mockListShops(): TmtShop[] {
  return [...MOCK_SHOPS];
}

export function mockListVendorOrders(filters?: {
  vendorId?: string;
  shopId?: string;
  status?: VendorRoStatus | VendorRoStatus[];
}): VendorRepairOrder[] {
  let rows = orders.map((o) => withMeta(o));
  if (filters?.vendorId) {
    rows = rows.filter((o) => o.vendorId === filters.vendorId);
  }
  if (filters?.shopId && filters.shopId !== "ALL") {
    rows = rows.filter((o) => o.shopId === filters.shopId);
  }
  if (filters?.status) {
    const set = new Set(
      Array.isArray(filters.status) ? filters.status : [filters.status],
    );
    rows = rows.filter((o) => set.has(o.status));
  }
  return rows.sort(
    (a, b) =>
      new Date(b.lastUpdatedAt).getTime() - new Date(a.lastUpdatedAt).getTime(),
  );
}

export function mockGetVendorOrder(orderId: string): VendorRepairOrder {
  return withMeta(findOrder(orderId));
}

export function mockCreateVendorOrder(
  input: CreateVendorOrderInput,
): VendorRepairOrder {
  const shop =
    MOCK_SHOPS.find((s) => s.shopId === input.shopId) ?? MOCK_SHOPS[0];
  const orderId = `VRO-${10050 + orders.length}`;
  const order: VendorRepairOrder = withMeta({
    orderId,
    orderNumber: orderId,
    vendorId: input.vendorId,
    vendorName: input.vendorName ?? VENDOR.vendorName,
    shopId: shop.shopId,
    shopName: input.shopName ?? shop.name,
    unitId: input.unitId,
    unitDescription: input.unitDescription,
    vin: input.vin,
    meter: input.meter,
    status: "Assigned",
    complaint: input.complaint,
    assignedAt: new Date().toISOString(),
    dueDate: input.dueDate,
    poNumber: input.poNumber,
    authorizedAmount: input.authorizedAmount,
    standardRepairHours: input.standardRepairHours,
    standardRepairSource: input.standardRepairSource,
    messages: [],
    lastUpdatedAt: new Date().toISOString(),
  });
  orders.unshift(order);
  return { ...order };
}

export function mockSubmitEstimate(
  input: SubmitEstimateInput,
): EstimateResult {
  const order = findOrder(input.orderId);
  const allowed: VendorRoStatus[] = [
    "Assigned",
    "QuestionsOpen",
    "EstimatePending",
    "EstimateRejected",
  ];
  if (!allowed.includes(order.status)) {
    throw new Error(
      `Cannot submit estimate for order ${order.orderId} in status ${order.status}`,
    );
  }

  const lineTotal = input.lines.reduce(
    (sum, line) => sum + line.quantity * line.unitPrice,
    0,
  );
  const estimateTotal = input.estimateTotal || lineTotal;
  const laborHours =
    input.estimatedLaborHours ??
    input.lines
      .filter((l) => l.lineType === "Labor")
      .reduce((sum, l) => sum + (l.laborHours ?? l.quantity), 0);

  if (
    order.authorizedAmount != null &&
    estimateTotal > order.authorizedAmount
  ) {
    const payload = {
      OrderID: order.orderId,
      VendorEstimate: estimateTotal,
      ResponseCode: 417,
      ResponseMessage:
        "Repair order is not created due to an exception: The vendor estimate is exceeded.",
    };
    return {
      success: false,
      mock: true,
      orderId: order.orderId,
      status: order.status,
      message: payload.ResponseMessage,
      tmtPayload: payload,
      rawResponse: payload,
    };
  }

  order.vendorEstimate = estimateTotal;
  order.estimatedLaborHours = laborHours;
  order.estimateLines = input.lines;
  order.estimateNotes = input.notes;
  order.estimateSubmittedAt = new Date().toISOString();
  order.approvalStatus = "Pending";
  order.status = "EstimateSubmitted";
  touch(order);

  const tmtPayload = {
    OrderID: order.orderId,
    VendorEstimate: estimateTotal,
    EstimatedLaborHours: laborHours,
    LaborTotal: input.laborTotal,
    PartsTotal: input.partsTotal,
    TaxTotal: input.taxTotal,
    EstimatedCompletionDate: input.estimatedCompletionDate,
    Notes: input.notes,
    StandardRepairHours: order.standardRepairHours,
    Lines: input.lines.map((line, idx) => ({
      LineNumber: line.lineNumber ?? idx + 1,
      Description: line.description,
      LineType: line.lineType,
      Quantity: line.quantity,
      UnitPrice: line.unitPrice,
      LaborHours: line.laborHours,
      VMRSCode: line.vmrsCode,
      Notes: line.notes,
    })),
  };

  return {
    success: true,
    mock: true,
    orderId: order.orderId,
    status: order.status,
    message: `Estimate $${estimateTotal.toFixed(2)} submitted for ${order.orderNumber} — awaiting shop approval`,
    tmtPayload,
    rawResponse: { status: "EstimateSubmitted", orderId: order.orderId },
  };
}

export function mockPostMessage(
  input: OrderMessageInput & {
    authorRole: "vendor" | "shop";
    authorName: string;
  },
): OrderMessage {
  const order = findOrder(input.orderId);
  const message: OrderMessage = {
    messageId: `MSG-${randomUUID().slice(0, 8).toUpperCase()}`,
    orderId: order.orderId,
    kind: input.kind,
    authorRole: input.authorRole,
    authorName: input.authorName,
    body: input.body,
    createdAt: new Date().toISOString(),
  };
  order.messages = [...(order.messages ?? []), message];
  if (input.kind === "question" && input.authorRole === "vendor") {
    if (
      ["Assigned", "EstimatePending", "EstimateRejected"].includes(order.status)
    ) {
      order.status = "QuestionsOpen";
    }
  }
  if (input.kind === "answer" && order.status === "QuestionsOpen") {
    order.status = "EstimatePending";
  }
  touch(order);
  return message;
}

export function mockApproveEstimate(input: ApprovalDecisionInput): {
  success: boolean;
  order: VendorRepairOrder;
  message: string;
} {
  const order = findOrder(input.orderId);
  if (order.status !== "EstimateSubmitted") {
    throw new Error(
      `Order ${order.orderId} is not awaiting approval (status ${order.status})`,
    );
  }
  if (input.decision === "approve") {
    order.approvalStatus = "Approved";
    order.approvedAt = new Date().toISOString();
    order.approvedBy = input.approvedBy ?? "Shop supervisor";
    order.approvalNotes = input.notes;
    order.status = "EstimateApproved";
    touch(order);
    return {
      success: true,
      order: withMeta(order),
      message: `${order.orderNumber} approved — vendor may begin work`,
    };
  }
  order.approvalStatus = "Rejected";
  order.approvedAt = new Date().toISOString();
  order.approvedBy = input.approvedBy ?? "Shop supervisor";
  order.approvalNotes = input.notes;
  order.status = "EstimateRejected";
  touch(order);
  return {
    success: true,
    order: withMeta(order),
    message: `${order.orderNumber} rejected — vendor must revise the estimate`,
  };
}

export function mockStartWork(orderId: string): VendorRepairOrder {
  const order = findOrder(orderId);
  if (!["EstimateApproved", "InProgress"].includes(order.status)) {
    throw new Error(
      `Cannot start work on ${order.orderId} in status ${order.status}`,
    );
  }
  order.status = "InProgress";
  order.workStartedAt = order.workStartedAt ?? new Date().toISOString();
  touch(order);
  return withMeta(order);
}

export function mockMarkInvoicePending(orderId: string): VendorRepairOrder {
  const order = findOrder(orderId);
  if (!["EstimateApproved", "InProgress"].includes(order.status)) {
    throw new Error(
      `Cannot mark invoice pending for ${order.orderId} in status ${order.status}`,
    );
  }
  order.status = "InvoicePending";
  touch(order);
  return withMeta(order);
}

export function mockUploadInvoice(
  input: InvoiceUploadInput,
): InvoiceScanResult {
  const order = findOrder(input.orderId);
  const allowed: VendorRoStatus[] = [
    "EstimateApproved",
    "InProgress",
    "InvoicePending",
  ];
  if (!allowed.includes(order.status)) {
    throw new Error(
      `Cannot upload invoice for order ${order.orderId} in status ${order.status}`,
    );
  }

  const scanJobId = `SCAN-${randomUUID().slice(0, 8).toUpperCase()}`;
  order.invoiceNumber = input.invoiceNumber;
  order.invoiceTotal = input.invoiceTotal;
  order.actualLaborHours = input.actualLaborHours;
  order.invoiceSubmittedAt = new Date().toISOString();
  order.invoiceScanJobId = scanJobId;
  order.invoiceScanStatus = "Processing";
  order.status = "InvoiceScanning";
  if (input.runAiAudit) {
    order.invoiceAudit = runDeterministicInvoiceAudit(order, {
      requestedBy: "vendor-upload",
    });
  }
  touch(order);

  const tmtPayload = {
    OrderID: order.orderId,
    InvoiceNumber: input.invoiceNumber,
    InvoiceDate: input.invoiceDate,
    InvoiceTotal: input.invoiceTotal,
    ActualLaborHours: input.actualLaborHours,
    FileName: input.fileName,
    ContentType: input.contentType,
    ContentLength: Math.round((input.fileContentBase64.length * 3) / 4),
    Target: "VendorInvoiceScanning",
    Notes: input.notes,
    RunAiAudit: Boolean(input.runAiAudit),
  };

  return {
    success: true,
    mock: true,
    orderId: order.orderId,
    scanJobId,
    status: order.status,
    scanStatus: "Processing",
    message: input.runAiAudit
      ? `Invoice ${input.invoiceNumber} queued for TMT scanning; AI audit attached`
      : `Invoice ${input.invoiceNumber} queued for TMT vendor invoice scanning`,
    extractedFields: {
      invoiceNumber: input.invoiceNumber,
      invoiceTotal: input.invoiceTotal,
      invoiceDate: input.invoiceDate,
      vendorName: order.vendorName,
    },
    tmtPayload,
    rawResponse: {
      scanJobId,
      status: "Queued",
      auditId: order.invoiceAudit?.auditId,
    },
  };
}

export async function mockRunInvoiceAudit(
  input: RunInvoiceAuditInput & { requestedBy?: string },
): Promise<{ order: VendorRepairOrder; audit: InvoiceAuditResult }> {
  const order = findOrder(input.orderId);
  const hasInvoiceSignal =
    Boolean(order.invoiceNumber) ||
    order.invoiceTotal != null ||
    order.vendorEstimate != null ||
    Boolean(order.estimateLines?.length) ||
    Boolean(input.lines?.length);
  if (!hasInvoiceSignal) {
    throw new Error(
      `Order ${order.orderId} has no invoice, estimate, or line items to audit`,
    );
  }

  let audit = runDeterministicInvoiceAudit(order, {
    lines: input.lines,
    requestedBy: input.requestedBy,
  });
  if (input.enrichWithLlm !== false) {
    audit = await maybeEnrichAuditNarrative(audit, order);
  }
  order.invoiceAudit = audit;
  touch(order);
  return { order: withMeta(order), audit };
}

export function mockDashboard(shopId?: string): DashboardSummary[] {
  const shopFilter = shopId && shopId !== "ALL" ? shopId : undefined;
  const scoped = shopFilter
    ? orders.filter((o) => o.shopId === shopFilter)
    : orders;

  const byShop = new Map<string, VendorRepairOrder[]>();
  for (const order of scoped) {
    const list = byShop.get(order.shopId) ?? [];
    list.push(order);
    byShop.set(order.shopId, list);
  }

  const summaries: DashboardSummary[] = [];
  if (!shopFilter) {
    summaries.push(summarize("ALL", "All shops", scoped));
  }
  for (const shop of MOCK_SHOPS) {
    if (shopFilter && shop.shopId !== shopFilter) continue;
    summaries.push(
      summarize(shop.shopId, shop.name, byShop.get(shop.shopId) ?? []),
    );
  }
  return summaries;
}

export function mockVendorPerformance(filters?: {
  shopId?: string;
  vendorId?: string;
}): VendorPerformanceRow[] {
  let rows = orders.map((o) => withMeta(o));
  if (filters?.shopId && filters.shopId !== "ALL") {
    rows = rows.filter((o) => o.shopId === filters.shopId);
  }
  if (filters?.vendorId) {
    rows = rows.filter((o) => o.vendorId === filters.vendorId);
  }

  const groups = new Map<string, VendorRepairOrder[]>();
  for (const order of rows) {
    const key = `${order.vendorId}::${filters?.shopId && filters.shopId !== "ALL" ? order.shopId : "ALL"}`;
    const list = groups.get(key) ?? [];
    list.push(order);
    groups.set(key, list);
  }

  const out: VendorPerformanceRow[] = [];
  for (const [, group] of groups) {
    const sample = group[0];
    const closed = group.filter((o) => o.status === "Closed");
    const open = group.filter((o) => o.status !== "Closed");
    const withEstimate = group.filter((o) => o.vendorEstimate != null);
    const withInvoice = group.filter((o) => o.invoiceTotal != null);
    const withBoth = group.filter(
      (o) => o.vendorEstimate != null && o.invoiceTotal != null,
    );
    const withSrt = group.filter((o) => o.standardRepairHours != null);
    const withActualSrt = group.filter(
      (o) => o.standardRepairHours != null && o.actualLaborHours != null,
    );
    const withEstSrt = group.filter(
      (o) => o.standardRepairHours != null && o.estimatedLaborHours != null,
    );
    const onTime = closed.filter((o) => {
      if (!o.dueDate || !o.invoiceSubmittedAt) return false;
      return (
        new Date(o.invoiceSubmittedAt).getTime() <=
        new Date(o.dueDate).getTime() + 24 * 3600 * 1000
      );
    });
    const approvals = group.filter(
      (o) => o.estimateSubmittedAt && o.approvedAt,
    );

    const avg = (nums: number[]) =>
      nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;

    const estimateVariancePct =
      withBoth.length === 0
        ? null
        : avg(
            withBoth.map(
              (o) =>
                ((o.invoiceTotal! - o.vendorEstimate!) / o.vendorEstimate!) *
                100,
            ),
          );

    const srtVariancePct =
      withActualSrt.length === 0
        ? null
        : avg(
            withActualSrt.map(
              (o) =>
                ((o.actualLaborHours! - o.standardRepairHours!) /
                  o.standardRepairHours!) *
                100,
            ),
          );

    const estimateVsSrtPct =
      withEstSrt.length === 0
        ? null
        : avg(
            withEstSrt.map(
              (o) =>
                ((o.estimatedLaborHours! - o.standardRepairHours!) /
                  o.standardRepairHours!) *
                100,
            ),
          );

    const avgApprovalHours =
      approvals.length === 0
        ? null
        : avg(
            approvals.map(
              (o) =>
                (new Date(o.approvedAt!).getTime() -
                  new Date(o.estimateSubmittedAt!).getTime()) /
                (3600 * 1000),
            ),
          );

    out.push({
      vendorId: sample.vendorId,
      vendorName: sample.vendorName,
      shopId:
        filters?.shopId && filters.shopId !== "ALL" ? sample.shopId : "ALL",
      shopName:
        filters?.shopId && filters.shopId !== "ALL"
          ? sample.shopName
          : "All shops",
      ordersClosed: closed.length,
      ordersOpen: open.length,
      avgEstimateAmount: avg(withEstimate.map((o) => o.vendorEstimate!)) ?? 0,
      avgInvoiceAmount: avg(withInvoice.map((o) => o.invoiceTotal!)) ?? 0,
      estimateVariancePct,
      avgEstimatedLaborHours: avg(
        group
          .filter((o) => o.estimatedLaborHours != null)
          .map((o) => o.estimatedLaborHours!),
      ),
      avgActualLaborHours: avg(
        group
          .filter((o) => o.actualLaborHours != null)
          .map((o) => o.actualLaborHours!),
      ),
      avgStandardRepairHours: avg(withSrt.map((o) => o.standardRepairHours!)),
      srtVariancePct,
      estimateVsSrtPct,
      onTimeCompletionPct:
        closed.length === 0 ? null : (onTime.length / closed.length) * 100,
      questionsAsked: group.reduce(
        (sum, o) =>
          sum + (o.messages ?? []).filter((m) => m.kind === "question").length,
        0,
      ),
      avgApprovalHours,
    });
  }

  return out.sort((a, b) => a.vendorName.localeCompare(b.vendorName));
}

function summarize(
  shopId: string,
  shopName: string,
  rows: VendorRepairOrder[],
): DashboardSummary {
  const open = rows.filter((o) => o.status !== "Closed");
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  return {
    shopId,
    shopName,
    totalOpen: open.length,
    awaitingEstimate: rows.filter((o) =>
      [
        "Assigned",
        "EstimatePending",
        "EstimateRejected",
        "QuestionsOpen",
      ].includes(o.status),
    ).length,
    awaitingApproval: rows.filter((o) => o.status === "EstimateSubmitted")
      .length,
    questionsOpen: rows.filter(
      (o) => o.status === "QuestionsOpen" || (o.openQuestionCount ?? 0) > 0,
    ).length,
    inProgress: rows.filter((o) =>
      ["EstimateApproved", "InProgress"].includes(o.status),
    ).length,
    awaitingInvoice: rows.filter((o) => o.status === "InvoicePending").length,
    scanning: rows.filter((o) => o.status === "InvoiceScanning").length,
    closedThisMonth: rows.filter(
      (o) =>
        o.status === "Closed" &&
        new Date(o.lastUpdatedAt).getTime() >= monthStart.getTime(),
    ).length,
    estimateValueOpen: open.reduce(
      (sum, o) => sum + (o.vendorEstimate ?? o.authorizedAmount ?? 0),
      0,
    ),
    invoiceValuePending: rows
      .filter((o) =>
        ["InvoicePending", "InvoiceScanning", "InvoiceSubmitted"].includes(
          o.status,
        ),
      )
      .reduce((sum, o) => sum + (o.invoiceTotal ?? o.vendorEstimate ?? 0), 0),
  };
}
