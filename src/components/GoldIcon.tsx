export function GoldIcon({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <img
      src="/minecraft-gold.png"
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={`mc-gold-icon ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
