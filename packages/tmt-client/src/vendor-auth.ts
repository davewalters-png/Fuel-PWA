import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const VendorLoginSchema = z.object({
  /** Vendor ID or shop account ID */
  vendorId: z.string().min(1),
  password: z.string().min(1),
  /**
   * Authentication protocol:
   * - tmtPassword: password assigned on the TMT Vendor Master
   * - portalToken: alternate one-time / shared portal secret
   * - oidc: reserved for SSO handoff (requires IdP configuration)
   */
  protocol: z
    .enum(["tmtPassword", "portalToken", "oidc"])
    .default("tmtPassword"),
  /** vendor = repair vendor workspace; shop = fleet shop operations portal */
  portalRole: z.enum(["vendor", "shop"]).default("vendor"),
});

export type VendorLoginInput = z.infer<typeof VendorLoginSchema>;

export type AuthProtocol = VendorLoginInput["protocol"];
export type PortalRole = VendorLoginInput["portalRole"];

export interface VendorSession {
  sessionToken: string;
  vendorId: string;
  vendorName: string;
  protocol: AuthProtocol;
  portalRole: PortalRole;
  shops: string[];
  expiresAt: string;
}

export interface VendorAuthResult {
  success: boolean;
  mock: boolean;
  message: string;
  session?: VendorSession;
}

interface AccountCredential {
  accountId: string;
  displayName: string;
  portalRole: PortalRole;
  tmtPassword: string;
  portalToken: string;
  shops: string[];
}

/** Seed accounts for mock / demo. Live mode validates against TMT. */
export const MOCK_ACCOUNTS: AccountCredential[] = [
  {
    accountId: "VND-SPEEDCO",
    displayName: "SpeedCo Fleet Services",
    portalRole: "vendor",
    tmtPassword: "TmtVendor!42",
    portalToken: "PORTAL-SPEEDCO-DEMO",
    shops: ["DAL-01", "HOU-02", "ATL-03", "CHI-04"],
  },
  {
    accountId: "VND-FLEETNET",
    displayName: "FleetNet Service Partners",
    portalRole: "vendor",
    tmtPassword: "FleetNet#19",
    portalToken: "PORTAL-FLEETNET-DEMO",
    shops: ["DAL-01", "ATL-03"],
  },
  {
    accountId: "SHOP-DAL01",
    displayName: "Dallas Central Shop",
    portalRole: "shop",
    tmtPassword: "ShopPortal!42",
    portalToken: "PORTAL-SHOP-DAL01",
    shops: ["DAL-01"],
  },
  {
    accountId: "SHOP-ALL",
    displayName: "Fleet Shop Operations",
    portalRole: "shop",
    tmtPassword: "ShopPortal!42",
    portalToken: "PORTAL-SHOP-ALL",
    shops: ["DAL-01", "HOU-02", "ATL-03", "CHI-04"],
  },
];

/** @deprecated use MOCK_ACCOUNTS */
export const MOCK_VENDOR_CREDENTIALS = MOCK_ACCOUNTS.filter(
  (a) => a.portalRole === "vendor",
).map((a) => ({
  vendorId: a.accountId,
  vendorName: a.displayName,
  tmtPassword: a.tmtPassword,
  portalToken: a.portalToken,
  shops: a.shops,
}));

const sessions = new Map<string, VendorSession & { passwordHash: string }>();

function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(hashSecret(a));
  const right = Buffer.from(hashSecret(b));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function issueSession(
  account: AccountCredential,
  protocol: AuthProtocol,
  mock: boolean,
): VendorAuthResult {
  const sessionToken = `vp_${randomBytes(24).toString("hex")}`;
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const session: VendorSession = {
    sessionToken,
    vendorId: account.accountId,
    vendorName: account.displayName,
    protocol,
    portalRole: account.portalRole,
    shops: account.shops,
    expiresAt,
  };
  sessions.set(sessionToken, {
    ...session,
    passwordHash: hashSecret(sessionToken),
  });
  return {
    success: true,
    mock,
    message: `Signed in as ${account.displayName} (${account.portalRole}) via ${protocolLabel(protocol)}`,
    session,
  };
}

export function protocolLabel(protocol: AuthProtocol): string {
  switch (protocol) {
    case "tmtPassword":
      return "TMT password";
    case "portalToken":
      return "portal security token";
    case "oidc":
      return "enterprise SSO (OIDC)";
    default:
      return protocol;
  }
}

export function mockAuthenticateVendor(
  input: VendorLoginInput,
): VendorAuthResult {
  if (input.protocol === "oidc") {
    return {
      success: false,
      mock: true,
      message:
        "OIDC/SSO is configured at the fleet IdP. Use TMT password or portal token in this demo, or set OIDC_ISSUER for live SSO.",
    };
  }

  const account = MOCK_ACCOUNTS.find(
    (v) =>
      v.accountId.toLowerCase() === input.vendorId.trim().toLowerCase() &&
      v.portalRole === input.portalRole,
  );
  if (!account) {
    return {
      success: false,
      mock: true,
      message:
        input.portalRole === "shop"
          ? "Unknown shop account. Try SHOP-DAL01 or SHOP-ALL."
          : "Unknown vendor ID. Use the Vendor ID from TMT Vendor Master.",
    };
  }

  const expected =
    input.protocol === "portalToken" ? account.portalToken : account.tmtPassword;
  if (!safeEqual(input.password, expected)) {
    return {
      success: false,
      mock: true,
      message:
        input.protocol === "portalToken"
          ? "Invalid portal security token."
          : "Invalid TMT password.",
    };
  }

  return issueSession(account, input.protocol, true);
}

/** Create a portal session after live TMT / IdP validation succeeds. */
export function createAuthenticatedSession(input: {
  vendorId: string;
  vendorName: string;
  protocol: AuthProtocol;
  portalRole?: PortalRole;
  shops?: string[];
  mock?: boolean;
}): VendorAuthResult {
  return issueSession(
    {
      accountId: input.vendorId,
      displayName: input.vendorName,
      portalRole: input.portalRole ?? "vendor",
      tmtPassword: "",
      portalToken: "",
      shops: input.shops ?? [],
    },
    input.protocol,
    Boolean(input.mock),
  );
}

export function getSession(sessionToken?: string | null): VendorSession | null {
  if (!sessionToken) return null;
  const session = sessions.get(sessionToken);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    sessions.delete(sessionToken);
    return null;
  }
  const { passwordHash: _ignored, ...publicSession } = session;
  return publicSession;
}

export function revokeSession(sessionToken?: string | null): void {
  if (sessionToken) sessions.delete(sessionToken);
}

export function listDemoCredentials(): Array<{
  vendorId: string;
  vendorName: string;
  portalRole: PortalRole;
  protocolHints: string[];
}> {
  return MOCK_ACCOUNTS.map((v) => ({
    vendorId: v.accountId,
    vendorName: v.displayName,
    portalRole: v.portalRole,
    protocolHints:
      v.portalRole === "shop"
        ? ["Shop portal password", "Alternate portal security token"]
        : ["TMT Vendor Master password", "Alternate portal security token"],
  }));
}
