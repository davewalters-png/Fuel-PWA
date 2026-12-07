import { z } from "zod";

/** Lifecycle of a vendor repair order in the portal */
export const VendorRoStatusSchema = z.enum([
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
]);

export type VendorRoStatus = z.infer<typeof VendorRoStatusSchema>;

export const EstimateLineSchema = z.object({
  lineNumber: z.number().int().positive().optional(),
  description: z.string().min(1).max(500),
  lineType: z.enum(["Labor", "Parts", "Misc", "Core", "Tax"]).default("Labor"),
  quantity: z.number().nonnegative(),
  unitPrice: z.number().nonnegative(),
  /** Labor hours when lineType is Labor (quantity may also be hours) */
  laborHours: z.number().nonnegative().optional(),
  partNumber: z.string().max(64).optional(),
  vmrsCode: z.string().max(20).optional(),
  notes: z.string().max(1000).optional(),
});

export type EstimateLine = z.infer<typeof EstimateLineSchema>;

export const SubmitEstimateSchema = z.object({
  orderId: z.string().min(1),
  estimateTotal: z.number().nonnegative(),
  laborTotal: z.number().nonnegative().optional(),
  partsTotal: z.number().nonnegative().optional(),
  taxTotal: z.number().nonnegative().optional(),
  estimatedLaborHours: z.number().nonnegative().optional(),
  notes: z.string().max(2000).optional(),
  lines: z.array(EstimateLineSchema).min(1),
  estimatedCompletionDate: z.string().optional(),
});

export type SubmitEstimateInput = z.infer<typeof SubmitEstimateSchema>;

export const InvoiceUploadSchema = z.object({
  orderId: z.string().min(1),
  invoiceNumber: z.string().min(1).max(64),
  invoiceDate: z.string().min(8),
  invoiceTotal: z.number().nonnegative(),
  actualLaborHours: z.number().nonnegative().optional(),
  fileName: z.string().min(1),
  fileContentBase64: z.string().min(1),
  contentType: z
    .string()
    .default("application/pdf")
    .or(z.literal("application/pdf"))
    .or(z.literal("image/png"))
    .or(z.literal("image/jpeg")),
  notes: z.string().max(2000).optional(),
  /** When true, run AI invoice audit after queueing the scan (manual opt-in). */
  runAiAudit: z.boolean().optional().default(false),
});

export type InvoiceUploadInput = z.infer<typeof InvoiceUploadSchema>;

export const RunInvoiceAuditSchema = z.object({
  orderId: z.string().min(1),
  /** Optional billed lines override; defaults to estimate/invoice lines on the order */
  lines: z.array(EstimateLineSchema).optional(),
  enrichWithLlm: z.boolean().optional().default(true),
});

export type RunInvoiceAuditInput = z.infer<typeof RunInvoiceAuditSchema>;

export const InvoiceAuditFindingSchema = z.object({
  findingId: z.string(),
  category: z.enum([
    "parts_pricing",
    "labor_region",
    "labor_srt",
    "duplicate_parts",
    "estimate_variance",
    "authorization",
    "other",
  ]),
  severity: z.enum(["info", "low", "medium", "high"]),
  title: z.string(),
  detail: z.string(),
  amountImpact: z.number().optional(),
  lineRef: z.string().optional(),
  evidence: z.array(z.string()).optional(),
});

export type InvoiceAuditFinding = z.infer<typeof InvoiceAuditFindingSchema>;

export const InvoiceAuditRecommendationSchema = z.object({
  recommendationId: z.string(),
  priority: z.enum(["low", "medium", "high"]),
  action: z.string(),
  relatedFindingIds: z.array(z.string()).optional(),
});

export type InvoiceAuditRecommendation = z.infer<
  typeof InvoiceAuditRecommendationSchema
>;

export const InvoiceAuditResultSchema = z.object({
  auditId: z.string(),
  orderId: z.string(),
  invoiceNumber: z.string().optional(),
  createdAt: z.string(),
  requestedBy: z.string().optional(),
  engine: z.enum(["rules+ai-assist", "openai", "rules"]),
  mock: z.boolean(),
  verdict: z.enum([
    "Approve for payment",
    "Approve with exceptions",
    "Hold for correction",
  ]),
  openAmount: z.number(),
  region: z.string().optional(),
  regionalLaborRate: z.number().optional(),
  summary: z.string(),
  findings: z.array(InvoiceAuditFindingSchema),
  recommendations: z.array(InvoiceAuditRecommendationSchema),
  checksRun: z.array(z.string()),
  checksSkipped: z.array(z.string()),
});

export type InvoiceAuditResult = z.infer<typeof InvoiceAuditResultSchema>;

export const OrderMessageSchema = z.object({
  orderId: z.string().min(1),
  body: z.string().min(1).max(4000),
  /** vendor asks a question; shop answers or posts instructions */
  kind: z.enum(["question", "answer", "note"]).default("question"),
});

export type OrderMessageInput = z.infer<typeof OrderMessageSchema>;

export const ApprovalDecisionSchema = z.object({
  orderId: z.string().min(1),
  decision: z.enum(["approve", "reject"]),
  notes: z.string().max(2000).optional(),
  approvedBy: z.string().min(1).optional(),
});

export type ApprovalDecisionInput = z.infer<typeof ApprovalDecisionSchema>;

export interface TmtShop {
  shopId: string;
  name: string;
  region?: string;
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
  /** Published / OEM / fleet guide time when available */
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
  /** Latest manually requested AI invoice audit, when run */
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
  /** (invoice - estimate) / estimate */
  estimateVariancePct: number | null;
  avgEstimatedLaborHours: number | null;
  avgActualLaborHours: number | null;
  avgStandardRepairHours: number | null;
  /** (actual - standard) / standard when SRT present */
  srtVariancePct: number | null;
  /** (estimated labor - standard) / standard when SRT present */
  estimateVsSrtPct: number | null;
  onTimeCompletionPct: number | null;
  questionsAsked: number;
  avgApprovalHours: number | null;
}

export interface EstimateResult {
  success: boolean;
  mock: boolean;
  orderId: string;
  status: VendorRoStatus;
  message: string;
  tmtPayload: Record<string, unknown>;
  rawResponse?: unknown;
}

export interface InvoiceScanResult {
  success: boolean;
  mock: boolean;
  orderId: string;
  scanJobId: string;
  status: VendorRoStatus;
  scanStatus: "Queued" | "Processing" | "Completed" | "Failed";
  message: string;
  extractedFields?: {
    invoiceNumber?: string;
    invoiceTotal?: number;
    invoiceDate?: string;
    vendorName?: string;
  };
  tmtPayload: Record<string, unknown>;
  rawResponse?: unknown;
}

export interface CreateVendorOrderInput {
  vendorId: string;
  vendorName?: string;
  shopId: string;
  shopName?: string;
  unitId: string;
  unitDescription?: string;
  vin?: string;
  meter?: number;
  complaint: string;
  dueDate?: string;
  poNumber?: string;
  authorizedAmount?: number;
  standardRepairHours?: number;
  standardRepairSource?: string;
}
