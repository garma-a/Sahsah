import React, { useEffect, useState } from "react";
import { Box, Button, H3, Input, Label, Text } from "@adminjs/design-system";
import { ApiClient } from "adminjs";

const api = new ApiClient();
const exports = [
  { kind: "users", label: "Users", description: "Account names, states, token balances and hosting history." },
  { kind: "games", label: "Games", description: "Hosts, rooms, Arabic category names, game status and the number of questions opened." },
  { kind: "packs", label: "Packs", description: "Categories, pack status, question counts, games that opened a question from the pack and recorded publication dates." },
  { kind: "payments", label: "Payments", description: "Token orders, buyers, beneficiaries, promos and amounts in major currency units (100 piastres = 1 EGP)." },
];

export default function ExportsPage() {
  const [rowLimit, setRowLimit] = useState(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.getPage({ pageName: "exports" })
      .then(({ data }) => { if (active) setRowLimit(data.rowLimit); })
      .catch(() => { if (active) setError("Exports are unavailable. Reload the page or sign in again."); });
    return () => { active = false; };
  }, []);

  const invalidRange = Boolean(from && to && from > to);

  async function download({ kind, label }) {
    setBusy(kind);
    setError("");
    setStatus("");
    try {
      const query = new URLSearchParams();
      if (from) query.set("from", from);
      if (to) query.set("to", to);
      const response = await fetch(`/admin/api/exports/${kind}?${query}`, {
        method: "POST",
        mode: "same-origin",
        // The dashboard's default no-referrer policy can produce an opaque Origin on POST.
        referrerPolicy: "strict-origin",
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        if (problem?.error === "export_busy") {
          throw new Error("Another export is in progress. Try again when it finishes. يجري تصدير ملف آخر الآن. حاول مرة أخرى بعد انتهائه.");
        }
        if (problem?.error === "export_origin_required") throw new Error("Start the download from the Exports page on this dashboard.");
        if (problem?.error === "forbidden") throw new Error("You need an active Admin or Super Admin session to export data.");
        if (problem?.error === "invalid_filter") throw new Error("Enter a valid date range and try again.");
        throw new Error("The export could not be downloaded. Try again.");
      }

      const capped = response.headers.get("X-Export-Capped") === "true";
      const rowCount = Number(response.headers.get("X-Export-Row-Count"));
      const count = rowCount.toLocaleString("en");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `sahsah-${kind}${capped ? "-capped" : ""}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus(capped
        ? `${label} CSV reached the ${count}-row limit. Try a shorter date range to find rows beyond the limit.`
        : `${label} CSV contains ${count} data ${rowCount === 1 ? "row" : "rows"}.`);
    } catch (failure) {
      setError(failure.message || "The export could not be downloaded. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Box variant="white">
      <H3>Exports</H3>
      {error ? <Text role="alert" color="error" mb="lg">{error}</Text> : null}
      {rowLimit === null && !error ? <Text role="status">Loading exports…</Text> : null}
      {rowLimit !== null ? (
        <>
          <Text mb="lg">
            Filter by creation date, or start date for games. Both dates are inclusive in Cairo time. CSV timestamps use UTC.
            Each download contains up to {rowLimit.toLocaleString("en")} rows.
          </Text>
          <Box flex mb="lg" style={{ gap: 16 }}>
            <Box>
              <Label htmlFor="exports-from">From (optional)</Label>
              <Input id="exports-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </Box>
            <Box>
              <Label htmlFor="exports-to">Through (optional)</Label>
              <Input id="exports-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </Box>
          </Box>
          {invalidRange ? <Text role="alert" color="error" mb="lg">The end date must be on or after the start date.</Text> : null}
          <Text role="status" mb="lg">{status}</Text>
          {exports.map((item) => (
            <Box key={item.kind} flex py="md" style={{ alignItems: "center", justifyContent: "space-between", gap: 24, borderTop: "1px solid #e7e2d5" }}>
              <Box>
                <Text fontWeight="bold">{item.label}</Text>
                <Text>{item.description}</Text>
              </Box>
              <Button type="button" variant="outlined" disabled={busy !== null || invalidRange} onClick={() => download(item)}>
                {busy === item.kind ? "Preparing CSV…" : `Download ${item.label.toLowerCase()} CSV`}
              </Button>
            </Box>
          ))}
        </>
      ) : null}
    </Box>
  );
}
