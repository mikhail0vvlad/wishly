export function HolidayWreath() {
  return <span className="wish-wreath" aria-hidden="true">
    {Array.from({ length: 12 }, (_, i) =>
      <i key={i} style={{ transform: `rotate(${i * 30}deg)` }} />)}
  </span>
}
