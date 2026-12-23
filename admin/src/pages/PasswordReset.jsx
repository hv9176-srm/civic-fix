import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ErrorText, useAction } from "../ui";

const Back = () => <p className="center-text"><Link to="/">Back to log in</Link></p>;

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction();
  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      const result = await api("/auth/forgot-password", { method: "POST", json: { email } });
      setMessage(result.detail);
    });
  };
  return (
    <form className="login panel" onSubmit={submit}>
      <h1>Forgot password</h1>
      {message ? <p className="success" role="status">{message}</p> : (
        <>
          <label className="field"><span>Email</span>
            <input type="email" autoComplete="username" required value={email}
              onChange={(e) => setEmail(e.target.value)} />
          </label>
          <ErrorText>{error}</ErrorText>
          <button className="primary" disabled={busy}>Send reset link</button>
        </>
      )}
      <Back />
    </form>
  );
}

export function ResetPassword({ onDone }) {
  // The emailed link carries the one-time token after "#".
  const [resetToken] = useState(() => window.location.hash.slice(1));
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      if (password !== repeat) throw new Error("The passwords do not match.");
      await api("/auth/reset-password", {
        method: "POST", json: { token: resetToken, new_password: password },
      });
      onDone();
      setDone(true);
    });
  };
  return (
    <form className="login panel" onSubmit={submit}>
      <h1>Choose a new password</h1>
      {done ? <p className="success" role="status">Password changed. You can log in with it now.</p> : (
        <>
          <label className="field"><span>New password (8+ characters)</span>
            <input type="password" autoComplete="new-password" required minLength={8} value={password}
              onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="field"><span>Repeat new password</span>
            <input type="password" autoComplete="new-password" required value={repeat}
              onChange={(e) => setRepeat(e.target.value)} />
          </label>
          <ErrorText>{error || (!resetToken && "This link is incomplete. Please open it from your email again.")}</ErrorText>
          <button className="primary" disabled={busy || !resetToken}>Change password</button>
          <p className="center-text"><Link to="/forgot-password">Get a new link</Link></p>
        </>
      )}
      <Back />
    </form>
  );
}
