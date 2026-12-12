/**
 * Fly for Fog's suspension bridge, at real size, which the explorer uses for the western
 * crossing of the Bay Bridge (`landmarks.mjs` gives its line). The bridge follows the line of
 * its roadway: the stretch that hangs from the cables is straight, and the approaches at
 * either end bend and come down to meet the land wherever the line ends. The rest comes
 * from a handful of real measurements. City drive draws the Golden Gate itself.
 */
import * as THREE from 'three';
import { Kit } from './kit.mjs';
/** 158 m towers and two decks, in the grey the Navy would have liked for the other one. */
export const BAY_BRIDGE = { deck: 70, camber: 7, width: 20.2, thick: 10, towerHeight: 158, paint: { color: 0xb4b9be, rough: 0.5, metal: 0.4 }, deco: false, double: true, curtain: true };
const ROAD = { color: 0x33343a, rough: 0.9 }, CONCRETE = { color: 0xa9a59b, rough: 0.9 }, LAMP = { color: 0xff3a2a, rough: 0.4, emit: 2.5 };
const PANEL = 15.2;
export function buildBridge(kit, solids, land, line, s) {
    const P = line.path, st = [0];
    for (let i = 1; i < P.length; i++)
        st.push(st[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = st[st.length - 1], S0 = st[line.from], S1 = st[line.to], L = S1 - S0;
    /** A point `side` metres to the right of the roadway, `sta` metres along it, and the heading of the roadway there. */
    const frame = (sta) => {
        let i = 0;
        while (i < P.length - 2 && sta > st[i + 1])
            i++;
        const len = st[i + 1] - st[i], t = (sta - st[i]) / len, ux = (P[i + 1][0] - P[i][0]) / len, uz = (P[i + 1][1] - P[i][1]) / len;
        return { x: P[i][0] + (P[i + 1][0] - P[i][0]) * t, z: P[i][1] + (P[i + 1][1] - P[i][1]) * t, ux, uz };
    };
    const point = (sta, side = 0) => { const f = frame(sta); return { x: f.x - f.uz * side, z: f.z + f.ux * side }; };
    const at = (sta, side, y) => { const p = point(sta, side); return new THREE.Vector3(p.x, y, p.z); };
    const lights = [], light = (sta, side, y, kind) => { const p = point(sta, side); lights.push(p.x, y, p.z, kind); };
    // Either end comes down, or climbs, to the ground where the line stops.
    const y0 = Math.max(land(P[0][0], P[0][1]), 2), y1 = Math.max(land(P[P.length - 1][0], P[P.length - 1][1]), 2);
    const deckAt = (sta) => sta < S0 ? y0 + (s.deck - y0) * (S0 > 0 ? sta / S0 : 1) : sta > S1 ? s.deck + (y1 - s.deck) * ((sta - S1) / Math.max(1, total - S1)) : s.deck + s.camber * Math.sin((Math.PI * (sta - S0)) / L);
    // ---- the deck: a roadway, the chords of its truss, and the diagonals between them
    const cuts = new Set(st);
    for (const t of line.towers)
        cuts.add(S0 + t);
    const marks = [...cuts].sort((a, b) => a - b), half = s.width / 2 - 1.2;
    let panel = 0;
    for (let m = 0; m + 1 < marks.length; m++) {
        const span = marks[m + 1] - marks[m], n = Math.max(1, Math.round(span / PANEL));
        for (let k = 0; k < n; k++, panel++) {
            const a = marks[m] + (span * k) / n, b = marks[m] + (span * (k + 1)) / n, len = b - a, ya = deckAt(a), yb = deckAt(b), y = (ya + yb) / 2, mid = point((a + b) / 2), f = frame((a + b) / 2);
            // Where the hill is already as high as the road there is nothing to build.
            if (y - land(mid.x, mid.z) < 0.4)
                continue;
            // Road lamps down both sides, every other panel: amber on the Golden Gate, as it has always been, and white on the Bay Bridge.
            if (panel % 2 === 0)
                for (const side of [1, -1])
                    light((a + b) / 2, side * (half - 0.6), y + 8.5, s.deco ? 0 : 1);
            const rot = Math.atan2(f.uz, f.ux), ry = -rot, tilt = Math.atan2(yb - ya, len), hung = a >= S0 - 0.5 && b <= S1 + 0.5, deep = hung ? s.thick : 2.4;
            kit.box(mid.x, y - 0.5, mid.z, len + 0.3, 1, half * 2, s.paint, ry, 0, tilt);
            kit.box(mid.x, y + 0.05, mid.z, len + 0.3, 0.12, half * 2 - 4, ROAD, ry, 0, tilt);
            if (s.double && hung) {
                kit.box(mid.x, y - deep + 0.5, mid.z, len + 0.3, 1, half * 2, s.paint, ry, 0, tilt);
                kit.box(mid.x, y - deep + 1.05, mid.z, len + 0.3, 0.12, half * 2 - 3, ROAD, ry, 0, tilt);
            }
            for (const side of [1, -1]) {
                const r = point((a + b) / 2, side * half);
                kit.box(r.x, y + 1.1, r.z, len + 0.3, 0.16, 0.16, s.paint, ry, 0, tilt);
                kit.box(r.x, y + 0.55, r.z, len + 0.3, 1.0, 0.08, s.paint, ry, 0, tilt);
                if (!hung)
                    continue;
                kit.box(r.x, y - deep + 0.4, r.z, len + 0.3, 0.8, 0.8, s.paint, ry, 0, tilt);
                // A zigzag of diagonals: up in one panel, down in the next.
                const up = panel % 2 === 0;
                kit.bar(at(a, side * half, (up ? ya - deep : ya) + (up ? 0.4 : -0.6)), at(b, side * half, (up ? yb : yb - deep) + (up ? -0.6 : 0.4)), 0.3, s.paint, 4);
            }
            solids.add({ x: mid.x, z: mid.z, hx: len / 2 + 0.3, hz: half, rot, top: ya, topFar: yb, bottom: Math.min(ya, yb) - deep });
            // Columns under the approaches, where there is ground or shallow water to stand them on.
            if (!hung && panel % 3 === 0) {
                const base = land(mid.x, mid.z);
                if (base > -14 && y - base > 6) {
                    kit.block(mid.x, base - 2, mid.z, 3.2, y - deep - base + 2, half * 1.5, CONCRETE, ry);
                    solids.add({ x: mid.x, z: mid.z, hx: 1.6, hz: half * 0.75, rot, top: y - deep, bottom: base - 3 });
                }
            }
        }
    }
    // ---- the towers
    const top = s.towerHeight, legs = s.width / 2, f0 = frame(S0 + L / 2), rot = Math.atan2(f0.uz, f0.ux), ry = -rot, scale = top / 112;
    for (const t of line.towers) {
        const sta = S0 + t, dy = deckAt(sta), c = point(sta);
        if (s.stone) {
            // Three piers of stone with two roadways between them, each under a pointed arch, and a heavy cornice over all.
            const g = s.stone, deep = 12 * scale, open = legs * 0.35, spring = dy + (top - dy) * 0.4, crown = dy + (top - dy) * 0.7, head = top * 0.94;
            for (const [v, w] of [[0, legs * 0.3], [legs * 1.03, legs * 0.36], [-legs * 1.03, legs * 0.36]]) {
                const q = point(sta, v);
                kit.block(q.x, -14, q.z, deep, head + 14, w, g, ry).block(q.x, -14, q.z, deep * 1.3, dy * 0.72 + 14, w * 1.3, g, ry);
                solids.add({ x: q.x, z: q.z, hx: deep / 2, hz: w / 2, rot, top, bottom: -15 });
            }
            // An arch built as masons build one without centring: each course reaching a little further in than the one below.
            for (const side of [1, -1])
                for (let k = 0; k < 6; k++) {
                    const reach = (open * (k + 1)) / 7, y = spring + ((crown - spring) * k) / 6;
                    for (const from of [1, -1]) {
                        const q = point(sta, side * legs * 0.5 + from * (open - reach / 2));
                        kit.block(q.x, y, q.z, deep, (crown - spring) / 6 + 0.05, reach, g, ry);
                    }
                }
            kit.block(c.x, crown, c.z, deep, head - crown, legs * 2.42, g, ry).block(c.x, head, c.z, deep * 1.35, top * 0.035, legs * 2.6, g, ry).block(c.x, head + top * 0.035, c.z, deep * 1.15, top * 0.025, legs * 2.45, g, ry);
            solids.add({ x: c.x, z: c.z, hx: deep / 2, hz: legs * 1.21, rot, top, bottom: crown });
            // Stays fan down from the top of the tower to the deck either side of it.
            for (const side of [1, -1])
                for (const dir of [1, -1])
                    for (let k = 1; k <= 9; k++) {
                        const reach = k * 13;
                        if (sta + dir * reach < S0 + 4 || sta + dir * reach > S1 - 4)
                            continue;
                        kit.bar(at(sta, side * legs, head), at(sta + dir * reach, side * (legs - 0.4), deckAt(sta + dir * reach) + 0.4), 0.07, s.paint, 3);
                    }
            continue;
        }
        for (const side of [1, -1]) {
            const p = point(sta, side * legs);
            // A leg in stages, each a little slimmer than the one below.
            const stages = s.deco ? [[0, 0.3, 7.2, 5], [0.3, 0.55, 6.2, 4.4], [0.55, 0.8, 5.2, 3.9], [0.8, 1, 4.3, 3.4]] : [[0, 0.45, 5.6, 4.6], [0.45, 1, 4.6, 3.8]];
            for (const [a, b, w, d] of stages)
                kit.block(p.x, a === 0 ? -14 : top * a, p.z, d * scale, (b - a) * top + (a === 0 ? 14 : 0), w * scale, s.paint, ry);
            solids.add({ x: p.x, z: p.z, hx: 2.6 * scale, hz: 3.7 * scale, rot, top, bottom: -15 });
            kit.ball(p.x, top + 1.6, p.z, 1.3, LAMP);
        }
        kit.block(c.x, -8, c.z, 20 * scale, 13, legs * 2 + 16 * scale, CONCRETE, ry);
        solids.add({ x: c.x, z: c.z, hx: 10 * scale, hz: legs + 8 * scale, rot, top: 5, bottom: -15 });
        if (s.deco) {
            // Four portals over the roadway, stepped like the legs, and crosses under it.
            for (const k of [0.46, 0.61, 0.77, 0.94]) {
                kit.box(c.x, top * k, c.z, 3.4 * scale, top * 0.05, legs * 2, s.paint, ry);
                kit.box(c.x, top * k - top * 0.042, c.z, 2.8 * scale, top * 0.03, legs * 2 - 4 * scale, s.paint, ry);
            }
            for (const [a, b] of [[0.03, 0.14], [0.15, 0.26]]) {
                kit.bar(at(sta, legs, top * a), at(sta, -legs, top * b), 0.9, s.paint, 4);
                kit.bar(at(sta, -legs, top * a), at(sta, legs, top * b), 0.9, s.paint, 4);
            }
        }
        else {
            kit.box(c.x, top * 0.975, c.z, 3.2 * scale, top * 0.035, legs * 2, s.paint, ry);
            for (const [a, b] of [[0.04, 0.2], [0.2, 0.36], [0.52, 0.72], [0.72, 0.92]]) {
                kit.bar(at(sta, legs, top * a), at(sta, -legs, top * b), 0.7, s.paint, 4);
                kit.bar(at(sta, -legs, top * a), at(sta, legs, top * b), 0.7, s.paint, 4);
            }
        }
        kit.box(c.x, dy - s.thick - 1.5, c.z, 4 * scale, 3, legs * 2, s.paint, ry);
    }
    // ---- the cables: a sag between towers, a straight run down to each anchorage, and a hanger at every panel
    const points = [0, ...line.towers, L];
    for (const side of [1, -1])
        for (let k = 0; k < points.length - 1; k++) {
            const a = points[k], b = points[k + 1], endA = k === 0, endB = k === points.length - 2, viaAnchor = line.anchor != null && a < line.anchor && b > line.anchor;
            const ya = endA ? deckAt(S0 + a) + 1.5 : top, yb = endB ? deckAt(S0 + b) + 1.5 : top, n = Math.max(4, Math.round((b - a) / PANEL));
            let prev = at(S0 + a, side * legs, ya);
            for (let j = 1; j <= n; j++) {
                const u = j / n, t = a + (b - a) * u, dy = deckAt(S0 + t);
                let y;
                if (viaAnchor)
                    y = top - (top - dy - 9) * (1 - Math.abs((t - line.anchor) / (t < line.anchor ? line.anchor - a : b - line.anchor)));
                else if (endA || endB)
                    y = ya + (yb - ya) * u - Math.sin(Math.PI * u) * (b - a) * 0.012;
                else
                    y = top - (top - dy - 3.5) * (1 - (u * 2 - 1) ** 2);
                const p = at(S0 + t, side * legs, y);
                kit.bar(prev, p, 0.55, s.paint, 6);
                if (y - dy > 3 && j < n)
                    kit.bar(p, at(S0 + t, side * (legs - 0.4), dy + 0.3), 0.11, s.paint, 4);
                // The Bay Bridge wears a necklace of lights along its cables, and on its north side a curtain of them down every hanger.
                if (!s.deco) {
                    light(S0 + t, side * legs, y + 0.9, 2);
                    if (s.curtain && side < 0 && y - dy > 3 && j < n)
                        for (let h = dy + 4; h < y - 2; h += 6.5)
                            light(S0 + t, side * (legs - 0.4 * ((y - h) / (y - dy))), h, 2);
                }
                prev = p;
            }
        }
    if (line.anchor != null) {
        const c = point(S0 + line.anchor), y = deckAt(S0 + line.anchor);
        kit.block(c.x, -14, c.z, 46, y + 14 + 11, s.width + 12, CONCRETE, ry);
        solids.add({ x: c.x, z: c.z, hx: 23, hz: s.width / 2 + 6, rot, top: y + 11, bottom: -15 });
    }
    // The blocks the cables are tied down to at either end.
    for (const sta of [S0, S1]) {
        const c = point(sta), y = deckAt(sta), base = land(c.x, c.z);
        if (y - base > 8) {
            kit.block(c.x, Math.min(base, 0) - 6, c.z, 34, y - s.thick - Math.min(base, 0) + 6, s.width + 8, CONCRETE, ry);
            solids.add({ x: c.x, z: c.z, hx: 17, hz: s.width / 2 + 4, rot, top: y - s.thick, bottom: Math.min(base, 0) - 7 });
        }
    }
    // The beacons on the tower tops, for aircraft.
    for (const t of line.towers)
        for (const side of [1, -1])
            light(S0 + t, side * legs, top + 3.2, 3);
    return { length: total, deckAt, point, from: S0, to: S1, lights };
}
