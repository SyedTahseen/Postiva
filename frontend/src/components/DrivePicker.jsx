import { useCallback, useEffect, useRef, useState } from "react";
import { Check, FileVideo, HardDrive, Link2, Loader2, RefreshCw, Search, X } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../ctx.js";
import { FormatBadge, detectVideoFormat } from "../ui.jsx";

function fmtBytes(bytes) {
  if (!bytes) return "";
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function fmtDur(sec) {
  if (!sec) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function DrivePicker({ selected, onSelect, disabled = false, light = false }) {
  const { user } = useApp();
  const [files, setFiles] = useState([]);
  const [nextToken, setNextToken] = useState(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState("");
  const [linkMode, setLinkMode] = useState(false);
  const [linkInput, setLinkInput] = useState("");

  const latest = useRef(0);

  const fetchFiles = useCallback(async (q = "", pageToken = "") => {
    if (!user.drive) return;
    const ticket = ++latest.current;
    if (pageToken) setLoadingMore(true);
    else setLoading(true);
    setErr("");
    try {
      const res = await api.driveFiles(q, pageToken);
      if (ticket !== latest.current) return;
      setFiles((prev) => (pageToken ? [...prev, ...(res.files || [])] : res.files || []));
      setNextToken(res.next_page_token || null);
    } catch (e) {
      if (ticket === latest.current) setErr(e.message);
    } finally {
      if (ticket === latest.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [user.drive]);

  useEffect(() => {
    if (!user.drive) return;
    const t = setTimeout(() => fetchFiles(query), query ? 300 : 0);
    return () => clearTimeout(t);
  }, [user.drive, query, fetchFiles]);

  const borderCls = light ? "border-[#d7dbe3]" : "border-line";
  const subtleBg = light ? "bg-[#f8f9fb]" : "bg-bg";
  const primaryText = light ? "text-[#0f1014]" : "text-ink";
  const mutedText = light ? "text-[#666c78]" : "text-mute";

  if (!user.drive) {
    return (
      <div className={`rounded-lg border ${borderCls} ${subtleBg} p-4 text-center`}>
        <HardDrive size={18} className={`mx-auto ${mutedText}`} />
        <p className={`mt-2 text-[13px] font-medium ${primaryText}`}>Connect Google Drive</p>
        <p className={`mt-1 text-xs ${mutedText}`}>
          Grant read-only Drive access to browse and schedule videos directly from your Drive.
        </p>
        <a href="/connect/drive" className="btn btn-sm mt-3.5">
          Connect Google Drive
        </a>
      </div>
    );
  }

  if (selected) {
    const selFmt =
      selected.width && selected.height
        ? detectVideoFormat(selected.width, selected.height, selected.format)
        : selected.format || null;
    return (
      <div className={`flex items-center gap-3 rounded-lg border ${borderCls} ${subtleBg} p-3`}>
        <FileVideo size={18} className={`shrink-0 ${primaryText}`} />
        <div className="min-w-0 flex-1">
          <div className={`truncate text-[13px] font-medium ${primaryText}`}>
            {selected.name || selected.id}
          </div>
          <div className={`mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] ${mutedText}`}>
            <span>Google Drive</span>
            {selected.size > 0 && <span>· {fmtBytes(selected.size)}</span>}
            {selected.duration_sec && <span>· {fmtDur(selected.duration_sec)}</span>}
            {selFmt && <FormatBadge format={selFmt} light={light} />}
          </div>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            aria-label="Clear Google Drive file"
            className={`rounded p-1.5 transition-colors ${mutedText} hover:text-red-500`}
          >
            <X size={15} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`rounded-lg border ${borderCls} ${subtleBg} p-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            size={13}
            className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 ${mutedText}`}
          />
          <input
            type="text"
            value={linkMode ? linkInput : query}
            onChange={(e) => (linkMode ? setLinkInput(e.target.value) : setQuery(e.target.value))}
            placeholder={linkMode ? "Paste Google Drive share link or file ID…" : "Search Drive videos…"}
            disabled={disabled}
            className="inp py-1.5 pl-8 pr-3 text-xs"
          />
        </div>

        {linkMode ? (
          <button
            type="button"
            disabled={disabled || !linkInput.trim()}
            onClick={() => {
              const raw = linkInput.trim();
              if (!raw) return;
              onSelect({ id: raw, name: "Google Drive video", isLink: true });
            }}
            className="btn btn-sm shrink-0"
          >
            Use link
          </button>
        ) : (
          <button
            type="button"
            onClick={() => fetchFiles(query)}
            disabled={loading || disabled}
            aria-label="Refresh Google Drive files"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${borderCls} ${mutedText} transition-colors ${
              light ? "hover:text-[#0f1014]" : "hover:text-ink"
            }`}
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        )}

        <button
          type="button"
          onClick={() => setLinkMode((v) => !v)}
          className={`inline-flex items-center gap-1 text-[11px] font-medium ${mutedText} underline-offset-2 hover:underline`}
        >
          <Link2 size={12} />
          {linkMode ? "Browse" : "Paste link"}
        </button>
      </div>

      {!linkMode && (
        <div className="mt-2.5">
          {err && <p className="py-2 text-xs text-red-500">{err}</p>}

          {loading ? (
            <div className={`flex items-center justify-center gap-2 py-6 text-xs ${mutedText}`}>
              <Loader2 size={14} className="animate-spin" />
              Loading videos from Google Drive…
            </div>
          ) : files.length === 0 ? (
            <p className={`py-6 text-center text-xs ${mutedText}`}>
              {query ? "No matching video files in your Drive." : "No video files found in your Google Drive."}
            </p>
          ) : (
            <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
              {files.map((item) => {
                const itemFmt =
                  item.width && item.height
                    ? detectVideoFormat(item.width, item.height, item.format)
                    : item.format || "video";
                const thumbDims =
                  itemFmt === "reel"
                    ? "h-12 w-7"
                    : itemFmt === "square"
                    ? "h-10 w-10"
                    : "h-9 w-14";
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelect(item)}
                    className={`flex w-full items-center gap-2.5 rounded-md border border-transparent px-2 py-2 text-left transition-colors ${
                      light ? "hover:border-[#d7dbe3] hover:bg-white" : "hover:border-line hover:bg-elev"
                    }`}
                  >
                    <div className="flex w-14 shrink-0 items-center justify-center">
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt=""
                          referrerPolicy="no-referrer"
                          className={`rounded bg-black/20 object-cover ${thumbDims}`}
                        />
                      ) : (
                        <div className={`grid place-items-center rounded border ${borderCls} ${thumbDims}`}>
                          <FileVideo size={14} className={mutedText} />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className={`truncate text-xs font-medium ${primaryText}`}>{item.name}</div>
                      <div className={`mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] ${mutedText}`}>
                        {(item.width && item.height) || item.format ? (
                          <FormatBadge format={itemFmt} light={light} />
                        ) : null}
                        {item.size > 0 && <span>{fmtBytes(item.size)}</span>}
                        {item.duration_sec && <span>· {fmtDur(item.duration_sec)}</span>}
                      </div>
                    </div>
                    <Check size={14} className={`shrink-0 opacity-0 ${primaryText}`} />
                  </button>
                );
              })}

              {nextToken && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchFiles(query, nextToken)}
                  className={`mt-1 w-full rounded-md py-1.5 text-center text-xs font-medium ${mutedText} hover:underline`}
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
