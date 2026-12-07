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
  partNumber?: string;
  vmrsCode?: string;
  notes?: string;
}

export interface InvoiceAuditFinding {
  findingId: string;
  category:
    | "parts_pricing"
    | "labor_region"
    | "labor_srt"
    | "duplicate_parts"
    | "estimate_variance"
    | "authorization"
    | "other";
  severity: "info" | "low" | "medium" | "high";
  title: string;
  detail: string;
  amountImpact?: number;
  lineRef?: string;
  evidence?: string[];
}

export interface InvoiceAuditRecommendation {
  recommendationId: string;
  priority: "low" | "medium" | "high";
  action: string;
  relatedFindingIds?: string[];
}

export interface InvoiceAuditResult {
  auditId: string;
  orderId: string;
  invoiceNumber?: string;
  createdAt: string;
  requestedBy?: string;
  engine: "rules+ai-assist" | "openai" | "rules";
  mock: boolean;
  verdict:
    | "Approve for payment"
    | "Approve with exceptions"
    | "Hold for correction";
  openAmount: number;
  region?: string;
  regionalLaborRate?: number;
  summary: string;
  findings: InvoiceAuditFinding[];
  recommendations: InvoiceAuditRecommendation[];
  checksRun: string[];
  checksSkipped: string[];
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
  invoiceAudit?: InvoiceAuditResult;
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
  | "approvals"
  | "invoices";
