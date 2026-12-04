export type VendorRoStatus =
  | "Assigned"
  | "EstimatePending"
  | "EstimateSubmitted"
  | "EstimateApproved"
  | "EstimateRejected"
  | "InProgress"
  | "InvoicePending"
  | "InvoiceSubmitted"
  | "InvoiceScanning"
  | "Closed";

export interface TmtShop {
  shopId: string;
  name: string;
  region?: string;
}

export interface EstimateLine {
  lineNumber?: number;
  description: string;
  lineType: "Labor" | "Parts" | "Misc" | "Core" | "Tax";
  quantity: number;
  unitPrice: number;
  vmrsCode?: string;
  notes?: string;
}

export interface VendorRepairOrder {
  orderId: string;
  orderNumber: string;
  vendorId: string;
  vendorName: string;
  shopId: string;
  shopName: string;
  unitId: string;
  unitDescription?: string;
  vin?: string;
  meter?: number;
  status: VendorRoStatus;
  complaint: string;
  assignedAt: string;
  dueDate?: string;
  poNumber?: string;
  authorizedAmount?: number;
  vendorEstimate?: number;
  estimateSubmittedAt?: string;
  estimateLines?: EstimateLine[];
  estimateNotes?: string;
  invoiceNumber?: string;
  invoiceTotal?: number;
  invoiceSubmittedAt?: string;
  invoiceScanJobId?: string;
  invoiceScanStatus?: "Queued" | "Processing" | "Completed" | "Failed";
  lastUpdatedAt: string;
}

export interface DashboardSummary {
  shopId: string | "ALL";
  shopName: string;
  totalOpen: number;
  awaitingEstimate: number;
  awaitingApproval: number;
  inProgress: number;
  awaitingInvoice: number;
  scanning: number;
  closedThisMonth: number;
  estimateValueOpen: number;
  invoiceValuePending: number;
}

export interface HealthStatus {
  ok: boolean;
  mock: boolean;
  detail: string;
  service?: string;
}

export type AuthProtocol = "tmtPassword" | "portalToken" | "oidc";

export interface AuthProtocolInfo {
  id: AuthProtocol;
  label: string;
  description: string;
}

export interface VendorSession {
  sessionToken: string;
  vendorId: string;
  vendorName: string;
  protocol: AuthProtocol;
  shops: string[];
  expiresAt: string;
}

export type View = "dashboard" | "orders" | "detail";
