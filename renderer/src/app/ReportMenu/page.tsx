"use client";

import React, { useEffect, useRef, useState } from "react";
import { initDB } from "../services/db";
import { getDefaultDate } from "../services/appDate";
import { sortByConnection } from "../services/sortByConnection";

export default function ReportMenuPage() {
  const [db, setDb] = useState<any>(null);
  const [areas, setAreas] = useState<any[]>([]);
  const [areaQuery, setAreaQuery] = useState("");
  const [areaSuggestions, setAreaSuggestions] = useState<any[]>([]);
  const [selectedArea, setSelectedArea] = useState("");

  const [personsInArea, setPersonsInArea] = useState<any[]>([]);
  const [connectionQuery, setConnectionQuery] = useState("");
  const [connectionSuggestions, setConnectionSuggestions] = useState<any[]>([]);
  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [selectedPersonName, setSelectedPersonName] = useState("");
  const [selectedPersonAddress, setSelectedPersonAddress] = useState("");
  const [selectedPersonFee, setSelectedPersonFee] = useState<number | "">("");
  const [selectedPersonCreatedAt, setSelectedPersonCreatedAt] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [records, setRecords] = useState<any[]>([]);
  // Extra debit-note charges (purchases on credit), excluding the automatic
  // initial monthly-fee debit which the monthly-fee accumulation already covers.
  const [extraDebits, setExtraDebits] = useState<any[]>([]);
  const [displayRows, setDisplayRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Refs for Enter-key navigation between form fields
  const areaRef = useRef<HTMLInputElement>(null);
  const connectionRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  const onAreaQueryChange = (value: string) => {
    setAreaQuery(value);

    if (!value.trim()) {
      setAreaSuggestions([]);
      setSelectedArea("");
      return;
    }

    const q = value.toLowerCase();

    const filtered = areas.filter((area) =>
      String(area.name || "").toLowerCase().includes(q),
    );

    setAreaSuggestions(filtered.slice(0, 10));
  };

  const onAreaSelect = async (area: any) => {
    setAreaQuery(area.name);
    setAreaSuggestions([]);
    await onAreaChange(area._id);
  };

  // Helpers
  const getMonthString = (dateInput?: any) => {
    const date = dateInput ? new Date(dateInput) : new Date();

    if (Number.isNaN(date.getTime())) {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    }

    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  };

  const isValidMonth = (month: string) => /^[0-9]{4}-[0-9]{2}$/.test(month || "");

  const handleDateChange = (value: string) => {
    setSelectedDate(value);
    setSelectedMonth(value ? value.slice(0, 7) : "");
  };

  const calculateMonthsBetween = (start: string, end: string) => {
    if (!isValidMonth(start) || !isValidMonth(end)) return 0;
    if (end < start) return 0;

    const [startYear, startMonth] = start.split("-").map(Number);
    const [endYear, endMonth] = end.split("-").map(Number);
    return (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
  };

  useEffect(() => {
    const setup = async () => {
      const pouch = await initDB();
      if (!pouch) return;
      setDb(pouch);
      try {
        const a = await pouch.getAreas();
        setAreas(a || []);
      } catch (e) {
        console.warn("failed to load areas", e);
      }
      setLoading(false);
    };
    setup();
  }, []);

  const onAreaChange = async (areaId: string) => {
    setSelectedArea(areaId);
    setSelectedPersonId("");
    setSelectedPersonName("");
    setSelectedPersonAddress("");
    setSelectedPersonFee("");
    setSelectedPersonCreatedAt(null);
    setRecords([]);
    setExtraDebits([]);
    setConnectionQuery("");
    setConnectionSuggestions([]);
    setSelectedMonth("");
    setSelectedDate("");

    if (!db || !areaId) return;

    try {
      const p = await db.getPersonsByArea(areaId);
      setPersonsInArea(p || []);
      await loadRecords(areaId);
    } catch (e) {
      console.warn("failed to load persons/records", e);
    }
  };

  const onPersonSelect = (personId: string) => {
    setSelectedPersonId(personId);
    const person = personsInArea.find((x) => x._id === personId);

    if (person) {
      setSelectedPersonName(person?.name || "");
      setSelectedPersonAddress(person?.address || "");
      setSelectedPersonFee(person?.amount || "");
      setSelectedPersonCreatedAt(person?.createdAt ?? null);
      setConnectionQuery(String(person.connectionNumber ?? person.number ?? person.name ?? ""));
      setConnectionSuggestions([]);

      // Auto-fill today, but user can manually edit the date
      const today = getDefaultDate();
      setSelectedDate(today);
      setSelectedMonth(today.slice(0, 7));
    }
  };

  const clearPersonSelection = () => {
    setSelectedPersonId("");
    setSelectedPersonName("");
    setSelectedPersonAddress("");
    setSelectedPersonFee("");
    setSelectedPersonCreatedAt(null);
    setConnectionQuery("");
    setConnectionSuggestions([]);
  };

  const loadRecords = async (areaId: string) => {
    if (!db) return;

    try {
      const res = await db.localDB.allDocs({ include_docs: true });

      const all = res.rows
        .map((row: any) => row.doc)
        .filter((doc: any) => doc && !doc._deleted && doc.areaId === areaId);

      // Money received from the customer = cash payments + credit notes (a credit
      // note is a concession that reduces what the customer owes, like a payment).
      const received = all.filter((doc: any) =>
        ["debit", "payment", "cash-received", "cashReceived", "credit-note"].includes(
          doc.type,
        ),
      );

      // Extra charges = debit notes / purchases on credit. The automatic initial
      // monthly-fee debit is skipped because the monthly-fee accumulation counts it.
      const charges = all.filter(
        (doc: any) => doc.type === "customer-debit" && !doc.isMonthlyFee,
      );

      setRecords(received || []);
      setExtraDebits(charges || []);
    } catch (e) {
      console.warn("failed to load records", e);
    }
  };

  // Compute display rows (all persons or selected single person, with pending logic)
  useEffect(() => {
    if (!selectedArea || personsInArea.length === 0) {
      setDisplayRows([]);
      return;
    }

    const personsToShow = selectedPersonId
      ? personsInArea.filter((person) => person._id === selectedPersonId)
      : personsInArea;

    const rows = personsToShow.map((person) => {
      const monthlyFee = Number(person.amount || 0);
      const personRecords = records.filter((r: any) => r.personId === person._id);

      const currentMonthStr = getMonthString(new Date());
      const registeredMonth = getMonthString(new Date(person.createdAt || new Date()));

      // Period end = the selected month (if filtering), otherwise the real current month.
      const periodEndMonth = selectedMonth || currentMonthStr;

      // Fee accumulates 1 monthlyFee per calendar month from registration through periodEnd
      // (inclusive). Switching the filter to a later month → more months × monthlyFee.
      // This accumulation only applies to the monthly fee, never to credit/debit payments.
      const monthsCharged = Math.max(
        0,
        calculateMonthsBetween(registeredMonth, periodEndMonth),
      );

      // Extra debit-note charges raised on this customer up to and including periodEnd.
      const debitsThroughPeriod = extraDebits
        .filter((r: any) => r.personId === person._id)
        .filter((r: any) => {
          const rMonth = r.month || getMonthString(new Date(r.createdAt));
          return rMonth <= periodEndMonth;
        })
        .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);

      // Expected = accumulated monthly fees + any extra debit-note charges.
      const totalExpected = monthlyFee * monthsCharged + debitsThroughPeriod;

      // Sum all payments (credit/debit/cash-received) up to and including periodEnd.
      const recordsThroughPeriod = personRecords.filter((r: any) => {
        const rMonth = r.month || getMonthString(new Date(r.createdAt));
        return rMonth <= periodEndMonth;
      });
      const totalPaid = recordsThroughPeriod.reduce(
        (sum: number, r: any) => sum + Number(r.amount || 0),
        0,
      );

      // Can be negative = advance (customer paid extra)
      const pendingTotal = totalExpected - totalPaid;

      // Month shown = the selected filter month, otherwise the month in which
      // the person's most recent payment transaction was made.
      const latestPaymentMonth = personRecords.length
        ? personRecords
            .map((r: any) => r.month || getMonthString(new Date(r.createdAt)))
            .sort()
            .slice(-1)[0]
        : "";
      const displayMonth = selectedMonth || latestPaymentMonth;

      // "Amount received" column shows payments made in the displayed month.
      const periodRecords = displayMonth
        ? personRecords.filter(
            (r: any) =>
              (r.month || getMonthString(new Date(r.createdAt))) === displayMonth,
          )
        : [];
      const paidThisPeriod = periodRecords.reduce(
        (sum: number, r: any) => sum + Number(r.amount || 0),
        0,
      );

      // Balance BEFORE the displayed month's payments were made:
      // previous bill - paid this month = pending after payment.
      const previousBill = pendingTotal + paidThisPeriod;

      // Receipt no(s) entered on the Cash Received page for these payments.
      const receiptNo = Array.from(
        new Set(
          periodRecords
            .map((r: any) => String(r.receiptNo || "").trim())
            .filter(Boolean),
        ),
      ).join(", ");

      const monthDisplayed = displayMonth
        ? new Date(displayMonth + "-01").toLocaleString("default", {
            month: "long",
            year: "numeric",
          })
        : "-";

      return {
        _id: person._id + "_computed_" + (selectedMonth || "all"),
        personId: person._id,
        personName: person.name,
        connectionNumber: person.connectionNumber || "-",
        personAddress: person.address || "-",
        phoneNumber: person.phoneNumber || "-",
        personMonthlyFee: monthlyFee,
        receiptNo,
        month: monthDisplayed,
        previousBill,
        amount: paidThisPeriod,
        remainingAfterPayment: pendingTotal,
        isComputed: paidThisPeriod === 0,
      };
    });

    // Sort by connection number ascending (numeric: 1, 2, 11, 22 — not 1, 11, 2, 22).
    setDisplayRows(sortByConnection(rows));
  }, [selectedArea, selectedMonth, selectedPersonId, personsInArea, records, extraDebits]);

  // ===== BACKUP (original print layout) =====
  /*
  // Print function - prints the visible monthly view
  const printRecords = () => {
    const printWindow = window.open("", "", "width=1200,height=600");
    if (!printWindow) return;

    const toPrint = displayRows;

    if (toPrint.length === 0) {
      alert("No records to print for the current view");
      return;
    }

    const areaName = areas.find((a) => a._id === selectedArea)?.name || "All Areas";
    const reportName = selectedMonth
      ? `Monthly Report (${new Date(selectedMonth + "-01").toLocaleString("default", { month: "long", year: "numeric" })})`
      : "Running Balances";

    const totalReceived = toPrint.reduce(
      (sum, r) => sum + Number(r.amount || 0),
      0,
    );
    const totalPending = toPrint.reduce(
      (sum, r) => sum + Number(r.remainingAfterPayment || 0),
      0,
    );

    const tableHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Family Cable Network - ${reportName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: Arial, sans-serif; padding: 20px; color: #111827; }
          h1 { text-align: center; margin-bottom: 10px; font-size: 24px; }
          .meta { margin-bottom: 20px; font-size: 13px; color: #4b5563; }
          .summary { margin-top: 15px; font-weight: bold; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          thead { background-color: #f3f4f6; }
          th { padding: 10px; text-align: left; font-weight: bold; border: 1px solid #d1d5db; font-size: 12px; }
          td { padding: 9px 10px; border: 1px solid #e5e7eb; font-size: 12px; }
          .amount { text-align: right; }
          .pending { color: #dc2626; font-weight: bold; text-align: right; }
          .footer { margin-top: 30px; text-align: center; font-size: 14px; font-weight: bold; color: #111827; border-top: 1px solid #d1d5db; padding-top: 12px; }
          @media print { body { padding: 10px; } }
        </style>
      </head>
      <body>
        <h1>Family Cable Network</h1>
        <div class="meta">
          <div><strong>Report:</strong> ${reportName}</div>
          <div><strong>Area:</strong> ${areaName}</div>
          ${selectedPersonName ? `<div><strong>Customer:</strong> ${selectedPersonName} (${connectionQuery})</div>` : ""}
          <div><strong>Printed:</strong> ${new Date().toLocaleString()}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Receipt No</th>
              <th>Person</th>
              <th>Connection #</th>
              <th>Address</th>
              <th>Phone Number</th>
              <th>Monthly Fee</th>
              <th>Month</th>
              <th class="amount">Previous Bill</th>
              <th class="amount">Amount Received</th>
              <th class="amount">Pending / Balance Due</th>
            </tr>
          </thead>
          <tbody>
            ${toPrint
              .map(
                (r) => `
              <tr>
                <td>${r.receiptNo || "-"}</td>
                <td style="font-weight:700">${r.personName || "-"}</td>
                <td>${r.connectionNumber || "-"}</td>
                <td>${r.personAddress || "-"}</td>
                <td>${r.phoneNumber || "-"}</td>
                <td class="amount">Rs.${Number(r.personMonthlyFee ?? 0).toFixed(2)}</td>
                <td>${r.month}</td>
                <td class="amount">${Number(r.previousBill ?? 0) < 0 ? `- Rs.${Math.abs(Number(r.previousBill ?? 0)).toFixed(2)}` : `Rs.${Number(r.previousBill ?? 0).toFixed(2)}`}</td>
                <td class="amount">Rs.${Number(r.amount ?? 0).toFixed(2)}</td>
                <td class="pending">${Number(r.remainingAfterPayment ?? 0) < 0 ? `- Rs.${Math.abs(Number(r.remainingAfterPayment ?? 0)).toFixed(2)}` : `Rs.${Number(r.remainingAfterPayment ?? 0).toFixed(2)}`}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
        <div class="summary">Total Received: Rs. ${totalReceived.toFixed(2)} &nbsp;|&nbsp; Total Pending: Rs. ${totalPending.toFixed(2)}</div>
        <div class="footer">Family Cable TV Network — ${areaName}</div>
        <script>window.print();</script>
      </body>
      </html>
    `;

    printWindow.document.write(tableHTML);
    printWindow.document.close();
  };
  */

  // Print function - prints the visible monthly view (COMPACT layout)
  const printRecords = () => {
    const printWindow = window.open("", "", "width=1200,height=600");
    if (!printWindow) return;

    const toPrint = displayRows;

    if (toPrint.length === 0) {
      alert("No records to print for the current view");
      return;
    }

    const areaName = areas.find((a) => a._id === selectedArea)?.name || "All Areas";
    const reportName = selectedMonth
      ? `Monthly Report (${new Date(selectedMonth + "-01").toLocaleString("default", { month: "long", year: "numeric" })})`
      : "Running Balances";

    const totalReceived = toPrint.reduce(
      (sum, r) => sum + Number(r.amount || 0),
      0,
    );
    const totalPending = toPrint.reduce(
      (sum, r) => sum + Number(r.remainingAfterPayment || 0),
      0,
    );

    const tableHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Family Cable Network - ${reportName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: Arial, sans-serif; padding: 8px 10px; color: #111827; }
          h1 { text-align: center; font-size: 15px; margin-bottom: 2px; }
          h2 { font-size:13px; }
          .meta { font-size:13px; margin-bottom: 6px; line-height: 1.25; color: #4b5563; }
          .summary { font-size:13px; margin-top: 6px; font-weight: bold; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; }
          thead { background: #f3f4f6; }
          th { padding:4px 7px; font-size:13px; border: 1px solid #d1d5db; text-align: left; font-weight: bold; }
          td { padding:4px 7px; font-size:13px; border: 1px solid #e5e7eb; }
          .amount { text-align: right; font-size:13px; }
          .pending { color: #dc2626; font-weight: bold; text-align: right; font-size:13px; }
          .footer { font-size:13px; margin-top: 6px; text-align: center; font-weight: bold; color: #111827; border-top: 1px solid #d1d5db; padding-top: 6px; }
          @page { size: A4 landscape; margin: 8mm; }
          @media print { body { padding: 6px; } }
        </style>
      </head>
      <body>
        <h1>Family Cable Network</h1>
        <div class="meta">
          <div><strong>Report:</strong> ${reportName}</div>
          <div><strong>Area:</strong> ${areaName}</div>
          ${selectedPersonName ? `<div><strong>Customer:</strong> ${selectedPersonName} (${connectionQuery})</div>` : ""}
          <div><strong>Printed:</strong> ${new Date().toLocaleString()}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Receipt No</th>
              <th>Person</th>
              <th>Connection #</th>
              <th>Address</th>
              <th>Phone Number</th>
              <th>Monthly Fee</th>
              <th>Month</th>
              <th class="amount">Previous Bill</th>
              <th class="amount">Amount Received</th>
              <th class="amount">Pending / Balance Due</th>
            </tr>
          </thead>
          <tbody>
            ${toPrint
              .map(
                (r) => `
              <tr>
                <td>${r.receiptNo || "-"}</td>
                <td style="font-weight:700">${r.personName || "-"}</td>
                <td>${r.connectionNumber || "-"}</td>
                <td>${r.personAddress || "-"}</td>
                <td>${r.phoneNumber || "-"}</td>
                <td class="amount">Rs.${Number(r.personMonthlyFee ?? 0).toFixed(2)}</td>
                <td>${r.month}</td>
                <td class="amount">${Number(r.previousBill ?? 0) < 0 ? `- Rs.${Math.abs(Number(r.previousBill ?? 0)).toFixed(2)}` : `Rs.${Number(r.previousBill ?? 0).toFixed(2)}`}</td>
                <td class="amount">Rs.${Number(r.amount ?? 0).toFixed(2)}</td>
                <td class="pending">${Number(r.remainingAfterPayment ?? 0) < 0 ? `- Rs.${Math.abs(Number(r.remainingAfterPayment ?? 0)).toFixed(2)}` : `Rs.${Number(r.remainingAfterPayment ?? 0).toFixed(2)}`}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
        <div class="summary">Total Received: Rs. ${totalReceived.toFixed(2)} &nbsp;|&nbsp; Total Pending: Rs. ${totalPending.toFixed(2)}</div>
        <div class="footer">Family Cable TV Network — ${areaName}</div>
        <script>window.print();</script>
      </body>
      </html>
    `;

    printWindow.document.write(tableHTML);
    printWindow.document.close();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-lg text-gray-600">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black">Report Menu</h1>
        <p className="text-sm text-gray-600">View balances and payment history (read-only)</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Area</label>
            <div className="relative">
              <input
                ref={areaRef}
                type="text"
                value={areaQuery}
                onChange={(e) => onAreaQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (areaSuggestions.length > 0) {
                      onAreaSelect(areaSuggestions[0]);
                      setTimeout(() => connectionRef.current?.focus(), 100);
                    } else if (selectedArea) {
                      connectionRef.current?.focus();
                    }
                  }
                }}
                placeholder="Type area name"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-black"
              />
              {areaSuggestions.length > 0 && (
                <ul className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded max-h-44 overflow-auto shadow-lg">
                  {areaSuggestions.map((a) => (
                    <li
                      key={a._id}
                      onClick={() => {
                        onAreaSelect(a);
                        setTimeout(() => connectionRef.current?.focus(), 100);
                      }}
                      className="px-4 py-2 hover:bg-blue-50 cursor-pointer text-sm text-black"
                    >
                      {a.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Connection / Name</label>
            <div className="relative">
              <input
                ref={connectionRef}
                type="text"
                value={connectionQuery}
                onChange={(e) => {
                  const q = String(e.target.value || "");
                  setConnectionQuery(q);

                  if (!q.trim()) {
                    setConnectionSuggestions([]);
                    setSelectedPersonId("");
                    setSelectedPersonName("");
                    setSelectedPersonAddress("");
                    setSelectedPersonFee("");
                    setSelectedPersonCreatedAt(null);
                    return;
                  }

                  const qLower = q.toLowerCase().trim();

                  // Use case 2:
                  // Single person selection should work by connection number.
                  const filtered = personsInArea.filter((p) => {
                    const conn = String(p.connectionNumber ?? p.number ?? "").toLowerCase();
                    const name = String(p.name ?? "").toLowerCase();

                    return (
                      conn.startsWith(qLower) ||
                      conn.includes(qLower) ||
                      name.includes(qLower)
                    );
                  });

                  setConnectionSuggestions(filtered.slice(0, 20));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (connectionSuggestions.length > 0) {
                      onPersonSelect(connectionSuggestions[0]._id);
                      setTimeout(() => dateRef.current?.focus(), 100);
                    } else if (selectedPersonId) {
                      dateRef.current?.focus();
                    }
                  }
                }}
                placeholder="Type connection # or name"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-black"
              />

              {connectionSuggestions.length > 0 && (
                <ul className="absolute z-10 left-0 right-0 mt-1 bg-white border border-gray-200 rounded max-h-44 overflow-auto shadow-lg">
                  {connectionSuggestions.map((p) => {
                    const label = `${p.connectionNumber ?? p.number ?? "-"} - ${p.name ?? ""}`;
                    return (
                      <li
                        key={p._id}
                        onClick={() => {
                          onPersonSelect(p._id);
                          setTimeout(() => dateRef.current?.focus(), 100);
                        }}
                        className="px-4 py-2 hover:bg-blue-50 cursor-pointer text-sm text-black"
                      >
                        {label}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Person Name</label>
            <input
              type="text"
              value={selectedPersonName}
              readOnly
              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-50 text-black"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Address</label>
            <input
              type="text"
              value={selectedPersonAddress}
              readOnly
              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-50 text-black"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Monthly Fee</label>
            <input
              type="text"
              value={selectedPersonFee === "" ? "" : `Rs.${Number(selectedPersonFee).toFixed(2)}`}
              readOnly
              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-50 text-black"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mt-4 items-end">
          <div className="md:col-span-1">
            <label className="block text-sm font-medium text-gray-700 mb-2">Filter by Date (optional)</label>
            <input
              ref={dateRef}
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
            />
          </div>

          {selectedPersonId && (
            <div className="md:col-span-1">
              <button
                onClick={clearPersonSelection}
                className="w-full px-4 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition"
              >
                Show All Persons
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Records Table - Read-only view */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mt-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">
            Monthly Report
            {selectedMonth && (
              <span className="text-sm font-normal text-gray-500 ml-2">
                (for {new Date(selectedMonth + "-01").toLocaleString("default", { month: "long", year: "numeric" })})
              </span>
            )}
          </h2>

          {displayRows.length > 0 && (
            <button
              onClick={printRecords}
              className="px-4 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition"
            >
              Print Monthly List
            </button>
          )}
        </div>

        {displayRows.length === 0 ? (
          <div className="text-sm text-gray-500">Select an area to view records</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Receipt No</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Person</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Connection #</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Address</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Phone Number</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Monthly Fee</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Month</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Previous Bill</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Amount Received</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Pending / Balance Due</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {displayRows.map((row: any) => (
                  <tr key={row._id} className="hover:bg-gray-50">
                    <td className="px-6 py-3 text-sm text-gray-900 font-medium">{row.receiptNo || "-"}</td>
                    <td className="px-6 py-3 text-sm text-gray-900">{row.personName}</td>
                    <td className="px-6 py-3 text-sm text-gray-900">{row.connectionNumber || "-"}</td>
                    <td className="px-6 py-3 text-sm text-gray-500">{row.personAddress || "-"}</td>
                    <td className="px-6 py-3 text-sm text-gray-500">{row.phoneNumber || "-"}</td>
                    <td className="px-6 py-3 text-sm text-gray-500">
                      Rs.{Number(row.personMonthlyFee).toFixed(2)}
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-500">{row.month}</td>
                    <td className="px-6 py-3 text-sm text-orange-600 font-semibold">
                      {Number(row.previousBill) < 0
                        ? `- Rs.${Math.abs(Number(row.previousBill)).toFixed(2)}`
                        : `Rs.${Number(row.previousBill).toFixed(2)}`}
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-900 font-medium">
                      Rs.{Number(row.amount).toFixed(2)}
                    </td>
                    <td
                      className={`px-6 py-3 text-sm font-semibold ${Number(row.remainingAfterPayment) < 0 ? "text-green-600" : "text-red-600"}`}
                    >
                      {Number(row.remainingAfterPayment) < 0
                        ? `- Rs.${Math.abs(Number(row.remainingAfterPayment)).toFixed(2)}`
                        : `Rs.${Number(row.remainingAfterPayment).toFixed(2)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
