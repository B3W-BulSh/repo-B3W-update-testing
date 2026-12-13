// Ảnh đại diện minh họa cho nhân viên (màu nền/áo khác nhau theo tên, cùng một người luôn cùng màu)
const AVATAR_TONES = [
  ["#f3e9db", "#835132", "#e7c9a5"],
  ["#e7f0f8", "#285b85", "#f0d3b8"],
  ["#e6f4ec", "#2f6b4c", "#e9c6a1"],
  ["#f6e7e3", "#8a3b2c", "#f1d2b5"],
  ["#ece8f4", "#4f4277", "#ddb894"],
  ["#fdf1d6", "#7a4a12", "#efcfae"],
];

export default function StaffAvatar({ name = "", size = 30 }) {
  const hash = [...String(name)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const [bg, shirt, skin] = AVATAR_TONES[hash % AVATAR_TONES.length];
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className="shrink-0 rounded-full ring-1 ring-[#e3e0d8]" aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill={bg} />
      <path d="M5 30c1.6-6 5.8-9 11-9s9.4 3 11 9a16 16 0 0 1-22 0z" fill={shirt} />
      <circle cx="16" cy="13" r="6" fill={skin} />
      <path d="M10 12.5c0-4 2.7-6.5 6-6.5s6 2.5 6 6.3c-1.4-1.6-3.6-2.5-6-2.5s-4.6 0.9-6 2.7z" fill="#3d2a1e" />
    </svg>
  );
}
