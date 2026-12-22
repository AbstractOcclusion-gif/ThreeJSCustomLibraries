export function inset(s, core, stats) {
  const canvas = document.getElementById('inset'),
    c = s.clearance;
  canvas.hidden = !(stats && c && document.getElementById('homeDebug').checked);
  if (canvas.hidden) return;
  const ctx = canvas.getContext('2d'),
    scale = 0.043;
  ctx.fillStyle = '#061d27';
  ctx.fillRect(0, 0, 200, 165);
  for (const [, a, b] of core.meta.pages) {
    const x = 100 + (500 * a - c.x) * scale,
      z = 82 + (500 * b - c.z) * scale,
      id = a + ',' + b;
    ctx.fillStyle = stats.active.includes(id) ? '#287e75' : stats.wanted.includes(id) ? '#ac8142' : '#204052';
    ctx.fillRect(x, z, 500 * scale - 1, 500 * scale - 1);
  }
  const fx = core.east.dot(s.north),
    fz = core.south.dot(s.north);
  ctx.strokeStyle = '#ffdc79';
  ctx.beginPath();
  ctx.moveTo(100, 82);
  ctx.lineTo(100 + fx * stats.lead * scale, 82 + fz * stats.lead * scale);
  ctx.stroke();
  ctx.fillStyle = 'white';
  ctx.beginPath();
  ctx.arc(100, 82, 4, 0, 2 * Math.PI);
  ctx.fill();
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('N ↑', 8, 14);
  ctx.fillText('500 m  /  ' + stats.pages + ' loaded', 8, 157);
}
