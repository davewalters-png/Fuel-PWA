import { toTmtFuelTicket } from "./mapper.js";
import {
  MOCK_UNITS,
  mockCreateFuelTicket,
  mockGetTicket,
  mockListTickets,
} from "./mock-store.js";
import { PRODUCT_CATALOG } from "./products.js";
import {
  FuelingTransactionSchema,
  type FuelTicketResult,
  type FuelingTransaction,
  type TmtClientConfig,
  type TmtUnitSummary,
} from "./types.js";
import {
  ApprovalDecisionSchema,
  InvoiceUploadSchema,
  OrderMessageSchema,
  RunInvoiceAuditSchema,
  SubmitEstimateSchema,
  type ApprovalDecisionInput,
  type CreateVendorOrderInput,
  type DashboardSummary,
  type EstimateResult,
  type InvoiceAuditResult,
  type InvoiceScanResult,
  type InvoiceUploadInput,
  type OrderMessage,
  type OrderMessageInput,
  type RunInvoiceAuditInput,
  type SubmitEstimateInput,
  type TmtShop,
  type VendorPerformanceRow,
  type VendorRepairOrder,
  type VendorRoStatus,
} from "./vendor-types.js";
import {
  maybeEnrichAuditNarrative,
  runDeterministicInvoiceAudit,
} from "./vendor-invoice-audit.js";
import {
  mockApproveEstimate,
  mockCreateVendorOrder,
  mockDashboard,
  mockGetVendorOrder,
  mockListShops,
  mockListVendorOrders,
  mockMarkInvoicePending,
  mockPostMessage,
  mockRunInvoiceAudit,
  mockStartWork,
  mockSubmitEstimate,
  mockUploadInvoice,
  mockVendorPerformance,
} from "./vendor-mock-store.js";
import {
  VendorLoginSchema,
  createAuthenticatedSession,
  getSession,
  listDemoCredentials,
  mockAuthenticateVendor,
  protocolLabel,
  revokeSession,
  type VendorAuthResult,
  type VendorLoginInput,
  type VendorSession,
} from "./vendor-auth.js";

export class TmtClient {
  private token?: string;
  private tokenExpiresAt = 0;

  constructor(private readonly config: TmtClientConfig) {}

  get isMock(): boolean {
    return Boolean(
      this.config.mock ||
        !this.config.baseUrl ||
        this.config.baseUrl.includes("your-tmt-server"),
    );
  }

  listProducts() {
    return PRODUCT_CATALOG;
  }

  async health(): Promise<{ ok: boolean; mock: boolean; detail: string }> {
    if (this.isMock) {
      return {
        ok: true,
        mock: true,
        detail: "Mock TMT mode — no live Integration Toolkit calls",
      };
    }
    try {
      const res = await this.request("GET", "/System/Health");
      return { ok: true, mock: false, detail: JSON.stringify(res) };
    } catch (err) {
      return {
        ok: false,
        mock: false,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async searchUnits(query?: string): Promise<TmtUnitSummary[]> {
    if (this.isMock) {
      const q = (query ?? "").trim().toLowerCase();
      if (!q) return MOCK_UNITS;
      return MOCK_UNITS.filter(
        (u) =>
          u.unitId.toLowerCase().includes(q) ||
          u.description?.toLowerCase().includes(q) ||
          u.licensePlate?.toLowerCase().includes(q),
      );
    }

    const path = query
      ? `/System/Unit?search=${encodeURIComponent(query)}`
      : "/System/Unit";
    const data = (await this.request("GET", path)) as unknown;
    return normalizeUnits(data);
  }

  async createFuelTicketFromTransaction(
    input: FuelingTransaction,
  ): Promise<FuelTicketResult> {
    const tx = FuelingTransactionSchema.parse(input);
    const payload = toTmtFuelTicket(tx);

    if (this.isMock) {
      return mockCreateFuelTicket(payload);
    }

    const raw = await this.request(
      "POST",
      "/Fleet_ServiceCenter/FuelTicket",
      payload,
    );
    const ticketId = extractTicketId(raw);
    return {
      success: true,
      mock: false,
      ticketId,
      externalReference: payload.ExternalReference ?? "",
      message: ticketId
        ? `Fuel ticket ${ticketId} created in TMT`
        : "Fuel ticket posted to TMT",
      tmtPayload: payload,
      rawResponse: raw,
    };
  }

  listMockTickets(limit = 50) {
    return mockListTickets(limit);
  }

  getMockTicket(ticketId: string) {
    return mockGetTicket(ticketId);
  }

  // --- Vendor authentication ---

  listDemoVendorLogins() {
    return listDemoCredentials();
  }

  getVendorSession(sessionToken?: string | null): VendorSession | null {
    return getSession(sessionToken);
  }

  logoutVendor(sessionToken?: string | null): void {
    revokeSession(sessionToken);
  }

  async authenticateVendor(
    input: VendorLoginInput,
  ): Promise<VendorAuthResult> {
    const parsed = VendorLoginSchema.parse(input);

    if (this.isMock) {
      return mockAuthenticateVendor(parsed);
    }

    if (parsed.protocol === "oidc") {
      return {
        success: false,
        mock: false,
        message:
          "Configure OIDC_ISSUER / OIDC_CLIENT_ID for enterprise SSO, then complete the IdP redirect.",
      };
    }

    // Live path: validate against TMT Integration Toolkit vendor credentials.
    try {
      const payload = {
        VendorID: parsed.vendorId,
        Password: parsed.password,
        AuthProtocol:
          parsed.protocol === "portalToken" ? "PortalToken" : "VendorPassword",
      };
      const raw = await this.request(
        "POST",
        "/Fleet_ServiceCenter/VendorAuthenticate",
        payload,
      );
      const obj = (raw ?? {}) as Record<string, unknown>;
      const ok =
        obj.Success === true ||
        obj.success === true ||
        obj.Authenticated === true ||
        typeof obj.access_token === "string";
      if (!ok) {
        return {
          success: false,
          mock: false,
          message: String(
            obj.Message ??
              obj.message ??
              `Authentication failed via ${protocolLabel(parsed.protocol)}`,
          ),
        };
      }

      const vendorName = String(
        obj.VendorName ?? obj.vendorName ?? parsed.vendorId,
      );
      const shops = Array.isArray(obj.Shops)
        ? (obj.Shops as unknown[]).map(String)
        : Array.isArray(obj.shops)
          ? (obj.shops as unknown[]).map(String)
          : [];
      return createAuthenticatedSession({
        vendorId: parsed.vendorId,
        vendorName,
        protocol: parsed.protocol,
        shops,
        mock: false,
      });
    } catch (err) {
      return {
        success: false,
        mock: false,
        message:
          err instanceof Error
            ? err.message
            : `TMT authentication failed (${protocolLabel(parsed.protocol)})`,
      };
    }
  }

  // --- Vendor repair order / estimate / invoice scanning ---

  async listShops(): Promise<TmtShop[]> {
    if (this.isMock) return mockListShops();
    const data = await this.request("GET", "/System/Shop");
    return normalizeShops(data);
  }

  async listVendorOrders(filters?: {
    vendorId?: string;
    shopId?: string;
    status?: VendorRoStatus | VendorRoStatus[];
  }): Promise<VendorRepairOrder[]> {
    if (this.isMock) return mockListVendorOrders(filters);

    const params = new URLSearchParams();
    if (filters?.vendorId) params.set("vendorId", filters.vendorId);
    if (filters?.shopId && filters.shopId !== "ALL") {
      params.set("shopId", filters.shopId);
    }
    if (filters?.status) {
      const statuses = Array.isArray(filters.status)
        ? filters.status
        : [filters.status];
      params.set("status", statuses.join(","));
    }
    const qs = params.toString();
    const path = qs
      ? `/Fleet_ServiceCenter/Order?${qs}`
      : "/Fleet_ServiceCenter/Order";
    const data = await this.request("GET", path);
    return normalizeVendorOrders(data);
  }

  async getVendorOrder(orderId: string): Promise<VendorRepairOrder> {
    if (this.isMock) return mockGetVendorOrder(orderId);
    const data = await this.request(
      "GET",
      `/Fleet_ServiceCenter/Order/${encodeURIComponent(orderId)}`,
    );
    const rows = normalizeVendorOrders(data);
    if (!rows.length) throw new Error(`Vendor repair order ${orderId} not found`);
    return rows[0];
  }

  async createVendorOrder(
    input: CreateVendorOrderInput,
  ): Promise<VendorRepairOrder> {
    if (this.isMock) return mockCreateVendorOrder(input);

    const payload = {
      VendorID: input.vendorId,
      ShopID: input.shopId,
      UnitID: input.unitId,
      Complaint: input.complaint,
      DueDate: input.dueDate,
      PONumber: input.poNumber,
      AuthorizedAmount: input.authorizedAmount,
      RemitToVendor: input.vendorId,
      OrderType: "Vendor",
    };
    const raw = await this.request(
      "POST",
      "/Fleet_ServiceCenter/Order",
      payload,
    );
    const rows = normalizeVendorOrders(raw);
    if (rows.length) return rows[0];
    return {
      orderId: String(
        (raw as { OrderID?: string; orderId?: string })?.OrderID ??
          (raw as { orderId?: string })?.orderId ??
          "UNKNOWN",
      ),
      orderNumber: String(
        (raw as { OrderNumber?: string })?.OrderNumber ?? "UNKNOWN",
      ),
      vendorId: input.vendorId,
      vendorName: input.vendorName ?? input.vendorId,
      shopId: input.shopId,
      shopName: input.shopName ?? input.shopId,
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
  }

  async submitEstimate(input: SubmitEstimateInput): Promise<EstimateResult> {
    const parsed = SubmitEstimateSchema.parse(input);
    if (this.isMock) return mockSubmitEstimate(parsed);

    const payload = {
      OrderID: parsed.orderId,
      VendorEstimate: parsed.estimateTotal,
      LaborTotal: parsed.laborTotal,
      PartsTotal: parsed.partsTotal,
      TaxTotal: parsed.taxTotal,
      Notes: parsed.notes,
      EstimatedCompletionDate: parsed.estimatedCompletionDate,
      Lines: parsed.lines.map((line, idx) => ({
        LineNumber: line.lineNumber ?? idx + 1,
        Description: line.description,
        LineType: line.lineType,
        Quantity: line.quantity,
        UnitPrice: line.unitPrice,
        VMRSCode: line.vmrsCode,
        Notes: line.notes,
      })),
    };

    try {
      const raw = await this.request(
        "POST",
        "/Fleet_ServiceCenter/Order/VendorEstimate",
        payload,
      );
      return {
        success: true,
        mock: false,
        orderId: parsed.orderId,
        status: "EstimateSubmitted",
        message: `Estimate submitted to TMT for order ${parsed.orderId}`,
        tmtPayload: payload,
        rawResponse: raw,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const exceeded = message.includes("417") || message.includes("exceeded");
      return {
        success: false,
        mock: false,
        orderId: parsed.orderId,
        status: "EstimatePending",
        message: exceeded
          ? "The vendor estimate is exceeded."
          : message,
        tmtPayload: payload,
      };
    }
  }

  async uploadInvoiceForScanning(
    input: InvoiceUploadInput,
  ): Promise<InvoiceScanResult> {
    const parsed = InvoiceUploadSchema.parse(input);
    if (this.isMock) return mockUploadInvoice(parsed);

    const payload = {
      OrderID: parsed.orderId,
      InvoiceNumber: parsed.invoiceNumber,
      InvoiceDate: parsed.invoiceDate,
      InvoiceTotal: parsed.invoiceTotal,
      FileName: parsed.fileName,
      ContentType: parsed.contentType,
      FileContentBase64: parsed.fileContentBase64,
      Notes: parsed.notes,
      Target: "VendorInvoiceScanning",
      RunAiAudit: Boolean(parsed.runAiAudit),
    };

    const raw = await this.request(
      "POST",
      "/Fleet_ServiceCenter/VendorInvoiceScan",
      payload,
    );
    const scanJobId = extractScanJobId(raw) ?? `SCAN-${Date.now()}`;
    if (parsed.runAiAudit) {
      try {
        await this.runInvoiceAudit({
          orderId: parsed.orderId,
          enrichWithLlm: true,
        });
      } catch {
        // Scan still succeeds even if optional audit fails.
      }
    }
    return {
      success: true,
      mock: false,
      orderId: parsed.orderId,
      scanJobId,
      status: "InvoiceScanning",
      scanStatus: "Queued",
      message: parsed.runAiAudit
        ? `Invoice sent to TMT scanning with AI audit (${scanJobId})`
        : `Invoice sent to TMT vendor invoice scanning (${scanJobId})`,
      tmtPayload: { ...payload, FileContentBase64: "[omitted]" },
      rawResponse: raw,
    };
  }

  async runInvoiceAudit(
    input: RunInvoiceAuditInput & { requestedBy?: string },
  ): Promise<{ order: VendorRepairOrder; audit: InvoiceAuditResult }> {
    const parsed = RunInvoiceAuditSchema.parse(input);
    if (this.isMock) {
      return mockRunInvoiceAudit({ ...parsed, requestedBy: input.requestedBy });
    }

    const order = await this.getVendorOrder(parsed.orderId);
    let audit = runDeterministicInvoiceAudit(order, {
      lines: parsed.lines,
      requestedBy: input.requestedBy,
    });
    if (parsed.enrichWithLlm !== false) {
      audit = await maybeEnrichAuditNarrative(audit, order);
    }

    try {
      await this.request(
        "POST",
        `/Fleet_ServiceCenter/Order/${encodeURIComponent(parsed.orderId)}/InvoiceAudit`,
        {
          Audit: audit,
          RequestedBy: input.requestedBy,
        },
      );
    } catch {
      // Persist best-effort; portal still returns the audit result.
    }

    return {
      order: { ...order, invoiceAudit: audit },
      audit,
    };
  }

  async getDashboard(shopId?: string): Promise<DashboardSummary[]> {
    if (this.isMock) return mockDashboard(shopId);

    const orders = await this.listVendorOrders({
      shopId: shopId && shopId !== "ALL" ? shopId : undefined,
    });
    return aggregateDashboard(orders, shopId);
  }

  async postOrderMessage(
    input: OrderMessageInput & {
      authorRole: "vendor" | "shop";
      authorName: string;
    },
  ): Promise<OrderMessage> {
    const parsed = OrderMessageSchema.parse(input);
    if (this.isMock) {
      return mockPostMessage({ ...parsed, ...input });
    }
    const raw = await this.request(
      "POST",
      `/Fleet_ServiceCenter/Order/${encodeURIComponent(parsed.orderId)}/Message`,
      {
        Kind: parsed.kind,
        Body: parsed.body,
        AuthorRole: input.authorRole,
        AuthorName: input.authorName,
      },
    );
    const obj = (raw ?? {}) as Record<string, unknown>;
    return {
      messageId: String(obj.MessageID ?? obj.messageId ?? `MSG-${Date.now()}`),
      orderId: parsed.orderId,
      kind: parsed.kind,
      authorRole: input.authorRole,
      authorName: input.authorName,
      body: parsed.body,
      createdAt: new Date().toISOString(),
    };
  }

  async decideEstimateApproval(input: ApprovalDecisionInput): Promise<{
    success: boolean;
    order: VendorRepairOrder;
    message: string;
  }> {
    const parsed = ApprovalDecisionSchema.parse(input);
    if (this.isMock) return mockApproveEstimate(parsed);
    await this.request(
      "POST",
      `/Fleet_ServiceCenter/Order/${encodeURIComponent(parsed.orderId)}/VendorEstimateApproval`,
      {
        Decision: parsed.decision,
        Notes: parsed.notes,
        ApprovedBy: parsed.approvedBy,
      },
    );
    const order = await this.getVendorOrder(parsed.orderId);
    return {
      success: true,
      order,
      message:
        parsed.decision === "approve"
          ? `${order.orderNumber} approved`
          : `${order.orderNumber} rejected`,
    };
  }

  async startVendorWork(orderId: string): Promise<VendorRepairOrder> {
    if (this.isMock) return mockStartWork(orderId);
    await this.request(
      "POST",
      `/Fleet_ServiceCenter/Order/${encodeURIComponent(orderId)}/StartWork`,
      {},
    );
    return this.getVendorOrder(orderId);
  }

  async markReadyForInvoice(orderId: string): Promise<VendorRepairOrder> {
    if (this.isMock) return mockMarkInvoicePending(orderId);
    await this.request(
      "POST",
      `/Fleet_ServiceCenter/Order/${encodeURIComponent(orderId)}/ReadyForInvoice`,
      {},
    );
    return this.getVendorOrder(orderId);
  }

  async getVendorPerformance(filters?: {
    shopId?: string;
    vendorId?: string;
  }): Promise<VendorPerformanceRow[]> {
    if (this.isMock) return mockVendorPerformance(filters);
    const data = await this.request(
      "GET",
      `/Fleet_ServiceCenter/VendorPerformance?shopId=${encodeURIComponent(filters?.shopId ?? "ALL")}`,
    );
    return Array.isArray(data) ? (data as VendorPerformanceRow[]) : [];
  }

  private async request(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<unknown> {
    const url = `${trimSlash(this.config.baseUrl)}${path.startsWith("/") ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };

    const auth = await this.getAuthHeader();
    if (auth) headers.Authorization = auth;

    const res = await fetch(url, {
      method,
      headers,
      body: body == null ? undefined : JSON.stringify(body),
    });

    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // keep raw text
    }

    if (!res.ok) {
      throw new Error(
        `TMT ${method} ${path} failed (${res.status}): ${typeof parsed === "string" ? parsed : JSON.stringify(parsed)}`,
      );
    }
    return parsed;
  }

  private async getAuthHeader(): Promise<string | undefined> {
    if (!this.config.username || !this.config.password) {
      return undefined;
    }

    // Prefer OAuth token when available; fall back to basic auth.
    try {
      if (!this.token || Date.now() >= this.tokenExpiresAt) {
        const tokenUrl = `${trimSlash(this.config.baseUrl)}/OAuth/Token`;
        const res = await fetch(tokenUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            username: this.config.username,
            password: this.config.password,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            access_token?: string;
            expires_in?: number;
          };
          if (data.access_token) {
            this.token = data.access_token;
            this.tokenExpiresAt =
              Date.now() + Math.max(30, (data.expires_in ?? 3600) - 60) * 1000;
          }
        }
      }
      if (this.token) return `Bearer ${this.token}`;
    } catch {
      // fall through to basic
    }

    const basic = Buffer.from(
      `${this.config.username}:${this.config.password}`,
    ).toString("base64");
    return `Basic ${basic}`;
  }
}

export function createTmtClientFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): TmtClient {
  const mockFlag = (env.TMT_MOCK ?? "true").toLowerCase();
  return new TmtClient({
    baseUrl: env.TMT_BASE_URL ?? "",
    username: env.TMT_USERNAME,
    password: env.TMT_PASSWORD,
    mock: mockFlag === "true" || mockFlag === "1",
  });
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function extractTicketId(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  for (const key of [
    "TicketID",
    "ticketId",
    "FuelTicketID",
    "Id",
    "ID",
    "DocumentNumber",
  ]) {
    const val = obj[key];
    if (typeof val === "string" || typeof val === "number") return String(val);
  }
  return undefined;
}

function normalizeUnits(data: unknown): TmtUnitSummary[] {
  const rows = Array.isArray(data)
    ? data
    : data && typeof data === "object" && Array.isArray((data as { value?: unknown }).value)
      ? ((data as { value: unknown[] }).value)
      : data && typeof data === "object" && Array.isArray((data as { Units?: unknown }).Units)
        ? ((data as { Units: unknown[] }).Units)
        : [];

  return rows.map((row) => {
    const r = row as Record<string, unknown>;
    return {
      unitId: String(r.UnitID ?? r.unitId ?? r.UnitNumber ?? r.id ?? ""),
      description:
        typeof r.Description === "string"
          ? r.Description
          : typeof r.description === "string"
            ? r.description
            : undefined,
      licensePlate:
        typeof r.LicensePlate === "string"
          ? r.LicensePlate
          : typeof r.licensePlate === "string"
            ? r.licensePlate
            : undefined,
      meter:
        typeof r.Meter === "number"
          ? r.Meter
          : typeof r.meter === "number"
            ? r.meter
            : undefined,
      hourMeter:
        typeof r.HourMeter === "number"
          ? r.HourMeter
          : typeof r.hourMeter === "number"
            ? r.hourMeter
            : undefined,
    };
  }).filter((u) => u.unitId);
}

function asRows(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of ["value", "Orders", "orders", "Shops", "shops", "Items"]) {
      if (Array.isArray(obj[key])) return obj[key] as Record<string, unknown>[];
    }
  }
  if (data && typeof data === "object") return [data as Record<string, unknown>];
  return [];
}

function normalizeShops(data: unknown): TmtShop[] {
  return asRows(data)
    .map((r) => ({
      shopId: String(r.ShopID ?? r.shopId ?? r.Id ?? ""),
      name: String(r.Name ?? r.name ?? r.ShopName ?? r.shopId ?? ""),
      region:
        typeof r.Region === "string"
          ? r.Region
          : typeof r.region === "string"
            ? r.region
            : undefined,
    }))
    .filter((s) => s.shopId);
}

function normalizeVendorOrders(data: unknown): VendorRepairOrder[] {
  return asRows(data)
    .map((r) => {
      const statusRaw = String(r.Status ?? r.status ?? "Assigned");
      const status = (
        [
          "Assigned",
          "QuestionsOpen",
          "EstimatePending",
          "EstimateSubmitted",
          "EstimateApproved",
          "EstimateRejected",
          "InProgress",
          "InvoicePending",
          "InvoiceSubmitted",
          "InvoiceScanning",
          "Closed",
        ].includes(statusRaw)
          ? statusRaw
          : "Assigned"
      ) as VendorRoStatus;

      return {
        orderId: String(r.OrderID ?? r.orderId ?? r.Id ?? ""),
        orderNumber: String(
          r.OrderNumber ?? r.orderNumber ?? r.OrderID ?? r.orderId ?? "",
        ),
        vendorId: String(r.VendorID ?? r.vendorId ?? ""),
        vendorName: String(r.VendorName ?? r.vendorName ?? r.VendorID ?? ""),
        shopId: String(r.ShopID ?? r.shopId ?? ""),
        shopName: String(r.ShopName ?? r.shopName ?? r.ShopID ?? ""),
        unitId: String(r.UnitID ?? r.unitId ?? ""),
        unitDescription:
          typeof r.UnitDescription === "string"
            ? r.UnitDescription
            : typeof r.unitDescription === "string"
              ? r.unitDescription
              : undefined,
        vin: typeof r.VIN === "string" ? r.VIN : typeof r.vin === "string" ? r.vin : undefined,
        meter:
          typeof r.Meter === "number"
            ? r.Meter
            : typeof r.meter === "number"
              ? r.meter
              : undefined,
        status,
        complaint: String(r.Complaint ?? r.complaint ?? ""),
        assignedAt: String(
          r.AssignedAt ?? r.assignedAt ?? r.CreatedAt ?? new Date().toISOString(),
        ),
        dueDate:
          typeof r.DueDate === "string"
            ? r.DueDate
            : typeof r.dueDate === "string"
              ? r.dueDate
              : undefined,
        poNumber:
          typeof r.PONumber === "string"
            ? r.PONumber
            : typeof r.poNumber === "string"
              ? r.poNumber
              : undefined,
        authorizedAmount:
          typeof r.AuthorizedAmount === "number"
            ? r.AuthorizedAmount
            : typeof r.authorizedAmount === "number"
              ? r.authorizedAmount
              : undefined,
        vendorEstimate:
          typeof r.VendorEstimate === "number"
            ? r.VendorEstimate
            : typeof r.vendorEstimate === "number"
              ? r.vendorEstimate
              : undefined,
        lastUpdatedAt: String(
          r.LastUpdatedAt ??
            r.lastUpdatedAt ??
            r.ModifiedAt ??
            new Date().toISOString(),
        ),
      } satisfies VendorRepairOrder;
    })
    .filter((o) => o.orderId);
}

function extractScanJobId(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  for (const key of ["ScanJobID", "scanJobId", "JobID", "Id", "ID"]) {
    const val = obj[key];
    if (typeof val === "string" || typeof val === "number") return String(val);
  }
  return undefined;
}

function aggregateDashboard(
  orders: VendorRepairOrder[],
  shopId?: string,
): DashboardSummary[] {
  const filter = shopId && shopId !== "ALL" ? shopId : undefined;
  const scoped = filter ? orders.filter((o) => o.shopId === filter) : orders;
  const shops = new Map<string, { name: string; rows: VendorRepairOrder[] }>();
  for (const order of scoped) {
    const entry = shops.get(order.shopId) ?? {
      name: order.shopName,
      rows: [],
    };
    entry.rows.push(order);
    shops.set(order.shopId, entry);
  }

  const out: DashboardSummary[] = [];
  if (!filter) {
    out.push(rollup("ALL", "All shops", scoped));
  }
  for (const [id, { name, rows }] of shops) {
    out.push(rollup(id, name, rows));
  }
  return out;
}

function rollup(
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
