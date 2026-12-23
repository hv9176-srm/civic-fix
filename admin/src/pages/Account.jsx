import { useState } from "react";
import { api, token } from "../api";
import { ErrorText, useAction } from "../ui";

const EMPTY = { current_password: "", new_password: "", repeat: "" };

export default function Account() {
  const [form, setForm] = useState(EMPTY);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();

  const submit = (event) => {
    event.preventDefault();
    setDone(false);
    run(async () => {
      const { repeat, ...json } = form;
      if (repeat !== json.new_password) throw new Error("The new passwords do not match.");
      const result = await api("/auth/password", { method: "POST", json });
      token.set(result.access_token);
      setForm(EMPTY);
      setDone(true);
    });
  };
  const input = (key, text, autoComplete, minLength) => (
    <label className="field"><span>{text}</span>
      <input type="password" required autoComplete={autoComplete} minLength={minLength} value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  return (
    <>
      <h1>Change password</h1>
      <form className="panel narrow" onSubmit={submit}>
        {input("current_password", "Current password", "current-password")}
        {input("new_password", "New password (8+ characters)", "new-password", 8)}
        {input("repeat", "Repeat new password", "new-password", 8)}
        <ErrorText>{error}</ErrorText>
        {done && <p className="success" role="status">Password changed. Other devices were logged out.</p>}
        <button className="primary" disabled={busy}>Change password</button>
      </form>
    </>
  );
}
