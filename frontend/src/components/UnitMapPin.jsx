export default function UnitMapPin({ checked = false, size = 29, x, y }) {
  return (
    <svg className="unit-map-pin" aria-hidden="true" pointerEvents="none"
      width={size} height={size} x={x} y={y} viewBox="0 0 36 36">
      <path d="M18 34C16 32 4 23 4 15a14 14 0 1 1 28 0c0 8-12 17-14 19Z"
        fill="var(--unit-selected)" stroke="#fff" strokeWidth="2" />
      {checked ? <polyline points="11,15 16,20 25,10" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/> : <circle cx="18" cy="15" r="5.5" fill="#fffaf3" />}
    </svg>
  );
}
