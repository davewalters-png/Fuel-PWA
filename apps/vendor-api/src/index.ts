import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import {
  VendorLoginSchema,
  createTmtClientFromEnv,
  InvoiceUploadSchema,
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

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ?? "*",
  }),
);
app.use(express.json({ limit: "25mb" }));

function readBearer(req: express.Request): string | undefined {
  const header = req.header("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (match) return match[1].trim();
  const alt = req.header("x-vendor-session");
  return alt?.trim() || undefined;
}

function requireVendor(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  const token = readBearer(req);
  const session = client.getVendorSession(token);
  if (!session) {
    res.status(401).json({
      error: "Authentication required. Sign in with your TMT vendor password.",
    });
    return;
  }
  (req as express.Request & { vendorSession?: VendorSession }).vendorSession =
    session;
  next();
}

app.get("/api/health", async (_req, res) => {
  const health = await client.health();
  res.json({
    service: "tmt-vendor-portal-api",
    capabilities: [
      "vendor-login",
      "vendor-repair-orders",
      "estimate-submission",
      "invoice-scanning",
      "shop-dashboard",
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
        label: "TMT vendor password",
        description:
          "Password assigned on the vendor record in TMT Fleet Maintenance (Vendor Master).",
      },
      {
        id: "portalToken",
        label: "Portal security token",
        description:
          "Alternate shared secret or one-time portal token issued by the fleet security team.",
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

app.get("/api/shops", requireVendor, async (_req, res) => {
  try {
    const shops = await client.listShops();
    res.json({ shops, mock: client.isMock });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/orders", requireVendor, async (req, res) => {
  try {
    const session = (req as express.Request & { vendorSession?: VendorSession })
      .vendorSession!;
    const shopId =
      typeof req.query.shopId === "string" ? req.query.shopId : undefined;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const orders = await client.listVendorOrders({
      vendorId: session.vendorId,
      shopId,
      status: status as
        | undefined
        | import("@tmt-fueling/tmt-client").VendorRoStatus,
    });
    res.json({ orders, mock: client.isMock, vendorId: session.vendorId });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/orders/:orderId", requireVendor, async (req, res) => {
  try {
    const session = (req as express.Request & { vendorSession?: VendorSession })
      .vendorSession!;
    const order = await client.getVendorOrder(req.params.orderId);
    if (order.vendorId !== session.vendorId) {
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
});

/** Post a TMT vendor repair order assigned to the signed-in vendor */
app.post("/api/orders", requireVendor, async (req, res) => {
  try {
    const session = (req as express.Request & { vendorSession?: VendorSession })
      .vendorSession!;
    const body = CreateOrderBody.parse(req.body);
    const order = await client.createVendorOrder({
      ...body,
      vendorId: session.vendorId,
      vendorName: session.vendorName,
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

/** Receive and process a repair estimate for a vendor RO */
app.post("/api/orders/:orderId/estimate", requireVendor, async (req, res) => {
  try {
    const session = (req as express.Request & { vendorSession?: VendorSession })
      .vendorSession!;
    const existing = await client.getVendorOrder(req.params.orderId);
    if (existing.vendorId !== session.vendorId) {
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

/** Upload final invoice and send to TMT vendor invoice scanning */
app.post("/api/orders/:orderId/invoice", requireVendor, async (req, res) => {
  try {
    const session = (req as express.Request & { vendorSession?: VendorSession })
      .vendorSession!;
    const existing = await client.getVendorOrder(req.params.orderId);
    if (existing.vendorId !== session.vendorId) {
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

app.get("/api/dashboard", requireVendor, async (req, res) => {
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
