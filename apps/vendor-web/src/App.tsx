import { useEffect, useState, type FormEvent } from "react";
import {
  decideApproval,
  fetchAuthProtocols,
  fetchDashboard,
  fetchHealth,
  fetchMe,
  fetchOrder,
  fetchOrders,
  fetchPerformance,
  fetchShops,
  fileToBase64,
  loadStoredSession,
  loginVendor,
  logoutVendor,
  postOrderMessage,
  postVendorOrder,
  readyForInvoice,
  runInvoiceAudit,
  startWork,
  submitEstimate,
  uploadInvoice,
} from "./api";
import type {
  AuthProtocol,
  AuthProtocolInfo,
  DashboardSummary,
  EstimateLine,
  HealthStatus,
  InvoiceAuditResult,
  OrderMessage,
  PortalRole,
  TmtShop,
  VendorPerformanceRow,
  VendorRepairOrder,
  VendorRoStatus,
  VendorSession,
  View,
} from "./types";

const WORKFLOW_LABELS = [
  "Assigned",
  "Questions",
  "Estimate",
  "Awaiting approval",
  "Approved",
  "In progress",
  "Invoice",
] as const;

const ESTIMATE_ELIGIBLE: VendorRoStatus[] = [
  "Assigned",
  "QuestionsOpen",
  "EstimatePending",
  "EstimateRejected",
];

const INVOICE_ELIGIBLE: VendorRoStatus[] = [
  "EstimateApproved",
  "InProgress",
  "InvoicePending",
];

function money(n?: number | null): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function formatStatus(status: VendorRoStatus): string {
  return status.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function statusBadgeClass(status: VendorRoStatus): string {
  if (status === "Closed" || status === "EstimateApproved") return "badge ok";
  if (status === "EstimateRejected") return "badge err";
  if (
    status === "QuestionsOpen" ||
    [
      "EstimateSubmitted",
      "InvoiceScanning",
      "EstimatePending",
      "Assigned",
    ].includes(status)
  ) {
    return "badge warn";
  }
  return "badge";
}

function workflowStep(status: VendorRoStatus): number {
  switch (status) {
    case "Assigned":
      return 0;
    case "QuestionsOpen":
      return 1;
    case "EstimatePending":
    case "EstimateRejected":
      return 2;
    case "EstimateSubmitted":
      return 3;
    case "EstimateApproved":
      return 4;
    case "InProgress":
      return 5;
    case "InvoicePending":
    case "InvoiceSubmitted":
    case "InvoiceScanning":
      return 6;
    case "Closed":
      return 7;
    default:
      return 0;
  }
}

function sumLaborHours(lines: EstimateLine[]): number {
  return lines
    .filter((l) => l.lineType === "Labor")
    .reduce((s, l) => s + (l.laborHours ?? l.quantity ?? 0), 0);
}

function pctText(v: number | null): string {
  if (v == null || Number.isNaN(v)) return "—";
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}%`;
}

function pctClass(v: number | null, higherIsBad = true): string {
  if (v == null || v === 0) return "";
  if (higherIsBad) return v > 0 ? "perf-neg" : "perf-pos";
  return v > 0 ? "perf-pos" : "perf-neg";
}

function emptyLine(): EstimateLine {
  return { description: "", lineType: "Labor", quantity: 1, unitPrice: 0 };
}

function WorkflowSteps({ status }: { status: VendorRoStatus }) {
  const active = workflowStep(status);
  const doneMax = status === "Closed" ? WORKFLOW_LABELS.length : active;
  return (
    <ol className="workflow-steps" aria-label="Repair order lifecycle">
      {WORKFLOW_LABELS.map((label, i) => {
        const done = i < doneMax || status === "Closed";
        const isActive = i === active && status !== "Closed";
        return (
          <li
            key={label}
            className={`workflow-step${isActive ? " active" : ""}${done ? " done" : ""}`}
          >
            <span className="workflow-step-num">{i + 1}</span>
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function MessageThread({
  messages,
  role,
  onPost,
  busy,
}: {
  messages: OrderMessage[];
  role: PortalRole;
  onPost: (body: string, kind: "question" | "answer") => void;
  busy: boolean;
}) {
  const [text, setText] = useState("");
  const sorted = [...(messages ?? [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  return (
    <div>
      <div className="message-thread">
        {sorted.length === 0 ? (
          <p className="muted">No messages yet.</p>
        ) : (
          sorted.map((m) => (
            <div
              key={m.messageId}
              className={`message-bubble ${m.authorRole}`}
            >
              <div className="message-meta">
                <strong>{m.authorName}</strong>
                <span className="muted">
                  {m.kind} ·{" "}
                  {new Date(m.createdAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <p>{m.body}</p>
            </div>
          ))
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onPost(text.trim(), role === "vendor" ? "question" : "answer");
          setText("");
        }}
      >
        <div className="field">
          <label htmlFor="msg-body">
            {role === "vendor" ? "Ask a question" : "Answer vendor"}
          </label>
          <textarea
            id="msg-body"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              role === "vendor"
                ? "Clarify scope, parts, or access…"
                : "Reply to the vendor…"
            }
          />
        </div>
        <div className="form-actions">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || !text.trim()}
          >
            {role === "vendor" ? "Send question" : "Send answer"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function App() {
  const [session, setSession] = useState<VendorSession | null>(() =>
    loadStoredSession(),
  );
  const [authReady, setAuthReady] = useState(false);
  const [protocols, setProtocols] = useState<AuthProtocolInfo[]>([]);
  const [loginPortalRole, setLoginPortalRole] = useState<PortalRole>("vendor");
  const [loginVendorId, setLoginVendorId] = useState("VND-SPEEDCO");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginProtocol, setLoginProtocol] =
    useState<AuthProtocol>("tmtPassword");
  const [loginError, setLoginError] = useState<string | null>(null);

  const [view, setView] = useState<View>("dashboard");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [shops, setShops] = useState<TmtShop[]>([]);
  const [shopId, setShopId] = useState("ALL");
  const [summaries, setSummaries] = useState<DashboardSummary[]>([]);
  const [orders, setOrders] = useState<VendorRepairOrder[]>([]);
  const [approvalOrders, setApprovalOrders] = useState<VendorRepairOrder[]>(
    [],
  );
  const [performance, setPerformance] = useState<VendorPerformanceRow[]>([]);
  const [selected, setSelected] = useState<VendorRepairOrder | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const [estimateLines, setEstimateLines] = useState<EstimateLine[]>([
    emptyLine(),
  ]);
  const [estimateNotes, setEstimateNotes] = useState("");
  const [completionDate, setCompletionDate] = useState("");
  const [formLaborHours, setFormLaborHours] = useState("");

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [invoiceTotal, setInvoiceTotal] = useState("");
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoiceNotes, setInvoiceNotes] = useState("");
  const [actualLaborHours, setActualLaborHours] = useState("");

  const [approvalNotes, setApprovalNotes] = useState("");

  const [newComplaint, setNewComplaint] = useState("");
  const [newUnitId, setNewUnitId] = useState("TRK-1042");
  const [newShopId, setNewShopId] = useState("DAL-01");
  const [newAuthAmount, setNewAuthAmount] = useState("1500");
  const [newPo, setNewPo] = useState("");
  const [newSrtHours, setNewSrtHours] = useState("");
  const [newSrtSource, setNewSrtSource] = useState("Mitchell 1");

  const isShop = session?.portalRole === "shop";
  const headline =
    summaries.find((s) => s.shopId === "ALL") ?? summaries[0] ?? null;
  const invoiceAuditOrders = orders.filter(
    (o) =>
      Boolean(o.invoiceNumber) ||
      o.invoiceTotal != null ||
      ["InvoicePending", "InvoiceSubmitted", "InvoiceScanning", "Closed"].includes(
        o.status,
      ),
  );

  async function refreshLists(selectedShop = shopId) {
    // Prefer stored session so shop fetches work immediately after login
    // (React setSession state may not have committed yet).
    const role =
      loadStoredSession()?.portalRole ?? session?.portalRole ?? "vendor";
    const [dash, orderList, perf] = await Promise.all([
      fetchDashboard(selectedShop),
      fetchOrders({ shopId: selectedShop }),
      role === "shop"
        ? fetchPerformance({ shopId: selectedShop })
        : Promise.resolve([] as typeof performance),
    ]);
    setSummaries(dash);
    setOrders(orderList);
    if (role === "shop") {
      setPerformance(perf);
      const pending = await fetchOrders({
        shopId: selectedShop,
        status: "EstimateSubmitted",
      });
      setApprovalOrders(pending);
    }
  }

  async function loadPortalData() {
    const [h, shopList] = await Promise.all([fetchHealth(), fetchShops()]);
    setHealth(h);
    setShops(shopList);
    if (shopList[0]) setNewShopId(shopList[0].shopId);
    const me = loadStoredSession();
    let nextShop = shopId;
    if (me?.portalRole === "shop") {
      // Multi-shop accounts (e.g. SHOP-ALL) default to All shops; single-shop accounts pin to that shop.
      nextShop =
        me.shops && me.shops.length === 1 ? me.shops[0] : "ALL";
      setShopId(nextShop);
    }
    await refreshLists(nextShop);
  }

  useEffect(() => {
    void (async () => {
      try {
        const [h, auth] = await Promise.all([
          fetchHealth(),
          fetchAuthProtocols(),
        ]);
        setHealth(h);
        setProtocols(auth.protocols);
        const existing = await fetchMe();
        setSession(existing);
        if (existing) await loadPortalData();
      } catch (err) {
        setToast({
          kind: "err",
          text: err instanceof Error ? err.message : "Unable to load portal",
        });
      } finally {
        setAuthReady(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onRoleToggle(role: PortalRole) {
    setLoginPortalRole(role);
    setLoginVendorId(role === "vendor" ? "VND-SPEEDCO" : "SHOP-ALL");
    setLoginPassword("");
    setLoginError(null);
  }

  async function onLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLoginError(null);
    try {
      const result = await loginVendor({
        vendorId: loginVendorId.trim(),
        password: loginPassword,
        protocol: loginProtocol,
        portalRole: loginPortalRole,
      });
      if (!result.success || !result.session) {
        setLoginError(result.message || "Sign-in failed");
        return;
      }
      setSession(result.session);
      setLoginPassword("");
      setToast({ kind: "ok", text: result.message });
      await loadPortalData();
      setView("dashboard");
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  async function onLogout() {
    setBusy(true);
    try {
      await logoutVendor();
      setSession(null);
      setOrders([]);
      setSummaries([]);
      setSelected(null);
      setApprovalOrders([]);
      setPerformance([]);
      setToast({ kind: "ok", text: "Signed out" });
    } finally {
      setBusy(false);
    }
  }

  async function onShopChange(next: string) {
    setShopId(next);
    setBusy(true);
    try {
      await refreshLists(next);
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  function showErr(err: unknown) {
    setToast({
      kind: "err",
      text: err instanceof Error ? err.message : "Request failed",
    });
  }

  function showOk(text: string) {
    setToast({ kind: "ok", text });
  }

  async function openOrder(orderId: string) {
    setBusy(true);
    try {
      const order = await fetchOrder(orderId);
      setSelected(order);
      setEstimateLines(
        order.estimateLines?.length
          ? order.estimateLines.map((l) => ({ ...l }))
          : [emptyLine()],
      );
      setEstimateNotes(order.estimateNotes ?? "");
      setFormLaborHours(
        order.estimatedLaborHours != null
          ? String(order.estimatedLaborHours)
          : "",
      );
      setInvoiceNumber(order.invoiceNumber ?? "");
      setInvoiceTotal(
        order.invoiceTotal != null
          ? String(order.invoiceTotal)
          : order.vendorEstimate != null
            ? String(order.vendorEstimate)
            : "",
      );
      setActualLaborHours(
        order.actualLaborHours != null ? String(order.actualLaborHours) : "",
      );
      setApprovalNotes("");
      setView("detail");
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function reloadSelected(orderId: string) {
    await refreshLists(shopId);
    await openOrder(orderId);
  }

  async function onCreateOrder(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setToast(null);
    try {
      const order = await postVendorOrder({
        shopId: newShopId,
        unitId: newUnitId,
        complaint: newComplaint,
        poNumber: newPo || undefined,
        authorizedAmount: Number(newAuthAmount) || undefined,
        standardRepairHours: newSrtHours ? Number(newSrtHours) : undefined,
        standardRepairSource: newSrtSource || undefined,
      });
      showOk(`Vendor repair order ${order.orderNumber} posted to TMT`);
      setNewComplaint("");
      setNewPo("");
      await refreshLists(shopId);
      setView(isShop ? "dashboard" : "orders");
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitEstimate(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setToast(null);
    try {
      const lines = estimateLines.filter((l) => l.description.trim());
      if (!lines.length) throw new Error("Add at least one estimate line");
      const laborH =
        Number(formLaborHours) || sumLaborHours(lines) || undefined;
      const estimateTotal = lines.reduce(
        (sum, l) => sum + l.quantity * l.unitPrice,
        0,
      );
      const laborTotal = lines
        .filter((l) => l.lineType === "Labor")
        .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
      const partsTotal = lines
        .filter((l) => l.lineType === "Parts")
        .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
      const taxTotal = lines
        .filter((l) => l.lineType === "Tax")
        .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);

      const result = (await submitEstimate(selected.orderId, {
        estimateTotal,
        laborTotal,
        partsTotal,
        taxTotal,
        estimatedLaborHours: laborH,
        notes: estimateNotes || undefined,
        lines,
        estimatedCompletionDate: completionDate || undefined,
      })) as { success: boolean; message: string };

      setToast({
        kind: result.success ? "ok" : "err",
        text: result.message,
      });
      if (result.success) await reloadSelected(selected.orderId);
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function onUploadInvoice(e: FormEvent) {
    e.preventDefault();
    if (!selected || !invoiceFile) return;
    setBusy(true);
    setToast(null);
    try {
      const fileContentBase64 = await fileToBase64(invoiceFile);
      const result = (await uploadInvoice(selected.orderId, {
        invoiceNumber,
        invoiceDate,
        invoiceTotal: Number(invoiceTotal),
        actualLaborHours: actualLaborHours
          ? Number(actualLaborHours)
          : undefined,
        fileName: invoiceFile.name,
        fileContentBase64,
        contentType: invoiceFile.type || "application/pdf",
        notes: invoiceNotes || undefined,
      })) as { success: boolean; message: string; scanJobId?: string };

      setToast({
        kind: result.success ? "ok" : "err",
        text: result.scanJobId
          ? `${result.message} (job ${result.scanJobId})`
          : result.message,
      });
      if (result.success) {
        setInvoiceFile(null);
        await reloadSelected(selected.orderId);
      }
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function onPostMessage(body: string, kind: "question" | "answer") {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await postOrderMessage(selected.orderId, { body, kind });
      setSelected(res.order);
      showOk(kind === "question" ? "Question sent" : "Answer posted");
      await refreshLists(shopId);
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function onStartWork() {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await startWork(selected.orderId);
      setSelected(res.order);
      showOk("Work started");
      await refreshLists(shopId);
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function onReadyInvoice() {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await readyForInvoice(selected.orderId);
      setSelected(res.order);
      showOk("Marked ready for invoice");
      await refreshLists(shopId);
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function onRunAiInvoiceAudit() {
    if (!selected) return;
    setBusy(true);
    setToast(null);
    try {
      const result = await runInvoiceAudit(selected.orderId, {
        enrichWithLlm: true,
      });
      setSelected(result.order);
      showOk(
        `${result.audit.verdict} · open ${money(result.audit.openAmount)} (${result.audit.auditId})`,
      );
      await refreshLists(shopId);
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  async function onDecide(decision: "approve" | "reject") {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await decideApproval(selected.orderId, {
        decision,
        notes: approvalNotes || undefined,
      });
      setToast({ kind: res.success ? "ok" : "err", text: res.message });
      setSelected(res.order);
      await refreshLists(shopId);
    } catch (err) {
      showErr(err);
    } finally {
      setBusy(false);
    }
  }

  const estimateTotal = estimateLines.reduce(
    (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
    0,
  );
  const laborHoursPreview =
    Number(formLaborHours) || sumLaborHours(estimateLines);

  function srtCompare(hours: number | undefined, srt?: number) {
    if (srt == null || hours == null) return null;
    return ((hours - srt) / srt) * 100;
  }

  function renderAuditPanel(audit: InvoiceAuditResult) {
    return (
      <div className="audit-result">
        <div className="audit-header">
          <span
            className={
              audit.verdict === "Hold for correction"
                ? "badge badge-danger"
                : audit.verdict === "Approve with exceptions"
                  ? "badge badge-warn"
                  : "badge badge-ok"
            }
          >
            {audit.verdict}
          </span>
          <span className="muted">
            {audit.auditId} · open {money(audit.openAmount)}
            {audit.region
              ? ` · ${audit.region} labor index ${money(audit.regionalLaborRate)}/hr`
              : ""}
          </span>
        </div>
        <p className="audit-summary">{audit.summary}</p>
        {audit.findings.length > 0 && (
          <ul className="audit-findings">
            {audit.findings.map((f) => (
              <li key={f.findingId} className={`severity-${f.severity}`}>
                <strong>{f.title}</strong>
                {f.amountImpact != null && f.amountImpact > 0
                  ? ` · ${money(f.amountImpact)}`
                  : ""}
                <div className="muted">{f.detail}</div>
              </li>
            ))}
          </ul>
        )}
        {audit.recommendations.length > 0 && (
          <>
            <h3 className="audit-rec-title">Recommendations</h3>
            <ol className="audit-recs">
              {audit.recommendations.map((r) => (
                <li key={r.recommendationId}>
                  <span className={`prio prio-${r.priority}`}>{r.priority}</span>{" "}
                  {r.action}
                </li>
              ))}
            </ol>
          </>
        )}
        {audit.checksSkipped.length > 0 && (
          <p className="muted audit-limits">
            Not scored: {audit.checksSkipped.slice(0, 4).join("; ")}
            {audit.checksSkipped.length > 4 ? "…" : ""}
          </p>
        )}
      </div>
    );
  }

  function renderOrderDetail() {
    if (!selected) return null;
    const srt = selected.standardRepairHours;
    const estLabor = selected.estimatedLaborHours ?? laborHoursPreview;
    const srtVar = srtCompare(estLabor, srt);
    const canRunAiAudit =
      isShop &&
      (Boolean(selected.invoiceNumber) ||
        selected.invoiceTotal != null ||
        Boolean(selected.estimateLines?.length) ||
        [
          "InvoicePending",
          "InvoiceSubmitted",
          "InvoiceScanning",
          "Closed",
        ].includes(selected.status));

    return (
      <div className="stack">
        <section className="panel">
          <h2>{selected.orderNumber}</h2>
          <p className="lead">{selected.complaint}</p>
          <WorkflowSteps status={selected.status} />
          {selected.status === "EstimateSubmitted" && (
            <p className="banner-warn">
              Awaiting shop approval — invoice upload unlocks after approval.
            </p>
          )}
          {selected.approvalStatus === "Approved" && selected.approvedBy && (
            <p className="banner-ok">
              Approved by {selected.approvedBy}
              {selected.approvalNotes ? ` — ${selected.approvalNotes}` : ""}
            </p>
          )}
          <div className="detail-grid">
            <dl className="kv">
              <dt>Status</dt>
              <dd>
                <span className={statusBadgeClass(selected.status)}>
                  {formatStatus(selected.status)}
                </span>
              </dd>
              <dt>Shop</dt>
              <dd>
                {selected.shopName} ({selected.shopId})
              </dd>
              <dt>Unit</dt>
              <dd>
                {selected.unitId}
                {selected.unitDescription
                  ? ` — ${selected.unitDescription}`
                  : ""}
              </dd>
              <dt>Vendor</dt>
              <dd>
                {selected.vendorName} ({selected.vendorId})
              </dd>
              <dt>SRT (std hours)</dt>
              <dd>
                {srt != null ? `${srt} h` : "—"}
                {selected.standardRepairSource && (
                  <span className="muted"> · {selected.standardRepairSource}</span>
                )}
              </dd>
              <dt>Est. labor hrs</dt>
              <dd>
                {estLabor != null ? `${estLabor} h` : "—"}
                {srtVar != null && (
                  <span
                    className={
                      srtVar > 0 ? "perf-neg" : srtVar < 0 ? "perf-pos" : ""
                    }
                  >
                    {" "}
                    ({srtVar > 0 ? "+" : ""}
                    {srtVar.toFixed(1)}% vs SRT)
                  </span>
                )}
              </dd>
            </dl>
            <dl className="kv">
              <dt>Authorized</dt>
              <dd>{money(selected.authorizedAmount)}</dd>
              <dt>Estimate</dt>
              <dd>{money(selected.vendorEstimate)}</dd>
              <dt>Invoice</dt>
              <dd>
                {selected.invoiceNumber
                  ? `${selected.invoiceNumber} · ${money(selected.invoiceTotal)}`
                  : "—"}
              </dd>
              <dt>Actual labor</dt>
              <dd>
                {selected.actualLaborHours != null
                  ? `${selected.actualLaborHours} h`
                  : "—"}
              </dd>
              <dt>Scan job</dt>
              <dd>
                {selected.invoiceScanJobId
                  ? `${selected.invoiceScanJobId} (${selected.invoiceScanStatus ?? "—"})`
                  : "—"}
              </dd>
            </dl>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                setView(
                  isShop
                    ? selected.invoiceNumber ||
                      selected.status === "InvoiceScanning" ||
                      selected.status === "Closed"
                      ? "invoices"
                      : "approvals"
                    : "orders",
                )
              }
            >
              Back
            </button>
            {!isShop && selected.status === "EstimateApproved" && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void onStartWork()}
              >
                Start work
              </button>
            )}
            {!isShop && selected.status === "InProgress" && (
              <button
                type="button"
                className="btn btn-accent"
                disabled={busy}
                onClick={() => void onReadyInvoice()}
              >
                Mark ready for invoice
              </button>
            )}
            {canRunAiAudit && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void onRunAiInvoiceAudit()}
              >
                Run AI invoice audit
              </button>
            )}
          </div>
        </section>

        {isShop && (canRunAiAudit || selected.invoiceAudit) && (
          <section className="panel">
            <h2>AI invoice audit</h2>
            <p className="lead">
              Shop-only, manually selected review of parts pricing, regional
              labor variance, duplicate parts, estimate/authorization gaps, and
              recommended actions. Not run automatically.
            </p>
            {!selected.invoiceAudit && (
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void onRunAiInvoiceAudit()}
                >
                  Run AI audit now
                </button>
              </div>
            )}
            {selected.invoiceAudit && renderAuditPanel(selected.invoiceAudit)}
            {selected.invoiceAudit && (
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => void onRunAiInvoiceAudit()}
                >
                  Re-run AI audit
                </button>
              </div>
            )}
          </section>
        )}

        <section className="panel">
          <h2>Questions &amp; answers</h2>
          <MessageThread
            messages={selected.messages ?? []}
            role={isShop ? "shop" : "vendor"}
            onPost={(body, kind) => void onPostMessage(body, kind)}
            busy={busy}
          />
        </section>

        {isShop && selected.status === "EstimateSubmitted" && (
          <section className="panel">
            <h2>Estimate approval</h2>
            <p className="lead">
              Total {money(selected.vendorEstimate)} vs authorized{" "}
              {money(selected.authorizedAmount)}.
            </p>
            <div className="field">
              <label htmlFor="approval-notes">Notes</label>
              <textarea
                id="approval-notes"
                rows={2}
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
              />
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void onDecide("approve")}
              >
                Approve estimate
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => void onDecide("reject")}
              >
                Reject
              </button>
            </div>
          </section>
        )}

        {!isShop && ESTIMATE_ELIGIBLE.includes(selected.status) && (
          <section className="panel">
            <h2>Submit repair estimate</h2>
            <form onSubmit={onSubmitEstimate}>
              <div className="line-editor">
                {estimateLines.map((line, idx) => (
                  <div className="line-row" key={idx}>
                    <div className="field">
                      <label>Description</label>
                      <input
                        value={line.description}
                        onChange={(e) =>
                          setEstimateLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? { ...l, description: e.target.value }
                                : l,
                            ),
                          )
                        }
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Type</label>
                      <select
                        value={line.lineType}
                        onChange={(e) =>
                          setEstimateLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    lineType: e.target
                                      .value as EstimateLine["lineType"],
                                  }
                                : l,
                            ),
                          )
                        }
                      >
                        <option>Labor</option>
                        <option>Parts</option>
                        <option>Misc</option>
                        <option>Core</option>
                        <option>Tax</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>{line.lineType === "Labor" ? "Hours" : "Qty"}</label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={
                          line.lineType === "Labor"
                            ? (line.laborHours ?? line.quantity)
                            : line.quantity
                        }
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setEstimateLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? l.lineType === "Labor"
                                  ? { ...l, laborHours: v, quantity: v }
                                  : { ...l, quantity: v }
                                : l,
                            ),
                          );
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>Unit price</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unitPrice}
                        onChange={(e) =>
                          setEstimateLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? { ...l, unitPrice: Number(e.target.value) }
                                : l,
                            ),
                          )
                        }
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() =>
                        setEstimateLines((prev) =>
                          prev.length === 1
                            ? [emptyLine()]
                            : prev.filter((_, i) => i !== idx),
                        )
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    setEstimateLines((prev) => [...prev, emptyLine()])
                  }
                >
                  Add line
                </button>
              </div>
              <div className="toolbar" style={{ marginTop: "1rem" }}>
                <div className="field" style={{ minWidth: "8rem" }}>
                  <label htmlFor="labor-hrs">Total labor hours</label>
                  <input
                    id="labor-hrs"
                    type="number"
                    step="0.1"
                    value={formLaborHours}
                    onChange={(e) => setFormLaborHours(e.target.value)}
                    placeholder={String(laborHoursPreview || "")}
                  />
                </div>
                <div className="field" style={{ minWidth: "12rem" }}>
                  <label htmlFor="completion">Est. completion</label>
                  <input
                    id="completion"
                    type="date"
                    value={completionDate}
                    onChange={(e) => setCompletionDate(e.target.value)}
                  />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="est-notes">Notes</label>
                  <input
                    id="est-notes"
                    value={estimateNotes}
                    onChange={(e) => setEstimateNotes(e.target.value)}
                  />
                </div>
              </div>
              <p style={{ margin: "0.85rem 0 0", fontWeight: 700 }}>
                Estimate total: {money(estimateTotal)}
                {selected.authorizedAmount != null && (
                  <span className="muted">
                    {" "}
                    · authorized {money(selected.authorizedAmount)}
                  </span>
                )}
                {srt != null && (
                  <span className="muted">
                    {" "}
                    · labor {laborHoursPreview}h vs SRT {srt}h
                  </span>
                )}
              </p>
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn-accent"
                  disabled={busy}
                >
                  Submit estimate to TMT
                </button>
              </div>
            </form>
          </section>
        )}

        {!isShop && INVOICE_ELIGIBLE.includes(selected.status) && (
          <section className="panel">
            <h2>Upload final invoice</h2>
            <form onSubmit={onUploadInvoice}>
              <div className="toolbar">
                <div className="field" style={{ minWidth: "10rem" }}>
                  <label htmlFor="inv-no">Invoice #</label>
                  <input
                    id="inv-no"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    required
                  />
                </div>
                <div className="field" style={{ minWidth: "10rem" }}>
                  <label htmlFor="inv-date">Invoice date</label>
                  <input
                    id="inv-date"
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    required
                  />
                </div>
                <div className="field" style={{ minWidth: "9rem" }}>
                  <label htmlFor="inv-total">Invoice total</label>
                  <input
                    id="inv-total"
                    type="number"
                    min="0"
                    step="0.01"
                    value={invoiceTotal}
                    onChange={(e) => setInvoiceTotal(e.target.value)}
                    required
                  />
                </div>
                <div className="field" style={{ minWidth: "8rem" }}>
                  <label htmlFor="actual-labor">Actual labor hrs</label>
                  <input
                    id="actual-labor"
                    type="number"
                    step="0.1"
                    value={actualLaborHours}
                    onChange={(e) => setActualLaborHours(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
              </div>
              <div className="field" style={{ marginTop: "0.75rem" }}>
                <label htmlFor="inv-file">Invoice file (PDF or image)</label>
                <input
                  id="inv-file"
                  type="file"
                  accept=".pdf,image/png,image/jpeg"
                  onChange={(e) => setInvoiceFile(e.target.files?.[0] ?? null)}
                  required
                />
              </div>
              <div className="field" style={{ marginTop: "0.75rem" }}>
                <label htmlFor="inv-notes">Notes</label>
                <input
                  id="inv-notes"
                  value={invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                />
              </div>
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || !invoiceFile}
                >
                  Send to TMT invoice scanning
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="brand-lockup">
            <p className="brand-wordmark">Trimble</p>
            <span className="brand-product">Vendor Portal · TMT Fleet Maintenance</span>
          </div>
        </header>
        <main className="shell">
          <p className="muted">Checking credentials…</p>
        </main>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="brand-lockup">
            <p className="brand-wordmark">Trimble</p>
            <span className="brand-product">Vendor Portal · TMT Fleet Maintenance</span>
          </div>
          <div className="topbar-meta">
            <span className="status-chip">
              <span
                className={`status-dot ${health?.ok ? "ok" : health ? "err" : ""}`}
              />
              {health?.mock ? "Mock TMT" : health?.ok ? "Live TMT" : "Connecting…"}
            </span>
          </div>
        </header>
        <main className="shell login-shell">
          <section className="hero">
            <h1>Sign in</h1>
            <p>
              Vendor workspace for assigned repair orders, or shop portal for
              approvals and vendor performance.
            </p>
          </section>
          <section className="panel login-panel">
            <div className="role-toggle" role="group" aria-label="Portal role">
              <button
                type="button"
                className={loginPortalRole === "vendor" ? "active" : ""}
                onClick={() => onRoleToggle("vendor")}
              >
                Vendor workspace
              </button>
              <button
                type="button"
                className={loginPortalRole === "shop" ? "active" : ""}
                onClick={() => onRoleToggle("shop")}
              >
                Shop portal
              </button>
            </div>
            <form onSubmit={onLogin}>
              <div className="field" style={{ marginBottom: "0.85rem" }}>
                <label htmlFor="auth-protocol">Security protocol</label>
                <select
                  id="auth-protocol"
                  value={loginProtocol}
                  onChange={(e) =>
                    setLoginProtocol(e.target.value as AuthProtocol)
                  }
                >
                  {protocols.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ marginBottom: "0.85rem" }}>
                <label htmlFor="vendor-id">
                  {loginPortalRole === "shop" ? "Shop account ID" : "TMT Vendor ID"}
                </label>
                <input
                  id="vendor-id"
                  value={loginVendorId}
                  onChange={(e) => setLoginVendorId(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
              <div className="field" style={{ marginBottom: "0.85rem" }}>
                <label htmlFor="vendor-secret">Password</label>
                <input
                  id="vendor-secret"
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
              {loginError && <div className="toast err">{loginError}</div>}
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || !loginPassword}
                >
                  Sign in
                </button>
              </div>
            </form>
            <div className="demo-creds">
              <h3>Demo credentials</h3>
              <ul>
                <li>
                  <strong>Vendor:</strong> <code>VND-SPEEDCO</code> /{" "}
                  <code>TmtVendor!42</code>
                </li>
                <li>
                  <strong>Shop:</strong> <code>SHOP-ALL</code> or{" "}
                  <code>SHOP-DAL01</code> / <code>ShopPortal!42</code>
                </li>
              </ul>
            </div>
          </section>
        </main>
        <footer className="footer">
          Trimble is a trademark of Trimble Inc. Interface for TMT Fleet Maintenance
          Integration Toolkit.
        </footer>
      </div>
    );
  }

  const vendorTabs = (
    <>
      <button
        type="button"
        className={`nav-tab ${view === "dashboard" ? "active" : ""}`}
        onClick={() => setView("dashboard")}
      >
        My work
      </button>
      <button
        type="button"
        className={`nav-tab ${view === "orders" ? "active" : ""}`}
        onClick={() => setView("orders")}
      >
        Repair orders
      </button>
    </>
  );

  const shopTabs = (
    <>
      <button
        type="button"
        className={`nav-tab ${view === "dashboard" ? "active" : ""}`}
        onClick={() => setView("dashboard")}
      >
        Operations
      </button>
      <button
        type="button"
        className={`nav-tab ${view === "approvals" ? "active" : ""}`}
        onClick={() => setView("approvals")}
      >
        Approvals
        {approvalOrders.length > 0 ? ` (${approvalOrders.length})` : ""}
      </button>
      <button
        type="button"
        className={`nav-tab ${view === "invoices" ? "active" : ""}`}
        onClick={() => setView("invoices")}
      >
        Invoice audit
        {invoiceAuditOrders.length > 0
          ? ` (${invoiceAuditOrders.length})`
          : ""}
      </button>
      <button
        type="button"
        className={`nav-tab ${view === "performance" ? "active" : ""}`}
        onClick={() => setView("performance")}
      >
        Vendor performance
      </button>
    </>
  );

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand-lockup">
          <p className="brand-wordmark">Trimble</p>
          <span className="brand-product">
            {isShop ? "Shop Portal" : "Vendor Portal"} · TMT Fleet Maintenance
          </span>
        </div>
        <div className="topbar-meta">
          <span className="status-chip">{session.vendorName}</span>
          <span className="status-chip">
            <span
              className={`status-dot ${health?.ok ? "ok" : health ? "err" : ""}`}
            />
            {health?.mock ? "Mock TMT" : health?.ok ? "Live TMT" : "Connecting…"}
          </span>
          <button
            type="button"
            className="btn btn-ghost topbar-signout"
            onClick={() => void onLogout()}
            disabled={busy}
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="shell">
        <section className="hero">
          <h1>{isShop ? "Shop operations" : "My work"}</h1>
          <p>
            {isShop
              ? "Monitor vendor repair orders, approve estimates, and review vendor performance."
              : "Work assigned vendor repair orders through questions, estimates, and invoicing."}
          </p>
        </section>

        <nav className="nav-tabs" aria-label="Portal sections">
          {isShop ? shopTabs : vendorTabs}
          {selected && view === "detail" && (
            <button
              type="button"
              className="nav-tab active"
              onClick={() => setView("detail")}
            >
              {selected.orderNumber}
            </button>
          )}
        </nav>

        <div className="toolbar">
          <div className="field" style={{ minWidth: "14rem" }}>
            <label htmlFor="shop-filter">TMT shop</label>
            <select
              id="shop-filter"
              value={shopId}
              onChange={(e) => void onShopChange(e.target.value)}
              disabled={busy}
            >
              <option value="ALL">All shops</option>
              {shops.map((s) => (
                <option key={s.shopId} value={s.shopId}>
                  {s.name} ({s.shopId})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => void refreshLists(shopId)}
          >
            Refresh
          </button>
        </div>

        {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}

        {view === "dashboard" && (
          <div className="stack">
            <div className="metric-grid">
              <div className="metric">
                <div className="label">Open orders</div>
                <div className="value">{headline?.totalOpen ?? 0}</div>
              </div>
              <div className="metric accent">
                <div className="label">
                  {isShop ? "Questions open" : "Awaiting estimate"}
                </div>
                <div className="value">
                  {isShop
                    ? (headline?.questionsOpen ?? 0)
                    : (headline?.awaitingEstimate ?? 0)}
                </div>
              </div>
              <div className="metric">
                <div className="label">Awaiting approval</div>
                <div className="value">{headline?.awaitingApproval ?? 0}</div>
              </div>
              <div className="metric accent">
                <div className="label">In progress / invoice</div>
                <div className="value">
                  {(headline?.inProgress ?? 0) +
                    (headline?.awaitingInvoice ?? 0)}
                </div>
                <div className="hint">Scanning: {headline?.scanning ?? 0}</div>
              </div>
            </div>
            <section className="panel">
              <h2>{isShop ? "Workload by shop" : "Workflow snapshot"}</h2>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Shop</th>
                      <th>Open</th>
                      <th>Questions</th>
                      <th>Estimates due</th>
                      <th>Awaiting approval</th>
                      <th>In progress</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaries
                      .filter((s) => s.shopId !== "ALL")
                      .map((s) => (
                        <tr key={s.shopId}>
                          <td>
                            <button
                              type="button"
                              className="linkish"
                              onClick={() => void onShopChange(s.shopId)}
                            >
                              {s.shopName}
                            </button>
                          </td>
                          <td>{s.totalOpen}</td>
                          <td>{s.questionsOpen}</td>
                          <td>{s.awaitingEstimate}</td>
                          <td>{s.awaitingApproval}</td>
                          <td>{s.inProgress}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
            {isShop && (
              <section className="panel">
                <h2>Post vendor repair order</h2>
                <form onSubmit={onCreateOrder}>
                  <div className="toolbar" style={{ alignItems: "end" }}>
                    <div className="field" style={{ minWidth: "11rem" }}>
                      <label htmlFor="new-shop">Shop</label>
                      <select
                        id="new-shop"
                        value={newShopId}
                        onChange={(e) => setNewShopId(e.target.value)}
                      >
                        {shops.map((s) => (
                          <option key={s.shopId} value={s.shopId}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field" style={{ minWidth: "9rem" }}>
                      <label htmlFor="new-unit">Unit</label>
                      <input
                        id="new-unit"
                        value={newUnitId}
                        onChange={(e) => setNewUnitId(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field" style={{ minWidth: "7rem" }}>
                      <label htmlFor="new-srt">SRT hours</label>
                      <input
                        id="new-srt"
                        type="number"
                        step="0.1"
                        value={newSrtHours}
                        onChange={(e) => setNewSrtHours(e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                    <div className="field" style={{ minWidth: "9rem" }}>
                      <label htmlFor="new-srt-src">SRT source</label>
                      <input
                        id="new-srt-src"
                        value={newSrtSource}
                        onChange={(e) => setNewSrtSource(e.target.value)}
                      />
                    </div>
                    <div className="field" style={{ minWidth: "8rem" }}>
                      <label htmlFor="new-auth">Authorized $</label>
                      <input
                        id="new-auth"
                        type="number"
                        min="0"
                        step="0.01"
                        value={newAuthAmount}
                        onChange={(e) => setNewAuthAmount(e.target.value)}
                      />
                    </div>
                    <div className="field" style={{ minWidth: "8rem" }}>
                      <label htmlFor="new-po">PO</label>
                      <input
                        id="new-po"
                        value={newPo}
                        onChange={(e) => setNewPo(e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                  </div>
                  <div className="field" style={{ marginTop: "0.75rem" }}>
                    <label htmlFor="new-complaint">Complaint</label>
                    <textarea
                      id="new-complaint"
                      rows={3}
                      value={newComplaint}
                      onChange={(e) => setNewComplaint(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-actions">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={busy || !newComplaint.trim()}
                    >
                      Post to TMT
                    </button>
                  </div>
                </form>
              </section>
            )}
          </div>
        )}

        {view === "orders" && !isShop && (
          <section className="panel">
            <h2>Repair orders</h2>
            {orders.length === 0 ? (
              <p className="empty">No orders for this filter.</p>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Shop</th>
                      <th>Status</th>
                      <th>Authorized</th>
                      <th>Estimate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.orderId}>
                        <td>
                          <button
                            type="button"
                            className="linkish"
                            onClick={() => void openOrder(o.orderId)}
                          >
                            {o.orderNumber}
                          </button>
                        </td>
                        <td>{o.shopName}</td>
                        <td>
                          <span className={statusBadgeClass(o.status)}>
                            {formatStatus(o.status)}
                          </span>
                        </td>
                        <td>{money(o.authorizedAmount)}</td>
                        <td>{money(o.vendorEstimate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {view === "approvals" && isShop && (
          <section className="panel">
            <h2>Estimate approvals</h2>
            {approvalOrders.length === 0 ? (
              <p className="empty">No estimates awaiting approval.</p>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Vendor</th>
                      <th>Estimate</th>
                      <th>Labor hrs</th>
                      <th>SRT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {approvalOrders.map((o) => (
                      <tr key={o.orderId}>
                        <td>
                          <button
                            type="button"
                            className="linkish"
                            onClick={() => void openOrder(o.orderId)}
                          >
                            {o.orderNumber}
                          </button>
                        </td>
                        <td>{o.vendorName}</td>
                        <td>{money(o.vendorEstimate)}</td>
                        <td>{o.estimatedLaborHours ?? "—"}</td>
                        <td>{o.standardRepairHours ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {view === "invoices" && isShop && (
          <section className="panel">
            <h2>Invoice audit queue</h2>
            <p className="lead">
              Open a vendor invoice to manually run AI audit for parts pricing,
              regional labor, duplicates, and recommendations. Shop staff only.
            </p>
            {invoiceAuditOrders.length === 0 ? (
              <p className="empty">No vendor invoices ready for audit.</p>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Vendor</th>
                      <th>Status</th>
                      <th>Invoice</th>
                      <th>Total</th>
                      <th>AI audit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceAuditOrders.map((o) => (
                      <tr key={o.orderId}>
                        <td>
                          <button
                            type="button"
                            className="linkish"
                            onClick={() => void openOrder(o.orderId)}
                          >
                            {o.orderNumber}
                          </button>
                        </td>
                        <td>{o.vendorName}</td>
                        <td>
                          <span className={statusBadgeClass(o.status)}>
                            {formatStatus(o.status)}
                          </span>
                        </td>
                        <td>{o.invoiceNumber ?? "—"}</td>
                        <td>{money(o.invoiceTotal)}</td>
                        <td>
                          {o.invoiceAudit?.verdict ?? (
                            <span className="muted">Not run</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {view === "performance" && isShop && (
          <section className="panel">
            <h2>Vendor performance</h2>
            <p className="lead">
              Variance compares invoice to estimate; labor % columns compare
              estimated or actual hours to standard repair time (SRT). On-time %
              reflects completed orders vs due date.
            </p>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Vendor</th>
                    <th>Closed</th>
                    <th>Est. vs inv. %</th>
                    <th>Est. labor vs SRT %</th>
                    <th>Actual vs SRT %</th>
                    <th>On-time %</th>
                    <th>Questions</th>
                    <th>Avg approval hrs</th>
                  </tr>
                </thead>
                <tbody>
                  {performance.map((r) => (
                    <tr key={`${r.vendorId}-${r.shopId}`}>
                      <td>{r.vendorName}</td>
                      <td>{r.ordersClosed}</td>
                      <td>
                        <span className={pctClass(r.estimateVariancePct)}>
                          {pctText(r.estimateVariancePct)}
                        </span>
                      </td>
                      <td>
                        <span className={pctClass(r.estimateVsSrtPct)}>
                          {pctText(r.estimateVsSrtPct)}
                        </span>
                      </td>
                      <td>
                        <span className={pctClass(r.srtVariancePct)}>
                          {pctText(r.srtVariancePct)}
                        </span>
                      </td>
                      <td>
                        {r.onTimeCompletionPct != null
                          ? `${r.onTimeCompletionPct.toFixed(0)}%`
                          : "—"}
                      </td>
                      <td>{r.questionsAsked}</td>
                      <td>
                        {r.avgApprovalHours != null
                          ? r.avgApprovalHours.toFixed(1)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {view === "detail" && renderOrderDetail()}
      </main>

      <footer className="footer">
        Trimble is a trademark of Trimble Inc. Interface for TMT Fleet Maintenance
        Integration Toolkit.
      </footer>
    </div>
  );
}