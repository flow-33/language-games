import React from "react";

export function FlagIcon({
  code,
  className = "w-5 h-3.5 object-cover rounded-[2px] shadow-sm inline-block shrink-0",
}: {
  code: string;
  className?: string;
}) {
  const langCode = code.toLowerCase();

  switch (langCode) {
    case "es": // Spain
      return (
        <svg className={className} viewBox="0 0 640 480">
          <rect width="640" height="480" fill="#c60b1e" />
          <rect y="120" width="640" height="240" fill="#ffc400" />
        </svg>
      );

    case "ar": // Egypt
    case "eg":
      return (
        <svg className={className} viewBox="0 0 640 480">
          <rect width="640" height="160" fill="#ce1126" />
          <rect y="160" width="640" height="160" fill="#ffffff" />
          <rect y="320" width="640" height="160" fill="#000000" />
          {/* Golden Emblem of Saladin */}
          <path d="M320 200 L334 235 H306 Z" fill="#c09300" />
          <rect x="312" y="235" width="16" height="20" rx="1" fill="#c09300" />
        </svg>
      );

    case "hi": // India
    case "in":
      return (
        <svg className={className} viewBox="0 0 640 480">
          <rect width="640" height="160" fill="#ff9933" />
          <rect y="160" width="640" height="160" fill="#ffffff" />
          <rect y="320" width="640" height="160" fill="#138808" />
          <circle cx="320" cy="240" r="42" fill="none" stroke="#000080" strokeWidth="10" />
          <circle cx="320" cy="240" r="10" fill="#000080" />
        </svg>
      );

    case "zh": // China
    case "cn":
      return (
        <svg className={className} viewBox="0 0 640 480">
          <rect width="640" height="480" fill="#ee1c25" />
          <polygon points="120,60 132,95 168,95 139,116 150,150 120,129 90,150 101,116 72,95 108,95" fill="#ffde00" />
        </svg>
      );

    case "fr": // France
      return (
        <svg className={className} viewBox="0 0 640 480">
          <rect width="213.3" height="480" fill="#002395" />
          <rect x="213.3" width="213.3" height="480" fill="#ffffff" />
          <rect x="426.6" width="213.3" height="480" fill="#ed2939" />
        </svg>
      );

    default:
      return <span className="text-xs font-bold uppercase">{code}</span>;
  }
}
