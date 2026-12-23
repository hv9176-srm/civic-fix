import { useCallback } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ErrorText, label, useLoad } from "../ui";
import { ComplaintTable } from "./Complaints";

function Counts({ title, rows, link }) {
  const entries = Object.entries(rows).sort((a, b) => b[1] - a[1]);
  return (
    <section className="panel">
      <h2>{title}</h2>
      {entries.length === 0 && <p className="muted">Nothing yet.</p>}
      <dl className="counts">
        {entries.map(([key, count]) => (
          <div key={key}>
            <dt>{link ? <Link to={`/complaints?${link}=${key}`}>{label(key)}</Link> : key}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function Overview({ isAdmin }) {
  const { data, error } = useLoad(useCallback(async () => {
    const [stats, urgent] = await Promise.all([
      api("/admin/stats"),
      api("/admin/complaints?open_only=true&page_size=5"),
    ]);
    return { stats, urgent };
  }, []));
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;
  const { stats, urgent } = data;
  const hours = stats.average_resolution_hours;

  return (
    <>
      <h1>Overview</h1>
      <ErrorText>{error}</ErrorText>
      <div className="figures">
        <Link to="/complaints?open_only=true"><b>{stats.open}</b>Open</Link>
        <Link to="/complaints?status=escalated" className={stats.escalated ? "alert" : ""}>
          <b>{stats.escalated}</b>Escalated
        </Link>
        {isAdmin && <Link to="/complaints?unassigned=true"><b>{stats.unassigned}</b>Unassigned</Link>}
        <Link to="/complaints?status=resolved"><b>{stats.resolved}</b>Resolved</Link>
        <div><b>{hours == null ? "–" : `${hours} h`}</b>Average time to resolve</div>
      </div>
      <h2>Highest priority</h2>
      <ComplaintTable items={urgent.items} />
      <div className="columns">
        <Counts title="By status" rows={stats.by_status} link="status" />
        <Counts title="By category" rows={stats.by_category} link="category" />
        {isAdmin && <Counts title="By department" rows={stats.by_department} />}
      </div>
    </>
  );
}
