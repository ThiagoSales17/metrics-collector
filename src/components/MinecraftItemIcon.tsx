import { useEffect, useState } from "react";
import { minecraftAssetCandidates } from "../minecraftAssets";

export function MinecraftItemIcon({
  item,
  name,
  size = 28,
  className = ""
}: {
  item: string;
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const candidates = minecraftAssetCandidates(item, name);
  const [index, setIndex] = useState(0);
  useEffect(() => { setIndex(0); }, [item, name]);
  const current = candidates[Math.min(index, candidates.length - 1)];
  return (
    <img
      src={current.src}
      alt=""
      width={size}
      height={size}
      draggable={false}
      loading="lazy"
      className={`mc-item-icon ${current.kind === "texture" ? "is-texture" : current.kind === "render" ? "is-render" : "is-fallback"} ${className}`}
      style={{ width: size, height: size }}
      onError={() => setIndex((i) => Math.min(i + 1, candidates.length - 1))}
    />
  );
}
