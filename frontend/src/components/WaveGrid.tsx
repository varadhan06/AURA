/** Decorative glowing wave mesh along the bottom of the window. */
export function WaveGrid() {
  const rows = 14;
  const cols = 28;
  const width = 1600;
  const height = 200;
  const y = (r: number, x: number) => {
    const depth = r / (rows - 1);
    const wave = Math.sin(x / 160 + r * 0.5) * 14 + Math.sin(x / 70 - r) * 5 + Math.exp(-(((x - width / 2) / 260) ** 2)) * 50;
    return height - 10 - depth * 150 - wave * (1 - depth * 0.6);
  };
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let d = '';
    for (let x = 0; x <= width; x += 20) d += `${x === 0 ? 'M' : 'L'}${x} ${y(r, x).toFixed(1)} `;
    lines.push(d);
  }
  for (let c = 0; c <= cols; c++) {
    const x = (c / cols) * width;
    let d = '';
    for (let r = 0; r < rows; r++) d += `${r === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y(r, x).toFixed(1)} `;
    lines.push(d);
  }
  return (
    <svg className="hud-wavegrid" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {lines.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="var(--color-accent)" strokeWidth="0.7" opacity={i < rows ? 0.7 : 0.35} />
      ))}
    </svg>
  );
}
