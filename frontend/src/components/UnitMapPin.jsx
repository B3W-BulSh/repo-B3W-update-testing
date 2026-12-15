export default function UnitMapPin({ size = 34, x, y }) {
  return (
    <svg className="unit-map-pin" aria-hidden="true" pointerEvents="none"
      width={size} height={size} x={x} y={y} viewBox="0 0 36 36">
      <path d="M18 34C16 32 4 23 4 15a14 14 0 1 1 28 0c0 8-12 17-14 19Z"
        fill="var(--unit-selected)" stroke="#fff" strokeWidth="2" />
      <path d="M18 5.5 20.6 12 27.6 12.5 22.2 17 24 24 18 20 12 24 13.8 17 8.4 12.5 15.4 12Z"
        fill="#ffdf54" />
    </svg>
  );
}
