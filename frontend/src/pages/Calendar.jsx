import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight, Loader2, Pencil, Plus, RotateCw, Trash2 } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../ctx.js";
import { Badge, PageHead, Plats, PostTypeBadge, VideoTile } from "../ui.jsx";
import EditVideoModal from "../components/EditVideoModal.jsx";

const DOT = {
  scheduled: "bg-warn",
  posting: "bg-accent",
  done: "bg-ok",
  failed: "bg-bad",
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hm = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const p2 = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

export default function Calendar() {
  const { posts, loadPosts, toast, confirm } = useApp();
  const [cur, setCur] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });
  const [sel, setSel] = useState(() => new Date());
  const [busyId, setBusyId] = useState(null);
  const [editing, setEditing] = useState(null);

  const move = (n) => setCur(new Date(cur.getFullYear(), cur.getMonth() + n, 1));
  const goToday = () => {
    const n = new Date();
    setCur(new Date(n.getFullYear(), n.getMonth(), 1));
    setSel(n);
  };

  const start = new Date(cur.getFullYear(), cur.getMonth(), 1 - ((cur.getDay() + 6) % 7));
  const todayStr = new Date().toDateString();
  const chosenStr = sel.toDateString();

  const evByDay = useMemo(() => {
    const map = new Map();
    posts.forEach((p) => {
      const d = new Date(p.publish_at + "Z");
      const key = d.toDateString();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ ...p, d });
    });
    map.forEach((list) => list.sort((a, b) => a.d - b.d));
    return map;
  }, [posts]);

  const on = (d) => evByDay.get(d.toDateString()) || [];
  const cells = Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  );
  const selectedPosts = on(sel);

  const handleRetry = async (p) => {
    setBusyId(p.id);
    try {
      await api.retry(p.id);
      await loadPosts();
      toast(`Re-queued "${p.title}".`);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (p) => {
    const ok = await confirm({
      title: "Delete video?",
      message: `"${p.title}" will be permanently removed from your schedule.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusyId(p.id);
    try {
      await api.del(p.id);
      await loadPosts();
      toast(`Deleted "${p.title}".`, "info");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHead
        eyebrow="Calendar"
        title={cur.toLocaleString([], { month: "long", year: "numeric" })}
      >
        <div className="inline-flex items-center rounded-full border border-line bg-panel p-0.5">
          <button
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-full text-mute transition-colors hover:bg-elev hover:text-ink"
            aria-label="Previous month"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            className="rounded-full px-3 py-1 text-xs font-medium text-ink transition-colors hover:bg-elev"
            onClick={goToday}
          >
            Today
          </button>
          <button
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-full text-mute transition-colors hover:bg-elev hover:text-ink"
            aria-label="Next month"
            onClick={() => move(1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <Link to={`/new?date=${isoDay(sel)}`} className="btn">
          <Plus size={15} strokeWidth={2.2} />
          New video
        </Link>
      </PageHead>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1.65fr_1fr]">

        <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-line">
          <div
            key={`${cur.getFullYear()}-${cur.getMonth()}`}
            className="grid animate-fadeIn grid-cols-7 gap-px"
          >
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className="bg-night py-2.5 text-center font-mono text-[11px] font-medium uppercase tracking-wider text-subtle"
              >
                <span className="sm:hidden">{d[0]}</span>
                <span className="hidden sm:inline">{d}</span>
              </div>
            ))}

            {cells.map((d) => {
              const dayPosts = on(d);
              const isOtherMonth = d.getMonth() !== cur.getMonth();
              const isToday = d.toDateString() === todayStr;
              const isSelected = d.toDateString() === chosenStr;

              return (
                <button
                  type="button"
                  key={+d}
                  onClick={() => setSel(d)}
                  aria-label={`${d.toDateString()}${dayPosts.length ? `, ${dayPosts.length} video${dayPosts.length === 1 ? "" : "s"}` : ""}`}
                  aria-current={isToday ? "date" : undefined}
                  aria-pressed={isSelected}
                  className={`relative flex min-h-[54px] min-w-0 flex-col overflow-hidden p-1.5 text-left transition-colors duration-150 sm:min-h-[96px] sm:p-2 ${
                    isSelected
                      ? "z-10 bg-elev/70 ring-1 ring-inset ring-ink/50"
                      : isOtherMonth
                      ? "bg-bg hover:bg-panel"
                      : "bg-panel hover:bg-elev/60"
                  } ${isOtherMonth && !isSelected ? "text-subtle/50" : "text-ink"}`}
                >
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs ${
                      isToday
                        ? "bg-white font-semibold text-[#0c0d0f]"
                        : isSelected
                        ? "font-medium text-ink"
                        : ""
                    }`}
                  >
                    {d.getDate()}
                  </span>

                  <div className="mt-1.5 flex flex-wrap gap-1 sm:hidden">
                    {dayPosts.slice(0, 4).map((p) => (
                      <span key={p.id} className={`h-1.5 w-1.5 rounded-full ${DOT[p.status]}`} />
                    ))}
                  </div>

                  <div className="mt-1.5 hidden w-full min-w-0 space-y-1 sm:block">
                    {dayPosts.slice(0, 2).map((p) => (
                      <div
                        key={p.id}
                        title={`${hm(p.d)} — ${p.title}`}
                        className="flex items-center gap-1.5 truncate rounded bg-elev/80 px-1.5 py-0.5 text-[11px] text-ink/90"
                      >
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[p.status]}`} />
                        <span className="truncate">{p.title}</span>
                      </div>
                    ))}
                    {dayPosts.length > 2 && (
                      <div className="px-1 font-mono text-[10px] text-subtle">
                        +{dayPosts.length - 2} more
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <section className="panel min-w-0 overflow-hidden xl:sticky xl:top-24">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <div className="eyebrow">Selected day</div>
              <h2 className="mt-1 truncate text-base font-medium text-ink">
                {sel.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
              </h2>
            </div>
            <Link to={`/new?date=${isoDay(sel)}`} className="btn-ghost btn-sm shrink-0">
              Add
            </Link>
          </div>

          <div key={chosenStr} className="animate-fadeIn divide-y divide-line">
            {selectedPosts.length > 0 ? (
              selectedPosts.map((p) => {
                const entries = Object.entries(p.results || {});
                const canEdit = p.status === "scheduled" || p.status === "failed";
                return (
                  <div key={p.id} className="group px-5 py-4">
                    <div className="flex items-start gap-3">
                      <VideoTile
                        size="sm"
                        src={p.thumbnail_url}
                        alt={p.title}
                        format={p.video_format}
                        width={p.video_width}
                        height={p.video_height}
                        postType={p.post_type}
                        mediaCount={p.media_count}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-ink">{p.title}</span>
                          <PostTypeBadge postType={p.post_type} videoFormat={p.video_format} mediaCount={p.media_count} />
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-mute">
                          <span>{hm(p.d)}</span>
                          <span className="text-subtle">·</span>
                          <Plats p={p.platforms} />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <Badge s={p.status} />

                      {p.status !== "posting" && (
                        <div className="flex items-center gap-1">
                          {p.status === "failed" && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm mr-1"
                              disabled={busyId === p.id}
                              onClick={() => handleRetry(p)}
                            >
                              {busyId === p.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCw size={12} />}
                              Retry
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-subtle transition-colors hover:bg-elev hover:text-ink"
                              disabled={busyId === p.id}
                              onClick={() => setEditing(p)}
                              aria-label={`Edit ${p.title}`}
                              title="Edit scheduled video"
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-subtle transition-colors hover:bg-elev hover:text-bad"
                            disabled={busyId === p.id}
                            onClick={() => handleDelete(p)}
                            aria-label={`Delete ${p.title}`}
                            title="Delete video"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    {entries.some(([, v]) => v.ok && v.link) && (
                      <div className="mt-2.5 flex flex-wrap gap-3">
                        {entries
                          .filter(([, v]) => v.ok && v.link)
                          .map(([k, v]) => {
                            const base = k.split(":")[0];
                            const label =
                              v.label ||
                              (base === "youtube"
                                ? "YouTube"
                                : base === "facebook"
                                ? "Facebook"
                                : base === "instagram"
                                ? "Instagram"
                                : base === "tiktok"
                                ? "TikTok"
                                : base);
                            return (
                              <a
                                key={k}
                                href={v.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:opacity-80"
                              >
                                {label} <ArrowUpRight size={11} />
                              </a>
                            );
                          })}
                      </div>
                    )}

                    {entries
                      .filter(([, v]) => !v.ok && v.error)
                      .map(([k, v]) => {
                        const base = k.split(":")[0];
                        const label =
                          v.label ||
                          (base === "youtube"
                            ? "YouTube"
                            : base === "facebook"
                            ? "Facebook"
                            : base === "instagram"
                            ? "Instagram"
                            : base === "tiktok"
                            ? "TikTok"
                            : base);
                        return (
                          <div key={k} className="mt-2 break-words text-xs text-bad">
                            <span className="font-medium">{label}:</span> {v.error}
                          </div>
                        );
                      })}
                  </div>
                );
              })
            ) : (
              <div className="px-5 py-10 text-center">
                <p className="text-sm text-mute">Nothing scheduled this day.</p>
                <Link
                  to={`/new?date=${isoDay(sel)}`}
                  className="mt-2 inline-block text-xs font-medium text-ink underline underline-offset-4"
                >
                  Schedule a video
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>

      {editing && (
        <EditVideoModal
          post={editing}
          onClose={() => setEditing(null)}
          onSaved={loadPosts}
        />
      )}
    </>
  );
}
