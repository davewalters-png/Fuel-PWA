import type {
  AuthProtocol,
  AuthProtocolInfo,
  DashboardSummary,
  EstimateLine,
  HealthStatus,
  PortalRole,
  TmtShop,
  VendorPerformanceRow,
  VendorRepairOrder,
  VendorSession,
} from "./types";

const SESSION_KEY = "tmt-vendor-session";

export function loadStoredSession(): VendorSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as VendorSession;
    if (!session.portalRole) session.portalRole = "vendor";
    return session;
  } catch {
    return null;
  }
}

export function storeSession(session: VendorSession | null): void {
  if (!session) {
    sessionStorage.removeItem(SESSION_KEY);
    return;
  }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function authHeaders(extra?: HeadersInit): HeadersInit {
  const session = loadStoredSession();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (extra) {
    const e = new Headers(extra);
    e.forEach((value, key) => {
      headers[key] = value;
    });
  }
  if (session?.sessionToken) {
    headers.Authorization = `Bearer ${session.sessionToken}`;
  }
  return headers;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      detail = body.error ?? body.message ?? detail;
    } catch {
      // keep
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthStatus> {
  return json(await fetch("/api/health"));
}

export async function fetchAuthProtocols(): Promise<{
  protocols: AuthProtocolInfo[];
  demoVendors: Array<{
    vendorId: string;
    vendorName: string;
    portalRole?: PortalRole;
    protocolHints: string[];
  }>;
  mock: boolean;
}> {
  return json(await fetch("/api/auth/protocols"));
}

export async function loginVendor(body: {
  vendorId: string;
  password: string;
  protocol: AuthProtocol;
  portalRole: PortalRole;
}): Promise<{ success: boolean; message: string; session?: VendorSession }> {
  const data = await json<{
    success: boolean;
    message: string;
    session?: VendorSession;
  }>(
    await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  if (data.success && data.session) storeSession(data.session);
  return data;
}

export async function fetchMe(): Promise<VendorSession | null> {
  if (!loadStoredSession()) return null;
  try {
    const data = await json<{ session: VendorSession }>(
      await fetch("/api/auth/me", { headers: authHeaders() }),
    );
    storeSession(data.session);
    return data.session;
  } catch {
    storeSession(null);
    return null;
  }
}

export async function logoutVendor(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: authHeaders(),
    });
  } finally {
    storeSession(null);
  }
}

export async function fetchShops(): Promise<TmtShop[]> {
  const data = await json<{ shops: TmtShop[] }>(
    await fetch("/api/shops", { headers: authHeaders() }),
  );
  return data.shops;
}

export async function fetchOrders(params?: {
  shopId?: string;
  status?: string;
  vendorId?: string;
}): Promise<VendorRepairOrder[]> {
  const qs = new URLSearchParams();
  if (params?.shopId && params.shopId !== "ALL") qs.set("shopId", params.shopId);
  if (params?.status) qs.set("status", params.status);
  if (params?.vendorId) qs.set("vendorId", params.vendorId);
  const path = qs.toString() ? `/api/orders?${qs}` : "/api/orders";
  const data = await json<{ orders: VendorRepairOrder[] }>(
    await fetch(path, { headers: authHeaders() }),
  );
  return data.orders;
}

export async function fetchOrder(orderId: string): Promise<VendorRepairOrder> {
  const data = await json<{ order: VendorRepairOrder }>(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
      headers: authHeaders(),
    }),
  );
  return data.order;
}

export async function postVendorOrder(body: {
  shopId: string;
  unitId: string;
  unitDescription?: string;
  complaint: string;
  dueDate?: string;
  poNumber?: string;
  authorizedAmount?: number;
  vendorId?: string;
  vendorName?: string;
  standardRepairHours?: number;
  standardRepairSource?: string;
}): Promise<VendorRepairOrder> {
  const data = await json<{ order: VendorRepairOrder }>(
    await fetch("/api/orders", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    }),
  );
  return data.order;
}

export async function submitEstimate(
  orderId: string,
  body: {
    estimateTotal: number;
    laborTotal?: number;
    partsTotal?: number;
    taxTotal?: number;
    estimatedLaborHours?: number;
    notes?: string;
    lines: EstimateLine[];
    estimatedCompletionDate?: string;
  },
) {
  return json(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/estimate`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    }),
  );
}

export async function postOrderMessage(
  orderId: string,
  body: { body: string; kind?: "question" | "answer" | "note" },
) {
  return json<{
    message: unknown;
    order: VendorRepairOrder;
  }>(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/messages`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    }),
  );
}

export async function decideApproval(
  orderId: string,
  body: { decision: "approve" | "reject"; notes?: string },
) {
  return json<{
    success: boolean;
    message: string;
    order: VendorRepairOrder;
  }>(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/approval`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    }),
  );
}

export async function startWork(orderId: string) {
  return json<{ order: VendorRepairOrder }>(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/start-work`, {
      method: "POST",
      headers: authHeaders(),
    }),
  );
}

export async function readyForInvoice(orderId: string) {
  return json<{ order: VendorRepairOrder }>(
    await fetch(
      `/api/orders/${encodeURIComponent(orderId)}/ready-for-invoice`,
      { method: "POST", headers: authHeaders() },
    ),
  );
}

export async function uploadInvoice(
  orderId: string,
  body: {
    invoiceNumber: string;
    invoiceDate: string;
    invoiceTotal: number;
    actualLaborHours?: number;
    fileName: string;
    fileContentBase64: string;
    contentType: string;
    notes?: string;
    runAiAudit?: boolean;
  },
) {
  return json(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/invoice`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    }),
  );
}

export async function runInvoiceAudit(
  orderId: string,
  body?: { enrichWithLlm?: boolean },
) {
  return json<{
    order: import("./types").VendorRepairOrder;
    audit: import("./types").InvoiceAuditResult;
  }>(
    await fetch(
      `/api/orders/${encodeURIComponent(orderId)}/invoice-audit`,
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body ?? { enrichWithLlm: true }),
      },
    ),
  );
}

export async function fetchDashboard(
  shopId?: string,
): Promise<DashboardSummary[]> {
  const qs =
    shopId && shopId !== "ALL"
      ? `?shopId=${encodeURIComponent(shopId)}`
      : "";
  const data = await json<{ summaries: DashboardSummary[] }>(
    await fetch(`/api/dashboard${qs}`, { headers: authHeaders() }),
  );
  return data.summaries;
}

export async function fetchPerformance(params?: {
  shopId?: string;
  vendorId?: string;
}): Promise<VendorPerformanceRow[]> {
  const qs = new URLSearchParams();
  if (params?.shopId && params.shopId !== "ALL") qs.set("shopId", params.shopId);
  if (params?.vendorId) qs.set("vendorId", params.vendorId);
  const path = qs.toString() ? `/api/performance?${qs}` : "/api/performance";
  const data = await json<{ rows: VendorPerformanceRow[] }>(
    await fetch(path, { headers: authHeaders() }),
  );
  return data.rows;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.includes(",") ? result.split(",")[1] : result);
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}
