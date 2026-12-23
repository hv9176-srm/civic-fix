import { useCallback, useState } from "react";
import { api, query } from "../api";
import { ErrorText, label, ROLES, Select, Tag, useAction, useLoad } from "../ui";

const EMPTY = { full_name: "", email: "", password: "", role: "official", department_id: "" };
const LIMIT = 50;

function UserRow({ user, me, departments, onSaved }) {
  const [role, setRole] = useState(user.role);
  const [department, setDepartment] = useState(user.department?.id ?? "");
  const { busy, error, run } = useAction();
  const isMe = user.email === me.email;
  const changed = role !== user.role || (role === "official" && department !== (user.department?.id ?? ""));
  const patch = (json) => run(async () => {
    await api(`/admin/users/${user.id}`, { method: "PATCH", json });
    await onSaved();
  });
  return (
    <tr>
      <td>{user.full_name}<small>{user.email}</small><ErrorText>{error}</ErrorText></td>
      <td>
        <select aria-label={`Role of ${user.full_name}`} disabled={isMe} value={role} onChange={(e) => setRole(e.target.value)}>
          {ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
        </select>
      </td>
      <td>
        {role === "official" ? (
          <select aria-label={`Department of ${user.full_name}`} value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">Choose…</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        ) : "–"}
      </td>
      <td><Tag kind={user.is_active ? "resolved" : "rejected"}>{user.is_active ? "Active" : "Disabled"}</Tag></td>
      <td className="actions">
        {isMe ? <span className="muted">You</span> : (
          <>
            <button disabled={busy || !changed || (role === "official" && !department)}
              onClick={() => patch({ role, department_id: role === "official" ? department : null })}>Save</button>
            <button disabled={busy} onClick={() => patch({ is_active: !user.is_active })}>
              {user.is_active ? "Disable" : "Enable"}
            </button>
          </>
        )}
      </td>
    </tr>
  );
}

export default function Users({ me }) {
  const [role, setRole] = useState("");
  const [offset, setOffset] = useState(0);
  const [form, setForm] = useState(EMPTY);
  const { busy, error, run } = useAction();
  const { data, error: loadError, reload } = useLoad(useCallback(async () => {
    const [users, departments] = await Promise.all([
      api(`/admin/users${query({ role, limit: LIMIT, offset })}`), api("/admin/departments"),
    ]);
    return { users, departments };
  }, [role, offset]));
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  const create = (event) => {
    event.preventDefault();
    run(async () => {
      const department_id = form.role === "official" ? form.department_id : null;
      await api("/admin/users", { method: "POST", json: { ...form, department_id } });
      setForm(EMPTY);
      await reload();
    });
  };

  if (!data) return loadError ? <ErrorText>{loadError}</ErrorText> : <p>Loading…</p>;
  return (
    <>
      <h1>Users</h1>
      <form className="panel" onSubmit={create}>
        <h2>Add staff account</h2>
        <div className="filters">
          <label className="field"><span>Name</span><input required minLength={2} {...field("full_name")} /></label>
          <label className="field"><span>Email</span><input type="email" autoComplete="off" required {...field("email")} /></label>
          <label className="field"><span>Temporary password (8+ characters)</span>
            <input type="password" autoComplete="new-password" required minLength={8} {...field("password")} /></label>
          <Select label="Role" value={form.role} options={["official", "admin"]} onChange={(v) => setForm({ ...form, role: v })} />
          {form.role === "official" && <Select label="Department" any="Choose…" required value={form.department_id}
            options={data.departments} onChange={(v) => setForm({ ...form, department_id: v })} />}
          <button className="primary" disabled={busy}>Add account</button>
        </div>
        <ErrorText>{error}</ErrorText>
      </form>
      <div className="filters">
        <Select label="Show" any="All roles" value={role} options={ROLES} onChange={(v) => { setRole(v); setOffset(0); }} />
      </div>
      <ErrorText>{loadError}</ErrorText>
      <div className="table"><table>
        <thead><tr><th>User</th><th>Role</th><th>Department</th><th>State</th><th></th></tr></thead>
        <tbody>
          {data.users.map((u) => (
            <UserRow key={`${u.id}-${u.role}-${u.department?.id}`} user={u} me={me}
              departments={data.departments} onSaved={reload} />
          ))}
        </tbody>
      </table></div>
      {(offset > 0 || data.users.length === LIMIT) && (
        <div className="pager">
          <button disabled={offset === 0} onClick={() => setOffset(offset - LIMIT)}>Previous</button>
          <button disabled={data.users.length < LIMIT} onClick={() => setOffset(offset + LIMIT)}>Next</button>
        </div>
      )}
    </>
  );
}
