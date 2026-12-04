import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  fetchAuthProtocols,
  fetchDashboard,
  fetchHealth,
  fetchMe,
  fetchOrder,
  fetchOrders,
  fetchShops,
  fileToBase64,
  loadStoredSession,
  loginVendor,
  logoutVendor,
  postVendorOrder,
  submitEstimate,
  uploadInvoice,
} from "./api";
import type {
  AuthProtocol,
  AuthProtocolInfo,
  DashboardSummary,
  EstimateLine,
  HealthStatus,
  TmtShop,
  VendorRepairOrder,
  VendorRoStatus,
  VendorSession,
  View,
} from "./types";

const ESTIMATE_ELIGIBLE: VendorRoStatus[] = [
  "Assigned",
  "EstimatePending",
  "EstimateRejected",
];

const INVOICE_ELIGIBLE: VendorRoStatus[] = [
  "EstimateApproved",
  "InProgress",
  "InvoicePending",
];

function money(n?: number): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
  });
}

function statusBadgeClass(status: VendorRoStatus): string {
  if (status === "Closed" || status === "EstimateApproved") return "badge ok";
  if (status === "EstimateRejected") return "badge err";
  if (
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

function formatStatus(status: VendorRoStatus): string {
  return status.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function emptyLine(): EstimateLine {
  return {
    description: "",
    lineType: "Labor",
    quantity: 1,
    unitPrice: 0,
  };
}

export function App() {
  const [session, setSession] = useState<VendorSession | null>(() =>
    loadStoredSession(),
  );
  const [authReady, setAuthReady] = useState(false);
  const [protocols, setProtocols] = useState<AuthProtocolInfo[]>([]);
  const [demoVendors, setDemoVendors] = useState<
    Array<{ vendorId: string; vendorName: string; protocolHints: string[] }>
  >([]);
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

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [invoiceTotal, setInvoiceTotal] = useState("");
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoiceNotes, setInvoiceNotes] = useState("");

  const [newComplaint, setNewComplaint] = useState("");
  const [newUnitId, setNewUnitId] = useState("TRK-1042");
  const [newShopId, setNewShopId] = useState("DAL-01");
  const [newAuthAmount, setNewAuthAmount] = useState("1500");
  const [newPo, setNewPo] = useState("");

  const headline = useMemo(() => {
    const all = summaries.find((s) => s.shopId === "ALL") ?? summaries[0];
    return all;
  }, [summaries]);

  async function refresh(selectedShop = shopId) {
    const [dash, orderList] = await Promise.all([
      fetchDashboard(selectedShop),
      fetchOrders({ shopId: selectedShop }),
    ]);
    setSummaries(dash);
    setOrders(orderList);
  }

  async function loadPortalData() {
    const [h, shopList] = await Promise.all([fetchHealth(), fetchShops()]);
    setHealth(h);
    setShops(shopList);
    if (shopList[0]) setNewShopId(shopList[0].shopId);
    await refresh("ALL");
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
        setDemoVendors(auth.demoVendors);
        const existing = await fetchMe();
        setSession(existing);
        if (existing) {
          await loadPortalData();
        }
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

  async function onLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLoginError(null);
    try {
      const result = await loginVendor({
        vendorId: loginVendorId.trim(),
        password: loginPassword,
        protocol: loginProtocol,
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
      setToast({ kind: "ok", text: "Signed out" });
    } finally {
      setBusy(false);
    }
  }

  async function onShopChange(next: string) {
    setShopId(next);
    setBusy(true);
    try {
      await refresh(next);
    } catch (err) {
      setToast({
        kind: "err",
        text: err instanceof Error ? err.message : "Filter failed",
      });
    } finally {
      setBusy(false);
    }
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
      setInvoiceNumber(order.invoiceNumber ?? "");
      setInvoiceTotal(
        order.invoiceTotal != null
          ? String(order.invoiceTotal)
          : order.vendorEstimate != null
            ? String(order.vendorEstimate)
            : "",
      );
      setView("detail");
    } catch (err) {
      setToast({
        kind: "err",
        text: err instanceof Error ? err.message : "Order load failed",
      });
    } finally {
      setBusy(false);
    }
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
      });
      setToast({
        kind: "ok",
        text: `Vendor repair order ${order.orderNumber} posted to TMT`,
      });
      setNewComplaint("");
      setNewPo("");
      await refresh(shopId);
      setView("orders");
    } catch (err) {
      setToast({
        kind: "err",
        text: err instanceof Error ? err.message : "Create failed",
      });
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
        notes: estimateNotes || undefined,
        lines,
        estimatedCompletionDate: completionDate || undefined,
      })) as { success: boolean; message: string };

      setToast({
        kind: result.success ? "ok" : "err",
        text: result.message,
      });
      if (result.success) {
        await refresh(shopId);
        await openOrder(selected.orderId);
      }
    } catch (err) {
      setToast({
        kind: "err",
        text: err instanceof Error ? err.message : "Estimate failed",
      });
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
        await refresh(shopId);
        await openOrder(selected.orderId);
      }
    } catch (err) {
      setToast({
        kind: "err",
        text: err instanceof Error ? err.message : "Invoice upload failed",
      });
    } finally {
      setBusy(false);
    }
  }

  const estimateTotal = estimateLines.reduce(
    (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
    0,
  );

  if (!authReady) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="brand-lockup">
            <p className="brand-wordmark">Trimble</p>
            <span className="brand-product">
              Vendor Portal · TMT Fleet Maintenance
            </span>
          </div>
        </header>
        <main className="shell">
          <p className="muted">Checking vendor credentials…</p>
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
            <span className="brand-product">
              Vendor Portal · TMT Fleet Maintenance
            </span>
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
            <h1>Vendor sign-in</h1>
            <p>
              Vendors must authenticate with the password assigned in TMT Vendor
              Master, or an alternate portal security protocol configured by the
              fleet.
            </p>
          </section>

          <section className="panel login-panel">
            <h2>Secure access</h2>
            <p className="lead">
              Choose a protocol, enter your TMT Vendor ID, and the credential
              issued for that protocol.
            </p>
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
                <p className="muted" style={{ margin: "0.35rem 0 0" }}>
                  {protocols.find((p) => p.id === loginProtocol)?.description}
                </p>
              </div>
              <div className="field" style={{ marginBottom: "0.85rem" }}>
                <label htmlFor="vendor-id">TMT Vendor ID</label>
                <input
                  id="vendor-id"
                  value={loginVendorId}
                  onChange={(e) => setLoginVendorId(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
              <div className="field" style={{ marginBottom: "0.85rem" }}>
                <label htmlFor="vendor-secret">
                  {loginProtocol === "portalToken"
                    ? "Portal security token"
                    : loginProtocol === "oidc"
                      ? "SSO handoff code"
                      : "TMT vendor password"}
                </label>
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
            {demoVendors.length > 0 && (
              <div className="demo-creds">
                <h3>Demo credentials (mock TMT)</h3>
                <ul>
                  {demoVendors.map((v) => (
                    <li key={v.vendorId}>
                      <strong>{v.vendorId}</strong> — {v.vendorName}
                      <div className="muted">
                        Password: <code>TmtVendor!42</code> (SpeedCo) or{" "}
                        <code>FleetNet#19</code> · Token:{" "}
                        <code>PORTAL-SPEEDCO-DEMO</code> /{" "}
                        <code>PORTAL-FLEETNET-DEMO</code>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </main>

        <footer className="footer">
          Trimble is a trademark of Trimble Inc. The globe and triangle mark is
          not reproduced. Interface for TMT Fleet Maintenance Integration
          Toolkit.
        </footer>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand-lockup">
          <p className="brand-wordmark">Trimble</p>
          <span className="brand-product">
            Vendor Portal · TMT Fleet Maintenance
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
          <h1>Vendor information portal</h1>
          <p>
            Signed in as {session.vendorName}. Receive assigned vendor repair
            orders from TMT, submit estimates, and upload final invoices into TMT
            vendor invoice scanning — filtered by shop.
          </p>
        </section>

        <nav className="nav-tabs" aria-label="Portal sections">
          <button
            type="button"
            className={`nav-tab ${view === "dashboard" ? "active" : ""}`}
            onClick={() => setView("dashboard")}
          >
            Dashboard
          </button>
          <button
            type="button"
            className={`nav-tab ${view === "orders" ? "active" : ""}`}
            onClick={() => setView("orders")}
          >
            Repair orders
          </button>
          {selected && (
            <button
              type="button"
              className={`nav-tab ${view === "detail" ? "active" : ""}`}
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
            onClick={() => void refresh(shopId)}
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
                <div className="hint">{headline?.shopName ?? "All shops"}</div>
              </div>
              <div className="metric accent">
                <div className="label">Awaiting estimate</div>
                <div className="value">{headline?.awaitingEstimate ?? 0}</div>
                <div className="hint">Assigned / pending / rejected</div>
              </div>
              <div className="metric">
                <div className="label">In progress</div>
                <div className="value">{headline?.inProgress ?? 0}</div>
                <div className="hint">
                  Approval queue: {headline?.awaitingApproval ?? 0}
                </div>
              </div>
              <div className="metric accent">
                <div className="label">Invoice pipeline</div>
                <div className="value">
                  {(headline?.awaitingInvoice ?? 0) + (headline?.scanning ?? 0)}
                </div>
                <div className="hint">
                  Scanning: {headline?.scanning ?? 0} ·{" "}
                  {money(headline?.invoiceValuePending)}
                </div>
              </div>
            </div>

            <section className="panel">
              <h2>Shop performance</h2>
              <p className="lead">
                Filter the portal by TMT shop to focus workload and open value.
              </p>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Shop</th>
                      <th>Open</th>
                      <th>Estimates due</th>
                      <th>In progress</th>
                      <th>Invoice / scan</th>
                      <th>Open value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaries
                      .filter((s) => s.shopId !== "ALL" || shopId === "ALL")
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
                          <td>{s.awaitingEstimate}</td>
                          <td>{s.inProgress}</td>
                          <td>
                            {s.awaitingInvoice}/{s.scanning}
                          </td>
                          <td>{money(s.estimateValueOpen)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <h2>Post vendor repair order</h2>
              <p className="lead">
                Create a TMT vendor RO and assign it to the service provider.
              </p>
              <form onSubmit={onCreateOrder}>
                <div
                  className="toolbar"
                  style={{ alignItems: "end", marginBottom: "0.75rem" }}
                >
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
                <div className="field">
                  <label htmlFor="new-complaint">Complaint / work request</label>
                  <textarea
                    id="new-complaint"
                    rows={3}
                    value={newComplaint}
                    onChange={(e) => setNewComplaint(e.target.value)}
                    required
                    placeholder="Describe the assigned repair for the vendor"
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
          </div>
        )}

        {view === "orders" && (
          <section className="panel">
            <h2>Vendor repair orders</h2>
            <p className="lead">
              Orders assigned to the vendor from TMT Fleet Maintenance
              {shopId !== "ALL" ? ` · filtered to ${shopId}` : ""}.
            </p>
            {orders.length === 0 ? (
              <p className="empty">No orders for this shop filter.</p>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Shop</th>
                      <th>Unit</th>
                      <th>Status</th>
                      <th>Authorized</th>
                      <th>Estimate</th>
                      <th>Updated</th>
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
                          <div className="muted" style={{ fontSize: "0.85rem" }}>
                            {o.complaint.slice(0, 64)}
                            {o.complaint.length > 64 ? "…" : ""}
                          </div>
                        </td>
                        <td>
                          {o.shopName}
                          <div className="muted">{o.shopId}</div>
                        </td>
                        <td>
                          {o.unitId}
                          {o.unitDescription && (
                            <div className="muted">{o.unitDescription}</div>
                          )}
                        </td>
                        <td>
                          <span className={statusBadgeClass(o.status)}>
                            {formatStatus(o.status)}
                          </span>
                        </td>
                        <td>{money(o.authorizedAmount)}</td>
                        <td>{money(o.vendorEstimate)}</td>
                        <td>
                          {new Date(o.lastUpdatedAt).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {view === "detail" && selected && (
          <div className="stack">
            <section className="panel">
              <h2>{selected.orderNumber}</h2>
              <p className="lead">{selected.complaint}</p>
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
                  <dt>PO</dt>
                  <dd>{selected.poNumber ?? "—"}</dd>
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
                  <dt>Scan job</dt>
                  <dd>
                    {selected.invoiceScanJobId
                      ? `${selected.invoiceScanJobId} (${selected.invoiceScanStatus ?? "—"})`
                      : "—"}
                  </dd>
                  <dt>Due</dt>
                  <dd>{selected.dueDate ?? "—"}</dd>
                </dl>
              </div>
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setView("orders")}
                >
                  Back to orders
                </button>
              </div>
            </section>

            {ESTIMATE_ELIGIBLE.includes(selected.status) && (
              <section className="panel">
                <h2>Submit repair estimate</h2>
                <p className="lead">
                  Process the estimate and post Vendor Estimate to TMT. Totals
                  above the authorized amount are rejected (HTTP 417).
                </p>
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
                          <label>Qty</label>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={line.quantity}
                            onChange={(e) =>
                              setEstimateLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx
                                    ? {
                                        ...l,
                                        quantity: Number(e.target.value),
                                      }
                                    : l,
                                ),
                              )
                            }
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
                                    ? {
                                        ...l,
                                        unitPrice: Number(e.target.value),
                                      }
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
                  <div
                    className="toolbar"
                    style={{ marginTop: "1rem", marginBottom: 0 }}
                  >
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

            {INVOICE_ELIGIBLE.includes(selected.status) && (
              <section className="panel">
                <h2>Upload final invoice</h2>
                <p className="lead">
                  Send the vendor invoice PDF into TMT vendor invoice scanning
                  for AI extraction onto the repair order.
                </p>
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
                  </div>
                  <div className="field" style={{ marginTop: "0.75rem" }}>
                    <label htmlFor="inv-file">Invoice file (PDF or image)</label>
                    <input
                      id="inv-file"
                      type="file"
                      accept=".pdf,image/png,image/jpeg"
                      onChange={(e) =>
                        setInvoiceFile(e.target.files?.[0] ?? null)
                      }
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

            {!ESTIMATE_ELIGIBLE.includes(selected.status) &&
              !INVOICE_ELIGIBLE.includes(selected.status) && (
                <section className="panel">
                  <h2>No action required</h2>
                  <p className="lead">
                    This order is in{" "}
                    <strong>{formatStatus(selected.status)}</strong>. Estimate
                    and invoice actions unlock when TMT moves the RO into an
                    actionable status.
                  </p>
                </section>
              )}
          </div>
        )}
      </main>

      <footer className="footer">
        Trimble is a trademark of Trimble Inc. The globe and triangle mark is not
        reproduced. Interface for TMT Fleet Maintenance Integration Toolkit.
      </footer>
    </div>
  );
}
