import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const IDENTITY_FILE = "at-identity.json";

export type StoredAtIdentity = {
  version: 1;
  publicKeyPem: string;
  privateKeyPem: string;
  createdAt: string;
};

export type AtIdentitySigner = {
  publicKeyPem: string;
  publicKeyB64: string;
  signUtf8(payload: string): string;
};

function publicKeyRawB64(publicKey: crypto.KeyObject): string {
  const spki = publicKey.export({ format: "der", type: "spki" }) as Buffer;
  return spki.toString("base64");
}

export function loadOrCreateAtIdentity(dataDir: string): AtIdentitySigner {
  const dir = path.resolve(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, IDENTITY_FILE);
  let privateKey: crypto.KeyObject;
  let publicKey: crypto.KeyObject;
  if (fs.existsSync(file)) {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as StoredAtIdentity;
    privateKey = crypto.createPrivateKey(raw.privateKeyPem);
    publicKey = crypto.createPublicKey(raw.publicKeyPem);
  } else {
    const pair = crypto.generateKeyPairSync("ed25519", {
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    publicKey = crypto.createPublicKey(pair.publicKey);
    privateKey = crypto.createPrivateKey(pair.privateKey);
    const stored: StoredAtIdentity = {
      version: 1,
      publicKeyPem: pair.publicKey,
      privateKeyPem: pair.privateKey,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(file, JSON.stringify(stored, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  }
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }) as string;
  const publicKeyB64 = publicKeyRawB64(publicKey);
  return {
    publicKeyPem,
    publicKeyB64,
    signUtf8(payload: string) {
      return crypto
        .sign(null, Buffer.from(payload, "utf8"), privateKey)
        .toString("base64");
    },
  };
}

/** Hub `X-AT-Sig` 载荷：method + path + unix秒 + body SHA256 */
export function buildAtAuthCanonical(
  method: string,
  urlPath: string,
  timestampSec: number,
  bodyUtf8: string,
): string {
  const bodyHash = crypto
    .createHash("sha256")
    .update(bodyUtf8, "utf8")
    .digest("hex");
  return `${method.toUpperCase()}\n${urlPath}\n${timestampSec}\n${bodyHash}`;
}

export function verifyAtAuthSignature(
  publicKeyPem: string,
  canonical: string,
  signatureB64: string,
): boolean {
  try {
    const key = crypto.createPublicKey(publicKeyPem);
    return crypto.verify(
      null,
      Buffer.from(canonical, "utf8"),
      key,
      Buffer.from(signatureB64, "base64"),
    );
  } catch {
    return false;
  }
}