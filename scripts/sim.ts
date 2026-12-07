// Headless-Test des Fahrmodells: ein Bot fährt die Strecke ab.
import { Skier, emptyInput } from '../src/skier';
import { gates, pathX, pathYaw, FINISH_Z, kickers } from '../src/world';

function run(opts: { tuck: boolean; jumpKickers: boolean; spin?: boolean }) {
  const sk = new Skier();
  sk.reset(pathX(-14), -14, pathYaw(-14), 0);
  const dt = 1 / 120;
  let t = 0, maxV = 0, airs: number[] = [], crashes = 0, lands = 0, missed = 0, gi = 0;
  let prevZ = sk.pos.z;
  while (t < 240 && sk.pos.z < FINISH_Z) {
    const inp = emptyInput();
    const g = gates[gi];
    const tx = g ? g.x : pathX(sk.pos.z + 30);
    const tz = g ? g.z : sk.pos.z + 30;
    const want = Math.atan2(tx - sk.pos.x, tz - sk.pos.z);
    const err = Math.atan2(Math.sin(want - sk.heading), Math.cos(want - sk.heading));
    inp.steer = Math.max(-1, Math.min(1, -err * 3));
    inp.up = opts.tuck && Math.abs(err) < 0.15;
    if (opts.jumpKickers) {
      const k = kickers.find(k => k.z - sk.pos.z > 0 && k.z - sk.pos.z < 6 && Math.abs(k.x - sk.pos.x) < 15);
      inp.jump = !!k;
    }
    if (!sk.onGround) inp.steer = 0;
    if (!sk.onGround && opts.spin && sk.airTime > 0.1) inp.steer = 1;
    if (!sk.onGround && opts.spin && sk.airYaw < -Math.PI * 1.9) inp.steer = 0;
    sk.step(dt, inp);
    for (const e of sk.events) {
      if (e.type === 'land') { airs.push(e.air); lands++; }
      if (e.type === 'crash') { crashes++; console.log('  crash', e.reason, 'z=', sk.pos.z.toFixed(0), 'pitch', (sk.airPitch*57).toFixed(0), 'yaw', (sk.airYaw*57).toFixed(0)); }
    }
    sk.events.length = 0;
    if (g && prevZ < g.z && sk.pos.z >= g.z) {
      if (Math.abs(sk.pos.x - g.x) > g.half) missed++;
      gi++;
    }
    prevZ = sk.pos.z;
    maxV = Math.max(maxV, sk.speed);
    t += dt;
  }
  const bigAirs = airs.filter(a => a > 0.4).map(a => a.toFixed(2));
  console.log(JSON.stringify(opts), `time=${t.toFixed(1)}s z=${sk.pos.z.toFixed(0)} maxV=${(maxV * 3.6).toFixed(0)}km/h lands=${lands} crashes=${crashes} missedGates=${missed}/${gates.length} bigAirs=[${bigAirs.join(',')}]`);
}
run({ tuck: false, jumpKickers: false });
run({ tuck: true, jumpKickers: false });
run({ tuck: true, jumpKickers: true });
run({ tuck: true, jumpKickers: true, spin: true });
