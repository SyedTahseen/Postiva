import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../ctx.js";
import { Logo } from "../ui.jsx";

const STEPS = [
  "Connect your YouTube channels, Facebook Pages, Instagram, and TikTok once.",
  "Upload a video or import from Google Drive and pick the publish time.",
  "Postiva publishes automatically and saves the live links.",
];

export default function Auth({ mode }) {
  const { setUser, toast } = useApp();
  const reg = mode === "register";
  const [f, setF] = useState({ username: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const u = await (reg ? api.register(f) : api.login(f));
      setUser(u);
      if (reg) {
        toast(
          u.status === "pending"
            ? "Account created. Waiting for administrator approval."
            : `Account created. Welcome, ${u.username}.`,
          u.status === "pending" ? "info" : "success"
        );
      } else {
        toast(`Signed in as ${u.username}.`);
      }
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      {/* Pipe-inspired minimal header */}
      <header className="mx-auto flex h-16 w-full max-w-[1140px] items-center justify-between px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold tracking-[-0.01em] text-ink">
          <Logo s={22} />
          <span>Postiva</span>
        </div>

        <div className="flex items-center gap-4 sm:gap-5">
          <Link
            to="/login"
            onClick={() => setErr("")}
            className={`hidden text-[13px] font-medium transition-colors sm:inline ${
              !reg ? "text-ink" : "text-mute hover:text-ink"
            }`}
          >
            Sign in
          </Link>
          <span aria-hidden className="hidden h-3.5 w-px bg-line sm:inline-block" />
          <Link
            to={reg ? "/login" : "/register"}
            onClick={() => setErr("")}
            className="btn-secondary btn-sm"
          >
            {reg ? "Sign in" : "Get started"}
          </Link>
        </div>
      </header>

      {/* Main Split Content */}
      <main className="mx-auto grid w-full max-w-[1140px] flex-1 grid-cols-1 items-center gap-10 px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:grid-cols-12 lg:gap-12 lg:px-10 lg:py-16">
        {/* Left Editorial Column */}
        <section className="min-w-0 lg:col-span-5">
          <div className="eyebrow">{reg ? "Create account" : "Postiva"}</div>
          <h1 className="mt-3.5 text-[38px] font-medium leading-[1.06] tracking-[-0.032em] text-ink sm:text-[48px] lg:text-[54px]">
            Schedule once.
            <br />
            Post everywhere.
          </h1>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-mute">
            Queue your videos ahead of time and publish automatically to YouTube, Facebook Pages,
            Instagram Reels, and TikTok on your exact schedule.
          </p>

          <div className="mt-7">
            <Link to={reg ? "/login" : "/register"} onClick={() => setErr("")} className="btn">
              {reg ? "Sign in instead" : "Create account"}
            </Link>
          </div>

          <ol className="mt-10 max-w-sm space-y-2.5 border-t border-line pt-6 text-[13px] leading-relaxed text-mute">
            {STEPS.map((text, idx) => (
              <li key={text} className="flex items-baseline gap-3">
                <span className="font-mono text-[11px] text-subtle">0{idx + 1}</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Right Floating White Form inside Calm Blue Stage */}
        <div className="min-w-0 lg:col-span-7">
          <div className="blue-stage">
            <form
              key={mode}
              onSubmit={submit}
              className="light-card relative z-10 mx-auto w-full max-w-[460px] animate-pageEnter rounded-2xl bg-white p-5 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45)] sm:p-7 md:p-8"
            >
              <div className="mb-6">
                <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[#0f1014]">
                  {reg ? "Create your account" : "Sign in"}
                </h2>
                <p className="mt-1 text-[13px] text-[#666c78]">
                  {reg
                    ? "Sign up for an account. An administrator will approve access."
                    : "Sign in to manage your video schedule."}
                </p>
              </div>

              {err && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] font-medium text-red-700"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 break-words">{err}</span>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="lbl" htmlFor="u">
                    Username*
                  </label>
                  <input
                    id="u"
                    className="inp"
                    value={f.username}
                    onChange={set("username")}
                    required
                    autoFocus
                    autoComplete="username"
                  />
                </div>

                <div>
                  <label className="lbl" htmlFor="p">
                    Password*
                  </label>
                  <div className="relative">
                    <input
                      id="p"
                      type={showPw ? "text" : "password"}
                      className="inp pr-10"
                      value={f.password}
                      onChange={set("password")}
                      required
                      minLength={reg ? 8 : undefined}
                      maxLength={128}
                      autoComplete={reg ? "new-password" : "current-password"}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? "Hide password" : "Show password"}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-[#666c78] transition-colors hover:text-[#0f1014]"
                    >
                      {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {reg && (
                    <p className="mt-1.5 text-[11px] text-[#666c78]">
                      Minimum 8 characters. New accounts require admin approval before scheduling.
                    </p>
                  )}
                </div>
              </div>

              <button className="btn mt-6 w-full py-2.5" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Please wait…
                  </>
                ) : reg ? (
                  "Create account"
                ) : (
                  "Submit"
                )}
              </button>

              <p className="mt-5 text-center text-xs text-[#666c78]">
                {reg ? "Already have an account? " : "New here? "}
                <Link
                  to={reg ? "/login" : "/register"}
                  onClick={() => setErr("")}
                  className="font-medium text-[#0f1014] underline underline-offset-2"
                >
                  {reg ? "Sign in" : "Create an account"}
                </Link>
              </p>
            </form>
          </div>
        </div>
      </main>

      {/* Quiet bottom bar anchoring the page like Pipe */}
      <footer className="mx-auto w-full max-w-[1140px] px-4 pb-8 sm:px-6 lg:px-10">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-line bg-panel px-5 py-5 text-xs text-mute sm:flex-row sm:items-center sm:px-6">
          <div>
            <div className="text-sm font-medium text-ink">Postiva</div>
            <p className="mt-0.5 text-subtle">
              Automated video scheduling for YouTube, Facebook Pages, Instagram Reels, and TikTok.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-subtle">
            <Link to="/privacy" className="transition-colors hover:text-ink">
              Privacy Policy
            </Link>
            <Link to="/terms" className="transition-colors hover:text-ink">
              Terms of Service
            </Link>
            <Link to="/data-deletion" className="transition-colors hover:text-ink">
              Data Deletion
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
