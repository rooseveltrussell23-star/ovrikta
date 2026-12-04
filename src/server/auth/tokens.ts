import { createHash } from "node:crypto";

/** SHA-256 of a bearer token. Only hashes are stored; raw tokens live in cookies or invite links. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
