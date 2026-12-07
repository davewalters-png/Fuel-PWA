import { randomUUID } from "node:crypto";
import type {
  EstimateLine,
  InvoiceAuditFinding,
  InvoiceAuditRecommendation,
  InvoiceAuditResult,
  VendorRepairOrder,
} from "./vendor-types.js";

/** Regional labor $/hr benchmarks used when a live guide is not connected. */
export const REGIONAL_LABOR_RATES: Record<
  string,
  { region: string; rate: number; source: string }
> = {
  "DAL-01": {
    region: "Southwest",
    rate: 145,
    source: "Southwest vendor labor index (demo)",
  },
  "HOU-02": {
    region: "Southwest",
    rate: 142,
    source: "Southwest vendor labor index (demo)",
  },
  "ATL-03": {
    region: "Southeast",
    rate: 138,
    source: "Southeast vendor labor index (demo)",
  },
  "CHI-04": {
    region: "Midwest",
    rate: 155,
    source: "Midwest vendor labor index (demo)",
  },
};

/** Demo parts price book — OEM/dealer channel ceilings for common repair parts. */
const PARTS_PRICE_BOOK: Array<{
  match: RegExp;
  partNumber?: string;
  description: string;
  unitPriceMax: number;
  source: string;
}> = [
  {
    match: /fifth.?wheel|fw[- ]?rebuild|holland/i,
    partNumber: "FW-KIT-450",
    description: "Fifth-wheel rebuild kit",
    unitPriceMax: 685,
    source: "OEM dealer list (demo)",
  },
  {
    match: /king.?pin|kp[- ]?bush/i,
    partNumber: "KP-BUSH-12",
    description: "King pin bushing set",
    unitPriceMax: 95,
    source: "OEM dealer list (demo)",
  },
  {
    match: /brake.?chamber|spring.?brake/i,
    partNumber: "BC-3030",
    description: "Brake chamber",
    unitPriceMax: 185,
    source: "Fleet contract parts ceiling (demo)",
  },
  {
    match: /alternator/i,
    partNumber: "ALT-24V-160",
    description: "Alternator 24V",
    unitPriceMax: 420,
    source: "OEM dealer list (demo)",
  },
  {
    match: /oil.?filter|fl\d+/i,
    partNumber: "FL500S",
    description: "Oil filter",
    unitPriceMax: 28,
    source: "Fleet contract parts ceiling (demo)",
  },
  {
    match: /abs.?sensor|wheel.?speed/i,
    partNumber: "ABS-WS-01",
    description: "ABS wheel speed sensor",
    unitPriceMax: 165,
    source: "OEM dealer list (demo)",
  },
  {
    match: /pad|rotor|brake.?shoe/i,
    partNumber: "BRK-PAD-HD",
    description: "Heavy-duty brake pad set",
    unitPriceMax: 210,
    source: "Regional parts index (demo)",
  },
];

const LABOR_VARIANCE_PCT = 12;
const PARTS_VARIANCE_PCT = 8;
const ESTIMATE_VARIANCE_WARN_PCT = 10;

function money(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

function pct(n: number): string {
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

function lineKey(line: EstimateLine, index: number): string {
  return (
    line.partNumber?.trim().toUpperCase() ||
    `L${line.lineNumber ?? index + 1}`
  );
}

function normalizePartKey(line: EstimateLine): string | null {
  if (line.lineType !== "Parts" && line.lineType !== "Core") return null;
  const fromPart = line.partNumber?.trim().toUpperCase();
  if (fromPart) return fromPart;
  const fromDesc = line.description
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toUpperCase();
  return fromDesc || null;
}

function matchPriceBook(line: EstimateLine) {
  if (line.partNumber) {
    const byPn = PARTS_PRICE_BOOK.find(
      (p) =>
        p.partNumber &&
        p.partNumber.toUpperCase() === line.partNumber!.trim().toUpperCase(),
    );
    if (byPn) return byPn;
  }
  return PARTS_PRICE_BOOK.find((p) => p.match.test(line.description));
}

function impliedLaborRate(order: VendorRepairOrder, lines: EstimateLine[]): number | null {
  const laborLines = lines.filter((l) => l.lineType === "Labor");
  if (laborLines.length) {
    const hours = laborLines.reduce(
      (s, l) => s + (l.laborHours ?? l.quantity ?? 0),
      0,
    );
    const dollars = laborLines.reduce(
      (s, l) => s + l.quantity * l.unitPrice,
      0,
    );
    if (hours > 0 && dollars > 0) return dollars / hours;
    // When quantity is hours and unitPrice is rate
    if (laborLines.every((l) => l.laborHours == null) && hours > 0) {
      return dollars / hours;
    }
  }
  const hours = order.actualLaborHours ?? order.estimatedLaborHours;
  const laborTotal = laborLines.length
    ? laborLines.reduce((s, l) => s + l.quantity * l.unitPrice, 0)
    : null;
  if (hours && hours > 0 && laborTotal != null && laborTotal > 0) {
    return laborTotal / hours;
  }
  return null;
}

function laborHoursBilled(
  order: VendorRepairOrder,
  lines: EstimateLine[],
): number | null {
  const fromLines = lines
    .filter((l) => l.lineType === "Labor")
    .reduce((s, l) => s + (l.laborHours ?? l.quantity ?? 0), 0);
  if (fromLines > 0) return fromLines;
  return order.actualLaborHours ?? order.estimatedLaborHours ?? null;
}

function buildNarrative(
  order: VendorRepairOrder,
  findings: InvoiceAuditFinding[],
  recommendations: InvoiceAuditRecommendation[],
  verdict: InvoiceAuditResult["verdict"],
): string {
  const high = findings.filter((f) => f.severity === "high").length;
  const medium = findings.filter((f) => f.severity === "medium").length;
  const open = findings.reduce((s, f) => s + (f.amountImpact ?? 0), 0);
  const head =
    verdict === "Hold for correction"
      ? `Hold ${order.invoiceNumber ?? order.orderNumber} for correction before payment.`
      : verdict === "Approve with exceptions"
        ? `Approve ${order.invoiceNumber ?? order.orderNumber} with exceptions after reviewer clearance.`
        : `Approve ${order.invoiceNumber ?? order.orderNumber} for payment based on checks that ran.`;
  const mid = `AI audit found ${findings.length} finding(s) (${high} high, ${medium} medium)${
    open > 0 ? ` with about ${money(open)} open amount` : ""
  }.`;
  const tip =
    recommendations[0]?.action ??
    "No payment changes recommended from the scored checks.";
  return `${head} ${mid} Next: ${tip}`;
}

/**
 * Rule-based AI invoice auditor for the portal.
 * Uses regional labor indexes, a demo parts price book, SRT, estimate/auth
 * comparisons, and duplicate-part detection. Does not invent guide times.
 */
export function runDeterministicInvoiceAudit(
  order: VendorRepairOrder,
  options?: {
    region?: string;
    lines?: EstimateLine[];
    requestedBy?: string;
  },
): InvoiceAuditResult {
  const lines = options?.lines?.length
    ? options.lines
    : (order.estimateLines ?? []);
  const shopBench =
    REGIONAL_LABOR_RATES[order.shopId] ??
    Object.values(REGIONAL_LABOR_RATES).find(
      (r) => r.region === options?.region,
    ) ??
    REGIONAL_LABOR_RATES["DAL-01"];

  const findings: InvoiceAuditFinding[] = [];
  const recommendations: InvoiceAuditRecommendation[] = [];
  const checksRun: string[] = [
    "duplicate-parts",
    "parts-pricing",
    "labor-region-rate",
    "labor-srt-hours",
    "estimate-variance",
    "authorization-ceiling",
  ];
  const checksSkipped: string[] = [];

  if (!lines.length) {
    checksSkipped.push(
      "line-level-parts-pricing (no invoice/estimate lines available)",
    );
    checksSkipped.push(
      "duplicate-parts (no invoice/estimate lines available)",
    );
  }

  // --- Duplicate parts ---
  const partBuckets = new Map<string, EstimateLine[]>();
  lines.forEach((line) => {
    const key = normalizePartKey(line);
    if (!key || line.quantity <= 0) return;
    const bucket = partBuckets.get(key) ?? [];
    bucket.push(line);
    partBuckets.set(key, bucket);
  });
  for (const [key, bucket] of partBuckets) {
    if (bucket.length < 2) continue;
    const impact = bucket
      .slice(1)
      .reduce((s, l) => s + l.quantity * l.unitPrice, 0);
    findings.push({
      findingId: `DUP-${key.slice(0, 12)}`,
      category: "duplicate_parts",
      severity: "high",
      title: `Duplicate part ${key}`,
      detail: `Part ${key} appears ${bucket.length} times on the billed lines with positive quantity.`,
      amountImpact: impact,
      evidence: bucket.map(
        (l) =>
          `${l.description}: qty ${l.quantity} @ ${money(l.unitPrice)}`,
      ),
    });
    recommendations.push({
      recommendationId: `REC-DUP-${key.slice(0, 8)}`,
      priority: "high",
      action: `Confirm whether duplicate ${key} lines are intentional; remove or credit the duplicate extended amount (${money(impact)}).`,
      relatedFindingIds: [`DUP-${key.slice(0, 12)}`],
    });
  }

  // --- Parts pricing ---
  lines
    .filter((l) => l.lineType === "Parts" && l.unitPrice > 0)
    .forEach((line, index) => {
      const book = matchPriceBook(line);
      if (!book) {
        checksSkipped.push(
          `parts-pricing:${lineKey(line, index)} (no published ceiling matched)`,
        );
        return;
      }
      const ceiling =
        book.unitPriceMax * (1 + PARTS_VARIANCE_PCT / 100);
      if (line.unitPrice <= ceiling) return;
      const over = (line.unitPrice - book.unitPriceMax) * line.quantity;
      const findingId = `PART-${lineKey(line, index)}`;
      findings.push({
        findingId,
        category: "parts_pricing",
        severity: over >= 75 ? "high" : "medium",
        title: `Parts price above ${book.source}`,
        detail: `${line.description} billed at ${money(line.unitPrice)} vs ceiling ${money(book.unitPriceMax)} (${book.source}).`,
        amountImpact: over,
        lineRef: lineKey(line, index),
        evidence: [
          `Billed unit price ${money(line.unitPrice)}`,
          `Benchmark max ${money(book.unitPriceMax)}`,
          `Qty ${line.quantity}`,
        ],
      });
      recommendations.push({
        recommendationId: `REC-${findingId}`,
        priority: over >= 75 ? "high" : "medium",
        action: `Request vendor credit of ${money(over)} or supporting OEM list for ${line.partNumber ?? line.description}.`,
        relatedFindingIds: [findingId],
      });
    });

  // --- Labor rate vs region ---
  const rate = impliedLaborRate(order, lines);
  if (rate == null) {
    checksSkipped.push("labor-region-rate (hours/rate not stated on lines)");
  } else {
    const maxRate =
      shopBench.rate * (1 + LABOR_VARIANCE_PCT / 100);
    if (rate > maxRate) {
      const hours = laborHoursBilled(order, lines) ?? 0;
      const impact = hours > 0 ? (rate - shopBench.rate) * hours : 0;
      findings.push({
        findingId: "LABOR-RATE",
        category: "labor_region",
        severity: rate > shopBench.rate * 1.2 ? "high" : "medium",
        title: "Labor rate above regional index",
        detail: `Implied labor rate ${money(rate)}/hr exceeds ${shopBench.region} benchmark ${money(shopBench.rate)}/hr (±${LABOR_VARIANCE_PCT}% allowed).`,
        amountImpact: impact > 0 ? impact : undefined,
        evidence: [
          shopBench.source,
          `Shop ${order.shopId} · ${shopBench.region}`,
          `Allowed max ${money(maxRate)}/hr`,
        ],
      });
      recommendations.push({
        recommendationId: "REC-LABOR-RATE",
        priority: "high",
        action: `Negotiate labor to the ${shopBench.region} contract/index rate of ${money(shopBench.rate)}/hr or document an approved exception.`,
        relatedFindingIds: ["LABOR-RATE"],
      });
    }
  }

  // --- Labor hours vs SRT ---
  const hours = laborHoursBilled(order, lines);
  if (order.standardRepairHours == null) {
    checksSkipped.push("labor-srt-hours (no SRT on order)");
  } else if (hours == null) {
    checksSkipped.push("labor-srt-hours (no billed/estimated hours)");
  } else {
    const maxHours =
      order.standardRepairHours * (1 + LABOR_VARIANCE_PCT / 100);
    if (hours > maxHours) {
      const extra = hours - order.standardRepairHours;
      const rateForImpact = rate ?? shopBench.rate;
      findings.push({
        findingId: "LABOR-SRT",
        category: "labor_srt",
        severity: hours > order.standardRepairHours * 1.25 ? "high" : "medium",
        title: "Labor hours above SRT",
        detail: `Billed/actual ${hours.toFixed(1)} h vs SRT ${order.standardRepairHours.toFixed(1)} h (${order.standardRepairSource ?? "fleet/OEM SRT"}).`,
        amountImpact: extra * rateForImpact,
        evidence: [
          `Variance ${pct(((hours - order.standardRepairHours) / order.standardRepairHours) * 100)}`,
          `Allowed band ±${LABOR_VARIANCE_PCT}%`,
        ],
      });
      recommendations.push({
        recommendationId: "REC-LABOR-SRT",
        priority: "medium",
        action: `Confirm access overlap and request explanation for ${extra.toFixed(1)} h above ${order.standardRepairSource ?? "SRT"}; short-pay only when contract labor variance applies.`,
        relatedFindingIds: ["LABOR-SRT"],
      });
    }
  }

  // --- Invoice vs estimate ---
  if (
    order.invoiceTotal != null &&
    order.vendorEstimate != null &&
    order.vendorEstimate > 0
  ) {
    const variancePct =
      ((order.invoiceTotal - order.vendorEstimate) / order.vendorEstimate) *
      100;
    if (Math.abs(variancePct) >= ESTIMATE_VARIANCE_WARN_PCT) {
      const impact = Math.max(0, order.invoiceTotal - order.vendorEstimate);
      findings.push({
        findingId: "EST-VAR",
        category: "estimate_variance",
        severity: Math.abs(variancePct) >= 20 ? "high" : "medium",
        title: "Invoice vs approved estimate variance",
        detail: `Invoice ${money(order.invoiceTotal)} vs estimate ${money(order.vendorEstimate)} (${pct(variancePct)}).`,
        amountImpact: impact || undefined,
        evidence: [
          `Estimate submitted ${order.estimateSubmittedAt ?? "—"}`,
          `Invoice ${order.invoiceNumber ?? "—"}`,
        ],
      });
      recommendations.push({
        recommendationId: "REC-EST-VAR",
        priority: Math.abs(variancePct) >= 20 ? "high" : "medium",
        action:
          impact > 0
            ? `Hold the ${money(impact)} overage until a change-order or shop approval is on file.`
            : "Confirm the lower invoice total is intentional before posting payment.",
        relatedFindingIds: ["EST-VAR"],
      });
    }
  } else {
    checksSkipped.push("estimate-variance (estimate or invoice total missing)");
  }

  // --- Authorization ceiling ---
  if (
    order.authorizedAmount != null &&
    order.invoiceTotal != null &&
    order.invoiceTotal > order.authorizedAmount * 1.02
  ) {
    const over = order.invoiceTotal - order.authorizedAmount;
    findings.push({
      findingId: "AUTH",
      category: "authorization",
      severity: "high",
      title: "Invoice exceeds authorized amount",
      detail: `Invoice ${money(order.invoiceTotal)} exceeds PO/authorization ${money(order.authorizedAmount)} (PO ${order.poNumber ?? "—"}).`,
      amountImpact: over,
      evidence: ["TMC RP 1602 — invoice stage must match authorized scope/amount"],
    });
    recommendations.push({
      recommendationId: "REC-AUTH",
      priority: "high",
      action: `Do not pay the ${money(over)} over-authorization until a revised PO or written approval is attached.`,
      relatedFindingIds: ["AUTH"],
    });
  } else if (order.authorizedAmount == null) {
    checksSkipped.push("authorization-ceiling (no authorized amount)");
  }

  const openAmount = findings.reduce(
    (s, f) => s + (f.amountImpact && f.severity !== "info" ? f.amountImpact : 0),
    0,
  );
  const hasHighRecover = findings.some(
    (f) =>
      f.severity === "high" &&
      (f.amountImpact ?? 0) > 0 &&
      ["parts_pricing", "duplicate_parts", "authorization"].includes(
        f.category,
      ),
  );
  const verdict: InvoiceAuditResult["verdict"] = hasHighRecover
    ? "Hold for correction"
    : findings.some((f) => f.severity === "high" || f.severity === "medium")
      ? "Approve with exceptions"
      : "Approve for payment";

  const narrative = buildNarrative(
    order,
    findings,
    recommendations,
    verdict,
  );

  return {
    auditId: `AUD-${randomUUID().slice(0, 8).toUpperCase()}`,
    orderId: order.orderId,
    invoiceNumber: order.invoiceNumber,
    createdAt: new Date().toISOString(),
    requestedBy: options?.requestedBy,
    engine: "rules+ai-assist",
    mock: true,
    verdict,
    openAmount: Number(openAmount.toFixed(2)),
    region: shopBench.region,
    regionalLaborRate: shopBench.rate,
    summary: narrative,
    findings,
    recommendations,
    checksRun,
    checksSkipped: [...new Set(checksSkipped)],
  };
}

/** Optional LLM polish when OPENAI_API_KEY is present; falls back silently. */
export async function maybeEnrichAuditNarrative(
  audit: InvoiceAuditResult,
  order: VendorRepairOrder,
): Promise<InvoiceAuditResult> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return audit;

  try {
    const prompt = {
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You are a fleet vendor-invoice auditor. Rewrite the summary in 2-3 crisp sentences for a shop supervisor. Do not invent amounts, parts, or findings. Keep the verdict wording.",
        },
        {
          role: "user",
          content: JSON.stringify({
            order: order.orderNumber,
            vendor: order.vendorName,
            shop: order.shopName,
            verdict: audit.verdict,
            openAmount: audit.openAmount,
            findings: audit.findings.map((f) => ({
              title: f.title,
              severity: f.severity,
              amountImpact: f.amountImpact,
            })),
            recommendations: audit.recommendations.map((r) => r.action),
            draftSummary: audit.summary,
          }),
        },
      ],
    };

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(prompt),
    });
    if (!res.ok) return { ...audit, engine: "rules+ai-assist" };
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return audit;
    return {
      ...audit,
      summary: text,
      engine: "openai",
      mock: false,
    };
  } catch {
    return audit;
  }
}
