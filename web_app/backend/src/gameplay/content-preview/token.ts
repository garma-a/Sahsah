import { createHash } from "node:crypto";

export const packPreviewTokenHash = (token: string) => createHash("sha256").update(token).digest();
