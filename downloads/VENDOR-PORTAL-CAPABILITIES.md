# Trimble Vendor Portal — capability summary

Secure vendor workspace interfaced to **TMT Fleet Maintenance** via the Integration Toolkit.

## Security (required)

Vendors must sign in before any orders, estimates, or invoices are available.

| Protocol | How it works |
|----------|----------------|
| **TMT vendor password** | Password assigned on the vendor record in TMT Vendor Master |
| **Portal security token** | Alternate shared secret / one-time token from fleet security |
| **Enterprise SSO (OIDC)** | Optional IdP when `OIDC_ISSUER` / `OIDC_CLIENT_ID` are configured |

API routes for shops, dashboard, orders, estimates, and invoices require a Bearer session. Orders are scoped to the signed-in vendor.

**Mock demo:** Vendor `VND-SPEEDCO` · password `TmtVendor!42` · token `PORTAL-SPEEDCO-DEMO`

## Capabilities

1. **Post TMT vendor repair orders** assigned to the signed-in vendor (shop, unit, complaint, PO, authorized amount).
2. **Receive and process repair estimates** — line-level labor/parts/tax; rejects totals above authorized amount (HTTP 417).
3. **Upload final invoice** (PDF/image) and send to **TMT vendor invoice scanning** with scan job tracking.
4. **Dashboarding** with filter by **TMT shop** — open workload, estimate queue, in-progress, invoice/scan pipeline, open value.

## Branding

Trimble Modus palette (Trimble Blue `#0063a3`, Yellow `#fbad26`, Gray `#252a2e`). Wordmark only; globe and triangle are not redrawn.

## Run

```bash
npm run dev:vendor
```

- UI http://127.0.0.1:5174 · API http://127.0.0.1:8790  
- Walkthrough PDF: `downloads/Trimble-Vendor-Portal-Walkthrough.pdf`
- Narrated demo video: `downloads/Trimble-Vendor-Portal-Walkthrough.mp4` (~1:52) + MP3 track
