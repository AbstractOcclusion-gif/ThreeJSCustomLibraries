export function createMap(canvas, air, ground) {
  const s = 92,
    ctx = canvas.getContext('2d'),
    image = ctx.createImageData(s, s),
    buf = image.data;
  let last = -1e4;
  return function draw(now, plane, heading) {
    if (canvas.parentElement.hidden || now - last < 350) return;
    last = now;
    const p = plane.pos;
    for (let j = 0; j < s; j++)
      for (let i = 0; i < s; i++) {
        const x = p.x + (i - s / 2) * 68,
          z = p.z + (j - s / 2) * 68;
        const a = air.density(x, p.y, z, 0, 1, true),
          r = air.region(x, z)[0];
        const k = (j * s + i) * 4;
        const h = ground(x, z);
        const land = h > 0;
        buf[k] = (land ? 69 + Math.min(74, h * 0.11) : 10) + 178 * a;
        buf[k + 1] = (land ? 94 : 25) + 59 * r + 145 * a;
        buf[k + 2] = (land ? 36 : 41) + (land ? 16 : 72) * r + 135 * a;
        buf[k + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.strokeStyle = '#c2edff66';
    ctx.lineWidth = 0.6;
    for (const km of [1, 2, 3]) {
      ctx.beginPath();
      ctx.arc(0, 0, (1000 * km) / 68, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.rotate(-heading);
    ctx.fillStyle = '#ffcb6b';
    ctx.strokeStyle = '#203350';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  };
}
