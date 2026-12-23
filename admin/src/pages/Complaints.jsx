import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, query } from "../api";
import { CATEGORIES, ErrorText, label, Pager, Select, SEVERITIES, STATUSES, Tag, useLoad, when } from "../ui";

const LIMIT = 20;
const SORTS = [
  { id: "priority_desc", name: "Priority" }, { id: "newest", name: "Newest" }, { id: "sla_asc", name: "Due date" },
];

export function ComplaintTable({ items }) {
  if (items.length === 0) return <p className="panel muted">No complaints to show.</p>;
  return (
    <div className="table">
      <table>
        <thead>
          <tr><th>Priority</th><th>Complaint</th><th>Category</th><th>Severity</th><th>Status</th>
            <th>Department</th><th>Due</th></tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id}>
              <td className="score">{c.ai_analysis.priority_score}</td>
              <td><Link to={`/complaints/${c.id}`}>{c.title}</Link>
                <small>{c.reference_code} · {c.location.address}</small></td>
              <td>{label(c.category)}</td>
              <td><Tag kind={c.ai_analysis.severity}>{label(c.ai_analysis.severity)}</Tag></td>
              <td><Tag kind={c.status}>{label(c.status)}</Tag>
                {c.is_escalated && <Tag kind="escalated">Escalated L{c.escalation_level}</Tag>}</td>
              <td>{c.department?.name ?? <span className="muted">Unassigned</span>}</td>
              <td className="nowrap">{when(c.sla_deadline)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Complaints({ isAdmin }) {
  // Filters live in the address bar, so links and the back button work.
  const [params, setParams] = useSearchParams();
  const get = (key) => params.get(key) ?? "";
  const set = (changes) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const [search, setSearch] = useState(get("search"));
  const [departments, setDepartments] = useState([]);
  useEffect(() => {
    if (isAdmin) api("/admin/departments").then(setDepartments).catch(() => {});
  }, [isAdmin]);

  const filters = params.toString();
  const { data, error } = useLoad(useCallback(
    () => api(`/admin/complaints${query({ page_size: LIMIT, ...Object.fromEntries(new URLSearchParams(filters)) })}`),
    [filters],
  ));

  return (
    <>
      <h1>Complaints</h1>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); set({ search: search.trim() }); }}>
        <label className="field grow"><span>Search</span>
          <input type="search" placeholder="ID, title or address" value={search}
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value) set({ search: "" }); }} />
        </label>
        <Select label="Status" any="All" value={get("status")} options={[...STATUSES, "escalated"]} onChange={(v) => set({ status: v })} />
        <Select label="Category" any="All" value={get("category")} options={CATEGORIES} onChange={(v) => set({ category: v })} />
        <Select label="Severity" any="All" value={get("severity")} options={SEVERITIES} onChange={(v) => set({ severity: v })} />
        {isAdmin && <Select label="Department" any="All" value={get("department_id")} options={departments}
          onChange={(v) => set({ department_id: v })} />}
        <Select label="Sort by" value={get("sort") || "priority_desc"} onChange={(v) => set({ sort: v })}
          options={SORTS} />
      </form>
      <div className="checks">
        {[["open_only", "Open only"], ...(isAdmin ? [["unassigned", "Unassigned"]] : [])]
          .map(([key, text]) => (
            <label key={key}><input type="checkbox" checked={get(key) === "true"}
              onChange={(e) => set({ [key]: e.target.checked ? "true" : "" })} /> {text}</label>
          ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {data ? (
        <>
          <ComplaintTable items={data.items} />
          <Pager total={data.total} limit={LIMIT} page={Number(get("page")) || 1}
            onChange={(page) => set({ page: page > 1 ? String(page) : "" })} />
        </>
      ) : !error && <p>Loading…</p>}
    </>
  );
}
