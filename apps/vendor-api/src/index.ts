import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import {
  createTmtClientFromEnv,
  InvoiceUploadSchema,
  SubmitEstimateSchema,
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

app.get("/api/health", async (_req, res) => {
  const health = await client.health();
  res.json({
    service: "tmt-vendor-portal-api",
    capabilities: [
      "vendor-repair-orders",
      "estimate-submission",
      "invoice-scanning",
      "shop-dashboard",
    ],
    ...health,
  });
});

app.get("/api/shops", async (_req, res) => {
  try {
    const shops = await client.listShops();
    res.json({ shops, mock: client.isMock });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/orders", async (req, res) => {
  try {
    const vendorId =
      typeof req.query.vendorId === "string" ? req.query.vendorId : undefined;
    const shopId =
      typeof req.query.shopId === "string" ? req.query.shopId : undefined;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const orders = await client.listVendorOrders({
      vendorId,
      shopId,
      status: status as
        | undefined
        | import("@tmt-fueling/tmt-client").VendorRoStatus,
    });
    res.json({ orders, mock: client.isMock });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/orders/:orderId", async (req, res) => {
  try {
    const order = await client.getVendorOrder(req.params.orderId);
    res.json({ order, mock: client.isMock });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(message.includes("not found") ? 404 : 502).json({ error: message });
  }
});

const CreateOrderBody = z.object({
  vendorId: z.string().min(1),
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

/** Post a TMT vendor repair order assigned to a vendor */
app.post("/api/orders", async (req, res) => {
  try {
    const body = CreateOrderBody.parse(req.body);
    const order = await client.createVendorOrder(body);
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
app.post("/api/orders/:orderId/estimate", async (req, res) => {
  try {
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
app.post("/api/orders/:orderId/invoice", async (req, res) => {
  try {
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

app.get("/api/dashboard", async (req, res) => {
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
