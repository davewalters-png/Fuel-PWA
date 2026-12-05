export type VendorRoStatus =
  | "Assigned"
  | "QuestionsOpen"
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
  laborHours?: number;
  vmrsCode?: string;
  notes?: string;
}

export interface OrderMessage {
  messageId: string;
  orderId: string;
  kind: "question" | "answer" | "note";
  authorRole: "vendor" | "shop";
  authorName: string;
  body: string;
  createdAt: string;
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
  standardRepairHours?: number;
  standardRepairSource?: string;
  vendorEstimate?: number;
  estimatedLaborHours?: number;
  estimateSubmittedAt?: string;
  estimateLines?: EstimateLine[];
  estimateNotes?: string;
  approvalStatus?: "Pending" | "Approved" | "Rejected";
  approvedAt?: string;
  approvedBy?: string;
  approvalNotes?: string;
  workStartedAt?: string;
  invoiceNumber?: string;
  invoiceTotal?: number;
  actualLaborHours?: number;
  invoiceSubmittedAt?: string;
  invoiceScanJobId?: string;
  invoiceScanStatus?: "Queued" | "Processing" | "Completed" | "Failed";
  messages?: OrderMessage[];
  openQuestionCount?: number;
  lastUpdatedAt: string;
}

export interface DashboardSummary {
  shopId: string | "ALL";
  shopName: string;
  totalOpen: number;
  awaitingEstimate: number;
  awaitingApproval: number;
  questionsOpen: number;
  inProgress: number;
  awaitingInvoice: number;
  scanning: number;
  closedThisMonth: number;
  estimateValueOpen: number;
  invoiceValuePending: number;
}

export interface VendorPerformanceRow {
  vendorId: string;
  vendorName: string;
  shopId: string | "ALL";
  shopName: string;
  ordersClosed: number;
  ordersOpen: number;
  avgEstimateAmount: number;
  avgInvoiceAmount: number;
  estimateVariancePct: number | null;
  avgEstimatedLaborHours: number | null;
  avgActualLaborHours: number | null;
  avgStandardRepairHours: number | null;
  srtVariancePct: number | null;
  estimateVsSrtPct: number | null;
  onTimeCompletionPct: number | null;
  questionsAsked: number;
  avgApprovalHours: number | null;
}

export interface HealthStatus {
  ok: boolean;
  mock: boolean;
  detail: string;
  service?: string;
}

export type AuthProtocol = "tmtPassword" | "portalToken" | "oidc";
export type PortalRole = "vendor" | "shop";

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
  portalRole: PortalRole;
  shops: string[];
  expiresAt: string;
}

export type View =
  | "dashboard"
  | "orders"
  | "detail"
  | "performance"
  | "approvals";
