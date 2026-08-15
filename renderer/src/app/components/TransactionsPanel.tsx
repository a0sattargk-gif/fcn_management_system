"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getDefaultDate } from "../services/appDate";

// A Cash-Received-style transaction list, reused by the Debit Note and Credit
// Note pages. Each page shows only its OWN transaction type (the Debit Note
// page lists debit notes, the Credit Note page lists credit notes) — never cash
// payments. Scope adjusts automatically:
//   • no area selected  → every area's transactions for the current month
//   • an area selected   → that area's transactions (all history)
//   • a person selected  → that person's transactions (all history)
// Rows are always shown newest transaction first.

type Props = {
  db: any;
  areas: any[];
  selectedAreaId: string;
  selectedPersonId: string;
  // Which transaction type(s) this panel lists, e.g. ["credit-note"] or
  // ["customer-debit"].
  types: string[];
  // Section heading + noun used in labels, e.g. "Credit Notes" / "Debit Notes".
  heading: string;
  // Bump this whenever the parent adds or deletes a record so the list reloads.
  refreshKey?: number;
};

const typeLabel = (t: string) =>
  t === "credit-note"
    ? "Credit Note"
    : t === "customer-debit"
      ? "Debit Note"
      : "Payment";

const badgeClass = (t: string) =>
  t === "credit-note"
    ? "bg-emerald-100 text-emerald-700"
    : t === "customer-debit"
      ? "bg-red-100 text-red-700"
      : "bg-blue-100 text-blue-700";

export default function TransactionsPanel({
  db,
  areas,
  selectedAreaId,
  selectedPersonId,
  types,
  heading,
  refreshKey = 0,
}: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // The month shown in the default (all-areas) view.
  const currentMonth = getDefaultDate().slice(0, 7);
  const currentMonthLabel = /^\d{4}-\d{2}$/.test(currentMonth)
    ? new Date(currentMonth + "-01").toLocaleString("default", {
        month: "long",
        year: "numeric",
      })
    : currentMonth;

  const rowTime = (r: any) =>
    new Date(r?.createdAt || r?.date || 0).getTime();

  const monthOf = (r: any) =>
    r?.month ||
    (r?.date && typeof r.date === "string" && /^\d{4}-\d{2}/.test(r.date)
      ? r.date.slice(0, 7)
      : "") ||
    (r?.createdAt ? new Date(r.createdAt).toISOString().slice(0, 7) : "");

  useEffect(() => {
    const load = async () => {
      if (!db) return;
      setLoading(true);
      try {
        const res = await db.localDB.allDocs({ include_docs: true });
        const docs = (res.rows || [])
          .map((r: any) => r.doc)
          .filter((d: any) => d && !d._deleted);

        // Resolve names / connection numbers for docs that don't carry them.
        const personMap = new Map<string, any>();
        docs.forEach((d: any) => {
          if (d.type === "person" && d._id) personMap.set(d._id, d);
        });

        // Area id → name lookup (from the areas passed in by the parent).
        const areaMap = new Map<string, string>();
        areas.forEach((a: any) => {
          if (a?._id) areaMap.set(a._id, a.name);
        });

        let tx = docs.filter(
          (d: any) =>
            types.includes(d.type) &&
            // The automatic initial monthly-fee debit is internal bookkeeping,
            // not a real debit-note entry, so it is left out.
            !(d.type === "customer-debit" && d.isMonthlyFee),
        );

        if (selectedPersonId) {
          tx = tx.filter((d: any) => d.personId === selectedPersonId);
        } else if (selectedAreaId) {
          tx = tx.filter((d: any) => d.areaId === selectedAreaId);
        } else {
          tx = tx.filter((d: any) => monthOf(d) === currentMonth);
        }

        const enriched = tx
          .map((d: any) => {
            const person = personMap.get(d.personId);
            return {
              ...d,
              areaName: areaMap.get(d.areaId) || d.areaName || "-",
              personName: d.personName || person?.name || "-",
              connectionNumber:
                d.connectionNumber ?? person?.connectionNumber ?? "-",
              personAddress: d.personAddress || person?.address || "-",
            };
          })
          .sort((a: any, b: any) => rowTime(b) - rowTime(a));

        setRows(enriched);
      } catch (e) {
        console.warn("failed to load transactions", e);
      }
      setLoading(false);
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, selectedAreaId, selectedPersonId, refreshKey, types.join(","), areas]);

  const scopeLabel = useMemo(() => {
    if (selectedPersonId) return "this customer";
    if (selectedAreaId) {
      const name = areas.find((a) => a._id === selectedAreaId)?.name;
      return name ? `area "${name}"` : "this area";
    }
    return `all areas — ${currentMonthLabel}`;
  }, [selectedAreaId, selectedPersonId, areas, currentMonthLabel]);

  const areaName =
    areas.find((a) => a._id === selectedAreaId)?.name || "All Areas";

  const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0);

  const printList = () => {
    if (rows.length === 0) {
      alert(`No ${heading.toLowerCase()} to print`);
      return;
    }
    const win = window.open("", "", "width=1200,height=700");
    if (!win) return;

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Family Cable Network - ${heading}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: Arial, sans-serif; padding: 8px 10px; color: #111827; }
          h1 { text-align: center; font-size: 15px; margin-bottom: 2px; }
          .meta { font-size:13px; margin-bottom: 6px; line-height: 1.25; color: #4b5563; }
          .summary { font-size:13px; margin-top: 6px; font-weight: bold; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; }
          thead { background-color: #f3f4f6; }
          th { padding:4px 7px; font-size:13px; border: 1px solid #d1d5db; text-align: left; font-weight: bold; }
          td { padding:4px 7px; font-size:13px; border: 1px solid #e5e7eb; }
          .amount { text-align: right; }
          .footer { font-size:13px; margin-top: 6px; text-align: center; font-weight: bold; color: #111827; border-top: 1px solid #d1d5db; padding-top: 6px; }
          @page { size: A4 landscape; margin: 8mm; }
          @media print { body { padding: 6px; } }
        </style>
      </head>
      <body>
        <h1>Family Cable Network</h1>
        <div class="meta">
          <div><strong>Report:</strong> ${heading}</div>
          <div><strong>Area:</strong> ${areaName}</div>
          ${!selectedAreaId ? `<div><strong>Period:</strong> ${currentMonthLabel}</div>` : ""}
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Area</th>
              <th>Receipt No</th>
              <th>Connection #</th>
              <th>Person</th>
              <th>Address</th>
              <th>Description</th>
              <th class="amount">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) => `
              <tr>
                <td>${r.date || "-"}</td>
                <td>${r.areaName || "-"}</td>
                <td>${r.receiptNo || "-"}</td>
                <td>${r.connectionNumber ?? "-"}</td>
                <td style="font-weight:700">${r.personName || "-"}</td>
                <td>${r.personAddress || "-"}</td>
                <td>${r.description || "-"}</td>
                <td class="amount">Rs.${Number(r.amount ?? 0).toFixed(2)}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
        <div class="summary">Total ${heading}: Rs. ${total.toFixed(2)}</div>
        <div class="footer">Family Cable TV Network — ${areaName}</div>
        <script>window.print();</script>
      </body>
      </html>
    `;
    win.document.write(html);
    win.document.close();
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 mt-8">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-800">{heading}</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Showing all {heading.toLowerCase()} for {scopeLabel}.
            {!selectedAreaId &&
              " Select an area above to filter, or pick a customer for their history."}
          </p>
        </div>
        {rows.length > 0 && (
          <button
            onClick={printList}
            className="px-4 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition"
          >
            Print List
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-sm text-gray-500 py-6 text-center">
          Loading {heading.toLowerCase()}...
        </div>
      ) : rows.length === 0 ? (
        <div className="text-sm text-gray-500 py-6 text-center">
          No {heading.toLowerCase()} found for {scopeLabel}.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Area</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Receipt No</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Connection #</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Person</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Address</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Description</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Amount</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {rows.map((r) => (
                <tr key={r._id} className="hover:bg-gray-50">
                  <td className="px-6 py-3 text-sm text-gray-600 whitespace-nowrap">{r.date || "-"}</td>
                  <td className="px-6 py-3 text-sm text-gray-700">{r.areaName || "-"}</td>
                  <td className="px-6 py-3 text-sm text-gray-900 font-medium">{r.receiptNo || "-"}</td>
                  <td className="px-6 py-3 text-sm text-gray-900">{r.connectionNumber ?? "-"}</td>
                  <td className="px-6 py-3 text-sm text-gray-900">{r.personName || "-"}</td>
                  <td className="px-6 py-3 text-sm text-gray-500">{r.personAddress || "-"}</td>
                  <td className="px-6 py-3 text-sm text-gray-500">{r.description || "-"}</td>
                  <td
                    className={`px-6 py-3 text-sm text-right font-semibold ${
                      r.type === "customer-debit"
                        ? "text-red-600"
                        : "text-emerald-700"
                    }`}
                  >
                    Rs.{Number(r.amount ?? 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
