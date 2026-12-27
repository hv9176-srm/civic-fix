import { useCallback, useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api, token } from "./api";
import Account from "./pages/Account";
import Audit from "./pages/Audit";
import ComplaintDetail from "./pages/ComplaintDetail";
import Complaints from "./pages/Complaints";
import Departments from "./pages/Departments";
import Login from "./pages/Login";
import Insights from "./pages/Insights";
import Overview from "./pages/Overview";
import { ForgotPassword, ResetPassword } from "./pages/PasswordReset";
import Users from "./pages/Users";

export default function App() {
  const { pathname } = useLocation();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!token.get());

  useEffect(() => {
    const signedOut = () => setUser(null);
    window.addEventListener("signed-out", signedOut);
    if (token.get()) api("/auth/me").then(setUser).catch(() => {}).finally(() => setReady(true));
    return () => window.removeEventListener("signed-out", signedOut);
  }, []);

  const signOut = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    token.clear();
    setUser(null);
  }, []);

  const forgetUser = useCallback(() => {
    token.clear();
    setUser(null);
  }, []);

  if (pathname === "/forgot-password") return <ForgotPassword />;
  if (pathname === "/reset-password") return <ResetPassword onDone={forgetUser} />;
  if (!ready) return <p className="center">Loading…</p>;
  if (!user) return <Login onLogin={setUser} />;
  const isAdmin = user.role === "admin";

  return (
    <div className="shell">
      <header>
        <strong className="brand">CivicFix</strong>
        <nav>
          <NavLink to="/" end>Overview</NavLink>
          <NavLink to="/complaints">Complaints</NavLink>
          {isAdmin && <NavLink to="/users">Users</NavLink>}
          {isAdmin && <NavLink to="/departments">Departments</NavLink>}
          {isAdmin && <NavLink to="/insights">Insights</NavLink>}
          {isAdmin && <NavLink to="/audit">Audit trail</NavLink>}
        </nav>
        <div className="who">
          <span>{user.full_name}<small>{user.department?.name ?? "Administrator"}</small></span>
          <NavLink to="/account">Password</NavLink>
          <button onClick={signOut}>Log out</button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Overview isAdmin={isAdmin} />} />
          <Route path="/complaints" element={<Complaints isAdmin={isAdmin} />} />
          <Route path="/complaints/:id" element={<ComplaintDetail isAdmin={isAdmin} />} />
          {isAdmin && <Route path="/users" element={<Users me={user} />} />}
          {isAdmin && <Route path="/departments" element={<Departments />} />}
          {isAdmin && <Route path="/insights" element={<Insights />} />}
          {isAdmin && <Route path="/audit" element={<Audit />} />}
          <Route path="/account" element={<Account />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
