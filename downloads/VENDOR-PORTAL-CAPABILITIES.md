## AI invoice audit (manual)

Shop or vendor can **manually** run an AI invoice audit on an order with an invoice or estimate lines. It is never automatic.

Checks:
- Parts pricing vs demo OEM/dealer / regional ceilings
- Labor rate vs regional index (±12%)
- Labor hours vs SRT (±12%)
- Duplicate part numbers
- Invoice vs approved estimate variance
- Invoice vs authorized / PO amount

Returns a verdict (**Approve for payment** / **Approve with exceptions** / **Hold for correction**), open amount, findings, and recommendations. Optional LLM narrative polish when `OPENAI_API_KEY` is set.

**How:** order detail → **Run AI invoice audit**, or check **Also run AI invoice audit** on vendor invoice upload.


# Trimble Vendor Portal — capability summary

Secure vendor and shop workspace interfaced to **TMT Fleet Maintenance** via the Integration Toolkit.

## Security (required)

Sign-in is required before any orders, estimates, approvals, or invoices are available.

| Role | Protocol options |
|------|------------------|
| **Vendor** | TMT Vendor Master password, portal security token, or optional OIDC SSO |
| **Shop** | Shop portal password / token (fleet operations staff) |

API routes require a Bearer session. Vendor users only see their assigned orders; shop users can approve work and view performance.

### Mock demo logins

| Role | Account | Password |
|------|---------|----------|
| Vendor | `VND-SPEEDCO` | `TmtVendor!42` |
| Shop (all shops) | `SHOP-ALL` | `ShopPortal!42` |
| Shop (Dallas) | `SHOP-DAL01` | `ShopPortal!42` |

## Vendor workspace (critical)

What the repair vendor sees and does:

1. **Assigned repair orders** from TMT, filterable by shop  
2. **Ask clarifying questions** — threaded Q&A with the shop  
3. **Submit repair estimates** — labor/parts lines and labor hours; rejected if over authorized amount (HTTP 417)  
4. **Compare to standard repair time (SRT)** when the job has published guide hours  
5. **Await shop approval** before work / invoice  
6. **Start work** after approval; mark ready for invoice  
7. **Upload final invoice** (PDF/image + actual labor hours) → **TMT vendor invoice scanning**

Lifecycle on each order: Assigned → Questions → Estimate → Approval → In progress → Invoice → Done.

## Shop portal (critical)

What fleet shop staff see and do:

1. **Operations dashboard** — questions open, estimates awaiting approval, in progress, invoice pipeline (filter by TMT shop)  
2. **Approvals** — answer vendor questions; approve or reject estimates with notes  
3. **Vendor performance** monitoring:
   - Invoice vs estimate variance %  
   - Estimated labor vs SRT %  
   - Actual labor vs SRT %  
   - On-time completion %  
   - Questions asked / average approval turnaround  
4. **Post vendor repair orders** with optional SRT hours and source  

## Documents in this package

| File | Contents |
|------|----------|
| `Trimble-Vendor-Portal-Walkthrough.pdf` | Illustrated walkthrough (login, vendor lifecycle, shop approvals & performance) |
| `Trimble-Vendor-Portal-Walkthrough.mp4` | Professionally narrated demo (~1:49) |
| `Trimble-Vendor-Portal-Walkthrough.mp3` | Narration audio track |
| `VENDOR-PORTAL-CAPABILITIES.md` | This summary |

## Run locally

```bash
npm run dev:vendor
```

- UI http://127.0.0.1:5174 · API http://127.0.0.1:8790  
- Branch: `cursor/vendor-portal-fccf`  
- Repo: https://github.com/davewalters-png/Fuel-PWA  

## Branding

Trimble Modus palette (Trimble Blue `#0063a3`, Yellow `#fbad26`, Gray `#252a2e`). Wordmark only; globe and triangle are not redrawn.
