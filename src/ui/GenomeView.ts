import { ACTIVATION_NAMES, ACTUATORS, ACT_LABEL, clamp } from '../ai/constants';
import { AppendageGene, appendageType, isWingAppendage } from '../ai/genome';
import type { SelectedDetails } from '../core/types';
import { isLegLike } from '../organisms/Morphology';
import { speciesColorCss } from '../rendering/colors';
import { escapeXml } from './charts';
import { icon } from './icons';

function fmt(v: number, digits = 2): string {
  return Number.isFinite(v) ? v.toFixed(digits) : '–';
}

function appendageSVG(a: AppendageGene, rootX: number, rootY: number, scale: number, opacity: number, color: string, strokeColor: string): string {
  const len = a.span * scale;
  const dirX = Math.cos(a.restAngle);
  const dirY = -Math.sin(a.restAngle);
  const tipX = rootX + dirX * len;
  const tipY = rootY + dirY * len;
  if (isWingAppendage(a) && a.chord >= 0.08) {
    // Leaf-like membrane with chord measured across the section.
    const chordPx = Math.max(6, a.chord * scale);
    const nx = -dirY;
    const ny = dirX;
    const mx = rootX + dirX * len * 0.55 + nx * chordPx * 0.58;
    const my = rootY + dirY * len * 0.55 + ny * chordPx * 0.58;
    const nx2 = -nx;
    const ny2 = -ny;
    const mx2 = rootX + dirX * len * 0.52 + nx2 * chordPx * 0.24;
    const my2 = rootY + dirY * len * 0.52 + ny2 * chordPx * 0.24;
    return `<path d="M ${rootX.toFixed(1)} ${rootY.toFixed(1)} Q ${(rootX + dirX * len * 0.35 + nx * chordPx * 0.72).toFixed(1)} ${(rootY + dirY * len * 0.35 + ny * chordPx * 0.72).toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)} Q ${mx2.toFixed(1)} ${my2.toFixed(1)} ${rootX.toFixed(1)} ${rootY.toFixed(1)} Z" fill="${color}" fill-opacity="${(opacity * 0.62).toFixed(2)}" stroke="${strokeColor}" stroke-opacity="${opacity.toFixed(2)}" stroke-width="1.2"/><path d="M ${rootX.toFixed(1)} ${rootY.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)}" fill="none" stroke="${strokeColor}" stroke-opacity="${(opacity * 0.7).toFixed(2)}" stroke-width="1"/>`;
  }
  const thickness = clamp((0.032 + a.chord * 0.6) * scale, 2.4, 11);
  return `<line x1="${rootX.toFixed(1)}" y1="${rootY.toFixed(1)}" x2="${tipX.toFixed(1)}" y2="${tipY.toFixed(1)}" stroke="${strokeColor}" stroke-opacity="${opacity.toFixed(2)}" stroke-width="${thickness.toFixed(1)}" stroke-linecap="round"/><circle cx="${tipX.toFixed(1)}" cy="${tipY.toFixed(1)}" r="${(thickness * 0.54).toFixed(1)}" fill="${color}" fill-opacity="${(opacity * 0.9).toFixed(2)}"/>`;
}

function silhouetteSVG(details: SelectedDetails): string {
  // Gene-by-gene picture of the adult body plan encoded in the genome.
  const d = details.adultDerived;
  const W = 520;
  const H = 270;
  const cx = W * 0.5;
  const cy = H * 0.5;
  // Fit the body comfortably in the frame while still keeping very long appendages inside.
  const maxApp = d.appendages.reduce((m, a) => Math.max(m, a.span + a.chord * 0.5), 0);
  let s = Math.min(400 / Math.max(0.24, d.length * 1.1), 190 / Math.max(0.12, d.height * 1.7), 200 / Math.max(0.15, d.width * 1.2));
  if (maxApp > 0) s = Math.min(s, 235 / maxApp);
  const rx = (d.length * 0.5) * s;
  const ry = (d.height * 0.5) * s;
  const hue = d.hue;
  const main = speciesColorCss(hue, 56, 62);
  const bright = speciesColorCss(hue + 0.04, 58, 70);
  const dark = speciesColorCss(hue - 0.03, 44, 38);
  // ground line
  let svg = `<svg viewBox="0 0 ${W} ${H}" class="genome-silhouette" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id="gv-body" cx="38%" cy="30%" r="80%"><stop offset="0%" stop-color="${bright}" stop-opacity=".96"/><stop offset="62%" stop-color="${main}" stop-opacity=".92"/><stop offset="100%" stop-color="${dark}" stop-opacity=".92"/></radialGradient>
    </defs>
    <line x1="34" y1="${(cy + ry + 28).toFixed(1)}" x2="${W - 34}" y2="${(cy + ry + 28).toFixed(1)}" stroke="rgba(205,232,216,.13)" stroke-dasharray="3 6"/>
    <text x="38" y="${H - 14}" class="gv-svg-label">SIDE PROFILE · schematic</text>
    <text x="${W - 38}" y="${H - 14}" text-anchor="end" class="gv-svg-label">+Z forward →</text>`;
  // Far-side appendages.
  for (let i = 0; i < d.appendages.length; i++) {
    const a = d.appendages[i];
    const rxRoot = cx + clamp(a.posT, -0.42, 0.42) * d.length * 0.8 * s;
    const ryRoot = cy - d.height * 0.02 * s;
    svg += appendageSVG(a, rxRoot, ryRoot, s, 0.36, dark, dark);
  }
  // Body.
  svg += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="url(#gv-body)" stroke="rgba(255,255,255,.16)" stroke-width="1.2"/>`;
  svg += `<ellipse cx="${(cx + rx * 0.09).toFixed(1)}" cy="${(cy + ry * 0.34).toFixed(1)}" rx="${(rx * 0.72).toFixed(1)}" ry="${(ry * 0.46).toFixed(1)}" fill="rgba(255,255,255,.09)"/>`;
  // Eyes.
  for (const side of [-1, 1]) {
    svg += `<circle cx="${(cx + d.length * 0.39 * s * 0.8 + 0).toFixed(1)}" cy="${(cy - side * d.height * 0.2 * s).toFixed(1)}" r="${Math.max(2.4, Math.min(5.4, d.width * 0.06 * s)).toFixed(1)}" fill="#0a100d" stroke="rgba(255,255,255,.35)" stroke-width=".8"/>`;
  }
  // Antennae.
  const antLen = clamp(d.length * 0.42, 0.06, 0.2) * s;
  for (const side of [-1, 1]) {
    const ax = cx + d.length * 0.34 * s;
    const ay = cy - side * d.height * 0.2 * s;
    svg += `<path d="M ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${(ax + antLen * 0.3).toFixed(1)} ${(ay - side * antLen * 0.7).toFixed(1)} ${(ax + antLen * 0.65).toFixed(1)} ${(ay - side * antLen * 0.55).toFixed(1)}" fill="none" stroke="${main}" stroke-opacity=".75" stroke-width="1.4" stroke-linecap="round"/><circle cx="${(ax + antLen * 0.65).toFixed(1)}" cy="${(ay - side * antLen * 0.55).toFixed(1)}" r="2" fill="${bright}"/>`;
  }
  // Near-side appendages.
  for (let i = 0; i < d.appendages.length; i++) {
    const a = d.appendages[i];
    const rootX = cx + clamp(a.posT, -0.42, 0.42) * d.length * 0.8 * s;
    const rootY = cy + d.height * 0.015 * s;
    svg += appendageSVG(a, rootX, rootY, s, 0.95, main, bright);
    svg += `<circle cx="${rootX.toFixed(1)}" cy="${rootY.toFixed(1)}" r="3.1" fill="${bright}" fill-opacity=".9"/>`;
  }
  svg += '</svg>';
  return svg;
}

export class GenomeView {
  private root: HTMLElement;
  private lastSig = '';
  private lastDetails: SelectedDetails | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  update(details: SelectedDetails | null, speciesName: string | null): void {
    if (!details) {
      if (this.lastSig !== 'empty') {
        this.lastSig = 'empty';
        this.lastDetails = null;
        this.root.innerHTML = `
          <div class="view-shell genome-shell">
            <div class="view-head">
              <div><div class="eyebrow">Genome &amp; morphology</div><div class="view-title-row"><h2 class="view-title">Inherited blueprint</h2><span class="view-badge">heritable</span></div></div>
            </div>
            <div class="view-empty"><div class="empty-orb">${icon('dna', 26)}</div><div class="empty-title">No genome selected</div><p>Select a living organism to inspect its heritable body plan, neural genes and lineage.</p></div>
          </div>`;
      }
      return;
    }
    const d = details;
    let deltaSum = 0;
    for (const x of d.learnedDeltas) deltaSum += Math.abs(x);
    const sig = `${d.organismId}|${d.genome.id}|${d.genome.morph.appendages.length}|${d.genome.neurons.length}|${d.genome.connections.length}|${deltaSum.toFixed(2)}|${d.children.length}|${d.stats.foodConsumed}|${Math.round(d.growth * 50)}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.lastDetails = d;
    this.render(d, speciesName);
  }

  private render(d: SelectedDetails, speciesName: string | null): void {
    const der = d.adultDerived;
    const g = d.genome;
    const m = g.morph;
    const color = speciesColorCss(m.hue, 55, 64);
    const actCounts = new Array<number>(6).fill(0);
    for (const n of g.neurons) actCounts[n.activation] = (actCounts[n.activation] ?? 0) + 1;
    const actText = actCounts
      .map((c, i) => (c > 0 ? `${c}× ${ACTIVATION_NAMES[i]}` : ''))
      .filter(Boolean)
      .join(' · ');
    let sumSq = 0;
    for (const x of d.learnedDeltas) sumSq += x * x;
    const rmsDelta = d.learnedDeltas.length > 0 ? Math.sqrt(sumSq / d.learnedDeltas.length) : 0;
    const maxDelta = d.learnedDeltas.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
    const speciesShort = `SP-${String(d.speciesAtBirth).padStart(2, '0')}`;
    const parentRow = d.parents.length
      ? d.parents
          .map(
            (p) =>
              `<span class="lineage-chip"><b>${escapeXml(p.id)}</b><small>${p.generation !== null ? `G${p.generation} · SP-${String(p.speciesId ?? 0).padStart(2, '0')}` : 'ancestor'}</small></span>`,
          )
          .join('')
      : `<span class="lineage-chip archive"><b>${d.origin === 'archive-introduction' ? 'Genetic archive' : 'Founder lineage'}</b><small>${d.origin === 'archive-introduction' ? 'introduced from preserved genome' : 'generation 1 founder'}</small></span>`;
    const childRow = d.children.length
      ? d.children
          .map(
            (p) =>
              `<span class="lineage-chip child"><b>${escapeXml(p.id)}</b><small>${p.alive === null ? 'juvenile · current generation' : p.alive ? `G${p.generation} · survived` : `G${p.generation} · died`}</small></span>`,
          )
          .join('')
      : `<span class="muted small">No offspring yet. Reproduction is decided at the end of the generation for viable survivors.</span>`;

    const appendageCards = m.appendages.length
      ? m.appendages
          .map((a, i) => {
            const type = appendageType(a);
            const tag = isLegLike(a) ? 'leg-like' : type === 'limb' ? 'limb' : type;
            return `<div class="app-card">
              <div class="app-head"><span class="app-index">PAIR ${i + 1}</span><span class="tag ${type}">${tag}</span></div>
              <div class="app-grid">
                <span>Span</span><b>${fmt(a.span, 2)} m</b>
                <span>Chord</span><b>${fmt(a.chord, 3)} m</b>
                <span>Rest angle</span><b>${((a.restAngle * 180) / Math.PI).toFixed(0)}°</b>
                <span>Body position</span><b>${(a.posT * 100).toFixed(0)}%</b>
                <span>Flap</span><b>${fmt(a.flapAmp, 2)} rad @ ${fmt(a.flapFreq, 1)} Hz</b>
                <span>Wing pitch</span><b>${((a.basePitch * 180) / Math.PI).toFixed(0)}°</b>
                <span>Muscle</span><b>${fmt(a.muscle, 2)}</b>
                <span>Flexibility</span><b>${fmt(a.flex, 2)}</b>
              </div>
            </div>`;
          })
          .join('')
      : `<div class="app-empty"><div class="app-empty-icon">${icon('sparkles', 18)}</div><div><b>Limbless body plan</b><p>No appendages are encoded in this genome. Limbs, legs and wing-like membranes appear only through mutation; they are never granted automatically.</p></div></div>`;

    const connRows = g.connections
      .slice(0, 30)
      .map((c, i) => {
        const eff = d.effectiveWeights[i] ?? c.weight;
        const inh = d.inheritedWeights[i] ?? c.weight;
        const delta = eff - inh;
        const from = c.from < 100 ? `S-${String(c.from).padStart(2, '0')}` : `N-${c.from}`;
        const to = c.to < 1000 ? `A-${String(c.to - 100).padStart(2, '0')}` : `N-${c.to}`;
        return `<tr><td class="mono">${from} → ${to}</td><td class="mono">#${c.innov}</td><td class="mono ${eff >= 0 ? 'pos' : 'neg'}">${eff >= 0 ? '+' : ''}${eff.toFixed(3)}</td><td class="mono">${inh.toFixed(3)}</td><td class="mono">${Math.abs(delta) > 0.0005 ? `${delta >= 0 ? '+' : ''}${delta.toFixed(3)}` : '·'}</td></tr>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="view-shell genome-shell">
        <div class="view-head">
          <div>
            <div class="eyebrow">Genome &amp; morphology</div>
            <div class="view-title-row"><h2 class="view-title">Inherited blueprint</h2><span class="view-badge">heritable</span></div>
          </div>
          <div class="view-meta">
            <span class="chip"><i class="dot" style="background:${color}"></i>${escapeXml(d.name)}</span>
            <span class="meta-item mono">${escapeXml(d.organismId)}</span>
            <span class="meta-item">genome <b class="mono">${escapeXml(g.id)}</b></span>
            <span class="meta-item">${speciesShort}${speciesName ? ` · ${escapeXml(speciesName)}` : ''}</span>
          </div>
        </div>
        <div class="view-scroll genome-scroll">
          <div class="genome-top">
            <section class="gv-card silhouette-card">
              <div class="card-kicker">Body plan</div>
              ${silhouetteSVG(d)}
              <div class="gv-chips">
                <span><b>${fmt(m.length * 100, 1)}</b> cm length</span>
                <span><b>${fmt(m.width * 100, 1)}</b> cm width</span>
                <span><b>${fmt(m.height * 100, 1)}</b> cm height</span>
                <span><b>${fmt(der.mass, 3)}</b> kg mass</span>
                <span><b>${der.appendageCount}</b> appendages</span>
                <span><b>${der.wingArea > 0.001 ? fmt(der.wingArea, 3) + ' m²' : '—'}</b> wing area</span>
              </div>
            </section>
            <div class="gv-side">
              <section class="gv-card stat-card">
                <div class="card-kicker">Phenotype readout</div>
                <div class="gv-stat-grid">
                  <div><span>Body density</span><b>${fmt(m.density, 0)} <small>kg/m³</small></b></div>
                  <div><span>Surface area</span><b>${fmt(der.surfaceArea, 3)} <small>m²</small></b></div>
                  <div><span>Centre of mass</span><b>${fmt(der.comZ, 3)} <small>m Z</small></b></div>
                  <div><span>Ground power</span><b>${fmt(der.groundPower, 2)} <small>×</small></b></div>
                  <div><span>Max jump impulse</span><b>${fmt(der.jumpSpeedMax, 2)} <small>m/s</small></b></div>
                  <div><span>Leg / wing pairs</span><b>${der.legPairs} / ${der.wingPairs}</b></div>
                  <div><span>Wing aspect</span><b>${der.wingArea > 0.001 ? fmt(der.meanWingAspect, 1) : '—'}</b></div>
                  <div><span>Wing stroke</span><b>${der.wingArea > 0.001 ? `${fmt(der.meanWingFreq, 1)} Hz` : '—'}</b></div>
                  <div><span>Current growth</span><b>${(d.growth * 100).toFixed(0)}% <small>of adult · ${d.growth < 0.82 ? 'juvenile' : d.growth < 0.97 ? 'subadult' : 'adult'}</small></b></div>
                </div>
              </section>
              <section class="gv-card stat-card">
                <div class="card-kicker">Neural genome</div>
                <div class="gv-stat-grid">
                  <div><span>Neurons</span><b>${g.neurons.length}</b></div>
                  <div><span>Connections</span><b>${g.connections.length}</b></div>
                  <div><span>Activation set</span><b class="small-value">${actText || '—'}</b></div>
                  <div><span>Genome ID</span><b class="mono small-value">${escapeXml(g.id)}</b></div>
                  <div><span>Lifetime Δw RMS</span><b>${rmsDelta.toFixed(4)}</b></div>
                  <div><span>Max |Δw|</span><b>${maxDelta.toFixed(4)}</b></div>
                </div>
                <p class="micro-note">${d.origin === 'archive-introduction' ? 'Archive introduction: this genome was revived from the preserved gene pool.' : 'Inherited genome is immutable during life. Lifetime learning changes phenotype weights only; the max |Δw| above measures that plasticity.'}</p>
              </section>
            </div>
          </div>

          <section class="gv-section">
            <div class="section-head"><div><div class="card-kicker">Appendage genome</div><h3>Body structures</h3></div><span class="muted small">${m.appendages.length} pair${m.appendages.length === 1 ? '' : 's'} encoded · max 5</span></div>
            <div class="app-grid-wrap">${appendageCards}</div>
          </section>

          <div class="genome-bottom">
            <section class="gv-card">
              <div class="card-kicker">Motor readouts · inherited bias</div>
              <div class="bias-bars">
                ${ACTUATORS.map((name, i) => {
                  const b = g.outputBias[i] ?? 0;
                  return `<div class="bias-row"><span class="bias-label">${ACT_LABEL[name]}</span><div class="bias-track"><div class="bias-zero"></div><div class="bias-fill ${b >= 0 ? 'pos' : 'neg'}" style="left:${b >= 0 ? 50 : 50 + (b / 4) * 50}%;width:${Math.min(50, (Math.abs(b) / 4) * 50)}%"></div></div><b class="mono">${b >= 0 ? '+' : ''}${b.toFixed(2)}</b></div>`;
                }).join('')}
              </div>
            </section>
            <section class="gv-card">
              <div class="card-kicker">Genealogy</div>
              <div class="lineage-block"><div class="lineage-label">Parents</div><div class="lineage-row">${parentRow}</div></div>
              <div class="lineage-block"><div class="lineage-label">Offspring</div><div class="lineage-row">${childRow}</div></div>
            </section>
          </div>

          <section class="gv-card conn-card">
            <div class="section-head"><div><div class="card-kicker">Connection genes</div><h3>Inherited weights vs lifetime change</h3></div><span class="muted small">showing ${Math.min(30, g.connections.length)} of ${g.connections.length}</span></div>
            <div class="conn-table-wrap">
              <table class="data-table conn-table">
                <thead><tr><th>Edge</th><th>Innov</th><th>Effective</th><th>Inherited</th><th>Δ lifetime</th></tr></thead>
                <tbody>${connRows || '<tr><td colspan="5" class="muted">No connections remain in this genome.</td></tr>'}</tbody>
              </table>
            </div>
          </section>
        </div>
      </div>`;
  }
}
