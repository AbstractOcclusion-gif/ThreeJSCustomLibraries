import {crossing} from './routes.js';
import {clamp} from './grid.js';
import {region} from './world.js';
import shapes from '../maps/coverage.json' with {type: 'json'};

const $ = (id) => document.getElementById(id);
export function pick(places) {
  const c = $('picker18'),
    ctx = c.getContext('2d');
  const globe = new Image(),
    base = new OffscreenCanvas(c.width, c.height);
  let ready = false,
    local = true;
  const x = (lon) => (local ? 260 + (lon - 2.65) * 79 : 260 + (lon * 520) / 360);
  const y = (lat) => (local ? 135 + (42.43 - lat) * 98 : 135 - lat * 1.5);
  globe.onload = () => {
    base.getContext('2d').drawImage(globe, 0, 0, c.width, c.height);
    ready = true;
    globe.removeAttribute('src');
    show();
  };
  globe.src = new URL('../maps/earth_day_4096.jpg', import.meta.url);
  function show() {
    const lat = +$('lat18').value,
      lon = +$('lon18').value;
    ctx.fillStyle = '#061d2a';
    ctx.fillRect(0, 0, 520, 270);
    if (local) {
      ctx.lineWidth = 1.6;
      for (const [country, [w, s, e, n], rings] of shapes) {
        if (w > 6 || e < -0.7 || s > 44 || n < 41) continue;
        ctx.beginPath();
        for (const [a, b] of rings[0]) ctx.lineTo(x(a), y(b));
        ctx.fillStyle = country === 'Fr' ? '#215356' : '#28465a';
        ctx.fill();
        ctx.strokeStyle = '#65a7a5';
        ctx.stroke();
      }
      ctx.strokeStyle = '#ffcb83';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (const [a, b] of crossing) ctx.lineTo(x(b), y(a));
      ctx.stroke();
      ctx.font = '600 17px system-ui';
      for (const i of [0, 1, 3, 7, 10]) {
        const [a, b, name] = crossing[i];
        ctx.fillStyle = '#ffcb83';
        ctx.beginPath();
        ctx.arc(x(b), y(a), 4, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#e3f6f7';
        ctx.textAlign = i === 3 ? 'left' : 'right';
        ctx.fillText(name, x(b) + (i === 3 ? 14 : -14), y(a) + 5);
      }
    } else if (ready) {
      ctx.globalAlpha = 0.83;
      ctx.drawImage(base, 0, 0);
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x(lon), y(lat), 10, 0, 7);
    ctx.strokeStyle = '#061d2a';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.textAlign = 'left';
    const name = region(lat, lon);
    $('provider19').textContent =
      name === 'Fr' ? 'France · IGN' : name === 'Sp' ? 'Spain · PNOA' : 'World · Mapzen + EOX';
    $('map19').textContent = local ? 'World map ↗' : 'Route map ↗';
  }
  function set(a, b) {
    $('lat18').value = a;
    $('lon18').value = b;
    local = a >= 41.1 && a <= 43.77 && b > -0.6 && b < 5.9;
    show();
  }
  $('map19').onclick = () => {
    local = !local;
    show();
  };
  for (const [i, p] of places.entries()) $('place18').add(new Option(p[2], i));
  $('place18').add(new Option('Custom coordinates', ''));
  $('place18').onchange = () => {
    const v = $('place18').value;
    if (v !== '') set(...places[v]);
  };
  $('lat18').oninput = $('lon18').oninput = () => {
    $('place18').value = '';
    local = false;
    show();
  };
  c.onclick = (e) => {
    $('place18').value = '';
    const dx = (e.offsetX * 520) / c.clientWidth - 260,
      dy = (e.offsetY * 270) / c.clientHeight - 135;
    const a = local ? 42.43 - dy / 98 : -dy / 1.5,
      b = local ? 2.65 + dx / 79 : (dx * 360) / 520;
    $('lat18').value = clamp(a, -84, 84).toFixed(5);
    $('lon18').value = b.toFixed(5);
    show();
  };
  set(...places[0]);
}
