# TMT Fleet Maintenance integrations

Monorepo with two Trimble-facing apps that share `@tmt-fueling/tmt-client` (Integration Toolkit):

1. **Trimble Vendor Portal** — vendor repair orders, estimates, invoice scanning, shop dashboards  
2. **YardFuel** — fuel ticket PWA (below)

---

# Trimble Vendor Portal

Professionally Trimble Modus–branded web portal for outside vendors interfacing to **TMT Fleet Maintenance**.

### Capabilities

| Capability | How it works |
|------------|--------------|
| **Vendor login (required)** | TMT Vendor Master password, alternate portal security token, or optional OIDC SSO — session Bearer auth on all business APIs |
| Post vendor repair orders | `POST /api/orders` → Integration Toolkit `POST /Fleet_ServiceCenter/Order` |
| Receive & process estimates | `POST /api/orders/:id/estimate` → `POST /Fleet_ServiceCenter/Order/VendorEstimate` (enforces authorized amount / HTTP 417) |
| Upload final invoice → TMT scanning | `POST /api/orders/:id/invoice` → `POST /Fleet_ServiceCenter/VendorInvoiceScan` |
| Dashboard filtered by TMT shop | `GET /api/dashboard?shopId=` |

See [`downloads/VENDOR-PORTAL-CAPABILITIES.md`](downloads/VENDOR-PORTAL-CAPABILITIES.md), the illustrated walkthrough [`downloads/Trimble-Vendor-Portal-Walkthrough.pdf`](downloads/Trimble-Vendor-Portal-Walkthrough.pdf), and the narrated demo video [`downloads/Trimble-Vendor-Portal-Walkthrough.mp4`](downloads/Trimble-Vendor-Portal-Walkthrough.mp4) (~1:52, with MP3 narration track).

Rebuild the narrated video:

```bash
export PATH="$HOME/.local/bin:$PATH"
edge-tts --voice en-US-ChristopherNeural --rate="-5%" \
  --file demo/narration-vendor-portal.txt \
  --write-media demo/out/Trimble-Vendor-Portal-Walkthrough.mp3 \
  --write-subtitles demo/out/Trimble-Vendor-Portal-Walkthrough.vtt
python3 demo/build_vendor_portal_video.py
```

### Security protocols

Vendors must authenticate before using the portal:

1. **tmtPassword** — password assigned on the vendor record in TMT  
2. **portalToken** — alternate shared secret / one-time token from fleet security  
3. **oidc** — enterprise IdP when configured  

Mock demo: `VND-SPEEDCO` / `TmtVendor!42` (or portal token `PORTAL-SPEEDCO-DEMO`).

### Quick start (vendor portal)

```bash
cp .env.example .env   # TMT_MOCK=true by default
npm install
npm run build:vendor
npm run dev:vendor
```

- Portal UI: http://127.0.0.1:5174  
- Vendor API: http://127.0.0.1:8790  

Set `TMT_MOCK=false` and live `TMT_BASE_URL` / credentials to call your tenant’s Integration Toolkit. Confirm exact path/field names against `{server}/{app-path}/swagger` — adapters in `packages/tmt-client` can be adjusted per tenant.

Brand colors follow the Trimble Modus palette (Trimble Blue `#0063a3`, Yellow `#fbad26`, Gray `#252a2e`). The UI uses the wordmark “Trimble”; the globe and triangle logo is not redrawn.

---

# YardFuel — TMT Fuel Ticket PWA

Progressive Web App for recording fueling transactions (diesel, gasoline, propane) plus other dispensed products (antifreeze, oil, DEF), then pushing them into **TMT Fleet Maintenance** as fuel tickets through a shared Integration Toolkit client and MCP layer.

## Architecture

```
Browser PWA  ──POST /api/fuel-tickets──►  Express API
                                              │
                                              ▼
                                   @tmt-fueling/tmt-client
                                              │
                     ┌────────────────────────┴────────────────────────┐
                     ▼                                                 ▼
        TMT Integration Toolkit                         MCP stdio server
   POST /Fleet_ServiceCenter/FuelTicket            packages/tmt-mcp
   GET  /System/Unit                               (same client methods)

Vendor Portal ──► vendor-api ──► same tmt-client
   Order / VendorEstimate / VendorInvoiceScan / Shop dashboard
```

The PWA never talks to TMT directly. Both the HTTP API and the MCP tools call `@tmt-fueling/tmt-client`, so agent-driven and browser-driven tickets produce the same payload.

## Products

| Kind | Codes |
|------|--------|
| Primary | `DIESEL`, `GASOLINE`, `PROPANE` |
| Other | `ANTIFREEZE`, `OIL`, `DEF` |

Product codes map to TMT `FuelCode` values (`DSL`, `GAS`, `LPG`, `AFRZ`, `OIL`, `DEF`). Adjust `packages/tmt-client/src/products.ts` to match your TMT catalog.

## Demo walkthrough (video + MP3)

Professionally narrated Trimble Modus–themed videos:

| File | Description |
|------|-------------|
| [`downloads/YardFuel-Data-Capture.mp4`](downloads/YardFuel-Data-Capture.mp4) | **~3:40 detailed data-capture walkthrough** (live UI fields) |
| [`downloads/YardFuel-Data-Capture.mp3`](downloads/YardFuel-Data-Capture.mp3) | Detailed narration audio |
| [`downloads/YardFuel-TMT-Walkthrough.mp4`](downloads/YardFuel-TMT-Walkthrough.mp4) | ~2 min overview video |
| [`downloads/YardFuel-TMT-Walkthrough.mp3`](downloads/YardFuel-TMT-Walkthrough.mp3) | Overview narration audio |

Rebuild locally:

```bash
export PATH="$HOME/.local/bin:$PATH"
edge-tts --voice en-US-ChristopherNeural --rate="-5%" \
  --file demo/narration.txt \
  --write-media demo/out/YardFuel-TMT-Walkthrough.mp3
python3 demo/build_video.py
```

## Quick start

```bash
cp .env.example .env
npm install
npm run build
npm run dev
```

- PWA: http://127.0.0.1:5173  
- API: http://127.0.0.1:8787  

`TMT_MOCK=true` (default) stores tickets in-memory so you can demo without a live TMT server.

### Live TMT

Set in `.env`:

```env
TMT_MOCK=false
TMT_BASE_URL=https://your-tmt-server/AMSApp/Integration
TMT_USERNAME=...
TMT_PASSWORD=...
```

Confirm the exact `FuelTicket` request schema against your instance Swagger at `{server}/{app-path}/swagger`. Field names in `toTmtFuelTicket()` can be adjusted if your tenant differs.

## MCP server

```bash
npm run mcp
```

Cursor / Claude Desktop example:

```json
{
  "mcpServers": {
    "tmt-fleet": {
      "command": "node",
      "args": ["/absolute/path/to/tmt-fueling/packages/tmt-mcp/dist/index.js"],
      "env": {
        "TMT_MOCK": "true",
        "TMT_BASE_URL": "https://your-tmt-server/AMSApp/Integration",
        "TMT_USERNAME": "",
        "TMT_PASSWORD": ""
      }
    }
  }
}
```

### Tools

- `tmt_health`
- `tmt_list_products`
- `tmt_search_units`
- `tmt_create_fuel_ticket`
- `tmt_list_recent_tickets` (mock store)

## PWA behavior

- Installable on phones, tablets, and desktops
- Offline queue in IndexedDB; sync when connectivity returns
- Asset search, meter/hour entry, multi-line products, notes

## API

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | API + TMT/mock status |
| GET | `/api/products` | Product catalog |
| GET | `/api/units?q=` | Unit search |
| POST | `/api/fuel-tickets` | Create / push fuel ticket |
| GET | `/api/fuel-tickets` | Recent tickets (mock) |
