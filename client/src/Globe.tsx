import { useEffect, useRef, useState } from 'react';
import { geoOrthographic, geoPath, geoGraticule10, geoDistance } from 'd3-geo';
import { feature } from 'topojson-client';
import atlas from 'world-atlas/land-110m.json';

// ambient decoration only, not real users
const hubs: [number, number][] = [[28,-26],[18,-34],[3,6],[37,-1],[31,30],[0,51],[2,49],[55,25],[73,19],[104,1],[-47,-23],[-74,41],[139,36],[151,-34]];
const web = hubs.flatMap((h, i) => [hubs[(i + 1) % hubs.length], hubs[(i + 5) % hubs.length]].map(t => ({ type: 'LineString' as const, coordinates: [h, t] })));
const land = feature(atlas as any, (atlas as any).objects.land);
export default function Globe({ devices, onPick }: { devices: any[]; onPick: () => void }) {
  const [rot, setRot] = useState<[number, number]>([-28, 20]);
  const last = useRef<[number, number] | null>(null);
  const placed = devices.filter(d => d.lat != null);
  const home = placed[0];
  useEffect(() => { if (home) setRot([-home.lng, -home.lat]); }, [home?.id]);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!last.current) setRot(([a, b]) => [a + 0.15, b]); }, 50);
    return () => clearInterval(t);
  }, []);
  const proj = geoOrthographic().scale(290).translate([300, 300]).rotate(rot);
  const path = geoPath(proj);
  const turn = (x: number, y: number) => setRot(([a, b]) => [a + x, Math.max(-70, Math.min(70, b + y))]);
  return (
    <svg className="globe" viewBox="0 0 600 600" tabIndex={0} aria-label="Globe of your devices. Drag or use arrow keys to turn it."
      onKeyDown={e => { const k = ({ ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] } as any)[e.key]; if (k) { e.preventDefault(); turn(k[0], k[1]); } }}
      onPointerDown={e => { last.current = [e.clientX, e.clientY]; }}
      onPointerUp={() => (last.current = null)} onPointerLeave={() => (last.current = null)}
      onPointerMove={e => { if (!last.current) return; turn((e.clientX - last.current[0]) / 3, (last.current[1] - e.clientY) / 3); last.current = [e.clientX, e.clientY]; }}>
      <circle cx="300" cy="300" r="290" className="sea" />
      <path d={path(geoGraticule10())!} className="grid" />
      <path d={path(land)!} className="land" />
      {web.map((w, i) => <path key={i} d={path(w) ?? ''} className="arc" style={{ animationDelay: `${-i * 0.4}s` }} />)}
      {home && placed.slice(1).map(d => <path key={d.id} d={path({ type: 'LineString', coordinates: [[home.lng, home.lat], [d.lng, d.lat]] }) ?? ''} className="arc mine" />)}
      {hubs.filter(h => geoDistance(h, [-rot[0], -rot[1]]) < 1.5).map((h, i) => { const [x, y] = proj(h)!; return <circle key={i} cx={x} cy={y} r="3" className="hub" />; })}
      {devices.filter(d => d.lat != null && geoDistance([d.lng, d.lat], [-rot[0], -rot[1]]) < 1.5).map(d => {
        const [x, y] = proj([d.lng, d.lat])!;
        return <g key={d.id} className="pin" transform={`translate(${x} ${y})`} onClick={onPick}>
          <circle r="22" className="halo" /><circle r="9" /><text y="-28">{d.device_name}</text></g>;
      })}
    </svg>
  );
}
