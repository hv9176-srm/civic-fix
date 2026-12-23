import { useCallback, useState } from "react";
import { api } from "../api";
import { CATEGORIES, ErrorText, Select, useAction, useLoad } from "../ui";

export default function Departments() {
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();
  const { data, error: loadError, reload } = useLoad(useCallback(async () => {
    const [departments, routes] = await Promise.all([api("/admin/departments"), api("/admin/routes")]);
    return { departments, routes: Object.fromEntries(routes.map((r) => [r.category, r.department_id])) };
  }, []));
  if (!data) return loadError ? <ErrorText>{loadError}</ErrorText> : <p>Loading…</p>;

  const add = (event) => {
    event.preventDefault();
    run(async () => {
      await api("/admin/departments", { method: "POST", json: { name } });
      setName("");
      await reload();
    });
  };
  const route = (category, id) => run(async () => {
    await api(`/admin/routes/${category}`, { method: "PUT", json: { department_id: id } });
    await reload();
  });

  return (
    <>
      <h1>Departments</h1>
      <ErrorText>{error || loadError}</ErrorText>
      <div className="columns">
        <section className="panel">
          <h2>Who handles what</h2>
          <p className="muted">Sets the department suggested for new complaints. Changes save immediately.</p>
          {CATEGORIES.map((c) => (
            <Select key={c} label={c.replaceAll("_", " ")} value={data.routes[c] ?? ""} disabled={busy}
              any={data.routes[c] ? undefined : "Choose…"} options={data.departments} onChange={(id) => id && route(c, id)} />
          ))}
        </section>
        <section className="panel">
          <h2>All departments</h2>
          <ul>{data.departments.map((d) => <li key={d.id}>{d.name}</li>)}</ul>
          <form onSubmit={add}>
            <label className="field"><span>New department</span>
              <input required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="primary" disabled={busy}>Add department</button>
          </form>
        </section>
      </div>
    </>
  );
}
