import { useCallback, useState } from "react";
import { api, query } from "../api";
import { ErrorText, Pager, Select, useAction, useLoad, when } from "../ui";

const LIMIT = 50;
const GROUPS = [
  { id: "auth.", name: "Logins" }, { id: "complaint.", name: "Complaints" }, { id: "user.", name: "Users" },
  { id: "department.", name: "Departments" }, { id: "route.", name: "Routing" },
];

const show = (value) => (Array.isArray(value) ? `${value[0] ?? "none"} → ${value[1] ?? "none"}` : String(value ?? "none"));

export default function Audit() {
  const [action, setAction] = useState("");
  const [offset, setOffset] = useState(0);
  const [check, setCheck] = useState(null);
  const verify = useAction();
  const { data, error } = useLoad(useCallback(
    () => api(`/admin/audit-logs${query({ action, offset, limit: LIMIT })}`), [action, offset]));

  return (
    <>
      <h1>Audit trail</h1>
      <div className="filters">
        <Select label="Show" any="All actions" value={action} options={GROUPS}
          onChange={(v) => { setAction(v); setOffset(0); }} />
        <button disabled={verify.busy}
          onClick={() => verify.run(async () => setCheck(await api("/admin/audit-logs/verify")))}>
          Check for tampering
        </button>
      </div>
      {check && (check.valid
        ? <p className="success" role="status">All {check.entries} entries are intact.</p>
        : <ErrorText>The audit trail was changed outside the app
          {check.first_bad_id ? `, starting at entry ${check.first_bad_id}.` : ": entries are missing."}</ErrorText>)}
      <ErrorText>{verify.error || error}</ErrorText>
      {data && (
        <>
          <div className="table"><table>
            <thead><tr><th>#</th><th>Time</th><th>Who</th><th>Action</th><th>Item</th><th>Details</th><th>IP address</th></tr></thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}>
                  <td>{e.id}</td><td className="nowrap">{when(e.created_at)}</td>
                  <td>{e.actor_name ?? "System"}<small>{e.actor_role}</small></td>
                  <td>{e.action}</td><td className="nowrap">{e.entity}</td>
                  <td>{Object.entries(e.detail).map(([k, v]) => <div key={k}>{k}: {show(v)}</div>)}</td>
                  <td>{e.ip ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <Pager total={data.total} limit={LIMIT} page={offset / LIMIT + 1} onChange={(page) => setOffset((page - 1) * LIMIT)} />
        </>
      )}
    </>
  );
}
