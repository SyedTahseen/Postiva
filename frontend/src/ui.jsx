import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FileText, Film, Image as ImageIcon, Info, Layers, Play as PlayIcon, Smartphone, Square, X } from "lucide-react";

export const fmt = (
  u,
  o = { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }
) => new Date(u + "Z").toLocaleString([], o);

export function relTime(utcStr) {
  const diff = new Date(utcStr + "Z").getTime() - Date.now();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  if (mins < 1) return diff >= 0 ? "in <1m" : "just now";
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  let txt;
  if (days >= 1) txt = remH ? `${days}d ${remH}h` : `${days}d`;
  else if (hrs >= 1) txt = remM ? `${hrs}h ${remM}m` : `${hrs}h`;
  else txt = `${mins}m`;
  return diff >= 0 ? `in ${txt}` : `${txt} ago`;
}

export const Logo = ({ s = 22 }) => (
  <svg width={s} height={s} viewBox="190 120 880 895" role="img" aria-label="Postiva" className="shrink-0">
    <path
      fill="#ffffff"
      d="M221.0 555.0L447.0 555.0C448.4 548.4 451.5 528.6 455.5 515.6C459.5 502.6 464.6 489.5 471.0 477.3C477.5 465.1 485.3 453.2 494.1 442.3C502.8 431.5 512.8 421.2 523.4 412.3C534.1 403.4 545.8 395.3 557.9 388.8C570.0 382.3 583.0 376.9 596.2 373.2C609.4 369.5 623.3 367.3 637.0 366.5C650.7 365.7 664.8 366.5 678.3 368.5C691.9 370.5 705.6 373.9 718.4 378.6C731.2 383.2 743.8 389.3 755.2 396.5C766.7 403.7 777.5 412.2 787.0 421.7C796.4 431.3 804.9 442.2 812.0 453.8C819.1 465.3 825.0 478.0 829.6 490.9C834.2 503.8 837.5 517.6 839.4 531.2C841.3 544.9 841.9 559.0 841.1 572.7C840.2 586.5 838.0 600.4 834.3 613.5C830.5 626.7 825.2 639.7 818.6 651.7C812.1 663.7 803.9 675.3 794.9 685.7C785.9 696.1 775.5 705.8 764.6 714.2C753.6 722.6 741.5 730.0 729.0 736.0C716.6 741.9 703.1 746.5 689.8 749.7C676.4 752.8 655.8 754.1 649.0 755.0L648.0 512.0C641.1 512.6 620.0 514.0 606.4 515.7C592.9 517.4 579.8 519.4 566.6 522.2C553.5 525.0 540.3 528.4 527.4 532.4C514.5 536.5 501.7 541.1 489.2 546.3C476.6 551.5 464.2 557.3 452.1 563.6C439.9 569.9 428.0 576.7 416.4 584.1C404.8 591.4 393.5 599.2 382.5 607.5C371.6 615.8 360.9 624.5 350.7 633.7C340.5 642.9 330.6 652.5 321.2 662.5C311.8 672.5 302.8 682.9 294.3 693.6C285.8 704.3 277.8 715.5 270.3 726.9C262.8 738.3 255.8 750.1 249.5 762.1C243.1 774.1 237.3 786.5 232.1 799.1C227.0 811.7 222.4 824.5 218.5 837.6C214.7 850.6 211.4 863.9 209.0 877.4C206.5 890.8 204.7 904.5 203.7 918.3C202.7 932.1 202.9 946.0 203.1 960.2C203.3 974.3 204.7 995.9 205.0 1003.0L450.0 1003.0C449.5 996.2 446.8 975.5 446.9 961.9C447.1 948.4 448.2 934.8 450.8 921.8C453.4 908.7 457.5 895.8 462.6 883.6C467.8 871.3 474.2 859.4 481.5 848.4C488.8 837.3 497.3 826.8 506.5 817.3C515.7 807.8 525.9 799.0 536.7 791.4C547.5 783.8 559.2 777.1 571.3 771.7C583.4 766.4 596.3 762.1 609.2 759.5C622.2 756.9 642.4 756.6 649.0 756.0L650.0 998.0C657.1 997.3 678.4 995.5 692.3 993.6C706.3 991.7 720.0 989.6 733.6 986.6C747.2 983.5 760.7 979.7 773.9 975.2C787.1 970.7 800.2 965.5 812.9 959.6C825.6 953.8 838.1 947.2 850.1 940.1C862.2 932.9 873.9 925.1 885.2 916.7C896.4 908.4 907.3 899.4 917.7 889.9C928.0 880.4 937.9 870.4 947.3 859.9C956.6 849.5 965.5 838.5 973.7 827.2C982.0 815.8 989.6 804.1 996.7 792.0C1003.8 779.9 1010.3 767.5 1016.2 754.8C1022.1 742.0 1027.4 729.0 1032.1 715.7C1036.8 702.4 1041.0 688.9 1044.5 675.2C1048.1 661.5 1051.0 647.5 1053.3 633.6C1055.6 619.6 1057.4 605.4 1058.4 591.2C1059.5 577.1 1059.9 562.8 1059.7 548.6C1059.5 534.5 1058.7 520.3 1057.2 506.2C1055.6 492.1 1053.4 478.1 1050.6 464.3C1047.8 450.5 1044.2 436.8 1040.1 423.3C1035.9 409.9 1031.1 396.6 1025.7 383.7C1020.3 370.8 1014.2 358.1 1007.5 345.8C1000.8 333.4 993.5 321.4 985.6 309.9C977.7 298.3 969.2 287.1 960.1 276.5C951.1 265.8 941.4 255.5 931.2 245.9C921.0 236.2 910.1 227.0 899.0 218.4C887.8 209.9 876.0 201.9 864.0 194.5C852.0 187.2 839.5 180.5 826.7 174.4C814.0 168.4 800.8 163.1 787.6 158.4C774.3 153.8 760.7 149.9 747.0 146.6C733.2 143.4 719.3 140.9 705.3 139.1C691.4 137.3 677.2 136.2 663.2 135.9C649.1 135.5 634.9 135.9 620.9 136.9C606.8 137.9 592.7 139.7 578.9 142.1C565.0 144.6 551.2 147.7 537.6 151.5C524.1 155.4 510.7 159.9 497.6 165.1C484.5 170.2 471.6 176.1 459.1 182.6C446.6 189.0 434.4 196.2 422.6 203.8C410.8 211.5 399.2 219.7 388.2 228.5C377.1 237.2 366.4 246.5 356.2 256.3C346.0 266.0 336.2 276.3 327.0 286.9C317.7 297.5 308.9 308.6 300.7 320.0C292.5 331.4 284.8 343.2 277.7 355.3C270.6 367.4 264.1 379.9 258.2 392.6C252.4 405.3 247.1 418.3 242.6 431.4C238.0 444.6 234.1 458.1 231.0 471.6C227.9 485.2 225.5 498.9 223.8 512.8C222.1 526.7 221.5 548.0 221.0 555.0Z"
    />
  </svg>
);

export const YT = ({ s = 16 }) => (
  <svg width={Math.round(s * 1.4)} height={s} viewBox="0 0 28 20" aria-label="YouTube" className="shrink-0">
    <rect width="28" height="20" rx="5" fill="#e62117" />
    <path d="M11.2 5.7v8.6l7.8-4.3z" fill="#fff" />
  </svg>
);

export const FB = ({ s = 16 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-label="Facebook" className="shrink-0">
    <circle cx="12" cy="12" r="12" fill="#1877f2" />
    <path
      d="M13.3 19.2v-6.4h2.15l.35-2.5H13.3V8.7c0-.72.25-1.22 1.28-1.22h1.32V5.22c-.23-.03-1.02-.1-1.94-.1-1.92 0-3.22 1.17-3.22 3.32v1.86H8.6v2.5h2.14v6.4h2.56z"
      fill="#fff"
    />
  </svg>
);

export const IG = ({ s = 16 }) => {
  const gid = `ig-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-label="Instagram" className="shrink-0">
    <defs>
      <linearGradient id={gid} x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#feda75" />
        <stop offset="30%" stopColor="#fa7e1e" />
        <stop offset="60%" stopColor="#d62976" />
        <stop offset="85%" stopColor="#962fbf" />
        <stop offset="100%" stopColor="#4f5bd5" />
      </linearGradient>
    </defs>
    <rect width="24" height="24" rx="6" fill={`url(#${gid})`} />
    <rect x="4.6" y="4.6" width="14.8" height="14.8" rx="4.2" fill="none" stroke="#fff" strokeWidth="1.9" />
    <circle cx="12" cy="12" r="3.4" fill="none" stroke="#fff" strokeWidth="1.9" />
    <circle cx="16.3" cy="7.7" r="1.15" fill="#fff" />
  </svg>
  );
};

export const TT = ({ s = 16 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-label="TikTok" className="shrink-0">
    <rect width="24" height="24" rx="6" fill="#090a0c" />
    <path
      d="M15.6 6.2c.7.9 1.7 1.5 2.9 1.6v2.3c-1.1 0-2.1-.3-3-.9v4.5a4.6 4.6 0 1 1-4-4.55v2.4a2.25 2.25 0 1 0 1.65 2.15V5.2h2.45v1z"
      fill="#25f4ee"
      transform="translate(-0.55 -0.45)"
    />
    <path
      d="M15.6 6.2c.7.9 1.7 1.5 2.9 1.6v2.3c-1.1 0-2.1-.3-3-.9v4.5a4.6 4.6 0 1 1-4-4.55v2.4a2.25 2.25 0 1 0 1.65 2.15V5.2h2.45v1z"
      fill="#fe2c55"
      transform="translate(0.55 0.45)"
    />
    <path
      d="M15.6 6.2c.7.9 1.7 1.5 2.9 1.6v2.3c-1.1 0-2.1-.3-3-.9v4.5a4.6 4.6 0 1 1-4-4.55v2.4a2.25 2.25 0 1 0 1.65 2.15V5.2h2.45v1z"
      fill="#ffffff"
    />
  </svg>
);

export const GD = ({ s = 16 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-label="Google Drive" className="shrink-0">
    <path d="M8.2 3.5h7.6l6.7 11.6-3.8 6.4H5.3l-3.8-6.4L8.2 3.5z" fill="none" />
    <path d="M8.5 3.5h7l6.5 11.2h-7L8.5 3.5z" fill="#ffba00" />
    <path d="M8.5 3.5 2 14.7l3.5 6 6.5-11.2-3.5-6z" fill="#00ac47" />
    <path d="M5.5 20.7h13l3.5-6h-13l-3.5 6z" fill="#2684fc" />
  </svg>
);

export const Play = ({ size = 14 }) => (
  <PlayIcon size={size} className="translate-x-[1px] fill-current" aria-hidden="true" />
);

export const VIDEO_FORMAT_META = {
  reel: { label: "Reel", fullLabel: "Reel / Short", ratio: "9:16" },
  square: { label: "Square", fullLabel: "Square", ratio: "1:1" },
  video: { label: "Video", fullLabel: "Video", ratio: "16:9" },
};

export function detectVideoFormat(width, height, explicit = null, platforms = null) {
  const w = Number(width);
  const h = Number(height);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    const ratio = w / h;
    if (ratio < 0.85) return "reel";
    if (ratio <= 1.15) return "square";
    return "video";
  }
  const exp = String(explicit || "").trim().toLowerCase();
  if (exp === "reel" || exp === "short") return "reel";
  if (exp === "square") return "square";
  if (exp === "video") return "video";
  if (
    Array.isArray(platforms) &&
    platforms.length > 0 &&
    platforms.every((p) => p === "instagram" || p === "tiktok")
  ) {
    return "reel";
  }
  return "video";
}

export function thumbBoxClass(format, size = "md") {
  if (size === "sm") {
    if (format === "reel") return "h-12 w-7";
    if (format === "square") return "h-10 w-10";
    return "h-9 w-16";
  }
  if (format === "reel") return "h-16 w-9";
  if (format === "square") return "h-12 w-12";
  return "h-12 w-20";
}

export function FormatBadge({ format = "video", showRatio = false, light = false }) {
  const key = VIDEO_FORMAT_META[format] ? format : "video";
  const meta = VIDEO_FORMAT_META[key];
  const Icon = key === "reel" ? Smartphone : key === "square" ? Square : Film;
  const cls = light
    ? "border-[#d7dbe3] bg-[#f4f5f8] text-[#4b5563]"
    : "border-line bg-bg text-mute";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none ${cls}`}
      title={`${meta.fullLabel} (${meta.ratio})`}
    >
      <Icon size={10} aria-hidden="true" />
      <span>{meta.label}</span>
      {showRatio && <span className="opacity-70">{meta.ratio}</span>}
    </span>
  );
}

export function PostTypeBadge({ postType = "video", videoFormat = "video", mediaCount = 0, light = false }) {
  if (!postType || postType === "video") {
    return <FormatBadge format={videoFormat} light={light} />;
  }
  const cls = light
    ? "border-[#d7dbe3] bg-[#f4f5f8] text-[#4b5563]"
    : "border-line bg-bg text-mute";
  if (postType === "image") {
    return (
      <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none ${cls}`}>
        <ImageIcon size={10} aria-hidden="true" />
        <span>Image</span>
      </span>
    );
  }
  if (postType === "carousel") {
    return (
      <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none ${cls}`}>
        <Layers size={10} aria-hidden="true" />
        <span>Carousel{mediaCount > 0 ? ` · ${mediaCount}` : ""}</span>
      </span>
    );
  }
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none ${cls}`}>
      <FileText size={10} aria-hidden="true" />
      <span>Text post</span>
    </span>
  );
}

export function VideoTile({
  size = "md",
  src = null,
  alt = "",
  format = null,
  width = null,
  height = null,
  postType = "video",
  mediaCount = 0,
}) {
  const [broken, setBroken] = useState(false);
  const [imgFormat, setImgFormat] = useState(null);
  useEffect(() => {
    setBroken(false);
    setImgFormat(null);
  }, [src]);

  const hasExplicitDims = Number(width) > 0 && Number(height) > 0;
  const effectiveFormat = hasExplicitDims
    ? detectVideoFormat(width, height)
    : format && VIDEO_FORMAT_META[format]
    ? format
    : imgFormat || (postType === "text" || postType === "carousel" ? "square" : "video");

  const slotWidth = size === "sm" ? "w-16" : "w-20 sm:w-[88px]";
  const frameDims =
    size === "sm"
      ? effectiveFormat === "reel"
        ? "h-14 w-8 rounded-md"
        : effectiveFormat === "square"
        ? "h-11 w-11 rounded-md"
        : "h-9 w-16 rounded-md"
      : effectiveFormat === "reel"
      ? "h-[64px] w-[36px] rounded-lg sm:h-[70px] sm:w-[40px]"
      : effectiveFormat === "square"
      ? "h-12 w-12 rounded-lg sm:h-[54px] sm:w-[54px]"
      : "h-12 w-20 rounded-lg sm:h-[52px] sm:w-[88px]";

  const FallbackIcon = postType === "text" ? FileText : postType === "image" ? ImageIcon : postType === "carousel" ? Layers : null;

  return (
    <div className={`flex flex-none items-center justify-center ${slotWidth}`}>
      <div
        className={`relative grid place-items-center overflow-hidden border border-line bg-[#181a20] text-mute transition-colors duration-150 group-hover:border-[#343742] group-hover:text-ink ${frameDims}`}
      >
        {src && !broken ? (
          <>
            <img
              src={src}
              alt={alt}
              loading="lazy"
              onLoad={(e) => {
                if (!hasExplicitDims && !format) {
                  setImgFormat(detectVideoFormat(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight));
                }
              }}
              onError={() => setBroken(true)}
              className="h-full w-full object-cover"
            />
            {postType === "carousel" && mediaCount > 1 && (
              <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 font-mono text-[9px] leading-tight text-white">
                {mediaCount}
              </span>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-0.5">
            {FallbackIcon ? (
              <FallbackIcon size={size === "sm" ? 13 : 15} aria-hidden="true" />
            ) : (
              <Play size={size === "sm" ? 11 : 13} />
            )}
            {size === "md" && postType === "video" && effectiveFormat !== "video" && (
              <span className="font-mono text-[8px] leading-none text-subtle">
                {VIDEO_FORMAT_META[effectiveFormat].ratio}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const STATUS_MAP = {
  scheduled: { dot: "bg-warn", text: "text-ink", label: "Scheduled" },
  posting: { dot: "bg-accent animate-pulse", text: "text-accent", label: "Publishing" },
  done: { dot: "bg-ok", text: "text-mute", label: "Published" },
  failed: { dot: "bg-bad", text: "text-bad", label: "Failed" },
  connected: { dot: "bg-ok", text: "text-ink", label: "Connected" },
  disconnected: { dot: "bg-subtle", text: "text-mute", label: "Not connected" },
  pending: { dot: "bg-warn", text: "text-warn", label: "Pending" },
  approved: { dot: "bg-ok", text: "text-ink", label: "Approved" },
  suspended: { dot: "bg-bad", text: "text-bad", label: "Suspended" },
};

export function Badge({ s }) {
  const c = STATUS_MAP[s] || STATUS_MAP.scheduled;
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 text-xs font-medium ${c.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  );
}

export function Plats({ p = [], showLabels = false }) {
  return (
    <span className="inline-flex items-center gap-2">
      {p.includes("youtube") && (
        <span className="inline-flex items-center gap-1.5 text-xs text-mute">
          <YT s={13} />
          {showLabels && <span>YouTube</span>}
        </span>
      )}
      {p.includes("facebook") && (
        <span className="inline-flex items-center gap-1.5 text-xs text-mute">
          <FB s={14} />
          {showLabels && <span>Facebook</span>}
        </span>
      )}
      {p.includes("instagram") && (
        <span className="inline-flex items-center gap-1.5 text-xs text-mute">
          <IG s={14} />
          {showLabels && <span>Instagram</span>}
        </span>
      )}
      {p.includes("tiktok") && (
        <span className="inline-flex items-center gap-1.5 text-xs text-mute">
          <TT s={14} />
          {showLabels && <span>TikTok</span>}
        </span>
      )}
    </span>
  );
}

export const PageHead = ({ eyebrow, title, sub, children }) => (
  <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
    <div className="min-w-0">
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h1 className="mt-2 break-words text-[28px] font-medium leading-[1.12] tracking-[-0.028em] text-ink sm:text-[36px]">
        {title}
      </h1>
      {sub && <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">{sub}</p>}
    </div>
    {children && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{children}</div>}
  </div>
);

export function ToastViewport({ toasts, dismiss }) {
  if (!toasts.length) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 top-3 z-50 flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-2 sm:right-5 sm:top-5"
    >
      {toasts.map((t) => {
        const Icon = t.type === "error" ? AlertCircle : t.type === "info" ? Info : CheckCircle2;
        const iconTone =
          t.type === "error" ? "text-bad" : t.type === "info" ? "text-mute" : "text-ok";
        return (
          <div
            key={t.id}
            role={t.type === "error" ? "alert" : "status"}
            className="pointer-events-auto flex animate-toastIn items-start gap-2.5 rounded-xl border border-line bg-[#16181d] px-3.5 py-3 text-ink shadow-xl"
          >
            <Icon size={16} className={`mt-0.5 shrink-0 ${iconTone}`} />
            <p className="flex-1 break-words text-sm leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-mute transition-colors hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ConfirmDialog({ dialog, onClose }) {
  const cancelRef = useRef(null);
  useEffect(() => {
    if (!dialog) return;
    const opener = document.activeElement;
    cancelRef.current?.focus();
    return () => opener?.focus?.();
  }, [dialog]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, onClose]);

  if (!dialog) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex animate-fadeIn items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onClick={() => onClose(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md animate-modalIn rounded-xl border border-line bg-panel p-6 shadow-2xl"
      >
        <h3 id="confirm-dialog-title" className="text-base font-medium text-ink">
          {dialog.title}
        </h3>
        {dialog.message && <p className="mt-2 text-sm leading-relaxed text-mute">{dialog.message}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          <button ref={cancelRef} type="button" className="btn-ghost" onClick={() => onClose(false)}>
            {dialog.cancelLabel || "Cancel"}
          </button>
          <button
            type="button"
            className={dialog.danger ? "btn-danger" : "btn"}
            onClick={() => onClose(true)}
          >
            {dialog.confirmLabel || "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
