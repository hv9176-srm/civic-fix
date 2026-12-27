import { useCallback } from "react";
import { api, download } from "../api";
import { ErrorText, label, useAction, useLoad } from "../ui";

const percent = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : "–");
const hours = (value) => (value == null ? "–" : `${value} h`);
const kept = ({ kept: same, checked }) =>
  checked ? `${percent(same, checked)} (${same} of ${checked})` : "–";

export default function Insights() {
  const { data, error } = useLoad(useCallback(() => api("/admin/insights"), []));
  const { busy, error: exportError, run } = useAction();
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;

  return (
    <>
      <h1>Insights</h1>
      <ErrorText>{error || exportError}</ErrorText>
      <div className="figures">
        <div><b>{hours(data.median_hours_to_assign)}</b>Typical time to assign</div>
        <div><b>{hours(data.median_hours_to_resolve)}</b>Typical time to resolve</div>
        <div><b>{hours(data.hours_to_resolve_90th)}</b>9 in 10 resolved within</div>
        <div><b>{percent(data.resolved_on_time, data.resolved)}</b>Resolved on time</div>
        <div><b>{percent(data.escalated_ever, data.total)}</b>Ever escalated</div>
      </div>

      <section className="panel">
        <h2>How often staff kept the automatic answer</h2>
        <p className="muted">
          Counts complaints that staff assigned, worked on or resolved. Category counts only when the
          citizen left the choice to the AI. Staff see the AI's answer first, so this shows agreement
          and not true accuracy.
        </p>
        {data.models.length === 0 ? <p className="muted">Nothing yet.</p> : (
          <table>
            <thead><tr><th>Method</th><th>Category kept</th><th>Severity kept</th></tr></thead>
            <tbody>
              {data.models.map((m) => (
                <tr key={m.model_version}>
                  <td>{m.model_version}</td><td>{kept(m.category)}</td><td>{kept(m.severity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data.category_changes.length > 0 && (
          <>
            <h2>Categories staff changed</h2>
            <table>
              <thead><tr><th>Suggested</th><th>Changed to</th><th>Times</th></tr></thead>
              <tbody>
                {data.category_changes.map((c) => (
                  <tr key={`${c.suggested}-${c.corrected}`}>
                    <td>{label(c.suggested)}</td><td>{label(c.corrected)}</td><td>{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section className="panel">
        <h2>Data for research</h2>
        <p className="muted">
          One row per complaint, without names, text, photos, addresses or positions. Each download is
          recorded in the audit trail.
        </p>
        <button disabled={busy} onClick={() => run(() => download("/admin/export.csv", "civicfix-data.csv"))}>
          Download CSV
        </button>
      </section>
    </>
  );
}
