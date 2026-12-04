import type {
  DashboardSummary,
  EstimateLine,
  HealthStatus,
  TmtShop,
  VendorRepairOrder,
} from "./types";

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      detail = body.error ?? body.message ?? detail;
    } catch {
      // keep status text
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthStatus> {
  return json(await fetch("/api/health"));
}

export async function fetchShops(): Promise<TmtShop[]> {
  const data = await json<{ shops: TmtShop[] }>(await fetch("/api/shops"));
  return data.shops;
}

export async function fetchOrders(params?: {
  shopId?: string;
  status?: string;
}): Promise<VendorRepairOrder[]> {
  const qs = new URLSearchParams();
  if (params?.shopId && params.shopId !== "ALL") qs.set("shopId", params.shopId);
  if (params?.status) qs.set("status", params.status);
  const path = qs.toString() ? `/api/orders?${qs}` : "/api/orders";
  const data = await json<{ orders: VendorRepairOrder[] }>(await fetch(path));
  return data.orders;
}

export async function fetchOrder(orderId: string): Promise<VendorRepairOrder> {
  const data = await json<{ order: VendorRepairOrder }>(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}`),
  );
  return data.order;
}

export async function postVendorOrder(body: {
  vendorId: string;
  vendorName?: string;
  shopId: string;
  unitId: string;
  unitDescription?: string;
  complaint: string;
  dueDate?: string;
  poNumber?: string;
  authorizedAmount?: number;
}): Promise<VendorRepairOrder> {
  const data = await json<{ order: VendorRepairOrder }>(
    await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
    notes?: string;
    lines: EstimateLine[];
    estimatedCompletionDate?: string;
  },
) {
  return json(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/estimate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function uploadInvoice(
  orderId: string,
  body: {
    invoiceNumber: string;
    invoiceDate: string;
    invoiceTotal: number;
    fileName: string;
    fileContentBase64: string;
    contentType: string;
    notes?: string;
  },
) {
  return json(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/invoice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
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
    await fetch(`/api/dashboard${qs}`),
  );
  return data.summaries;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error ?? new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}
