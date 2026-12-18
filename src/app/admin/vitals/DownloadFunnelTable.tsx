"use client";

import { useMemo, useState } from "react";
import type { FunnelRow } from "@/lib/vitals/download-funnel";
import type { FunnelTotals } from "@/lib/vitals/overview";
import styles from "./vitals.module.css";

const number = new Intl.NumberFormat("en");
const show = (value: number | null | undefined) => (value === null || value === undefined ? "—" : number.format(value));
const names = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code: string) => (code === "XX" ? "Unknown (Cloudflare gave no country)" : names.of(code) ?? code);

export function DownloadFunnelTable({
  rows,
  edge,
  totals,
}: {
  rows: FunnelRow[];
  edge: boolean;
  totals: FunnelTotals;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  const normalized = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!normalized) return rows;
    return rows.filter(
      (row) =>
        row.code.toLowerCase().includes(normalized) ||
        countryName(row.code).toLowerCase().includes(normalized),
    );
  }, [rows, normalized]);

  const visible = normalized || expanded ? filtered : filtered.slice(0, 15);

  return (
    <>
      {rows.length > 8 && (
        <div className={styles.tableToolbar}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter country…"
            aria-label="Filter downloads by country"
            className={styles.searchInput}
          />
          {!normalized && filtered.length > 15 && (
            <button type="button" className={styles.chipButton} onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Top 15" : `Show all ${filtered.length} countries`}
            </button>
          )}
        </div>
      )}
      <div className={styles.tableWrap}>
        <table>
          <thead>
            <tr>
              {[
                "Country",
                "Download clicks",
                "Clicking users",
                "Website installers",
                "Website updates",
                "Update checks",
                "Installs",
                ...(edge ? ["Cloudflare served", "Cloudflare stopped"] : []),
              ].map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.code}>
                <th scope="row">{countryName(row.code)}</th>
                <td>{show(row.clickEvents)}</td>
                <td>{show(row.clickUsers)}</td>
                <td>{show(row.siteInstallers)}</td>
                <td>{show(row.siteUpdates)}</td>
                <td>{show(row.siteChecks)}</td>
                <td>{show(row.devices)}</td>
                {edge && (
                  <>
                    <td>{show(row.edgeServed)}</td>
                    <td>{show(row.edgeStopped)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={styles.totalRow}>
              <th scope="row">Total ({rows.length} countries)</th>
              <td>{show(totals.clickEvents)}</td>
              <td>{show(totals.clickUsers)}</td>
              <td>{show(totals.siteInstallers)}</td>
              <td>{show(totals.siteUpdates)}</td>
              <td>{show(totals.siteChecks)}</td>
              <td>{show(totals.devices)}</td>
              {edge && (
                <>
                  <td>{show(totals.edgeServed)}</td>
                  <td>{show(totals.edgeStopped)}</td>
                </>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
