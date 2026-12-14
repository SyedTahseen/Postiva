import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Ctx } from "./ctx.js";
import { api } from "./api.js";
import Layout from "./Layout.jsx";
import Auth from "./pages/Auth.jsx";
import PendingAccess from "./pages/PendingAccess.jsx";
import { ConfirmDialog, Logo, ToastViewport } from "./ui.jsx";

// Heavy pages load on demand so the sign-in screen and first paint stay small.
const Dashboard = lazy(() => import("./pages/Dashboard.jsx"));
const NewVideo = lazy(() => import("./pages/NewVideo.jsx"));
const Calendar = lazy(() => import("./pages/Calendar.jsx"));
const Accounts = lazy(() => import("./pages/Accounts.jsx"));
const Admin = lazy(() => import("./pages/Admin.jsx"));
const AdminLogin = lazy(() => import("./pages/AdminLogin.jsx"));
const PrivacyPolicy = lazy(() => import("./pages/Legal.jsx").then((m) => ({ default: m.PrivacyPolicy })));
const TermsOfService = lazy(() => import("./pages/Legal.jsx").then((m) => ({ default: m.TermsOfService })));
const DataDeletion = lazy(() => import("./pages/Legal.jsx").then((m) => ({ default: m.DataDeletion })));

function Splash({ children }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bg px-6">
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-mute">
          <Logo s={22} />
          <span>Postiva</span>
        </div>
        {children}
      </div>
    </div>
  );
}

const LEGAL_PATHS = new Set(["/privacy", "/privacy-policy", "/terms", "/terms-of-service", "/data-deletion"]);

export default function App() {
  const { pathname } = useLocation();
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isLegalRoute = LEGAL_PATHS.has(pathname);

  const [user, setUser] = useState(undefined);
  const [bootError, setBootError] = useState("");
  const userRef = useRef(user);
  userRef.current = user;
  const [posts, setPosts] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const dialogResolver = useRef(null);

  const isApproved = Boolean(user && user.status === "approved");

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message, type = "success") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      setTimeout(() => dismissToast(id), 4000);
    },
    [dismissToast]
  );

  const confirm = useCallback((opts) => {
    return new Promise((resolve) => {
      dialogResolver.current = resolve;
      setDialog(opts);
    });
  }, []);

  const handleDialogClose = useCallback((result) => {
    setDialog(null);
    dialogResolver.current?.(result);
    dialogResolver.current = null;
  }, []);

  const loadMe = useCallback(() => {
    setBootError("");
    api
      .me()
      .then(setUser)
      .catch((e) => {
        // 401/403 = not signed in. Anything else (offline, server restarting) must not look like a logout.
        if (e.status === 401 || e.status === 403) setUser(null);
        else setBootError(e.message);
      });
  }, []);

  useEffect(() => {
    if (isAdminRoute) return;
    if (user !== undefined) return;
    loadMe();
  }, [isAdminRoute, user, loadMe]);

  useEffect(() => {
    const onExpired = () => {
      if (!userRef.current) return;
      setUser(null);
      toast("Your session expired. Please sign in again.", "info");
    };
    window.addEventListener("postiva:session-expired", onExpired);
    return () => window.removeEventListener("postiva:session-expired", onExpired);
  }, [toast]);

  const loadPosts = useCallback(
    () =>
      api
        .posts()
        .then(setPosts)
        .catch((e) => {
          if (e.status === 401) setUser(null);
          else if (e.status === 403) api.me().then(setUser).catch(() => setUser(null));
        }),
    []
  );

  useEffect(() => {
    if (isAdminRoute || !isApproved) {
      if (!isApproved) setPosts([]);
      return;
    }
    loadPosts();
    const t = setInterval(() => {
      if (!document.hidden) loadPosts();
    }, 5000);
    return () => clearInterval(t);
  }, [user?.username, isApproved, isAdminRoute, loadPosts]);

  if (!isAdminRoute && !isLegalRoute && user === undefined) {
    if (bootError) {
      return (
        <Splash>
          <p role="alert" className="max-w-xs text-sm text-mute">
            {bootError}
          </p>
          <button type="button" className="btn" onClick={loadMe}>
            Try again
          </button>
        </Splash>
      );
    }
    return <Splash />;
  }

  return (
    <Ctx.Provider value={{ user, setUser, posts, loadPosts, toast, confirm }}>
      <Suspense fallback={<Splash />}>
      <Routes>
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/privacy-policy" element={<Navigate to="/privacy" replace />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/terms-of-service" element={<Navigate to="/terms" replace />} />
        <Route path="/data-deletion" element={<DataDeletion />} />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
        {!user ? (
          <>
            <Route path="/" element={<Auth mode="login" />} />
            <Route path="/login" element={<Auth mode="login" />} />
            <Route path="/register" element={<Auth mode="register" />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </>
        ) : !isApproved ? (
          <Route path="*" element={<PendingAccess />} />
        ) : (
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="new" element={<NewVideo />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        )}
      </Routes>
      </Suspense>
      <ToastViewport toasts={toasts} dismiss={dismissToast} />
      <ConfirmDialog dialog={dialog} onClose={handleDialogClose} />
    </Ctx.Provider>
  );
}
