import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { CATEGORIES, ErrorText, label, Select, SEVERITIES, Tag, useAction, useLoad, when } from "../ui";

function Photo({ url, name }) {
  return (
    <figure>
      <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={name} /></a>
      <figcaption>{name}</figcaption>
    </figure>
  );
}

function Assign({ complaint, act, busy }) {
  const { data: departments } = useLoad(useCallback(() => api("/admin/departments"), []));
  const suggested = complaint.ai_analysis.recommended_department_id;
  const [choice, setChoice] = useState(complaint.department?.id ?? suggested ?? "");
  const suggestedName = departments?.find((d) => d.id === suggested)?.name;
  return (
    <form onSubmit={(e) => { e.preventDefault(); act("assign", { method: "PATCH", json: { department_id: choice } }); }}>
      <Select label="Department" any="Choose a department" required value={choice} onChange={setChoice}
        options={departments ?? []} />
      {suggestedName && <p className="muted">Suggested for this category: {suggestedName}</p>}
      <button className="primary" disabled={busy || !choice || choice === complaint.department?.id}>
        {complaint.department ? "Reassign" : "Assign"}
      </button>
    </form>
  );
}

function Review({ complaint, save, busy }) {
  const [category, setCategory] = useState(complaint.category);
  const [severity, setSeverity] = useState(complaint.ai_analysis.severity);
  const [score, setScore] = useState(complaint.ai_analysis.priority_score);
  const unchanged = category === complaint.category && severity === complaint.ai_analysis.severity
    && Number(score) === complaint.ai_analysis.priority_score;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save({ category, severity, priority_score: Number(score) }); }}>
      <Select label="Category" value={category} options={CATEGORIES} onChange={setCategory} />
      <Select label="Severity" value={severity} options={SEVERITIES} onChange={setSeverity} />
      <label className="field"><span>Priority (0–100)</span>
        <input type="number" min="0" max="100" required value={score} onChange={(e) => setScore(e.target.value)} />
      </label>
      <button disabled={busy || unchanged}>Save changes</button>
    </form>
  );
}

function NoteAction({ text, button, danger, onSubmit, busy }) {
  const [note, setNote] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(note); }}>
      <label className="field"><span>{text}</span>
        <textarea required minLength={3} maxLength={500} rows={2} value={note}
          onChange={(e) => setNote(e.target.value)} />
      </label>
      <button className={danger ? "danger" : ""} disabled={busy}>{button}</button>
    </form>
  );
}

function Resolve({ act, busy }) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); act("resolution-proof", { form: new FormData(e.target) }); }}>
      {["before", "after"].map((name) => (
        <label className="field" key={name}><span>{label(name)} photo</span>
          <input type="file" name={name} required accept="image/jpeg,image/png,image/webp" />
        </label>
      ))}
      <label className="field"><span>Note to citizen (optional)</span>
        <textarea name="note" maxLength={500} rows={2} />
      </label>
      <button className="primary" disabled={busy}>Mark as resolved</button>
    </form>
  );
}

function Reporter({ id }) {
  const [person, setPerson] = useState(null);
  const { busy, error, run } = useAction();
  if (person) return <p>{person.full_name}<br />{person.email}{person.phone && <><br />{person.phone}</>}</p>;
  return (
    <>
      <p className="muted">Hidden to protect the citizen. Viewing it is recorded in the audit trail.</p>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy} onClick={() => run(async () => setPerson(await api(`/admin/complaints/${id}/reporter`)))}>
        Show reporter
      </button>
    </>
  );
}

export default function ComplaintDetail({ isAdmin }) {
  const { id } = useParams();
  const { data: c, error: loadError, reload } = useLoad(useCallback(() => api(`/admin/complaints/${id}`), [id]));
  const { busy, error, run } = useAction();
  if (!c) return loadError ? <ErrorText>{loadError}</ErrorText> : <p>Loading…</p>;

  const act = (step, options = {}) => run(async () => {
    await api(`/admin/complaints/${id}/${step}`, { method: "POST", ...options });
    await reload();
  });
  const save = (json) => run(async () => {
    await api(`/admin/complaints/${id}`, { method: "PATCH", json });
    await reload();
  });
  const setStatus = (status, note) => act("status", { method: "PATCH", json: { status, note } });
  const ai = c.ai_analysis;
  const { latitude, longitude, address, landmark } = c.location;
  const open = !["resolved", "rejected"].includes(c.status);
  const place = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;

  return (
    <>
      <p><Link to="/complaints">← All complaints</Link></p>
      <h1>{c.title}</h1>
      <p className="meta">
        <span>{c.reference_code}</span>
        <Tag kind={c.status}>{label(c.status)}</Tag>
        <Tag kind={ai.severity}>{label(ai.severity)} severity</Tag>
        {c.is_escalated && <Tag kind="escalated">Escalated L{c.escalation_level}</Tag>}
        <span>Priority {ai.priority_score}</span>
      </p>
      <ErrorText>{error || loadError}</ErrorText>
      <div className="detail">
        <div>
          <section className="panel">
            <h2>Report</h2>
            <p className="description">{c.description}</p>
            <dl className="facts">
              <dt>Summary</dt><dd>{ai.summary}</dd>
              <dt>Category</dt><dd>{label(c.category)}</dd>
              <dt>{ai.model_version === "keyword-rules-v1" ? "Keyword rules suggested" : "AI suggestion"}</dt>
              <dd>{label(ai.detected_category)}
                {ai.category_confidence != null && ` (${Math.round(ai.category_confidence * 100)}% confident)`}
                {ai.severity_reason && <><br />{ai.severity_reason}</>}</dd>
              <dt>Location</dt>
              <dd>{address}<br />{landmark && <>Near: {landmark}<br /></>}
                <a href={place} target="_blank" rel="noreferrer">{latitude.toFixed(5)}, {longitude.toFixed(5)}</a></dd>
              <dt>Department</dt><dd>{c.department?.name ?? "Unassigned"}</dd>
              <dt>Reported</dt><dd>{when(c.created_at)}</dd>
              {open ? <><dt>Due</dt><dd>{when(c.sla_deadline)}</dd></>
                : c.resolution_proof && <><dt>Resolved</dt><dd>{when(c.resolution_proof.resolved_at)}</dd></>}
            </dl>
          </section>
          <section className="panel">
            <h2>Photos</h2>
            {c.images.length === 0 && <p className="muted">The citizen did not add a photo.</p>}
            <div className="photos">
              {c.images.map((i, n) => <Photo key={i.id} url={i.url} name={`Reported photo ${n + 1}`} />)}
              {c.resolution_proof && <Photo url={c.resolution_proof.before_image_url} name="Before" />}
              {c.resolution_proof && <Photo url={c.resolution_proof.after_image_url} name="After" />}
            </div>
          </section>
          <section className="panel">
            <h2>Timeline</h2>
            <ol className="timeline">
              {c.timeline.map((e) => (
                <li key={e.id}><b>{e.label}</b> <small>{when(e.timestamp)} · {e.actor_label}</small>
                  {e.detail && <p>{e.detail}</p>}</li>
              ))}
            </ol>
          </section>
        </div>
        <aside key={c.updated_at}>
          {isAdmin && c.status === "submitted" && (
            <section className="panel"><h2>Review</h2>
              <button disabled={busy} onClick={() => setStatus("under_review")}>Start review</button>
            </section>
          )}
          {c.status === "assigned" && (
            <section className="panel"><h2>Start work</h2>
              <button className="primary" disabled={busy} onClick={() => setStatus("in_progress")}>Mark as in progress</button>
            </section>
          )}
          {c.status === "in_progress" && <section className="panel"><h2>Resolve</h2><Resolve act={act} busy={busy} /></section>}
          {isAdmin && open && <section className="panel"><h2>Assignment</h2><Assign complaint={c} act={act} busy={busy} /></section>}
          {isAdmin && open && <section className="panel"><h2>Correct details</h2><Review complaint={c} save={save} busy={busy} /></section>}
          {isAdmin && ["submitted", "under_review", "assigned"].includes(c.status) && (
            <section className="panel"><h2>Reject</h2>
              <NoteAction danger text="Reason (shown to the citizen)" button="Reject complaint" busy={busy}
                onSubmit={(note) => setStatus("rejected", note)} />
            </section>
          )}
          {isAdmin && !open && (
            <section className="panel"><h2>Reopen</h2>
              <NoteAction text="Reason (shown to the citizen)" button="Reopen complaint" busy={busy}
                onSubmit={(note) => act("reopen", { json: { note } })} />
            </section>
          )}
          {isAdmin && <section className="panel"><h2>Reporter</h2><Reporter id={id} /></section>}
          {!isAdmin && !open && <p className="muted">No further action needed.</p>}
        </aside>
      </div>
    </>
  );
}
