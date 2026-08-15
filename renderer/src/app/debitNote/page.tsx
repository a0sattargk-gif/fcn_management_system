"use client";
import React, { useEffect, useRef, useState } from "react";
import { initDB } from "../services/db";
import { getDefaultDate } from "../services/appDate";
import { compareConnection } from "../services/sortByConnection";

export default function CashReceivedPage() {
  const [db, setDb] = useState<any>(null);
  const [areas, setAreas] = useState<any[]>([]);
  const [selectedArea, setSelectedArea] = useState("");
  const [personsInArea, setPersonsInArea] = useState<any[]>([]);
  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [selectedPersonName, setSelectedPersonName] = useState("");
  const [selectedPersonAddress, setSelectedPersonAddress] = useState("");
  const [selectedPersonFee, setSelectedPersonFee] = useState<number | "">("");
  const [selectedPersonReceiptNo, setSelectedPersonReceiptNo] = useState("");
  const [amount, setAmount] = useState<number | "">("");
  const [receiptNo, setReceiptNo] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState<string>(() => getDefaultDate());
  const [records, setRecords] = useState<any[]>([]);
  // Extra charges raised against the customer (debit notes / purchases on credit),
  // excluding the automatic initial monthly-fee debit which is already covered by
  // the monthly-fee accumulation below.
  const [extraDebits, setExtraDebits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectionQuery, setConnectionQuery] = useState("");
  const [connectionSuggestions, setConnectionSuggestions] = useState<any[]>([]);
  const [areaQuery, setAreaQuery] = useState("");
  const [areaSuggestions, setAreaSuggestions] = useState<any[]>([]);
  const [displayPersons, setDisplayPersons] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  // Daily cash-collection summary (total actual cash received on a chosen date,
  // across every customer/area). Lets the user look back at any day's collection.
  const [cashDate, setCashDate] = useState<string>(() =>
    getDefaultDate(),
  );
  const [dailyCashTotal, setDailyCashTotal] = useState(0);
  const [dailyCashCount, setDailyCashCount] = useState(0);

  const receiptRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const connectionRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLInputElement>(null);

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

  const calculatePersonBalance = async (personId: string) => {
    if (!db) return 0;
    try {
      const balance = await db.calculateCustomerBalance(personId);
      return balance;
    } catch (e) {
      return 0;
    }
  };

  const onAreaChange = async (areaId: string) => {
    setSelectedArea(areaId);
    setSelectedPersonId("");
    setSelectedPersonName("");
    setSelectedPersonAddress("");
    setSelectedPersonFee("");
    setSelectedPersonReceiptNo("");
    setAmount("");
    setReceiptNo("");
    setDescription("");
    setRecords([]);
    setExtraDebits([]);
    setConnectionQuery("");
    setConnectionSuggestions([]);
    setAreaSuggestions([]);
    setDisplayPersons([]);

    if (!db || !areaId) return;
    try {
      const p = await db.getPersonsByArea(areaId);
      setPersonsInArea(p || []);

      const personsWithBalance = await Promise.all(
        p.map(async (person: any) => ({
          ...person,
          balance: await calculatePersonBalance(person._id),
        })),
      );
      setDisplayPersons(personsWithBalance);
      await loadRecords(areaId);
    } catch (e) {
      console.warn("failed to load persons/records", e);
    }
  };

  const onPersonSelect = async (person: any) => {
    setSelectedPersonId(person._id);
    setSelectedPersonName(person?.name || "");
    setSelectedPersonAddress(person?.address || "");
    setSelectedPersonFee(person?.amount || "");
    setSelectedPersonReceiptNo(person?.receiptNo || "");
    setConnectionQuery(String(person.connectionNumber ?? ""));
    setConnectionSuggestions([]);
    setReceiptNo("");
    setDescription("");

    const balance = await calculatePersonBalance(person._id);
    setDisplayPersons([{ ...person, balance }]);
    await loadRecords(person.areaId || selectedArea, person._id);

    if (person.amount && !amount) {
      setAmount(person.amount);
    }
    setTimeout(() => receiptRef.current?.focus(), 100);
  };

  // Loads transactions. With an areaId → that area (optionally one person). With no
  // areaId → every area (full history); the table then shows the chosen day only.
  const loadRecords = async (areaId?: string, personId?: string) => {
    if (!db) return;
    try {
      const res = await db.localDB.allDocs({ include_docs: true });
      const docs = (res.rows || []).map((r: any) => r.doc).filter((d: any) => d && !d._deleted);

      const all = docs.filter(
        (d: any) =>
          (!areaId || d.areaId === areaId) &&
          (!personId || d.personId === personId),
      );

      const byDateDesc = (a: any, b: any) => {
        const aDate = String(a.date || a.createdAt || "");
        const bDate = String(b.date || b.createdAt || "");
        if (aDate === bDate) {
          return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
        }
        return bDate.localeCompare(aDate);
      };

      // Money received from the customer = cash payments + credit notes.
      // A credit note is a concession that reduces what the customer owes, so the
      // ledger (and now this page) treats it exactly like a payment.
      const received = all
        .filter((d: any) => d.type === "payment" || d.type === "credit-note")
        .sort(byDateDesc);

      // Extra charges = debit notes / purchases on credit. The automatic initial
      // monthly-fee debit is skipped because the monthly-fee accumulation already
      // counts it (otherwise it would be charged twice).
      const charges = all
        .filter((d: any) => d.type === "customer-debit" && !d.isMonthlyFee)
        .sort(byDateDesc);

      setRecords(received);
      setExtraDebits(charges);

      // In the cross-area (no area selected) view we need every customer available
      // so names and running balances resolve correctly.
      if (!areaId && typeof db.getAllPersons === "function") {
        try {
          const everyone = await db.getAllPersons();
          setPersonsInArea(everyone || []);
        } catch {}
      }
    } catch (e) {
      console.warn("failed to load records", e);
    }
  };

  // Total cash received on a given date (all customers, all areas). Credit notes
  // count as real money received (per business rule), so they are included along
  // with cash payments. Debit notes (charges) are NOT counted here.
  const loadDailyCash = async (d: string = cashDate) => {
    if (!db || !d) return;
    try {
      const res = await db.localDB.allDocs({ include_docs: true });
      const payments = (res.rows || [])
        .map((r: any) => r.doc)
        .filter(
          (doc: any) =>
            doc &&
            !doc._deleted &&
            (doc.type === "payment" || doc.type === "credit-note") &&
            String(doc.date || "").slice(0, 10) === d,
        );
      setDailyCashTotal(
        payments.reduce((s: number, p: any) => s + Number(p.amount || 0), 0),
      );
      setDailyCashCount(payments.length);
    } catch (e) {
      console.warn("failed to load daily cash", e);
    }
  };

  useEffect(() => {
    if (db) loadDailyCash(cashDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, cashDate]);

  // No area selected → show the cross-area daily view (all areas, full history;
  // the table filters to the chosen date). When an area is picked, onAreaChange
  // loads that area instead, so this only runs for the all-areas state.
  useEffect(() => {
    if (db && !selectedArea) loadRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, selectedArea]);

  const addRecord = async () => {
    if (!db || !selectedPersonId) {
      alert("Please select a customer");
      return;
    }
    if (!receiptNo.trim()) {
      alert("Please enter Receipt Number");
      return;
    }
    if (amount === "" || Number(amount) <= 0) {
      alert("Please enter a valid amount");
      return;
    }
    if (!description.trim()) {
      alert("Please enter Description");
      return;
    }

    setSaving(true);

    try {
      let savedPayment: any;
      let newBalance = 0;

      if (typeof db.createCashPayment === "function") {
        const result = await db.createCashPayment({
          personId: selectedPersonId,
          receiptNo: receiptNo.trim(),
          amount: Number(amount),
          description: description.trim(),
        });

        savedPayment = result.payment;
        newBalance = result.balance;
      } else {
        const now = new Date();
        const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? date
          : now.toISOString().slice(0, 10);
        // Every save is a brand-new transaction (unique _id with timestamp).
        // balanceAfterPayment is a snapshot of the pending balance right after
        // this payment, so old rows never change when new payments are added.
        const paymentDoc = {
          _id: `payment_${selectedPersonId}_${Date.now()}`,
          type: "payment",
          areaId: selectedArea,
          personId: selectedPersonId,
          connectionNumber: connectionQuery,
          personName: selectedPersonName,
          personAddress: selectedPersonAddress,
          personMonthlyFee: Number(selectedPersonFee || 0),
          receiptNo: receiptNo.trim(),
          amount: Number(amount),
          description: description.trim(),
          date: paymentDate,
          month: paymentDate.slice(0, 7),
          balanceAfterPayment: pendingBalance - Number(amount),
          createdAt: now.toISOString(),
        };

        await db.localDB.put(paymentDoc);
        newBalance = await calculatePersonBalance(selectedPersonId);
        savedPayment = { ...paymentDoc, balance: newBalance, remainingAfterPayment: newBalance };
      }

      await loadRecords(selectedArea, selectedPersonId);
      await loadDailyCash(cashDate);

      const person =
        personsInArea.find((p) => p._id === selectedPersonId) ||
        (await db.localDB.get(selectedPersonId));

      const updatedPerson = {
        ...person,
        balance: newBalance,
        currentBalance: newBalance,
      };

      setDisplayPersons([updatedPerson]);

      setAmount("");
      setReceiptNo("");
      setDescription("");
      setDate(getDefaultDate());

      alert(
        `Payment saved successfully!\n\nCustomer: ${selectedPersonName}\nReceipt Number: ${savedPayment?.receiptNo || receiptNo}\nAmount: Rs. ${Number(savedPayment?.amount || amount).toFixed(2)}`,
      );
    } catch (e: any) {
      alert("Failed to save: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async (record: any) => {
    if (!db) return;

    // Only cash payments can be removed here; credit/debit notes are deleted
    // from their own pages. This works in every view (all-areas, area, or a
    // single customer) — it does not require a customer to be selected.
    if (record.type !== "payment") {
      alert("Only payment records can be deleted from this page.");
      return;
    }

    if (!confirm(`Delete transaction for ${record.personName}?`)) return;

    try {
      const latest = await db.localDB.get(record._id);
      await db.localDB.remove(latest);

      if (typeof db.recalculateAndUpdatePersonBalance === "function") {
        await db.recalculateAndUpdatePersonBalance(record.personId);
      }

      await loadRecords(selectedArea, selectedPersonId);
      await loadDailyCash(cashDate);

      // Refresh the single-customer summary only when a customer is selected.
      if (selectedPersonId) {
        const balance = await calculatePersonBalance(selectedPersonId);
        const person = personsInArea.find((p) => p._id === selectedPersonId);
        if (person) setDisplayPersons([{ ...person, balance }]);
      }

      alert("Payment deleted successfully.");
    } catch (e: any) {
      alert("Failed to delete: " + e.message);
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent,
    nextRef: React.RefObject<HTMLInputElement | null>,
  ) => {
    if ((e.key === "Tab" || e.key === "Enter") && !e.shiftKey) {
      e.preventDefault();
      nextRef.current?.focus();
    }
  };

  const formatAmount = (value: any) => `Rs. ${Number(value || 0).toFixed(2)}`;

  const formatBalance = (value: any) => {
    const balance = Number(value || 0);
    if (balance > 0) return `Pending Rs. ${balance.toFixed(2)}`;
    if (balance < 0) return `Advance Rs. ${Math.abs(balance).toFixed(2)}`;
    return "Rs. 0.00";
  };

  const getBalanceClass = (value: any) => {
    const balance = Number(value || 0);
    if (balance > 0) return "text-red-600";
    if (balance < 0) return "text-green-600";
    return "text-gray-700";
  };

  const filterMonth = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : "";

  // ---- Fee-accumulation summary (Report Menu logic, applied here per-customer) ----
  // Selected person's accumulated expected fee, total paid, and pending balance,
  // computed against the month set in the Date field above.
  const selectedPerson = personsInArea.find((p) => p._id === selectedPersonId) || null;
  const monthlyFeeNum = Number(selectedPerson?.amount ?? selectedPersonFee ?? 0);

  const toYearMonth = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

  const monthsBetweenInclusive = (startYM: string, endYM: string) => {
    if (!/^\d{4}-\d{2}$/.test(startYM) || !/^\d{4}-\d{2}$/.test(endYM)) return 0;
    if (endYM < startYM) return 0;
    const [sy, sm] = startYM.split("-").map(Number);
    const [ey, em] = endYM.split("-").map(Number);
    return (ey - sy) * 12 + (em - sm) + 1;
  };

  // Best-effort year-month for any transaction (payment / credit note / debit).
  const monthOf = (r: any) =>
    r?.month ||
    (r?.date && typeof r.date === "string" && /^\d{4}-\d{2}/.test(r.date)
      ? r.date.slice(0, 7)
      : "") ||
    (r?.createdAt ? new Date(r.createdAt).toISOString().slice(0, 7) : "");

  // A credit note is "money received" (a concession), a debit note is an extra charge.
  const isReceived = (r: any) => r?.type === "payment" || r?.type === "credit-note";

  const registeredMonth = selectedPerson?.createdAt
    ? toYearMonth(new Date(selectedPerson.createdAt))
    : "";
  const periodEndMonth = filterMonth || toYearMonth(new Date());

  const monthsCharged = registeredMonth
    ? monthsBetweenInclusive(registeredMonth, periodEndMonth)
    : 0;

  // Extra debit-note charges raised on the selected customer through the period.
  const extraDebitsThroughPeriod = (selectedPersonId ? extraDebits : [])
    .filter((r: any) => r.personId === selectedPersonId)
    .filter((r: any) => {
      const m = monthOf(r);
      return m && m <= periodEndMonth;
    })
    .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);

  // Expected = accumulated monthly fees + any extra debit-note charges.
  const totalExpected = monthlyFeeNum * monthsCharged + extraDebitsThroughPeriod;

  // Paid = cash payments + credit notes received through the period.
  const totalPaidThroughPeriod = (selectedPersonId ? records : [])
    .filter((r: any) => r.personId === selectedPersonId)
    .filter((r: any) => {
      const m = monthOf(r);
      return m && m <= periodEndMonth;
    })
    .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);

  // Can go negative — a negative value means the customer paid extra (advance)
  // which will be cut from next month's fee.
  const pendingBalance = totalExpected - totalPaidThroughPeriod;

  const periodLabel = filterMonth
    ? new Date(filterMonth + "-01").toLocaleString("default", { month: "long", year: "numeric" })
    : "now";

  // Pending balance for any person, using the same fee-accumulation logic as the
  // summary cards above: (monthly fees + extra debits) − (payments + credit notes).
  const getPendingForPerson = (personId: string) => {
    const person =
      personsInArea.find((p) => p._id === personId) ||
      displayPersons.find((p) => p._id === personId);
    if (!person) return 0;

    const fee = Number(person.amount || 0);
    const registered = person.createdAt ? toYearMonth(new Date(person.createdAt)) : "";
    const endMonth = filterMonth || toYearMonth(new Date());
    const charged = registered ? monthsBetweenInclusive(registered, endMonth) : 0;

    const debits = extraDebits
      .filter((r: any) => r.personId === personId && monthOf(r) && monthOf(r) <= endMonth)
      .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);
    const expected = fee * charged + debits;

    const paid = records
      .filter((r: any) => r.personId === personId && monthOf(r) && monthOf(r) <= endMonth)
      .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);

    // Negative = advance (extra paid, adjusted against next month's fee)
    return expected - paid;
  };

  // Running balance after each transaction, computed chronologically per customer.
  // Charged = accumulated monthly fees through that month + extra debits so far;
  // credited = payments + credit notes so far. balance = charged − credited.
  const rowBalanceMap = (() => {
    const map = new Map<string, number>();
    const byPerson = new Map<string, any[]>();
    for (const r of [...records, ...extraDebits]) {
      if (!byPerson.has(r.personId)) byPerson.set(r.personId, []);
      byPerson.get(r.personId)!.push(r);
    }
    byPerson.forEach((entries, pid) => {
      const person =
        personsInArea.find((p) => p._id === pid) ||
        displayPersons.find((p) => p._id === pid);
      const fee = Number(person?.amount || 0);
      const registered = person?.createdAt
        ? toYearMonth(new Date(person.createdAt))
        : "";
      const sorted = [...entries].sort((a, b) => {
        const at = new Date(a.createdAt || a.date || 0).getTime();
        const bt = new Date(b.createdAt || b.date || 0).getTime();
        return at - bt;
      });
      let cumDebit = 0;
      let cumCredit = 0;
      for (const e of sorted) {
        if (isReceived(e)) cumCredit += Number(e.amount || 0);
        else cumDebit += Number(e.amount || 0);
        const m = monthOf(e);
        const fees = registered && m ? fee * monthsBetweenInclusive(registered, m) : 0;
        map.set(e._id, fees + cumDebit - cumCredit);
      }
    });
    return map;
  })();

  const getRowBalance = (row: any) => {
    if (row && rowBalanceMap.has(row._id)) return rowBalanceMap.get(row._id)!;
    return getPendingForPerson(row?.personId);
  };

  const allRecords = [...records, ...extraDebits];

  const rowTime = (r: any) =>
    new Date(r?.createdAt || r?.date || 0).getTime();

  // When an AREA is selected, list its transactions by connection number
  // (1, 2, 11, 22); within one connection the biggest outstanding balance first.
  const areaSortedRecords = [...allRecords].sort((a, b) => {
    const byConn = compareConnection(a.connectionNumber, b.connectionNumber);
    if (byConn !== 0) return byConn;
    return getRowBalance(b) - getRowBalance(a);
  });

  // When NO area is selected we show every area's transactions for the chosen
  // date. That view stays transaction-based (newest transaction first), not
  // grouped/ordered by connection number.
  const transactionSortedRecords = [...allRecords].sort(
    (a, b) => rowTime(b) - rowTime(a),
  );

  // Resolve an area id to its name for the "Area" column.
  const areaNameOf = (id: string) => areas.find((a) => a._id === id)?.name || "-";

  // The month of the chosen date (defaults to the current month).
  const cashMonth = cashDate.slice(0, 7);
  const cashMonthLabel = /^\d{4}-\d{2}$/.test(cashMonth)
    ? new Date(cashMonth + "-01").toLocaleString("default", {
        month: "long",
        year: "numeric",
      })
    : cashMonth;

  // What the table actually shows: when an area is selected → all its transactions;
  // when no area is selected → every area's transactions for the current month
  // (across all areas), newest transaction first.
  const displayRecords = selectedArea
    ? areaSortedRecords
    : transactionSortedRecords.filter((r) => monthOf(r) === cashMonth);
  // ---- end accumulation summary ----

  const rowKind = (r: any) =>
    r?.type === "credit-note"
      ? "Credit Note"
      : r?.type === "customer-debit"
        ? "Debit Note"
        : "Payment";

  // ===== BACKUP (original print layout) =====
  /*
  const printRecords = () => {
    if (displayRecords.length === 0) {
      alert("No records to print");
      return;
    }

    setPrinting(true);
    const printWindow = window.open("", "", "width=1200,height=700");
    if (!printWindow) {
      setPrinting(false);
      return;
    }

    const areaName = areas.find((a) => a._id === selectedArea)?.name || "All Areas";
    const recordsToPrint = displayRecords;

    const totalReceived = recordsToPrint
      .filter((r) => isReceived(r))
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const totalCharged = recordsToPrint
      .filter((r) => !isReceived(r))
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Family Cable Network - Cash Received</title>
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
          .balance { text-align: right; font-weight: bold; }
          .footer { margin-top: 30px; text-align: center; font-size: 14px; font-weight: bold; color: #111827; border-top: 1px solid #d1d5db; padding-top: 12px; }
          @media print { body { padding: 10px; } }
        </style>
      </head>
      <body>
        <h1>Family Cable Network</h1>
        <div class="meta">
          <div><strong>Report:</strong> Cash Received</div>
          <div><strong>Area:</strong> ${areaName}</div>
          ${!selectedArea ? `<div><strong>Period:</strong> ${cashMonthLabel}</div>` : ""}
          ${selectedPersonName ? `<div><strong>Customer:</strong> ${selectedPersonName} (${connectionQuery})</div>` : ""}
          <div><strong>Printed:</strong> ${new Date().toLocaleString()}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Area</th>
              <th>Receipt No</th>
              <th>Connection #</th>
              <th>Person</th>
              <th>Address</th>
              <th>Description</th>
              <th class="amount">Amount Received</th>
              <th class="amount">Charge</th>
              <th class="balance">Balance</th>
            </tr>
          </thead>
          <tbody>
            ${recordsToPrint
              .map(
                (r) => `
              <tr>
                <td>${r.date || (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "-")}</td>
                <td>${rowKind(r)}</td>
                <td>${areaNameOf(r.areaId)}</td>
                <td>${r.receiptNo || "-"}</td>
                <td>${r.connectionNumber || "-"}</td>
                <td style="font-weight:700">${r.personName || "-"}</td>
                <td>${r.personAddress || "-"}</td>
                <td>${r.description || "-"}</td>
                <td class="amount">${isReceived(r) ? formatAmount(r.amount) : "-"}</td>
                <td class="amount">${isReceived(r) ? "-" : formatAmount(r.amount)}</td>
                <td class="balance">${(() => {
                  const pending = getRowBalance(r);
                  return pending < 0
                    ? `- Rs. ${Math.abs(pending).toFixed(2)}`
                    : formatAmount(pending);
                })()}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
        <div class="summary">Total Received: ${formatAmount(totalReceived)}${totalCharged > 0 ? ` &nbsp;|&nbsp; Total Charged: ${formatAmount(totalCharged)}` : ""}</div>
        <div class="footer">Family Cable TV Network — ${areaName}</div>
        <script>window.print();</script>
      </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    setPrinting(false);
  };
  */

  const printRecords = () => {
    if (displayRecords.length === 0) {
      alert("No records to print");
      return;
    }

    setPrinting(true);
    const printWindow = window.open("", "", "width=1200,height=700");
    if (!printWindow) {
      setPrinting(false);
      return;
    }

    const areaName = areas.find((a) => a._id === selectedArea)?.name || "All Areas";
    const recordsToPrint = displayRecords;

    const totalReceived = recordsToPrint
      .filter((r) => isReceived(r))
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const totalCharged = recordsToPrint
      .filter((r) => !isReceived(r))
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Family Cable Network - Cash Received</title>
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
          .balance { text-align: right; font-weight: bold; }
          .footer { font-size:13px; margin-top: 6px; text-align: center; font-weight: bold; color: #111827; border-top: 1px solid #d1d5db; padding-top: 6px; }
          @page { size: A4 landscape; margin: 8mm; }
          @media print { body { padding: 6px; } }
        </style>
      </head>
      <body>
        <h1>Family Cable Network</h1>
        <div class="meta">
          <div><strong>Report:</strong> Cash Received</div>
          <div><strong>Area:</strong> ${areaName}</div>
          ${!selectedArea ? `<div><strong>Period:</strong> ${cashMonthLabel}</div>` : ""}
          ${selectedPersonName ? `<div><strong>Customer:</strong> ${selectedPersonName} (${connectionQuery})</div>` : ""}
          <div><strong>Printed:</strong> ${new Date().toLocaleString()}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Area</th>
              <th>Receipt No</th>
              <th>Connection #</th>
              <th>Person</th>
              <th>Address</th>
              <th>Description</th>
              <th class="amount">Amount Received</th>
              <th class="amount">Charge</th>
              <th class="balance">Balance</th>
            </tr>
          </thead>
          <tbody>
            ${recordsToPrint
              .map(
                (r) => `
              <tr>
                <td>${r.date || (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "-")}</td>
                <td>${rowKind(r)}</td>
                <td>${areaNameOf(r.areaId)}</td>
                <td>${r.receiptNo || "-"}</td>
                <td>${r.connectionNumber || "-"}</td>
                <td style="font-weight:700">${r.personName || "-"}</td>
                <td>${r.personAddress || "-"}</td>
                <td>${r.description || "-"}</td>
                <td class="amount">${isReceived(r) ? formatAmount(r.amount) : "-"}</td>
                <td class="amount">${isReceived(r) ? "-" : formatAmount(r.amount)}</td>
                <td class="balance">${(() => {
                  const pending = getRowBalance(r);
                  return pending < 0
                    ? `- Rs. ${Math.abs(pending).toFixed(2)}`
                    : formatAmount(pending);
                })()}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
        <div class="summary">Total Received: ${formatAmount(totalReceived)}${totalCharged > 0 ? ` &nbsp;|&nbsp; Total Charged: ${formatAmount(totalCharged)}` : ""}</div>
        <div class="footer">Family Cable TV Network — ${areaName}</div>
        <script>window.print();</script>
      </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    setPrinting(false);
  };

  const filteredConnectionSuggestions = connectionSuggestions;

  if (loading)
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-lg text-gray-600">Loading...</div>
      </div>
    );

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black">
          Cash Received From Customer
        </h1>
        <p className="text-sm text-gray-600">
          Enter received amounts per person. Date defaults to today but can be edited.
        </p>
      </div>

      {/* Daily cash-collection summary — total actual cash received on the chosen
          date across all customers. Pick any date to look back at that day's total. */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 mb-6 flex flex-wrap items-center gap-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Cash Collected For Date
          </label>
          <input
            type="date"
            value={cashDate}
            onChange={(e) => setCashDate(e.target.value)}
            className="px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-gray-800"
          />
        </div>
        <div className="ml-auto rounded-xl bg-gradient-to-r from-green-600 to-emerald-700 text-white px-8 py-4 text-right shadow-sm">
          <div className="text-xs uppercase tracking-wide opacity-90">
            Total Cash Received
          </div>
          <div className="text-3xl font-bold leading-tight">
            Rs. {dailyCashTotal.toFixed(2)}
          </div>
          <div className="text-xs opacity-90">
            {dailyCashCount} transaction{dailyCashCount === 1 ? "" : "s"} on{" "}
            {cashDate}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Area
            </label>
            <div className="relative">
              <input
                ref={areaRef}
                type="text"
                value={areaQuery}
                onChange={(e) => {
                  const q = String(e.target.value || "");
                  setAreaQuery(q);
                  if (!q.trim()) {
                    setAreaSuggestions([]);
                    // Clearing the area returns to the all-areas daily view.
                    setSelectedArea("");
                    setSelectedPersonId("");
                    setSelectedPersonName("");
                    setSelectedPersonAddress("");
                    setSelectedPersonFee("");
                    setConnectionQuery("");
                    setConnectionSuggestions([]);
                    return;
                  }
                  const qLower = q.toLowerCase();
                  const filtered = areas.filter((ar) =>
                    String(ar.name || "").toLowerCase().includes(qLower),
                  );
                  setAreaSuggestions(filtered.slice(0, 10));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (areaSuggestions.length > 0) {
                      const a = areaSuggestions[0];
                      setAreaQuery(a.name || "");
                      setAreaSuggestions([]);
                      onAreaChange(a._id);
                      setTimeout(() => connectionRef.current?.focus(), 100);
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
                        setAreaQuery(a.name || "");
                        setAreaSuggestions([]);
                        onAreaChange(a._id);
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
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Connection / Name
            </label>
            <div className="relative">
              <input
                ref={connectionRef}
                type="text"
                value={connectionQuery}
                onChange={(e) => {
                  const q = String(e.target.value || "");
                  setConnectionQuery(q);
                  if (!q || !selectedArea) {
                    setConnectionSuggestions([]);
                    return;
                  }
                  const qLower = q.toLowerCase();
                  const filtered = personsInArea.filter((p) => {
                    const conn = String(p.connectionNumber ?? "").toLowerCase();
                    const name = String(p.name ?? "").toLowerCase();
                    return conn.includes(qLower) || name.includes(qLower);
                  });
                  setConnectionSuggestions(filtered.slice(0, 20));
                }}
                onFocus={() => {
                  if (selectedArea && connectionQuery) {
                    const qLower = connectionQuery.toLowerCase();
                    const filtered = personsInArea.filter((p) => {
                      const conn = String(p.connectionNumber ?? "").toLowerCase();
                      const name = String(p.name ?? "").toLowerCase();
                      return conn.includes(qLower) || name.includes(qLower);
                    });
                    setConnectionSuggestions(filtered.slice(0, 20));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (filteredConnectionSuggestions.length > 0) {
                      onPersonSelect(filteredConnectionSuggestions[0]);
                    } else if (selectedPersonId) {
                      receiptRef.current?.focus();
                    }
                  }
                }}
                placeholder="Type connection # or name"
                disabled={!selectedArea}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-black disabled:bg-gray-50"
              />

              {filteredConnectionSuggestions.length > 0 && (
                <ul className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded max-h-44 overflow-auto shadow-lg">
                  {filteredConnectionSuggestions.map((p) => (
                    <li
                      key={p._id}
                      onClick={() => onPersonSelect(p)}
                      className="px-4 py-2 hover:bg-blue-50 cursor-pointer text-sm text-black"
                    >
                      #{p.connectionNumber} - {p.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Person Name
            </label>
            <input
              type="text"
              value={selectedPersonName}
              readOnly
              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-50 text-black"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Address
            </label>
            <input
              type="text"
              value={selectedPersonAddress}
              readOnly
              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-50 text-black"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Monthly Fee
            </label>
            <input
              type="text"
              value={
                selectedPersonFee === ""
                  ? ""
                  : `Rs. ${Number(selectedPersonFee).toFixed(2)}`
              }
              readOnly
              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-50 text-black"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  receiptRef.current?.focus();
                }
              }}
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Receipt No
            </label>
            <input
              ref={receiptRef}
              type="text"
              value={receiptNo}
              onChange={(e) => setReceiptNo(e.target.value)}
              onKeyDown={(e) => handleKeyDown(e, amountRef)}
              placeholder="Enter receipt number"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-black"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Amount Received (Rs.)
            </label>
            <input
              ref={amountRef}
              type="number"
              value={amount === "" ? "" : amount}
              onChange={(e) =>
                setAmount(e.target.value === "" ? "" : Number(e.target.value))
              }
              onKeyDown={(e) => handleKeyDown(e, descriptionRef)}
              placeholder="0.00"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-black"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description
            </label>
            <input
              ref={descriptionRef}
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addRecord();
                }
              }}
              placeholder="Enter description"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-black"
            />
          </div>

          <div className="flex gap-2">
            <button
              onClick={addRecord}
              disabled={saving || !selectedPersonId}
              className="px-4 py-3 flex-1 bg-gradient-to-r from-blue-600 to-purple-700 text-white text-sm rounded-lg hover:from-blue-700 hover:to-purple-800 transition-colors duration-200 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Payment"}
            </button>
            <button
              onClick={printRecords}
              disabled={displayRecords.length === 0}
              className="px-4 py-3 flex-1 bg-gradient-to-r from-green-600 to-teal-700 text-white text-sm rounded-lg hover:from-green-700 hover:to-teal-800 transition-colors duration-200 disabled:opacity-50"
            >
              {printing ? "Printing..." : "Print"}
            </button>
          </div>
        </div>

        {selectedPersonId && (
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-100">
              <div className="text-xs text-gray-600">Monthly Fee</div>
              <div className="text-lg font-semibold text-blue-700">
                Rs.{monthlyFeeNum.toFixed(2)}
              </div>
              <div className="text-xs text-gray-500 mt-1">
                {monthsCharged > 0 ? `${monthsCharged} month${monthsCharged === 1 ? "" : "s"} charged` : "Not yet charged"}
              </div>
            </div>

            <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
              <div className="text-xs text-gray-600">Total Expected</div>
              <div className="text-lg font-semibold text-gray-900">
                Rs.{totalExpected.toFixed(2)}
              </div>
              <div className="text-xs text-gray-500 mt-1">through {periodLabel}</div>
            </div>

            <div className="p-4 bg-green-50 rounded-lg border border-green-100">
              <div className="text-xs text-gray-600">Total Paid</div>
              <div className="text-lg font-semibold text-green-700">
                Rs.{totalPaidThroughPeriod.toFixed(2)}
              </div>
              <div className="text-xs text-gray-500 mt-1">through {periodLabel}</div>
            </div>

            <div
              className={`p-4 rounded-lg border ${pendingBalance > 0 ? "bg-red-50 border-red-100" : pendingBalance < 0 ? "bg-green-50 border-green-100" : "bg-gray-50 border-gray-100"}`}
            >
              <div className="text-xs text-gray-600">Pending Balance</div>
              <div
                className={`text-lg font-semibold ${pendingBalance > 0 ? "text-red-600" : pendingBalance < 0 ? "text-green-600" : "text-gray-700"}`}
              >
                {pendingBalance < 0
                  ? `- Rs.${Math.abs(pendingBalance).toFixed(2)}`
                  : `Rs.${pendingBalance.toFixed(2)}`}
              </div>
              <div className="text-xs text-gray-500 mt-1">
                {pendingBalance < 0
                  ? "will be cut from next month's fee"
                  : `as of ${periodLabel}`}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mt-6">
        <div className="flex flex-wrap justify-between items-center gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold">
              Cash Received Records
              {selectedPersonName ? (
                <span className="ml-2 text-sm font-normal text-gray-500">
                  ({selectedPersonName})
                </span>
              ) : selectedArea ? (
                <span className="ml-2 text-sm font-normal text-gray-500">
                  (all customers in area)
                </span>
              ) : (
                <span className="ml-2 text-sm font-normal text-gray-500">
                  (all areas — {cashMonthLabel})
                </span>
              )}
            </h2>
            <p className="text-xs text-gray-500 mt-1">
              {selectedArea
                ? selectedPersonId
                  ? "Showing every transaction for this customer."
                  : "Showing every transaction in this area."
                : `Showing all transactions from every area in ${cashMonthLabel}. Change the date above to pick a different month, or select an area to filter.`}
            </p>
          </div>

          {displayRecords.length > 0 && (
            <button
              onClick={printRecords}
              className="px-4 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition"
            >
              Print List
            </button>
          )}
        </div>

        {displayRecords.length === 0 ? (
          <div className="text-sm text-gray-500">No payment records found</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Receipt No</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Area</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Person</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Connection #</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Address</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Monthly Fee</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Description</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Amount Received</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Pending / Balance Due</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {displayRecords.map((row: any) => {
                  const received = isReceived(row);
                  const kind = rowKind(row);
                  const badgeClass =
                    row.type === "credit-note"
                      ? "bg-emerald-100 text-emerald-700"
                      : row.type === "customer-debit"
                        ? "bg-red-100 text-red-700"
                        : "bg-blue-100 text-blue-700";
                  return (
                    <tr key={row._id} className="hover:bg-gray-50">
                      <td className="px-6 py-3 text-sm text-gray-900 font-medium">{row.receiptNo || "-"}</td>
                      <td className="px-6 py-3 text-sm whitespace-nowrap">
                        <span className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-xs font-medium ${badgeClass}`}>
                          {kind}
                        </span>
                      </td>
                      <td className="px-6 py-3 text-sm text-gray-700">{areaNameOf(row.areaId)}</td>
                      <td className="px-6 py-3 text-sm text-gray-900">{row.personName || "-"}</td>
                      <td className="px-6 py-3 text-sm text-gray-900">{row.connectionNumber || "-"}</td>
                      <td className="px-6 py-3 text-sm text-gray-500">{row.personAddress || "-"}</td>
                      <td className="px-6 py-3 text-sm text-gray-500">
                        Rs.{Number(row.personMonthlyFee ?? 0).toFixed(2)}
                      </td>
                      <td className="px-6 py-3 text-sm text-gray-500">
                        {row.description || "-"}
                      </td>
                      <td
                        className={`px-6 py-3 text-sm font-medium ${received ? "text-gray-900" : "text-red-600"}`}
                      >
                        {received
                          ? `Rs.${Number(row.amount ?? 0).toFixed(2)}`
                          : `+ Rs.${Number(row.amount ?? 0).toFixed(2)} (charge)`}
                      </td>
                      <td
                        className={`px-6 py-3 text-sm font-semibold ${getBalanceClass(getRowBalance(row))}`}
                      >
                        {(() => {
                          const pending = getRowBalance(row);
                          return pending < 0
                            ? `- Rs.${Math.abs(pending).toFixed(2)}`
                            : `Rs.${pending.toFixed(2)}`;
                        })()}
                      </td>
                      <td className="px-6 py-3 text-right">
                        {row.type === "payment" ? (
                          <button
                            onClick={() => deleteRecord(row)}
                            className="px-3 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200"
                          >
                            Delete
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400 whitespace-nowrap">
                            {row.type === "credit-note" ? "Credit Note page" : "Debit Note page"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

       
    </div>
  );
}
