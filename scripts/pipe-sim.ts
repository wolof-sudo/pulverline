// Headless-Test Halfpipe: von Wand zu Wand fahren, abheben, wieder landen. npx tsx scripts/pipe-sim.ts
import { Skier, emptyInput } from '../src/skier';
import { PIPE, pipeX, groundHeight } from '../src/world';
const s = new Skier(); const z = PIPE.z0 + 20;
s.reset(pipeX(z), z, Math.atan2(pipeX(z + 1) - pipeX(z - 1), 2), 14);
let t = 0, side = 1, airs = 0, crashes = 0, maxUp = 0; const log: string[] = [];
while (s.pos.z < PIPE.z1 - 20 && t < 40) {
  const i = emptyInput();
  const off = s.pos.x - pipeX(s.pos.z);
  // Richtung Wand "side" lenken; Fahrtrichtung-x ist sin(heading)
  if (s.onGround) {
    const want = Math.atan2(side * 0.9, 1);       // ~42° zur Wand
    i.steer = Math.max(-1, Math.min(1, -(want - s.heading) * 4));
    if (Math.sign(off) === side && Math.abs(off) > 6) i.steer = 0;
  }
  s.step(1 / 120, i); t += 1 / 120;
  maxUp = Math.max(maxUp, s.pos.y - groundHeight(pipeX(s.pos.z), s.pos.z));
  for (const e of s.events) {
    if (e.type === 'takeoff') { airs++; }
    if (e.type === 'land') { log.push(`land air=${e.air.toFixed(2)} sw=${e.switchLand} q=${e.quality.toFixed(2)}${e.sketchy ? ' wackelig' : ''}`); side = -side; }
    if (e.type === 'crash') { crashes++; log.push('STURZ ' + e.reason); side = -side; }
  }
  s.events.length = 0;
}
console.log(log.join('\n'));
console.log(`t=${t.toFixed(1)} airs=${airs} crashes=${crashes} maxÜberBoden=${maxUp.toFixed(1)}m v=${(s.speed * 3.6).toFixed(0)}km/h z=${s.pos.z.toFixed(0)}`);
