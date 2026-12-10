import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { sql } from "drizzle-orm";
import type { Request, Response } from "express";
import type { DatabaseConnection } from "../../database/connection.js";
import { recordAudit } from "../audit.js";
import { csvLine } from "../content/csv.js";
import { StaffError } from "../staff-service.js";
import { datasets, exportFilters } from "./queries.js";

export const EXPORT_ROW_LIMIT = 50_000;
const PAGE_SIZE = 500;
const SEND_TIMEOUT_MS = 120_000;
let exportInProgress = false;
const FORMULA_PREFIX = /^(?:[\t\r\n]|[\s\p{White_Space}]*[=+@-])/u;
const FREE_TEXT_COLUMNS = new Set(["display_name", "category_name_ar"]);
const EMAIL = /[\p{L}\p{N}.!#$%&'*+/=?^_`{|}~-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const PHONE = /(?<!\p{Nd})\+?\p{Nd}(?:[\p{Zs}\p{Pd}\p{Cf}().\/_\u066B\u066C]*\p{Nd}){7,}(?!\p{Nd})/gu;

const redactContact = (value: string) => value.replace(EMAIL, "[redacted]").replace(PHONE, "[redacted]");

function exportCell(column: string, value: unknown): string {
  if (value === null) return "not captured";
  if (Array.isArray(value)) return JSON.stringify(value.map(redactContact));
  const text = FREE_TEXT_COLUMNS.has(column) ? redactContact(String(value)) : String(value);
  return FORMULA_PREFIX.test(text) ? `'${text}` : text;
}

export async function downloadExport(database: DatabaseConnection, actorId: string, req: Request, res: Response) {
  if (res.destroyed || req.aborted) return;
  const kind = req.params.kind as keyof typeof datasets;
  if (typeof kind !== "string" || !Object.hasOwn(datasets, kind)) throw new StaffError("not_found", 404);
  const parsed = exportFilters.safeParse(req.query);
  if (!parsed.success) throw new StaffError("invalid_filter");
  const { from, to } = parsed.data;
  const dataset = datasets[kind];
  if (exportInProgress) throw new StaffError("export_busy", 429);
  exportInProgress = true;

  // Finish the CSV and commit its audit record before sending bytes. A slow client never holds a DB connection.
  const controller = new AbortController();
  const { signal } = controller;
  res.once("close", () => controller.abort());
  let directory: string | undefined;
  try {
    directory = await mkdtemp(path.join(tmpdir(), "sahsah-export-"));
    const filename = path.join(directory, "export.csv");
    const file = await open(filename, "wx", 0o600);
    let rowCount = 0;
    let capped = false;
    try {
      await file.writeFile(`\uFEFF${csvLine(dataset.columns)}\r\n`);
      signal.throwIfAborted();
      await database.transaction(async (tx) => {
        await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`);
        let cursor: { id: string; sortAt?: string } | undefined;
        while (true) {
          signal.throwIfAborted();
          const limit = Math.min(PAGE_SIZE, EXPORT_ROW_LIMIT - rowCount + 1);
          const rows = await dataset.read(tx, { filters: parsed.data, cursor, limit });
          const included = rows.slice(0, EXPORT_ROW_LIMIT - rowCount);
          if (included.length) {
            const lines = included.map(({ id: _id, ...row }) =>
              csvLine(Object.entries(row).flatMap(([column, value]) =>
                column === "sortAt" ? [] : [exportCell(column, value)])));
            await file.writeFile(`${lines.join("\r\n")}\r\n`);
            rowCount += included.length;
          }
          capped = rows.length > included.length;
          if (capped || rows.length < limit) break;
          cursor = rows.at(-1);
        }
        signal.throwIfAborted();
        await recordAudit(tx, {
          staffId: actorId,
          action: `export.${kind}`,
          targetKind: "export",
          targetKey: kind,
          requestKey: randomUUID(),
          details: { rowCount, capped, filters: { from: from ?? null, to: to ?? null, timezone: "Africa/Cairo" } },
        });
      });
    } finally {
      await file.close();
    }
    signal.throwIfAborted();
    res.attachment(`sahsah-${kind}${capped ? "-capped" : ""}.csv`);
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "X-Export-Capped": String(capped),
      "X-Export-Row-Count": String(rowCount),
    });
    // A client that stops reading must not hold the export slot or the temporary file.
    const sendSignal = AbortSignal.any([signal, AbortSignal.timeout(SEND_TIMEOUT_MS)]);
    try {
      await pipeline(createReadStream(filename), res, { signal: sendSignal });
    } catch (error) {
      if (!sendSignal.aborted) throw error;
      res.destroy();
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    exportInProgress = false;
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
