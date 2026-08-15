"use client";

import { useEffect, useState } from "react";
import {
  getStoredDefaultDate,
  setDefaultDate,
  clearDefaultDate,
  getSystemToday,
} from "../services/appDate";

export default function DateSettingsPage() {
  const [stored, setStored] = useState(""); // currently saved universal date ("" = system date)
  const [draft, setDraft] = useState(""); // value in the date picker
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    const v = getStoredDefaultDate();
    setStored(v);
    setDraft(v || getSystemToday());
  }, []);

  const flash = (msg: string) => {
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(""), 2500);
  };

  const handleSave = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft)) {
      alert("Please pick a valid date.");
      return;
    }
    setDefaultDate(draft);
    setStored(draft);
    flash("Universal date saved. It now applies to all date fields across the app.");
  };

  const handleClear = () => {
    clearDefaultDate();
    setStored("");
    setDraft(getSystemToday());
    flash("Cleared. Date fields will use today's date again.");
  };

  const prettyStored = stored
    ? new Date(stored + "T00:00:00").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black dark:text-gray-100">
          Date Settings
        </h1>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Set one universal working date. Every date field in the app (Cash Received,
          Credit Note, Debit Note, and more) will default to it. You can still change
          the date on any page at any time — that only affects that page.
        </p>
      </div>

      <div className="max-w-xl bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <div className="mb-5 rounded-lg border p-4 bg-gray-50 dark:bg-gray-900 dark:border-gray-700">
          <div className="text-xs text-gray-500 dark:text-gray-400">
            Currently in effect
          </div>
          {stored ? (
            <div className="text-lg font-semibold text-blue-700 dark:text-blue-400">
              {prettyStored}{" "}
              <span className="text-xs font-normal text-gray-500">(universal date)</span>
            </div>
          ) : (
            <div className="text-lg font-semibold text-gray-800 dark:text-gray-200">
              Today&apos;s date{" "}
              <span className="text-xs font-normal text-gray-500">
                (no universal date set)
              </span>
            </div>
          )}
        </div>

        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Universal Working Date
        </label>
        <input
          type="date"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-800 dark:text-gray-100 dark:bg-gray-900"
        />

        <div className="flex flex-wrap gap-3 mt-5">
          <button
            onClick={handleSave}
            className="px-5 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition font-medium"
          >
            Save Universal Date
          </button>
          <button
            onClick={handleClear}
            className="px-5 py-3 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition font-medium"
          >
            Use Today&apos;s Date (Clear)
          </button>
        </div>

        {savedMsg && (
          <div className="mt-4 text-sm text-green-700 dark:text-green-400">
            {savedMsg}
          </div>
        )}

        <p className="mt-5 text-xs text-gray-500 dark:text-gray-400">
          Note: pages already open will pick up the new date when you next open them.
        </p>
      </div>
    </div>
  );
}
