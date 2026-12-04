import { randomUUID } from "node:crypto";
import type {
  CreateVendorOrderInput,
  DashboardSummary,
  EstimateResult,
  InvoiceScanResult,
  InvoiceUploadInput,
  SubmitEstimateInput,
  TmtShop,
  VendorRepairOrder,
  VendorRoStatus,
} from "./vendor-types.js";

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
    status: "EstimatePending",
    complaint: "Replace steer tires and align",
    assignedAt: daysAgo(3),
    dueDate: daysFromNow(2),
    poNumber: "PO-88810",
    authorizedAmount: 1800,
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
    meter: undefined,
    status: "EstimateSubmitted",
    complaint: "Hydraulic leak at lift cylinder",
    assignedAt: daysAgo(5),
    dueDate: daysFromNow(1),
    poNumber: "PO-88702",
    authorizedAmount: 3200,
    vendorEstimate: 2745.5,
    estimateSubmittedAt: daysAgo(2),
    estimateLines: [
      {
        description: "Diagnose hydraulic leak",
        lineType: "Labor",
        quantity: 1.5,
        unitPrice: 145,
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
      },
      {
        description: "Shop supplies / tax",
        lineType: "Tax",
        quantity: 1,
        unitPrice: 128,
      },
    ],
    estimateNotes: "Cylinder bore is serviceable; seal kit OEM equivalent.",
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
    vendorEstimate: 1988,
    estimateSubmittedAt: daysAgo(6),
    estimateLines: [
      {
        description: "Recover refrigerant and diagnose",
        lineType: "Labor",
        quantity: 2,
        unitPrice: 145,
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
      },
    ],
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
    vendorEstimate: 765,
    estimateSubmittedAt: daysAgo(9),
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
    poNumber: "PO-88220",
    authorizedAmount: 650,
    vendorEstimate: 612.4,
    estimateSubmittedAt: daysAgo(13),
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
    vendorEstimate: 4120,
    estimateSubmittedAt: daysAgo(16),
    invoiceNumber: "INV-55201",
    invoiceTotal: 4120,
    invoiceSubmittedAt: daysAgo(0),
    invoiceScanJobId: "SCAN-MOCK-001",
    invoiceScanStatus: "Processing",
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
    poNumber: "PO-87800",
    authorizedAmount: 1100,
    vendorEstimate: 980,
    estimateSubmittedAt: daysAgo(26),
    invoiceNumber: "INV-54880",
    invoiceTotal: 980,
    invoiceSubmittedAt: daysAgo(20),
    invoiceScanJobId: "SCAN-MOCK-000",
    invoiceScanStatus: "Completed",
    lastUpdatedAt: daysAgo(19),
  },
];

const orders: VendorRepairOrder[] = seedOrders.map((o) => ({ ...o }));

function findOrder(orderId: string): VendorRepairOrder {
  const order = orders.find((o) => o.orderId === orderId);
  if (!order) throw new Error(`Vendor repair order ${orderId} not found`);
  return order;
}

export function mockListShops(): TmtShop[] {
  return [...MOCK_SHOPS];
}

export function mockListVendorOrders(filters?: {
  vendorId?: string;
  shopId?: string;
  status?: VendorRoStatus | VendorRoStatus[];
}): VendorRepairOrder[] {
  let rows = [...orders];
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
  return { ...findOrder(orderId) };
}

export function mockCreateVendorOrder(
  input: CreateVendorOrderInput,
): VendorRepairOrder {
  const shop =
    MOCK_SHOPS.find((s) => s.shopId === input.shopId) ?? MOCK_SHOPS[0];
  const orderId = `VRO-${10050 + orders.length}`;
  const order: VendorRepairOrder = {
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
    lastUpdatedAt: new Date().toISOString(),
  };
  orders.unshift(order);
  return { ...order };
}

export function mockSubmitEstimate(
  input: SubmitEstimateInput,
): EstimateResult {
  const order = findOrder(input.orderId);
  const allowed: VendorRoStatus[] = [
    "Assigned",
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
  order.estimateLines = input.lines;
  order.estimateNotes = input.notes;
  order.estimateSubmittedAt = new Date().toISOString();
  order.status = "EstimateSubmitted";
  order.lastUpdatedAt = new Date().toISOString();

  const tmtPayload = {
    OrderID: order.orderId,
    VendorEstimate: estimateTotal,
    LaborTotal: input.laborTotal,
    PartsTotal: input.partsTotal,
    TaxTotal: input.taxTotal,
    EstimatedCompletionDate: input.estimatedCompletionDate,
    Notes: input.notes,
    Lines: input.lines.map((line, idx) => ({
      LineNumber: line.lineNumber ?? idx + 1,
      Description: line.description,
      LineType: line.lineType,
      Quantity: line.quantity,
      UnitPrice: line.unitPrice,
      VMRSCode: line.vmrsCode,
      Notes: line.notes,
    })),
  };

  return {
    success: true,
    mock: true,
    orderId: order.orderId,
    status: order.status,
    message: `Estimate $${estimateTotal.toFixed(2)} submitted for ${order.orderNumber}`,
    tmtPayload,
    rawResponse: { status: "EstimateSubmitted", orderId: order.orderId },
  };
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
  if (!allowed.includes(order.status) && order.status !== "InvoiceScanning") {
    // Allow re-upload from InvoicePending path primarily; also EstimateApproved/InProgress
    if (!allowed.includes(order.status)) {
      throw new Error(
        `Cannot upload invoice for order ${order.orderId} in status ${order.status}`,
      );
    }
  }

  const scanJobId = `SCAN-${randomUUID().slice(0, 8).toUpperCase()}`;
  order.invoiceNumber = input.invoiceNumber;
  order.invoiceTotal = input.invoiceTotal;
  order.invoiceSubmittedAt = new Date().toISOString();
  order.invoiceScanJobId = scanJobId;
  order.invoiceScanStatus = "Processing";
  order.status = "InvoiceScanning";
  order.lastUpdatedAt = new Date().toISOString();

  const tmtPayload = {
    OrderID: order.orderId,
    InvoiceNumber: input.invoiceNumber,
    InvoiceDate: input.invoiceDate,
    InvoiceTotal: input.invoiceTotal,
    FileName: input.fileName,
    ContentType: input.contentType,
    ContentLength: Math.round((input.fileContentBase64.length * 3) / 4),
    Target: "VendorInvoiceScanning",
    Notes: input.notes,
  };

  return {
    success: true,
    mock: true,
    orderId: order.orderId,
    scanJobId,
    status: order.status,
    scanStatus: "Processing",
    message: `Invoice ${input.invoiceNumber} queued for TMT vendor invoice scanning`,
    extractedFields: {
      invoiceNumber: input.invoiceNumber,
      invoiceTotal: input.invoiceTotal,
      invoiceDate: input.invoiceDate,
      vendorName: order.vendorName,
    },
    tmtPayload,
    rawResponse: { scanJobId, status: "Queued" },
  };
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
      ["Assigned", "EstimatePending", "EstimateRejected"].includes(o.status),
    ).length,
    awaitingApproval: rows.filter((o) => o.status === "EstimateSubmitted")
      .length,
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
