import { useState } from "react";
import { Link } from "react-router-dom";
import { api, token } from "../api";
import { ErrorText, useAction } from "../ui";

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      const result = await api("/auth/login", { method: "POST", json: { email, password } });
      if (result.user.role === "citizen") {
        throw new Error("This dashboard is for staff. Please use the citizen app.");
      }
      token.set(result.access_token);
      onLogin(result.user);
    });
  };

  return (
    <form className="login panel" onSubmit={submit}>
      <h1>CivicFix staff login</h1>
      <label className="field"><span>Email</span>
        <input type="email" autoComplete="username" required value={email}
          onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field"><span>Password</span>
        <input type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} />
      </label>
      <ErrorText>{error}</ErrorText>
      <button className="primary" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      <p className="center-text"><Link to="/forgot-password">Forgot password?</Link></p>
    </form>
  );
}
