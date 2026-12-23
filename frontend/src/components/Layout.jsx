import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  LogOut,
  MapPin,
  Menu,
  PlusCircle,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isMockMode } from '../services/api';

export function Layout({ children, hideFooter = false }) {
  const { user, isAuthenticated, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    setMenuOpen(false);
    navigate('/');
  };

  const navClass = ({ isActive }) => `nav-link${isActive ? ' active' : ''}`;

  return (
    <div className="app-shell">
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand" onClick={() => setMenuOpen(false)}>
            <span className="brand-mark">
              <ShieldCheck size={20} />
            </span>
            <span>CivicFix</span>
          </Link>

          <nav className="nav-links" aria-label="Main navigation">
            <NavLink to="/map" className={navClass}>
              <MapPin size={16} />
              Nearby Issues
            </NavLink>
            {isAuthenticated && (
              <>
                <NavLink to="/report" className={navClass}>
                  <PlusCircle size={16} />
                  Report Issue
                </NavLink>
                <NavLink to="/dashboard" className={navClass}>
                  <ClipboardList size={16} />
                  My Complaints
                </NavLink>
              </>
            )}
          </nav>

          <div className="nav-actions">
            <span className="mode-pill hide-mobile" title="Switch in .env using VITE_API_MODE">
              <span className={`mode-dot${isMockMode ? '' : ' live'}`} />
              {isMockMode ? 'Dev Storage' : 'Live API'}
            </span>

            {isAuthenticated ? (
              <>
                <Link to="/profile" className="btn btn-secondary btn-sm hide-mobile">
                  <User size={15} />
                  {user.full_name.split(' ')[0]}
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm hide-mobile"
                  onClick={handleLogout}
                  aria-label="Sign out"
                >
                  <LogOut size={15} />
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm hide-mobile">
                  Sign in
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm hide-mobile">
                  Register
                </Link>
              </>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Toggle menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      <div className={`mobile-drawer${menuOpen ? ' open' : ''}`}>
        <NavLink to="/map" className={navClass} onClick={() => setMenuOpen(false)}>
          <MapPin size={16} /> Nearby Issues
        </NavLink>
        {isAuthenticated ? (
          <>
            <NavLink to="/report" className={navClass} onClick={() => setMenuOpen(false)}>
              <PlusCircle size={16} /> Report Issue
            </NavLink>
            <NavLink to="/dashboard" className={navClass} onClick={() => setMenuOpen(false)}>
              <ClipboardList size={16} /> My Complaints
            </NavLink>
            <NavLink to="/profile" className={navClass} onClick={() => setMenuOpen(false)}>
              <User size={16} /> Profile & Privacy
            </NavLink>
            <button type="button" className="btn btn-danger-outline btn-sm mt-2" onClick={handleLogout}>
              <LogOut size={15} /> Logout
            </button>
          </>
        ) : (
          <div className="flex gap-2 mt-2">
            <Link to="/login" className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={() => setMenuOpen(false)}>
              Sign in
            </Link>
            <Link to="/register" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => setMenuOpen(false)}>
              Register
            </Link>
          </div>
        )}
      </div>

      <main className="app-main">{children}</main>

      {!hideFooter && (
        <footer className="footer">
          <div className="container footer-inner">
            <span>
              <strong>CivicFix</strong> — Transparent, AI-assisted civic issue reporting.
            </span>
            <span>
              Member 1 Citizen Portal · Maps © OpenStreetMap contributors ·{' '}
              {isMockMode ? 'Running with persistent local dev adapter' : 'Connected to FastAPI backend'}
            </span>
          </div>
        </footer>
      )}
    </div>
  );
}
