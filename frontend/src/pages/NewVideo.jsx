import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, Camera, Check, FileVideo, HardDrive, ImagePlus, Loader2, Trash2, Upload } from "lucide-react";
import { createPost } from "../api.js";
import { useApp } from "../ctx.js";
import { FB, FormatBadge, IG, PageHead, Play, TT, YT, detectVideoFormat, thumbBoxClass } from "../ui.jsx";
import DrivePicker from "../components/DrivePicker.jsx";

const p2 = (n) => String(n).padStart(2, "0");
const ALLOWED_EXT = [".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"];
const MAX_VIDEO_BYTES = 4 * 1024 ** 3;
const ALLOWED_THUMB_EXT = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_THUMB_BYTES = 2 * 1024 * 1024;

function formatBytes(b) {
  if (!Number.isFinite(b) || b <= 0) return "";
  if (b >= 1073741824) return `${(b / 1073741824).toFixed(2)} GB`;
  if (b >= 1048576) return `${(b / 1048576).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

function formatDateInput(d) {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
function formatTimeInput(d) {
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${p2(s)}`;
}

function PlatformToggle({ k, label, sub, icon, on, selected, onToggle, busy }) {
  return (
    <button
      type="button"
      disabled={!on || busy}
      onClick={() => onToggle(k)}
      aria-pressed={selected}
      className={`flex min-w-0 items-center gap-2.5 rounded-lg border p-3 text-left transition-colors duration-150 ${
        !on
          ? "cursor-not-allowed border-[#e5e7eb] bg-[#f9fafb] opacity-50"
          : selected
          ? "border-[#0f1014] bg-[#f8f9fb]"
          : "border-[#d7dbe3] bg-white hover:border-[#9aa1ae]"
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-[#0f1014]">{label}</span>
        <span className="block truncate text-[11px] text-[#666c78]">{sub}</span>
      </span>
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
          selected
            ? "border-[#0f1014] bg-[#0f1014] text-white"
            : "border-[#c4cad4] bg-white text-transparent"
        }`}
      >
        <Check size={11} strokeWidth={3} />
      </span>
    </button>
  );
}

export default function NewVideo() {
  const { user, loadPosts, toast } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();

  const initialDate = useMemo(() => {
    const qDate = params.get("date");
    const d0 = new Date(Date.now() + 15 * 6e4);
    if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate)) {
      return { date: qDate, time: "10:00" };
    }
    return { date: formatDateInput(d0), time: formatTimeInput(d0) };
  }, [params]);

  const [f, setF] = useState({
    title: "",
    description: "",
    date: initialDate.date,
    time: initialDate.time,
  });
  const [sourceMode, setSourceMode] = useState("upload");
  const [file, setFile] = useState(null);
  const [driveFile, setDriveFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [duration, setDuration] = useState(null);
  const [videoDims, setVideoDims] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [thumbFile, setThumbFile] = useState(null);
  const [thumbPreviewUrl, setThumbPreviewUrl] = useState(null);
  const [thumbDims, setThumbDims] = useState(null);
  const [thumbDragOver, setThumbDragOver] = useState(false);
  const videoRef = useRef(null);
  const ytChannels = useMemo(
    () => (user.yt_channels?.length ? user.yt_channels : user.yt_channel ? [user.yt_channel] : []),
    [user.yt_channels, user.yt_channel]
  );
  const fbPages = useMemo(
    () => (user.fb_pages?.length ? user.fb_pages : user.fb_page ? [user.fb_page] : []),
    [user.fb_pages, user.fb_page]
  );
  const igAccounts = useMemo(() => user.ig_accounts || [], [user.ig_accounts]);
  const totalDestinations = ytChannels.length + fbPages.length + igAccounts.length + (user.tiktok ? 1 : 0);

  const [selectedYtIds, setSelectedYtIds] = useState(() =>
    totalDestinations === 1 && ytChannels.length === 1 ? [ytChannels[0].id] : []
  );
  const [selectedFbIds, setSelectedFbIds] = useState(() =>
    totalDestinations === 1 && fbPages.length === 1 ? [fbPages[0].id] : []
  );
  const [selectedIgIds, setSelectedIgIds] = useState(() =>
    totalDestinations === 1 && igAccounts.length === 1 ? [igAccounts[0].id] : []
  );
  const [igShareToFeed, setIgShareToFeed] = useState(true);
  const [tiktokOn, setTiktokOn] = useState(() => totalDestinations === 1 && Boolean(user.tiktok));
  const [tiktokPrivacy, setTiktokPrivacy] = useState("PUBLIC_TO_EVERYONE");
  const [pct, setPct] = useState(null);
  const [importingDrive, setImportingDrive] = useState(false);
  const [err, setErr] = useState("");

  const selectedYts = useMemo(
    () => ytChannels.filter((c) => selectedYtIds.includes(c.id)),
    [ytChannels, selectedYtIds]
  );
  const selectedFbs = useMemo(
    () => fbPages.filter((p) => selectedFbIds.includes(p.id)),
    [fbPages, selectedFbIds]
  );
  const selectedIgs = useMemo(
    () => igAccounts.filter((a) => selectedIgIds.includes(a.id)),
    [igAccounts, selectedIgIds]
  );

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      setDuration(null);
      setVideoDims(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!thumbFile) {
      setThumbPreviewUrl(null);
      setThumbDims(null);
      return;
    }
    const url = URL.createObjectURL(thumbFile);
    setThumbPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [thumbFile]);

  const setField = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));
  const toggleYtId = (id) =>
    setSelectedYtIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleFbId = (id) =>
    setSelectedFbIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleIgId = (id) =>
    setSelectedIgIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const when = new Date(`${f.date}T${f.time}`);
  const valid = !Number.isNaN(when.getTime());
  const busy = pct !== null || importingDrive;

  useEffect(() => {
    if (!busy) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const acceptFile = (v) => {
    if (!v) return;
    const dot = v.name.lastIndexOf(".");
    const ext = dot >= 0 ? v.name.slice(dot).toLowerCase() : "";
    if (!ALLOWED_EXT.includes(ext)) {
      setErr("Unsupported video format. Choose MP4, MOV, AVI, MKV, WEBM, or M4V.");
      return;
    }
    if (v.size > MAX_VIDEO_BYTES) {
      setErr("That video is larger than the 4 GB limit.");
      return;
    }
    if (v.size === 0) {
      setErr("That file is empty.");
      return;
    }
    setErr("");
    setFile(v);
    if (!f.title.trim()) {
      setF((prev) => ({ ...prev, title: v.name.replace(/\.[^.]+$/, "").slice(0, 100) }));
    }
  };

  const acceptThumb = (img) => {
    if (!img) return;
    const dot = img.name.lastIndexOf(".");
    const ext = dot >= 0 ? img.name.slice(dot).toLowerCase() : "";
    if (!ALLOWED_THUMB_EXT.includes(ext)) {
      setErr("Unsupported thumbnail format. Choose JPG, PNG, or WEBP.");
      return;
    }
    if (img.size > MAX_THUMB_BYTES) {
      setErr("Thumbnail must be 2 MB or smaller.");
      return;
    }
    setErr("");
    setThumbFile(img);
  };

  const captureVideoFrame = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) {
      setErr("Play or load the video first to capture a frame.");
      return;
    }
    const maxDim = 1280;
    const longest = Math.max(v.videoWidth, v.videoHeight);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErr("Could not capture a frame from this video.");
          return;
        }
        if (blob.size > MAX_THUMB_BYTES) {
          setErr("Captured frame exceeded 2 MB. Try uploading a compressed thumbnail image.");
          return;
        }
        setErr("");
        setThumbFile(new File([blob], "frame-thumbnail.jpg", { type: "image/jpeg" }));
        toast("Captured current frame as thumbnail.");
      },
      "image/jpeg",
      0.9
    );
  };

  const handleDriveSelect = (item) => {
    setDriveFile(item);
    setErr("");
    if (item && !item.isLink && !f.title.trim()) {
      setF((prev) => ({ ...prev, title: item.name.replace(/\.[^.]+$/, "").slice(0, 100) }));
    }
  };

  const applyPreset = (type) => {
    const d = new Date();
    if (type === "15m") d.setMinutes(d.getMinutes() + 15);
    else if (type === "1h") d.setHours(d.getHours() + 1);
    else if (type === "tmrw9") {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    } else if (type === "tmrw18") {
      d.setDate(d.getDate() + 1);
      d.setHours(18, 0, 0, 0);
    }
    setF((prev) => ({ ...prev, date: formatDateInput(d), time: formatTimeInput(d) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    const platforms = [];
    if (selectedYts.length > 0) platforms.push("youtube");
    if (selectedFbs.length > 0) platforms.push("facebook");
    if (selectedIgs.length > 0) platforms.push("instagram");
    if (tiktokOn) platforms.push("tiktok");

    if (sourceMode === "upload" && !file) return setErr("Choose a video file to upload.");
    if (sourceMode === "drive" && !driveFile) return setErr("Select a video from Google Drive.");
    if (!f.title.trim()) return setErr("Add a title for your video.");
    if (!platforms.length) return setErr("Pick at least one destination channel, Page, or account.");
    if (!valid) return setErr("Pick a valid publish date and time.");

    const fd = new FormData();
    if (sourceMode === "upload") {
      fd.append("video", file);
    } else {
      fd.append("drive_file_id", driveFile.id);
    }
    if (thumbFile) {
      fd.append("thumbnail", thumbFile);
    }
    if (activeWidth && activeHeight) {
      fd.append("video_width", String(activeWidth));
      fd.append("video_height", String(activeHeight));
    }
    if (activeDuration) {
      fd.append("duration_sec", String(Math.round(activeDuration)));
    }
    fd.append("video_format", activeFormat);
    fd.append("title", f.title.trim());
    fd.append("description", f.description);
    platforms.forEach((p) => fd.append("platforms", p));
    selectedYts.forEach((c) => fd.append("yt_channel_ids", c.id));
    selectedFbs.forEach((p) => fd.append("fb_page_ids", p.id));
    selectedIgs.forEach((a) => fd.append("ig_account_ids", a.id));
    if (selectedIgs.length > 0) {
      fd.append("ig_share_to_feed", igShareToFeed ? "true" : "false");
    }
    if (tiktokOn) {
      fd.append("tiktok_privacy", tiktokPrivacy);
    }
    fd.append("publish_at_utc", when.toISOString());

    if (sourceMode === "upload") setPct(0);
    else setImportingDrive(true);

    try {
      await createPost(fd, sourceMode === "upload" ? setPct : null);
      await loadPosts();
      toast(`Scheduled "${f.title.trim()}".`);
      nav("/");
    } catch (x) {
      setErr(x.message);
      setPct(null);
      setImportingDrive(false);
    }
  };

  const fileExt = file ? file.name.split(".").pop()?.toUpperCase() : "";
  const selectedTotal = selectedYts.length + selectedFbs.length + selectedIgs.length + (tiktokOn ? 1 : 0);
  const selectedPlatforms = useMemo(() => {
    const out = [];
    if (selectedYts.length > 0) out.push("youtube");
    if (selectedFbs.length > 0) out.push("facebook");
    if (selectedIgs.length > 0) out.push("instagram");
    if (tiktokOn) out.push("tiktok");
    return out;
  }, [selectedYts.length, selectedFbs.length, selectedIgs.length, tiktokOn]);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const inPast = valid && when.getTime() < Date.now() - 60000;
  const activeDuration = sourceMode === "upload" ? duration : driveFile?.duration_sec || null;
  const activeWidth = sourceMode === "upload" ? videoDims?.width || null : driveFile?.width || null;
  const activeHeight = sourceMode === "upload" ? videoDims?.height || null : driveFile?.height || null;
  const activeFormat = detectVideoFormat(
    activeWidth || thumbDims?.width,
    activeHeight || thumbDims?.height,
    sourceMode === "drive" ? driveFile?.format : null,
    selectedPlatforms
  );
  const thumbFormat = detectVideoFormat(thumbDims?.width, thumbDims?.height, activeFormat);
  const previewFrameCls =
    activeFormat === "reel"
      ? "mx-auto aspect-[9/16] w-full max-w-[236px]"
      : activeFormat === "square"
      ? "mx-auto aspect-square w-full max-w-[320px]"
      : "aspect-video w-full";

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">

      <div className="order-1 min-w-0 lg:col-span-5 lg:col-start-1 lg:row-start-1">
        <PageHead
          eyebrow="New video"
          title="Schedule a video"
          sub="Upload a local file or import directly from Google Drive, then choose when it goes live."
        />
      </div>

      <div className="order-3 min-w-0 space-y-4 lg:col-span-5 lg:col-start-1 lg:row-start-2">
        <section className="panel p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="eyebrow">Preview</span>
              <FormatBadge format={activeFormat} showRatio />
            </div>
            <div className="flex items-center gap-2">
              {sourceMode === "upload" && previewUrl && duration && !busy && (
                <button
                  type="button"
                  onClick={captureVideoFrame}
                  className="inline-flex items-center gap-1 rounded border border-line bg-bg px-2 py-0.5 text-[11px] font-medium text-mute transition-colors hover:border-subtle hover:text-ink"
                >
                  <Camera size={11} />
                  Capture frame
                </button>
              )}
              {activeDuration && (
                <span className="font-mono text-[11px] text-mute">{formatDuration(activeDuration)}</span>
              )}
            </div>
          </div>

          <div
            className={
              activeFormat === "video"
                ? ""
                : "rounded-lg border border-line bg-[#0a0b0e] px-3 py-3"
            }
          >
            {sourceMode === "upload" && previewUrl ? (
              <div className={`overflow-hidden rounded-lg border border-line bg-black ${previewFrameCls}`}>
                <video
                  ref={videoRef}
                  src={previewUrl}
                  poster={thumbPreviewUrl || undefined}
                  controls
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget;
                    setDuration(el.duration);
                    if (el.videoWidth && el.videoHeight) {
                      setVideoDims({ width: el.videoWidth, height: el.videoHeight });
                    }
                  }}
                  className="h-full w-full object-contain"
                />
              </div>
            ) : thumbPreviewUrl ? (
              <div className={`relative overflow-hidden rounded-lg border border-line bg-black ${previewFrameCls}`}>
                <img
                  src={thumbPreviewUrl}
                  alt="Custom thumbnail preview"
                  onLoad={(e) =>
                    setThumbDims({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
                  }
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] text-white">
                  <ImagePlus size={11} /> Custom thumbnail
                </span>
              </div>
            ) : sourceMode === "drive" && driveFile?.thumbnail ? (
              <div className={`relative overflow-hidden rounded-lg border border-line bg-black ${previewFrameCls}`}>
                <img
                  src={driveFile.thumbnail}
                  alt={driveFile.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] text-white">
                  <HardDrive size={11} /> Google Drive
                </span>
              </div>
            ) : (
              <div
                className={`grid place-items-center rounded-lg border border-line bg-[#16181e] text-subtle ${previewFrameCls}`}
              >
                <div className="flex flex-col items-center gap-2 px-4 text-center">
                  {sourceMode === "drive" && driveFile ? (
                    <>
                      <HardDrive size={18} className="text-ink" />
                      <span className="max-w-[200px] truncate text-xs text-mute">{driveFile.name}</span>
                    </>
                  ) : (
                    <>
                      <Play size={18} />
                      <span className="text-xs">No video selected</span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {sourceMode === "upload" && previewUrl && thumbPreviewUrl && (
            <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-line bg-bg px-2.5 py-2">
              <img
                src={thumbPreviewUrl}
                alt="Custom thumbnail"
                onLoad={(e) =>
                  setThumbDims({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
                }
                className={`shrink-0 rounded border border-line bg-black object-cover ${thumbBoxClass(thumbFormat, "sm")}`}
              />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-ink">Custom thumbnail attached</div>
                <div className="truncate font-mono text-[10px] text-mute">{thumbFile?.name}</div>
              </div>
            </div>
          )}

          <div className="mt-4">
            <div className="break-words text-sm font-medium text-ink">
              {f.title.trim() || "Untitled video"}
            </div>
            {f.description.trim() && (
              <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-mute">
                {f.description}
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-start justify-between gap-2 border-t border-line pt-3.5 text-xs">
            <span className="text-mute">Destinations</span>
            {selectedTotal > 0 ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {selectedYts.map((c) => (
                  <span key={`yt:${c.id}`} className="inline-flex max-w-[160px] items-center gap-1.5 text-ink">
                    <YT s={12} />
                    <span className="truncate">{ytChannels.length > 1 ? c.title : "YouTube"}</span>
                  </span>
                ))}
                {selectedFbs.map((p) => (
                  <span key={`fb:${p.id}`} className="inline-flex max-w-[160px] items-center gap-1.5 text-ink">
                    <FB s={13} />
                    <span className="truncate">{fbPages.length > 1 ? p.name : "Facebook"}</span>
                  </span>
                ))}
                {selectedIgs.map((a) => (
                  <span key={`ig:${a.id}`} className="inline-flex max-w-[160px] items-center gap-1.5 text-ink">
                    <IG s={13} />
                    <span className="truncate">
                      {igAccounts.length > 1 ? (a.username ? `@${a.username}` : a.name) : "Instagram"}
                    </span>
                  </span>
                ))}
                {tiktokOn && (
                  <span className="inline-flex items-center gap-1.5 text-ink">
                    <TT s={13} /> TikTok
                  </span>
                )}
              </div>
            ) : (
              <span className="text-subtle">None selected</span>
            )}
          </div>
        </section>

        <section className="panel p-5">
          <div className="eyebrow">Publish time</div>
          <div className="mt-2 text-lg font-medium tracking-[-0.015em] text-ink">
            {valid
              ? when.toLocaleString([], {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })
              : "Select date & time"}
          </div>
          <div className="mt-1 text-xs text-mute">{timezone}</div>
        </section>
      </div>

      <div className="order-2 min-w-0 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1">
        <div className="blue-stage">
          <form
            onSubmit={submit}
            className="light-card relative z-10 mx-auto w-full rounded-2xl bg-white p-5 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45)] sm:p-7 md:p-8"
          >

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="lbl mb-0">Video source*</span>
                <div className="inline-flex rounded-lg border border-[#d7dbe3] bg-[#f4f5f8] p-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSourceMode("upload");
                      setErr("");
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      sourceMode === "upload"
                        ? "bg-white text-[#0f1014] shadow-sm"
                        : "text-[#666c78] hover:text-[#0f1014]"
                    }`}
                  >
                    <Upload size={12} />
                    Upload file
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSourceMode("drive");
                      setErr("");
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      sourceMode === "drive"
                        ? "bg-white text-[#0f1014] shadow-sm"
                        : "text-[#666c78] hover:text-[#0f1014]"
                    }`}
                  >
                    <HardDrive size={12} />
                    Google Drive
                  </button>
                </div>
              </div>

              {sourceMode === "upload" ? (
                !file ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (!busy) setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      if (!busy && e.dataTransfer.files?.[0]) acceptFile(e.dataTransfer.files[0]);
                    }}
                    className={`relative flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-7 text-center transition-colors duration-150 ${
                      dragOver
                        ? "border-[#0f1014] bg-[#f3f5f8]"
                        : "border-[#cbd2dd] bg-[#f9fafb] hover:border-[#666c78]"
                    }`}
                  >
                    <input
                      type="file"
                      accept="video/*"
                      aria-label="Video file"
                      disabled={busy}
                      onChange={(e) => acceptFile(e.target.files?.[0])}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                    <Upload size={18} className="text-[#4b5563]" />
                    <p className="mt-2.5 text-[13px] font-medium text-[#0f1014]">
                      {dragOver ? "Release to attach file" : "Drop your video here, or browse"}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#666c78]">
                      MP4, MOV, AVI, MKV, WEBM, M4V · 4 GB max
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] p-3">
                    <FileVideo size={18} className="shrink-0 text-[#0f1014]" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-[#0f1014]">{file.name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#666c78]">
                        <span>{fileExt}</span>
                        <span>·</span>
                        <span>{formatBytes(file.size)}</span>
                        {duration && <span>· {formatDuration(duration)}</span>}
                        {videoDims && (
                          <>
                            <span>·</span>
                            <span>{videoDims.width}×{videoDims.height}</span>
                          </>
                        )}
                        <FormatBadge format={activeFormat} light />
                      </div>
                    </div>
                    {!busy && (
                      <button
                        type="button"
                        onClick={() => setFile(null)}
                        aria-label="Remove video"
                        className="rounded p-1.5 text-[#666c78] transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                )
              ) : (
                <DrivePicker
                  selected={driveFile}
                  onSelect={handleDriveSelect}
                  disabled={busy}
                  light
                />
              )}
            </div>

            <div className="mt-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="lbl mb-0">Custom thumbnail (optional)</span>
                {sourceMode === "upload" && previewUrl && duration && !busy && (
                  <button
                    type="button"
                    onClick={captureVideoFrame}
                    className="inline-flex items-center gap-1 rounded-md border border-[#d7dbe3] bg-[#f9fafb] px-2 py-0.5 text-[11px] font-medium text-[#4b5563] transition-colors hover:border-[#0f1014] hover:text-[#0f1014]"
                  >
                    <Camera size={11} />
                    Use current frame
                  </button>
                )}
              </div>

              {!thumbFile ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!busy) setThumbDragOver(true);
                  }}
                  onDragLeave={() => setThumbDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setThumbDragOver(false);
                    if (!busy && e.dataTransfer.files?.[0]) acceptThumb(e.dataTransfer.files[0]);
                  }}
                  className={`relative flex items-center gap-3 rounded-lg border border-dashed px-3.5 py-3 transition-colors duration-150 ${
                    thumbDragOver
                      ? "border-[#0f1014] bg-[#f3f5f8]"
                      : "border-[#cbd2dd] bg-[#f9fafb] hover:border-[#666c78]"
                  }`}
                >
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Custom thumbnail"
                    disabled={busy}
                    onChange={(e) => {
                      acceptThumb(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <div className={`grid shrink-0 place-items-center rounded border border-[#d7dbe3] bg-white text-[#4b5563] ${thumbBoxClass(activeFormat, "sm")}`}>
                    <ImagePlus size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-[#0f1014]">
                      {thumbDragOver ? "Release to attach thumbnail" : "Upload cover image"}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#666c78]">
                      JPG, PNG, WEBP · 2 MB max · YouTube, Facebook &amp; Instagram
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] p-2.5">
                  <img
                    src={thumbPreviewUrl}
                    alt="Selected thumbnail"
                    onLoad={(e) =>
                      setThumbDims({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
                    }
                    className={`shrink-0 rounded border border-[#d7dbe3] bg-black object-cover ${thumbBoxClass(thumbFormat, "md")}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-[#0f1014]">{thumbFile.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#666c78]">
                      {formatBytes(thumbFile.size)} · YouTube, Facebook &amp; Instagram
                    </div>
                  </div>
                  {!busy && (
                    <div className="flex shrink-0 items-center gap-1">
                      <label className="cursor-pointer rounded border border-[#d7dbe3] bg-white px-2 py-1 text-[11px] font-medium text-[#0f1014] transition-colors hover:border-[#0f1014]">
                        Replace
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            acceptThumb(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setThumbFile(null)}
                        aria-label="Remove thumbnail"
                        className="rounded p-1.5 text-[#666c78] transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="lbl mb-0" htmlFor="t">
                    Title*
                  </label>
                  <span className="font-mono text-[11px] text-[#666c78]">{f.title.length}/100</span>
                </div>
                <input
                  id="t"
                  className="inp"
                  value={f.title}
                  onChange={setField("title")}
                  maxLength={100}
                  required
                  disabled={busy}
                  placeholder="Episode 4 — Behind the scenes"
                />
              </div>

              <div>
                <label className="lbl" htmlFor="d">
                  Description
                </label>
                <textarea
                  id="d"
                  className="inp min-h-[84px] resize-y"
                  rows={3}
                  value={f.description}
                  onChange={setField("description")}
                  disabled={busy}
                  maxLength={5000}
                  placeholder="Optional video description…"
                />
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="lbl mb-0">
                  Post to*{selectedTotal > 0 ? ` (${selectedTotal} selected)` : ""}
                </span>
                {!(user.youtube && user.facebook && user.instagram && user.tiktok) && (
                  <Link to="/accounts" className="text-xs font-medium text-[#0f1014] underline underline-offset-2">
                    Connect accounts
                  </Link>
                )}
              </div>

              <div className="space-y-3">

                {ytChannels.length > 1 && (
                  <div className="rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f1014]">
                        <YT s={13} />
                        YouTube channels
                        {selectedYts.length > 0 && (
                          <span className="font-mono text-[11px] text-[#666c78]">
                            ({selectedYts.length}/{ytChannels.length})
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setSelectedYtIds(
                            selectedYts.length === ytChannels.length ? [] : ytChannels.map((c) => c.id)
                          )
                        }
                        className="text-[11px] font-medium text-[#4b5563] underline underline-offset-2 hover:text-[#0f1014]"
                      >
                        {selectedYts.length === ytChannels.length ? "Clear" : "Select all"}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ytChannels.map((ch) => {
                        const checked = selectedYtIds.includes(ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            disabled={busy}
                            onClick={() => toggleYtId(ch.id)}
                            aria-pressed={checked}
                            className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors duration-150 ${
                              checked
                                ? "border-[#0f1014] bg-white"
                                : "border-[#d7dbe3] bg-white/70 hover:border-[#9aa1ae]"
                            }`}
                          >
                            {ch.avatar ? (
                              <img
                                src={ch.avatar}
                                alt={ch.title}
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 shrink-0 rounded-full border border-[#e5e7eb] object-cover"
                              />
                            ) : (
                              <span className="shrink-0">
                                <YT s={14} />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium text-[#0f1014]">{ch.title}</span>
                              {ch.handle && (
                                <span className="block truncate font-mono text-[10px] text-[#666c78]">{ch.handle}</span>
                              )}
                            </span>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                checked
                                  ? "border-[#0f1014] bg-[#0f1014] text-white"
                                  : "border-[#c4cad4] bg-white text-transparent"
                              }`}
                            >
                              <Check size={11} strokeWidth={3} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {fbPages.length > 1 && (
                  <div className="rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f1014]">
                        <FB s={14} />
                        Facebook Pages
                        {selectedFbs.length > 0 && (
                          <span className="font-mono text-[11px] text-[#666c78]">
                            ({selectedFbs.length}/{fbPages.length})
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setSelectedFbIds(
                            selectedFbs.length === fbPages.length ? [] : fbPages.map((p) => p.id)
                          )
                        }
                        className="text-[11px] font-medium text-[#4b5563] underline underline-offset-2 hover:text-[#0f1014]"
                      >
                        {selectedFbs.length === fbPages.length ? "Clear" : "Select all"}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {fbPages.map((pg) => {
                        const checked = selectedFbIds.includes(pg.id);
                        return (
                          <button
                            key={pg.id}
                            type="button"
                            disabled={busy}
                            onClick={() => toggleFbId(pg.id)}
                            aria-pressed={checked}
                            className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors duration-150 ${
                              checked
                                ? "border-[#0f1014] bg-white"
                                : "border-[#d7dbe3] bg-white/70 hover:border-[#9aa1ae]"
                            }`}
                          >
                            {pg.avatar ? (
                              <img
                                src={pg.avatar}
                                alt={pg.name}
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 shrink-0 rounded-full border border-[#e5e7eb] object-cover"
                              />
                            ) : (
                              <span className="shrink-0">
                                <FB s={15} />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium text-[#0f1014]">{pg.name}</span>
                              {pg.category && (
                                <span className="block truncate text-[10px] text-[#666c78]">{pg.category}</span>
                              )}
                            </span>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                checked
                                  ? "border-[#0f1014] bg-[#0f1014] text-white"
                                  : "border-[#c4cad4] bg-white text-transparent"
                              }`}
                            >
                              <Check size={11} strokeWidth={3} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {igAccounts.length > 1 && (
                  <div className="rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f1014]">
                        <IG s={14} />
                        Instagram accounts
                        {selectedIgs.length > 0 && (
                          <span className="font-mono text-[11px] text-[#666c78]">
                            ({selectedIgs.length}/{igAccounts.length})
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setSelectedIgIds(
                            selectedIgs.length === igAccounts.length ? [] : igAccounts.map((a) => a.id)
                          )
                        }
                        className="text-[11px] font-medium text-[#4b5563] underline underline-offset-2 hover:text-[#0f1014]"
                      >
                        {selectedIgs.length === igAccounts.length ? "Clear" : "Select all"}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {igAccounts.map((acct) => {
                        const checked = selectedIgIds.includes(acct.id);
                        return (
                          <button
                            key={acct.id}
                            type="button"
                            disabled={busy}
                            onClick={() => toggleIgId(acct.id)}
                            aria-pressed={checked}
                            className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors duration-150 ${
                              checked
                                ? "border-[#0f1014] bg-white"
                                : "border-[#d7dbe3] bg-white/70 hover:border-[#9aa1ae]"
                            }`}
                          >
                            {acct.avatar ? (
                              <img
                                src={acct.avatar}
                                alt={acct.username || acct.name}
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 shrink-0 rounded-full border border-[#e5e7eb] object-cover"
                              />
                            ) : (
                              <span className="shrink-0">
                                <IG s={15} />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium text-[#0f1014]">
                                {acct.username ? `@${acct.username}` : acct.name}
                              </span>
                              {acct.page_name && (
                                <span className="block truncate text-[10px] text-[#666c78]">
                                  via {acct.page_name}
                                </span>
                              )}
                            </span>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                checked
                                  ? "border-[#0f1014] bg-[#0f1014] text-white"
                                  : "border-[#c4cad4] bg-white text-transparent"
                              }`}
                            >
                              <Check size={11} strokeWidth={3} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {ytChannels.length <= 1 && (
                    <PlatformToggle
                      k="youtube"
                      label="YouTube"
                      sub={user.youtube ? ytChannels[0]?.title || "Connected" : "Not connected"}
                      icon={<YT s={15} />}
                      on={user.youtube}
                      selected={ytChannels.length === 1 && selectedYtIds.includes(ytChannels[0].id)}
                      onToggle={() => ytChannels[0] && toggleYtId(ytChannels[0].id)}
                      busy={busy}
                    />
                  )}
                  {fbPages.length <= 1 && (
                    <PlatformToggle
                      k="facebook"
                      label="Facebook Page"
                      sub={user.facebook ? fbPages[0]?.name || user.fb_page_name || "Connected" : "Not connected"}
                      icon={<FB s={16} />}
                      on={user.facebook}
                      selected={fbPages.length === 1 && selectedFbIds.includes(fbPages[0].id)}
                      onToggle={() => fbPages[0] && toggleFbId(fbPages[0].id)}
                      busy={busy}
                    />
                  )}
                  {igAccounts.length <= 1 && (
                    <PlatformToggle
                      k="instagram"
                      label="Instagram Reels"
                      sub={
                        user.instagram
                          ? igAccounts[0]?.username
                            ? `@${igAccounts[0].username}`
                            : igAccounts[0]?.name || "Connected"
                          : "Not connected"
                      }
                      icon={<IG s={16} />}
                      on={user.instagram}
                      selected={igAccounts.length === 1 && selectedIgIds.includes(igAccounts[0].id)}
                      onToggle={() => igAccounts[0] && toggleIgId(igAccounts[0].id)}
                      busy={busy}
                    />
                  )}
                  <PlatformToggle
                    k="tiktok"
                    label="TikTok"
                    sub={
                      user.tiktok
                        ? user.tiktok_profile?.username || user.tiktok_profile?.display_name || "Connected"
                        : "Not connected"
                    }
                    icon={<TT s={16} />}
                    on={user.tiktok}
                    selected={tiktokOn}
                    onToggle={() => setTiktokOn((v) => !v)}
                    busy={busy}
                  />
                </div>
              </div>

              {selectedIgs.length > 0 && (
                <div className="mt-3 rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] px-3 py-2.5">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-[#0f1014]">
                        Share Reel to main Instagram grid
                      </span>
                      <span className="block text-[11px] text-[#666c78]">
                        Uncheck to publish to the Reels tab only.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={igShareToFeed}
                      disabled={busy}
                      onChange={(e) => setIgShareToFeed(e.target.checked)}
                      className="h-4 w-4 rounded border-[#c4cad4] accent-[#0f1014]"
                    />
                  </label>
                </div>
              )}

              {tiktokOn && (
                <div className="mt-3 rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] p-3">
                  <label className="lbl mb-1" htmlFor="tt-priv">
                    TikTok delivery &amp; privacy
                  </label>
                  <select
                    id="tt-priv"
                    className="inp py-1.5 text-xs"
                    value={tiktokPrivacy}
                    disabled={busy}
                    onChange={(e) => setTiktokPrivacy(e.target.value)}
                  >
                    <option value="PUBLIC_TO_EVERYONE">Direct post — Public</option>
                    <option value="MUTUAL_FOLLOW_FRIENDS">Direct post — Friends</option>
                    <option value="SELF_ONLY">Direct post — Only me (Private)</option>
                    <option value="INBOX">Send to TikTok Drafts (Inbox)</option>
                  </select>
                </div>
              )}
            </div>

            <div className="mt-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="lbl mb-0">Schedule*</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ["15m", "+15m"],
                    ["1h", "+1h"],
                    ["tmrw9", "Tmrw 9 AM"],
                    ["tmrw18", "Tmrw 6 PM"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      disabled={busy}
                      onClick={() => applyPreset(id)}
                      className="rounded-md border border-[#d7dbe3] bg-[#f9fafb] px-2 py-0.5 text-[11px] font-medium text-[#4b5563] transition-colors hover:border-[#0f1014] hover:text-[#0f1014] disabled:opacity-50"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="lbl" htmlFor="dt">
                    Date*
                  </label>
                  <input
                    id="dt"
                    type="date"
                    className="inp"
                    value={f.date}
                    onChange={setField("date")}
                    min={formatDateInput(new Date())}
                    required
                    disabled={busy}
                  />
                </div>
                <div className="min-w-0">
                  <label className="lbl" htmlFor="tm">
                    Time*
                  </label>
                  <input
                    id="tm"
                    type="time"
                    className="inp"
                    value={f.time}
                    onChange={setField("time")}
                    required
                    disabled={busy}
                  />
                </div>
              </div>
            </div>

            {inPast && (
              <p role="status" className="mt-3 text-xs text-amber-700">
                That time has already passed, so the video will publish right away.
              </p>
            )}

            {err && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] font-medium text-red-700"
              >
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span className="min-w-0 break-words">{err}</span>
              </div>
            )}

            {pct !== null && (
              <div className="mt-5 rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] p-3.5">
                <div className="flex items-center justify-between text-xs font-medium text-[#0f1014]">
                  <span className="flex items-center gap-2">
                    <Loader2 size={13} className="animate-spin" />
                    {pct < 1 ? "Uploading…" : "Saving…"}
                  </span>
                  <span className="font-mono">{Math.round(pct * 100)}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e2e5ec]">
                  <div
                    className="h-full rounded-full bg-[#0f1014] transition-all duration-150"
                    style={{ width: `${Math.round(pct * 100)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#666c78]">
                  <span>Keep this page open</span>
                  {file && (
                    <span className="font-mono">
                      {formatBytes(file.size * pct) || "0 KB"} / {formatBytes(file.size)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {importingDrive && (
              <div className="mt-5 flex items-center gap-2.5 rounded-lg border border-[#d7dbe3] bg-[#f8f9fb] px-3.5 py-3 text-xs font-medium text-[#0f1014]">
                <Loader2 size={14} className="animate-spin" />
                <span>Verifying Google Drive file and scheduling…</span>
              </div>
            )}

            <button className="btn mt-6 w-full py-2.5" disabled={busy}>
              {importingDrive ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Scheduling…
                </>
              ) : pct !== null ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Uploading {Math.round(pct * 100)}%…
                </>
              ) : (
                "Schedule video"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
