import { z } from "zod";

/** Lifecycle of a vendor repair order in the portal */
export const VendorRoStatusSchema = z.enum([
  "Assigned",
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
  fileName: z.string().min(1),
  /** Base64-encoded PDF or image content */
  fileContentBase64: z.string().min(1),
  contentType: z
    .string()
    .default("application/pdf")
    .or(z.literal("application/pdf"))
    .or(z.literal("image/png"))
    .or(z.literal("image/jpeg")),
  notes: z.string().max(2000).optional(),
});

export type InvoiceUploadInput = z.infer<typeof InvoiceUploadSchema>;

export interface TmtShop {
  shopId: string;
  name: string;
  region?: string;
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
}
