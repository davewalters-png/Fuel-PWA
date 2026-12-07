import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import {
  ApprovalDecisionSchema,
  VendorLoginSchema,
  createTmtClientFromEnv,
  InvoiceUploadSchema,
  OrderMessageSchema,
  RunInvoiceAuditSchema,
  SubmitEstimateSchema,
  type VendorSession,
} from "@tmt-fueling/tmt-client";
import { z } from "zod";

const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
dotenv.config({ path: path.join(rootDir, ".env") });

const app = express();
const client = createTmtClientFromEnv();
const port = Number(process.env.VENDOR_PORT ?? process.env.PORT ?? 8790);
const host = process.env.HOST ?? "0.0.0.0";

app.use(cors({ origin: process.env.CORS_ORIGIN ?? "*" }));
app.use(express.json({ limit: "25mb" }));

type AuthedRequest = express.Request & { vendorSession?: VendorSession };

function readBearer(req: express.Request): string | undefined {
  const header = req.header("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (match) return match[1].trim();
  return req.header("x-vendor-session")?.trim() || undefined;
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  const session = client.getVendorSession(readBearer(req));
  if (!session) {
    res.status(401).json({
      error: "Authentication required. Sign in with your TMT credentials.",
    });
    return;
  }
  (req as AuthedRequest).vendorSession = session;
  next();
}

function requireShop(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  const session = (req as AuthedRequest).vendorSession;
  if (!session || session.portalRole !== "shop") {
    res.status(403).json({ error: "Shop portal access required" });
    return;
  }
  next();
}

app.get("/api/health", async (_req, res) => {
  const health = await client.health();
  res.json({
    service: "tmt-vendor-portal-api",
    capabilities: [
      "vendor-login",
      "shop-login",
      "vendor-repair-orders",
      "vendor-questions",
      "estimate-submission",
      "estimate-approval",
      "invoice-scanning",
      "ai-invoice-audit",
      "shop-dashboard",
      "vendor-performance",
    ],
    authProtocols: ["tmtPassword", "portalToken", "oidc"],
    ...health,
  });
});

app.get("/api/auth/protocols", (_req, res) => {
  res.json({
    protocols: [
      {
        id: "tmtPassword",
        label: "TMT password",
        description:
          "Password assigned in TMT (Vendor Master for vendors, shop account for fleet staff).",
      },
      {
        id: "portalToken",
        label: "Portal security token",
        description:
          "Alternate shared secret or one-time portal token issued by fleet security.",
      },
      {
        id: "oidc",
        label: "Enterprise SSO (OIDC)",
        description:
          "Optional IdP sign-in when OIDC_ISSUER is configured for the tenant.",
      },
    ],
    demoVendors: client.isMock ? client.listDemoVendorLogins() : [],
    mock: client.isMock,
  });
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const body = VendorLoginSchema.parse(req.body);
    const result = await client.authenticateVendor(body);
    res.status(result.success ? 200 : 401).json(result);
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) {
      res.status(400).json({ error: "Validation failed", details: err });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/auth/me", (req, res) => {
  const session = client.getVendorSession(readBearer(req));
  if (!session) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  res.json({ session, mock: client.isMock });
});

app.post("/api/auth/logout", (req, res) => {
  client.logoutVendor(readBearer(req));
  res.json({ success: true });
});

app.get("/api/shops", requireAuth, async (_req, res) => {
  try {
    const shops = await client.listShops();
    res.json({ shops, mock: client.isMock });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/orders", requireAuth, async (req, res) => {
  try {
    const session = (req as AuthedRequest).vendorSession!;
    const shopId =
      typeof req.query.shopId === "string" ? req.query.shopId : undefined;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const vendorId =
      session.portalRole === "vendor"
        ? session.vendorId
        : typeof req.query.vendorId === "string"
          ? req.query.vendorId
          : undefined;
    const orders = await client.listVendorOrders({
      vendorId,
      shopId,
      status: status as
        | undefined
        | import("@tmt-fueling/tmt-client").VendorRoStatus,
    });
    res.json({
      orders,
      mock: client.isMock,
      vendorId: vendorId ?? null,
      portalRole: session.portalRole,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/orders/:orderId", requireAuth, async (req, res) => {
  try {
    const session = (req as AuthedRequest).vendorSession!;
    const order = await client.getVendorOrder(req.params.orderId);
    if (
      session.portalRole === "vendor" &&
      order.vendorId !== session.vendorId
    ) {
      res.status(403).json({ error: "Order is not assigned to this vendor" });
      return;
    }
    res.json({ order, mock: client.isMock });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(message.includes("not found") ? 404 : 502).json({ error: message });
  }
});

const CreateOrderBody = z.object({
  vendorId: z.string().min(1).optional(),
  vendorName: z.string().optional(),
  shopId: z.string().min(1),
  shopName: z.string().optional(),
  unitId: z.string().min(1),
  unitDescription: z.string().optional(),
  vin: z.string().optional(),
  meter: z.number().optional(),
  complaint: z.string().min(1),
  dueDate: z.string().optional(),
  poNumber: z.string().optional(),
  authorizedAmount: z.number().nonnegative().optional(),
  standardRepairHours: z.number().nonnegative().optional(),
  standardRepairSource: z.string().optional(),
});

app.post("/api/orders", requireAuth, async (req, res) => {
  try {
    const session = (req as AuthedRequest).vendorSession!;
    const body = CreateOrderBody.parse(req.body);
    const order = await client.createVendorOrder({
      ...body,
      vendorId:
        session.portalRole === "vendor"
          ? session.vendorId
          : body.vendorId || "VND-SPEEDCO",
      vendorName:
        session.portalRole === "vendor"
          ? session.vendorName
          : body.vendorName || "SpeedCo Fleet Services",
    });
    res.status(201).json({ order, mock: client.isMock });
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) {
      res.status(400).json({ error: "Validation failed", details: err });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/orders/:orderId/estimate", requireAuth, async (req, res) => {
  try {
    const session = (req as AuthedRequest).vendorSession!;
    const existing = await client.getVendorOrder(req.params.orderId);
    if (
      session.portalRole === "vendor" &&
      existing.vendorId !== session.vendorId
    ) {
      res.status(403).json({ error: "Order is not assigned to this vendor" });
      return;
    }
    const body = SubmitEstimateSchema.parse({
      ...req.body,
      orderId: req.params.orderId,
    });
    const result = await client.submitEstimate(body);
    res.status(result.success ? 200 : 417).json(result);
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) {
      res.status(400).json({ error: "Validation failed", details: err });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    res.status(message.includes("Cannot submit") ? 409 : 502).json({
      error: message,
    });
  }
});

app.post("/api/orders/:orderId/messages", requireAuth, async (req, res) => {
  try {
    const session = (req as AuthedRequest).vendorSession!;
    const existing = await client.getVendorOrder(req.params.orderId);
    if (
      session.portalRole === "vendor" &&
      existing.vendorId !== session.vendorId
    ) {
      res.status(403).json({ error: "Order is not assigned to this vendor" });
      return;
    }
    const body = OrderMessageSchema.parse({
      ...req.body,
      orderId: req.params.orderId,
      kind:
        req.body?.kind ??
        (session.portalRole === "vendor" ? "question" : "answer"),
    });
    const message = await client.postOrderMessage({
      ...body,
      authorRole: session.portalRole,
      authorName: session.vendorName,
    });
    const order = await client.getVendorOrder(req.params.orderId);
    res.status(201).json({ message, order, mock: client.isMock });
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) {
      res.status(400).json({ error: "Validation failed", details: err });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post(
  "/api/orders/:orderId/approval",
  requireAuth,
  requireShop,
  async (req, res) => {
    try {
      const session = (req as AuthedRequest).vendorSession!;
      const body = ApprovalDecisionSchema.parse({
        ...req.body,
        orderId: req.params.orderId,
        approvedBy: req.body?.approvedBy ?? session.vendorName,
      });
      const result = await client.decideEstimateApproval(body);
      res.json({ ...result, mock: client.isMock });
    } catch (err) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json({ error: "Validation failed", details: err });
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      res.status(message.includes("not awaiting") ? 409 : 502).json({
        error: message,
      });
    }
  },
);

app.post("/api/orders/:orderId/start-work", requireAuth, async (req, res) => {
  try {
    const session = (req as AuthedRequest).vendorSession!;
    const existing = await client.getVendorOrder(req.params.orderId);
    if (
      session.portalRole === "vendor" &&
      existing.vendorId !== session.vendorId
    ) {
      res.status(403).json({ error: "Order is not assigned to this vendor" });
      return;
    }
    const order = await client.startVendorWork(req.params.orderId);
    res.json({ order, mock: client.isMock });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(message.includes("Cannot start") ? 409 : 502).json({
      error: message,
    });
  }
});

app.post(
  "/api/orders/:orderId/ready-for-invoice",
  requireAuth,
  async (req, res) => {
    try {
      const session = (req as AuthedRequest).vendorSession!;
      const existing = await client.getVendorOrder(req.params.orderId);
      if (
        session.portalRole === "vendor" &&
        existing.vendorId !== session.vendorId
      ) {
        res.status(403).json({ error: "Order is not assigned to this vendor" });
        return;
      }
      const order = await client.markReadyForInvoice(req.params.orderId);
      res.json({ order, mock: client.isMock });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(message.includes("Cannot mark") ? 409 : 502).json({
        error: message,
      });
    }
  },
);

app.post("/api/orders/:orderId/invoice", requireAuth, async (req, res) => {
  try {
    const session = (req as AuthedRequest).vendorSession!;
    const existing = await client.getVendorOrder(req.params.orderId);
    if (
      session.portalRole === "vendor" &&
      existing.vendorId !== session.vendorId
    ) {
      res.status(403).json({ error: "Order is not assigned to this vendor" });
      return;
    }
    const body = InvoiceUploadSchema.parse({
      ...req.body,
      orderId: req.params.orderId,
    });
    const result = await client.uploadInvoiceForScanning(body);
    res.status(result.success ? 202 : 502).json(result);
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) {
      res.status(400).json({ error: "Validation failed", details: err });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    res.status(message.includes("Cannot upload") ? 409 : 502).json({
      error: message,
    });
  }
});

app.post(
  "/api/orders/:orderId/invoice-audit",
  requireAuth,
  async (req, res) => {
    try {
      const session = (req as AuthedRequest).vendorSession!;
      const existing = await client.getVendorOrder(req.params.orderId);
      if (
        session.portalRole === "vendor" &&
        existing.vendorId !== session.vendorId
      ) {
        res.status(403).json({ error: "Order is not assigned to this vendor" });
        return;
      }
      const body = RunInvoiceAuditSchema.parse({
        ...req.body,
        orderId: req.params.orderId,
      });
      const result = await client.runInvoiceAudit({
        ...body,
        requestedBy: `${session.portalRole}:${session.vendorName}`,
      });
      res.json({
        ...result,
        mock: client.isMock,
      });
    } catch (err) {
      if (err && typeof err === "object" && "issues" in err) {
        res.status(400).json({ error: "Validation failed", details: err });
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      const status = message.includes("no invoice") ? 409 : 502;
      res.status(status).json({ error: message });
    }
  },
);

app.get("/api/dashboard", requireAuth, async (req, res) => {
  try {
    const shopId =
      typeof req.query.shopId === "string" ? req.query.shopId : undefined;
    const summaries = await client.getDashboard(shopId);
    res.json({ summaries, mock: client.isMock, shopId: shopId ?? "ALL" });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get(
  "/api/performance",
  requireAuth,
  requireShop,
  async (req, res) => {
    try {
      const shopId =
        typeof req.query.shopId === "string" ? req.query.shopId : undefined;
      const vendorId =
        typeof req.query.vendorId === "string" ? req.query.vendorId : undefined;
      const rows = await client.getVendorPerformance({ shopId, vendorId });
      res.json({ rows, mock: client.isMock });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
);

const webDist = path.join(rootDir, "apps/vendor-web/dist");
app.use(express.static(webDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(webDist, "index.html"), (err) => {
    if (err) next();
  });
});

app.listen(port, host, () => {
  console.log(
    `TMT Vendor Portal API listening on http://${host}:${port} (mock=${client.isMock})`,
  );
});
