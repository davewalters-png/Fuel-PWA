import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const VendorLoginSchema = z.object({
  vendorId: z.string().min(1),
  password: z.string().min(1),
  /**
   * Authentication protocol:
   * - tmtPassword: password assigned on the TMT Vendor Master
   * - portalToken: alternate one-time / shared portal secret
   * - oidc: reserved for SSO handoff (requires IdP configuration)
   */
  protocol: z.enum(["tmtPassword", "portalToken", "oidc"]).default("tmtPassword"),
});

export type VendorLoginInput = z.infer<typeof VendorLoginSchema>;

export type AuthProtocol = VendorLoginInput["protocol"];

export interface VendorSession {
  sessionToken: string;
  vendorId: string;
  vendorName: string;
  protocol: AuthProtocol;
  shops: string[];
  expiresAt: string;
}

export interface VendorAuthResult {
  success: boolean;
  mock: boolean;
  message: string;
  session?: VendorSession;
}

interface VendorCredential {
  vendorId: string;
  vendorName: string;
  /** Demo password mirrored from TMT Vendor Master */
  tmtPassword: string;
  /** Alternate portal shared secret */
  portalToken: string;
  shops: string[];
}

/** Seed vendors for mock / demo. Live mode validates against TMT. */
export const MOCK_VENDOR_CREDENTIALS: VendorCredential[] = [
  {
    vendorId: "VND-SPEEDCO",
    vendorName: "SpeedCo Fleet Services",
    tmtPassword: "TmtVendor!42",
    portalToken: "PORTAL-SPEEDCO-DEMO",
    shops: ["DAL-01", "HOU-02", "ATL-03", "CHI-04"],
  },
  {
    vendorId: "VND-FLEETNET",
    vendorName: "FleetNet Service Partners",
    tmtPassword: "FleetNet#19",
    portalToken: "PORTAL-FLEETNET-DEMO",
    shops: ["DAL-01", "ATL-03"],
  },
];

const sessions = new Map<
  string,
  VendorSession & { passwordHash: string }
>();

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
  vendor: VendorCredential,
  protocol: AuthProtocol,
  mock: boolean,
): VendorAuthResult {
  const sessionToken = `vp_${randomBytes(24).toString("hex")}`;
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const session: VendorSession = {
    sessionToken,
    vendorId: vendor.vendorId,
    vendorName: vendor.vendorName,
    protocol,
    shops: vendor.shops,
    expiresAt,
  };
  sessions.set(sessionToken, {
    ...session,
    passwordHash: hashSecret(sessionToken),
  });
  return {
    success: true,
    mock,
    message: `Signed in as ${vendor.vendorName} via ${protocolLabel(protocol)}`,
    session,
  };
}

export function protocolLabel(protocol: AuthProtocol): string {
  switch (protocol) {
    case "tmtPassword":
      return "TMT vendor password";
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

  const vendor = MOCK_VENDOR_CREDENTIALS.find(
    (v) => v.vendorId.toLowerCase() === input.vendorId.trim().toLowerCase(),
  );
  if (!vendor) {
    return {
      success: false,
      mock: true,
      message: "Unknown vendor ID. Use the Vendor ID from TMT Vendor Master.",
    };
  }

  const expected =
    input.protocol === "portalToken" ? vendor.portalToken : vendor.tmtPassword;
  if (!safeEqual(input.password, expected)) {
    return {
      success: false,
      mock: true,
      message:
        input.protocol === "portalToken"
          ? "Invalid portal security token."
          : "Invalid TMT vendor password.",
    };
  }

  return issueSession(vendor, input.protocol, true);
}

/** Create a portal session after live TMT / IdP validation succeeds. */
export function createAuthenticatedSession(input: {
  vendorId: string;
  vendorName: string;
  protocol: AuthProtocol;
  shops?: string[];
  mock?: boolean;
}): VendorAuthResult {
  return issueSession(
    {
      vendorId: input.vendorId,
      vendorName: input.vendorName,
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
  protocolHints: string[];
}> {
  return MOCK_VENDOR_CREDENTIALS.map((v) => ({
    vendorId: v.vendorId,
    vendorName: v.vendorName,
    protocolHints: [
      "TMT Vendor Master password",
      "Alternate portal security token",
    ],
  }));
}
