// The supplied instrument binnacle is blank. Print the face once and rotate
// a needle over it, so changing speed costs no texture uploads.
import * as T from 'three';
const sweep = 1.25 * Math.PI;
const maximum = 60;
export function speedometer(x, resources) {
  const face = document.createElement('canvas');
  face.width = face.height = 256;
  const c = face.getContext('2d');
  c.translate(128, 128);
  function circle(radius, colour) {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.fill();
  }
  circle(128, '#716052');
  circle(122, '#e1d4b8');
  circle(117, '#161617');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 27px sans-serif';
  for (let i = 0; i <= maximum; i += 2) {
    const angle = sweep * (i / maximum - 0.5);
    const main = i % 10 === 0;
    c.fillStyle = i > 40 ? '#fa7840' : '#ffedbd';
    c.save();
    c.rotate(angle);
    c.fillRect(-2.5, -110, 5, main ? 18 : 9);
    c.restore();
    if (main) c.fillText(i, 72 * Math.sin(angle), -72 * Math.cos(angle));
  }
  c.font = 'bold 22px sans-serif';
  c.fillStyle = '#ffedbd';
  c.fillText('km/h', 0, 62);
  circle(14, '#897964');
  const map = new T.CanvasTexture(face);
  map.colorSpace = T.SRGBColorSpace;
  const dial = new T.Mesh(new T.CircleGeometry(0.051, 40), new T.MeshBasicMaterial({map}));
  dial.position.set(x, 0.788, 0.089);
  dial.rotation.y = Math.PI;
  const pointer = new T.Mesh(
    new T.PlaneGeometry(0.005, 0.051).translate(0, 0.018, 0.0015),
    new T.MeshBasicMaterial({color: 0xff541d}),
  );
  dial.add(pointer);
  for (const r of [map, dial.geometry, dial.material, pointer.geometry, pointer.material]) resources.add(r);
  dial.visible = false;
  return {
    dial,
    update(speed, cabin) {
      dial.visible = cabin;
      pointer.rotation.z = (0.5 - Math.min(1, (Math.abs(speed) * 3.6) / maximum)) * sweep;
    },
  };
}
