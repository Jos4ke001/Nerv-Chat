"use client";

import { useEffect, useState } from "react";
import { getInitials } from "@/lib/utils";

interface AvatarProps {
  name: string;
  color: string;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  online?: boolean;
  showStatus?: boolean;
  ringColor?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-9 w-9 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-16 w-16 text-xl",
};

const DOT_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  xs: "h-2.5 w-2.5 border-[2px] -bottom-0.5 -right-0.5",
  sm: "h-3.5 w-3.5 border-[2.5px] -bottom-0.5 -right-0.5",
  md: "h-3.5 w-3.5 border-[2.5px] -bottom-0.5 -right-0.5",
  lg: "h-5 w-5 border-[3px] bottom-0 right-0",
};

export function Avatar({
  name,
  color,
  src,
  size = "md",
  online = false,
  showStatus = false,
  ringColor = "var(--bg-panel)",
}: AvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  return (
    <div className="relative shrink-0 select-none">
      <div
        className={`${SIZE_CLASSES[size]} relative flex items-center justify-center overflow-hidden rounded-full font-semibold tracking-wide text-white shadow-inner`}
        style={{ backgroundColor: color || "#0A84FF" }}
      >
        <span aria-hidden="true">{getInitials(name)}</span>
        {src && !imageFailed && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={src}
            alt={name}
            loading="lazy"
            onError={() => setImageFailed(true)}
            className="absolute inset-0 h-full w-full rounded-full object-cover"
          />
        )}
      </div>
      {showStatus && (
        <span
          className={`${DOT_CLASSES[size]} absolute rounded-full ${
            online ? "bg-online" : "bg-faint"
          }`}
          style={{ borderColor: ringColor }}
          title={online ? "Online" : "Offline"}
        />
      )}
    </div>
  );
}
