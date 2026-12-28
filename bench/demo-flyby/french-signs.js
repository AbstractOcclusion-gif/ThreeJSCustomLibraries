// Original canvas drawings for the demo. Codes follow the French signal
// families. Sizes, fonts and locations are illustrative, never navigation data.
export const towns = ['COLLIOURE', 'PORT-VENDRES', 'BANYULS-SUR-MER'];
export function frenchSigns() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext('2d'),
    faces = new Map();
  const white = '#fffef6',
    black = '#121721',
    red = '#cb1424',
    blue = '#0648a0';
  function panel(key, x, y, w, h, metres, draw) {
    c.save();
    c.translate(x, y);
    faces.set(key, {
      uv: [x / 1024, 1 - (y + h) / 512, (x + w) / 1024, 1 - y / 512],
      width: metres,
      height: (metres * h) / w,
    });
    c.lineJoin = 'round';
    c.lineCap = 'round';
    draw();
    c.restore();
  }
  function shape(fill, stroke, lw = 1) {
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function box(x, y, w, h, r, fill, stroke, lw) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    shape(fill, stroke, lw);
  }
  function poly(coords, fill, stroke, lw) {
    c.beginPath();
    for (let i = 0; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1]);
    c.closePath();
    shape(fill, stroke, lw);
  }
  function label(t, x, y, size, max) {
    c.fillStyle = black;
    c.font = '900 ' + size + 'px Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(t, x, y, max);
  }
  towns.forEach((town, i) => {
    for (const end of [0, 1])
      panel((end ? 'EB20' : 'EB10') + i, 6 + i * 340, 6 + end * 90, 330, 80, 2.38 + i * 0.24, () => {
        box(1, 1, 328, 78, 6, white);
        box(6, 6, 318, 68, 4, white, end ? black : red, end ? 3 : 7);
        label(town, 165, 42, 38, 294);
        if (end) poly([48, 77, 73, 77, 283, 3, 258, 3], red);
      });
  });
  const symbol = (name, i, draw) => panel(name, 6 + 127 * i, 192, 116, 116, 0.88, draw);
  [30, 50, 70].forEach((speed, i) =>
    symbol('B14-' + speed, i, () => {
      c.beginPath();
      c.arc(58, 58, 56, 0, Math.PI * 2);
      shape(white);
      c.beginPath();
      c.arc(58, 58, 48, 0, Math.PI * 2);
      shape(white, red, 12);
      label(speed, 58, 62, 54, 78);
    }),
  );
  for (const side of [0, 1]) {
    symbol(side ? 'A1b' : 'A1a', 3 + side, () => {
      if (side) {
        c.translate(116, 0);
        c.scale(-1, 1);
      }
      poly([58, 8, 110, 103, 6, 103], white, white, 10);
      poly([58, 14, 106, 101, 10, 101], white, red, 9);
      c.beginPath();
      c.moveTo(48, 85);
      c.lineTo(48, 73);
      c.quadraticCurveTo(48, 60, 67, 60);
      c.strokeStyle = black;
      c.lineWidth = 10;
      c.stroke();
    });
    panel(side ? 'J4L' : 'J4R', 8 + side * 318, 322, 302, 100, 2.22, () => {
      box(2, 2, 298, 96, 4, blue, white, 4);
      if (side) {
        c.translate(302, 0);
        c.scale(-1, 1);
      }
      for (const x of [18, 116, 214])
        poly([x, 9, x + 34, 9, x + 76, 50, x + 34, 91, x, 91, x + 42, 50], white);
    });
  }
  symbol('C20a', 5, () => {
    box(3, 3, 110, 110, 6, blue, white, 5);
    poly([58, 12, 105, 98, 11, 98], white);
    for (const x of [25, 42, 59, 76]) poly([x + 3, 86, x + 10, 86, x + 12, 94, x, 94], black);
    c.beginPath();
    c.arc(54, 41, 6, 0, 7);
    shape(black);
    c.strokeStyle = black;
    c.lineWidth = 6;
    for (const p of [
      [57, 50, 60, 65, 47, 80],
      [60, 65, 71, 79],
      [44, 64, 57, 51, 70, 62],
    ]) {
      c.beginPath();
      for (let i = 0; i < 6; i += 2) c.lineTo(p[i], p[i + 1]);
      c.stroke();
    }
  });
  symbol('AB3a', 6, () => poly([8, 15, 108, 15, 58, 103], white, red, 11));
  symbol('AB4', 7, () => {
    const p = [];
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * Math.PI) / 4;
      p.push(58 + 57 * Math.sin(a), 58 + 57 * Math.cos(a));
    }
    poly(p, red, white, 5);
    c.fillStyle = white;
    c.font = 'bold 34px sans-serif';
    c.textAlign = 'center';
    c.fillText('STOP', 58, 69, 89);
  });
  panel('D914', 658, 320, 202, 69, 1.14, () => {
    box(2, 2, 198, 65, 5, '#ffcb13', black, 3);
    label('D 914', 101, 38, 51, 182);
  });
  panel('direction', 8, 432, 339, 76, 2.65, () => {
    box(2, 2, 335, 72, 5, white, black, 4);
    poly([14, 30, 31, 9, 48, 30, 36, 30, 36, 65, 26, 65, 26, 30], black);
    label('PORT-VENDRES   2', 193, 22, 28, 258);
    label('BANYULS             9', 193, 54, 28, 258);
  });
  return {canvas, faces};
}
