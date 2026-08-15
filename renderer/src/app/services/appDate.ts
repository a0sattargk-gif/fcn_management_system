// Universal default date for the whole app.
//
// The user can set a single "working date" in Date Settings. When set, every date
// input across the app (Cash Received, Credit/Debit Note, etc.) defaults to it
// instead of today. Individual pages can still change their date freely — that is
// a local override and does not change this universal setting.

const KEY = "fcn_default_date";
const isValid = (v: any) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

const todayStr = () => {
  // Local date (not UTC) so it matches what the user sees on their machine.
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
};

// The effective default date for any date input: the universal date if one is set,
// otherwise the system's today.
export const getDefaultDate = (): string => {
  if (typeof window === "undefined") return todayStr();
  try {
    const v = window.localStorage.getItem(KEY);
    return isValid(v) ? (v as string) : todayStr();
  } catch {
    return todayStr();
  }
};

// The raw stored universal date ("" when none is set / using system date).
export const getStoredDefaultDate = (): string => {
  if (typeof window === "undefined") return "";
  try {
    const v = window.localStorage.getItem(KEY);
    return isValid(v) ? (v as string) : "";
  } catch {
    return "";
  }
};

export const setDefaultDate = (d: string) => {
  if (typeof window === "undefined" || !isValid(d)) return;
  try {
    window.localStorage.setItem(KEY, d);
  } catch {}
};

// Clear the universal date → inputs fall back to the system's today.
export const clearDefaultDate = () => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {}
};

export const getSystemToday = todayStr;
