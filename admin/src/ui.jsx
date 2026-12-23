import { useCallback, useEffect, useRef, useState } from "react";

export const CATEGORIES = ["pothole", "garbage", "damaged_road", "streetlight", "drainage", "other"];
export const SEVERITIES = ["low", "medium", "high", "critical"];
export const STATUSES = ["submitted", "under_review", "assigned", "in_progress", "resolved", "rejected"];
export const ROLES = ["citizen", "official", "admin"];

export const label = (value) => {
  const text = String(value).replaceAll("_", " ");
  return text[0].toUpperCase() + text.slice(1);
};
export const when = (iso) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Loads data and reloads when `load` changes. Ignores answers that arrive out of order. */
export function useLoad(load) {
  const [state, setState] = useState({ data: null, error: "" });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const data = await load();
      if (id === latest.current) setState({ data, error: "" });
    } catch (e) {
      if (id === latest.current) setState((s) => ({ ...s, error: e.message }));
    }
  }, [load]);
  useEffect(() => {
    reload();
    return () => { latest.current++; };
  }, [reload]);
  return { ...state, reload };
}

/** Runs an action once at a time and keeps its error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export const ErrorText = ({ children }) =>
  children ? <p className="error" role="alert">{children}</p> : null;

export const Tag = ({ kind, children }) => <span className={`tag ${kind}`}>{children}</span>;

export function Select({ label: text, value, onChange, options, any, ...rest }) {
  return (
    <label className="field">
      <span>{text}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
        {any && <option value="">{any}</option>}
        {options.map((o) =>
          typeof o === "string"
            ? <option key={o} value={o}>{label(o)}</option>
            : <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}

export function Pager({ total, limit, page, onChange }) {
  if (total <= limit) return null;
  const offset = (page - 1) * limit;
  return (
    <div className="pager">
      <button disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</button>
      <span>{offset + 1}–{Math.min(offset + limit, total)} of {total}</span>
      <button disabled={offset + limit >= total} onClick={() => onChange(page + 1)}>Next</button>
    </div>
  );
}
