"use client";

/**
 * On/off switch. Sizes and knob position use inline styles so it always looks right,
 * whatever Tailwind classes the build happens to generate.
 */
export function Toggle({
  checked,
  onChange,
  disabled,
  size = "md",
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  size?: "md" | "lg";
  label?: string;
}) {
  const w = size === "lg" ? 52 : 44;
  const h = size === "lg" ? 30 : 26;
  const knob = h - 6;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        position: "relative",
        width: w,
        height: h,
        flexShrink: 0,
        borderRadius: 9999,
        padding: 0,
        border: "none",
        background: checked ? "var(--color-brand, #0f766e)" : "#cbd5d1",
        transition: "background-color 200ms",
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? "not-allowed" : "pointer",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 3,
          left: 3,
          width: knob,
          height: knob,
          borderRadius: 9999,
          background: "#fff",
          boxShadow: "0 1px 3px rgba(0,0,0,.25)",
          transform: `translateX(${checked ? w - knob - 6 : 0}px)`,
          transition: "transform 200ms",
        }}
      />
    </button>
  );
}
