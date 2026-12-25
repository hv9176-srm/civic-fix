import { useState } from "react";
import { Link } from "react-router-dom";
import { api, token } from "../api";
import { ErrorText, useAction } from "../ui";

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
        <div style={{ display: "flex", gap: "0.4rem" }}>
          <input
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ flex: 1 }}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            style={{ width: "auto", flexShrink: 0, padding: "0.42rem 0.65rem" }}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </label>
      <ErrorText>{error}</ErrorText>
      <button className="primary" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      <p className="center-text"><Link to="/forgot-password">Forgot password?</Link></p>
    </form>
  );
}
