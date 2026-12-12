// World coordinates use metres. The camera looks down the lane from behind
// the shooting spots. Keeping the projection here also works without WebGL.
const W = 960;
const H = 540;
const focal = 640;
export const rim = [0, 3.05, 12];
export const spots = [
  [-1.8, 1.8, 7.7], [2.5, 1.8, 7.3], [0, 1.8, 4.95],
  [-3.6, 1.8, 5.8], [3.6, 1.8, 5.8],
];

function project([x, y, z]) {
  const rise = y - 5.6;
  const forward = z + 4;
  const depth = forward * 0.97 - rise * 0.243;
  return [W / 2 + x * focal / depth, H * 0.37 - (rise * 0.97 + forward * 0.243) * focal / depth, focal / depth];
}

const ring = ([x, y, z], radius, from = 0, to = Math.PI * 2) =>
  Array.from({ length: 49 }, (_, i) => {
    const angle = from + (to - from) * i / 48;
    return [x + radius * Math.cos(angle), y, z + radius * Math.sin(angle)];
  });

const floor = (x0, x1, z0, z1) => [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]];
const board = (x0, x1, y0, y1) => [[x0, y0, 12.55], [x1, y0, 12.55], [x1, y1, 12.55], [x0, y1, 12.55]];

export function drawCourt(ctx, ball, spot) {
  const path = (points, { fill, stroke, width = 1, closed = false }) => {
    ctx.beginPath();
    points.forEach((point, i) => {
      const [x, y] = project(point);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (closed) ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  };

  const sky = ctx.createLinearGradient(0, 0, 0, 320);
  sky.addColorStop(0, "#101725");
  sky.addColorStop(1, "#283b51");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Procedural grandstand silhouettes and aisle lighting.
  for (let row = 0; row < 6; row++) {
    const y = 94 + row * 19;
    ctx.fillStyle = row % 2 ? "#172335" : "#202e40";
    ctx.fillRect(0, y, W, 18);
    for (let seat = 0; seat < 54; seat++) {
      const x = seat * 18 + (row % 2) * 9;
      ctx.fillStyle = ["#304153", "#344d64", "#68504a", "#26374a"][(seat * 13 + row * 7 + (seat % 7)) % 4];
      ctx.fillRect(x, y + 4, 11, 7);
    }
  }
  const glow = ctx.createRadialGradient(W / 2, 40, 12, W / 2, 40, 320);
  glow.addColorStop(0, "#ffe9ba44");
  glow.addColorStop(1, "#ffe9ba00");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 260);
  for (const x of [135, 460, 785]) {
    ctx.fillStyle = "#ffefca";
    ctx.fillRect(x, 67, 40, 3);
  }

  path(floor(-12, 12, 1, 15.5), { fill: "#1a2633" });
  const wood = ["#bd8957", "#c89361", "#ce9a69", "#c08c59", "#d09b68"];
  for (let plank = 0; plank < 39; plank++) {
    const left = -7.2 + plank * .37;
    path(floor(left, left + .37, 1, 14.6), {
      fill: wood[(plank * 7 + plank % 3) % wood.length], stroke: "#80481935", width: .8, closed: true,
    });
  }
  path(floor(-2.35, 2.35, 8.2, 14.35), { fill: "#263947d9", stroke: "#fff1d0", width: 2, closed: true });
  path(floor(-6.95, 6.95, 1, 14.35), { stroke: "#fff1d0", width: 2.5, closed: true });
  path(ring([0, 0, 8.2], 1.8, Math.PI, Math.PI * 2), { stroke: "#fff1d0", width: 2 });
  path(ring([0, 0, 12], 6.75, Math.PI - .31, Math.PI * 2 + .31), { stroke: "#fff1d0", width: 2.5 });
  path(ring([spot[0], 0, spot[2]], .63), { fill: "#ffca6655", stroke: "#fff0bc", width: 2, closed: true });
  path(ring([ball[0], 0, ball[2]], .20), { fill: "#16243260", closed: true });

  path([[0, 0, 14.75], [0, 3.7, 14.75], [0, 3.7, 12.55]], { stroke: "#142331", width: 12 });
  path(board(-.92, .92, 2.88, 4), { fill: "#b4d9e555", stroke: "#ecf4f7", width: 3, closed: true });
  path(board(-.31, .31, 3.05, 3.51), { stroke: "#f4fafb", width: 2, closed: true });
  const top = ring(rim, .23);
  const bottom = ring([0, 2.67, 12], .14);
  for (let i = 0; i < 48; i += 4) {
    path([top[i], bottom[(i + 4) % 48], top[(i + 8) % 48]], { stroke: "#f4f2e0bc" });
  }
  path(bottom, { stroke: "#f4f2e0bc" });
  path(top, { stroke: "#fa652d", width: 3.5 });

  const [x, y, scale] = project(ball);
  const r = .125 * scale;
  const orange = ctx.createRadialGradient(x - r * .35, y - r * .45, 0, x, y, r);
  orange.addColorStop(0, "#ffc57a");
  orange.addColorStop(.57, "#ee762c");
  orange.addColorStop(1, "#963310");
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = orange;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate((ball[2] - spot[2]) * .9 - .35);
  ctx.strokeStyle = "#64290c";
  ctx.lineWidth = Math.max(.8, r * .13);
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.moveTo(0, -r);
  ctx.bezierCurveTo(r * .75, -r * .4, r * .75, r * .4, 0, r);
  ctx.moveTo(-r * .55, -r);
  ctx.quadraticCurveTo(-r * .13, 0, -r * .55, r);
  ctx.stroke();
  ctx.restore();
}
