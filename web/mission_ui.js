'use strict';

const missionBar = $('#mission-bar'), missionCta = $('#mission-cta');
const EXPORT_BTNS = '<button class="mb-btn" data-act="csv" title="Download the mission timeline as CSV">CSV</button>' +
  '<button class="mb-btn" data-act="json" title="Download the mission timeline as JSON">JSON</button>';
const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const missionUI = {
  show(dir) {
    const v = dir.view;
    missionBar.innerHTML =
      '<div class="mb-head"><span class="mb-title">Mission Plan</span><span class="phase"></span><span class="clock"></span></div>' +
      '<div class="mb-track">' + dir.phases.map((ph, k) =>
        `<button class="seg" data-k="${k}" title="${ph.title}"><i></i></button>`).join('') + '</div>' +
      '<div class="mb-ctrls"><span class="cap"></span><span class="btns">' +
        '<button class="mb-btn icon" data-act="prev" aria-label="Previous phase">‹</button>' +
        '<button class="mb-btn icon" data-act="next" aria-label="Next phase">›</button>' +
        EXPORT_BTNS + '<button class="mb-btn" data-act="exit">Exit</button></span></div>';
    this._bindExport(dir);
    this.phaseEl = missionBar.querySelector('.phase');
    this.clockEl = missionBar.querySelector('.clock');
    this.capEl = missionBar.querySelector('.cap');
    this.segs = [...missionBar.querySelectorAll('.seg')];
    this.segs.forEach((s) => s.addEventListener('click', () => dir.seek(+s.dataset.k)));
    missionBar.querySelector('[data-act="prev"]').onclick = () => dir.seek(dir.seq.p > 0.15 || dir.done ? dir.idx : dir.idx - 1);
    missionBar.querySelector('[data-act="next"]').onclick = () => dir.seek(dir.idx + 1);
    missionBar.querySelector('[data-act="exit"]').onclick = () => dir.stop();
    missionBar.classList.add('on');
    missionCta.classList.add('hidden');

    panel.set(
      `<h4>${v.planTitle}</h4><div class="sub">${v.planSub}</div>` +
      '<div class="plan-list">' + dir.phases.map((ph, k) =>
        `<div class="pl-row" data-k="${k}"><span class="n">${k + 1}</span><span class="nm">${ph.title}</span></div>`).join('') + '</div>' +
      '<div class="plan-detail"></div>' +
      `<div class="ledger"><span>Mission Δv</span><b>0.0</b><small>/ ${dir.dvTotal.toFixed(1)} km/s</small><div class="meter"><i></i></div></div>` +
      '<div class="log"></div>');
    this.rows = [...panelEl.querySelectorAll('.pl-row')];
    this.rows.forEach((r) => r.addEventListener('click', () => dir.seek(+r.dataset.k)));
    this.detailEl = panelEl.querySelector('.plan-detail');
    this.dvEl = panelEl.querySelector('.ledger b');
    this.meterEl = panelEl.querySelector('.ledger .meter i');
    this.logEl = panelEl.querySelector('.log');
    this.dvShown = null;
    this.logEl.replaceChildren();
    for (const e of dir.log) this._logRow(e);
  },
  enter(dir) {
    const i = dir.idx, ph = dir.phases[i], n = dir.phases.length;
    this.phaseEl.textContent = `${i + 1}/${n} · ${ph.title}`;
    this.capEl.textContent = ph.sub || '';
    this.segs.forEach((s, k) => {
      s.classList.toggle('active', k === i);
      s.classList.toggle('done', k < i);
      if (k !== i) s.firstChild.style.transform = `scaleX(${k < i ? 1 : 0})`;
    });
    this.rows.forEach((r, k) => {
      r.className = 'pl-row' + (k === i ? ' active' : k < i ? ' done' : '');
      r.firstChild.textContent = k < i ? '✓' : k + 1;
    });
    this.detailEl.innerHTML =
      `<div class="pd"><strong>${ph.title}</strong><div class="pd-sub">${ph.sub || ''}</div><p>${ph.detail || ''}</p>` +
      (ph.dvLabel ? `<span class="pd-metric">${ph.dvLabel}</span>` : '') + '</div>';
  },
  progress(dir, p) {
    this.segs[dir.idx].firstChild.style.transform = `scaleX(${p.toFixed(3)})`;
    const clock = 'T+ ' + fmtClock(dir.seq.elapsed);
    if (this.clockEl.textContent !== clock) this.clockEl.textContent = clock;
    const dv = dir.dvAt(dir.idx, p).toFixed(1);
    if (dv !== this.dvShown) {
      this.dvShown = dv;
      this.dvEl.textContent = dv;
      this.meterEl.style.transform = `scaleX(${(dv / dir.dvTotal).toFixed(3)})`;
    }
  },
  cue(c, e) {
    caption.cue(c.title, c.note);
    this._logRow(e);
  },
  _logRow(e) {
    const row = document.createElement('div');
    row.innerHTML = `<span>T+${fmtClock(e.time)}</span>${e.title}`;
    this.logEl.prepend(row);
    while (this.logEl.children.length > 5) this.logEl.lastChild.remove();
  },
  finish(dir) {
    this.phaseEl.textContent = 'Mission complete';
    this.segs.forEach((s) => { s.classList.remove('active'); s.classList.add('done'); s.firstChild.style.transform = 'scaleX(1)'; });
    this.rows.forEach((r) => { r.className = 'pl-row done'; r.firstChild.textContent = '✓'; });
    this.detailEl.innerHTML =
      `<div class="pd done"><strong>Mission complete</strong><div class="pd-sub">${dir.view.planDone || ''}</div>` +
      `<div class="stats"><div><b>${dir.dvTotal.toFixed(1)}</b><span>km/s Δv</span></div>` +
      `<div><b>${dir.phases.length}</b><span>phases</span></div>` +
      `<div><b>${dir.log.length}</b><span>events</span></div></div></div>`;
    const btns = missionBar.querySelector('.btns');
    btns.innerHTML = EXPORT_BTNS + '<button class="mb-btn" data-act="replay">↺ Replay</button><button class="mb-btn" data-act="exit">Exit</button>';
    this._bindExport(dir);
    btns.querySelector('[data-act="replay"]').onclick = () => dir.start();
    btns.querySelector('[data-act="exit"]').onclick = () => dir.stop();
  },
  _bindExport(dir) {
    for (const format of ['csv', 'json']) missionBar.querySelector(`[data-act="${format}"]`).onclick = () => exportMission(dir.view, format);
  },
  hide() {
    missionBar.classList.remove('on');
    missionCta.classList.remove('hidden');
    panel.set('');
  },
};
