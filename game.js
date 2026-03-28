// ═══════════════════════════════════════════════
//  CubixLogic  —  game.js
// ═══════════════════════════════════════════════

// ── CUBE DEFINITIONS ──────────────────────────
const CUBES = [
  { id: 'ultrasonic', name: 'Ultrasonic',  icon: '📡', color: '#00d4ff' },
  { id: 'oled',       name: 'OLED Display',icon: '🖥️', color: '#7c3aed' },
  { id: 'touch',      name: 'Touch Sensor',icon: '👆', color: '#ff6b35' },
  { id: 'buzzer',     name: 'Buzzer',      icon: '🔔', color: '#ffd700' },
  { id: 'ldr_led',    name: 'LDR + LED',   icon: '💡', color: '#00ff88' },
  { id: 'bt_speaker', name: 'BT Speaker',  icon: '🔊', color: '#f472b6' },
];

// Slot order matches the 3×2 grid: col0=[ultrasonic,oled], col1=[touch,buzzer], col2=[ldr_led,bt_speaker]
const SLOT_IDS = ['ultrasonic','oled','touch','buzzer','ldr_led','bt_speaker'];

const MISSIONS = [
  { id:'m1', title:'Mission 1', name:'Distance Meter',
    desc:'Build a distance-measuring tool.',
    requires:['ultrasonic','oled'], hint:'Connect Ultrasonic + OLED' },
  { id:'m2', title:'Mission 2', name:'Smart Night-Light',
    desc:'Build a smart night-light that turns on in the dark.',
    requires:['ldr_led'], hint:'Connect LDR + LED cube' },
  { id:'m3', title:'Mission 3', name:'Burglar Alarm',
    desc:'Create a burglar alarm that beeps when something is close.',
    requires:['ultrasonic','buzzer'], hint:'Connect Ultrasonic + Buzzer' },
  { id:'m4', title:'Mission 4', name:'Touch-Triggered Speaker',
    desc:'Make a touch-controlled sound board.',
    requires:['touch','bt_speaker'], hint:'Connect Touch Sensor + Bluetooth Speaker' },
  { id:'m5', title:'Mission 5', name:'Glow Guardian',
    desc:'Build a night guardian that senses light and alerts you.',
    requires:['ldr_led','buzzer'], hint:'Connect LDR + LED and Buzzer' },
  { id:'m6', title:'Mission 6', name:'Interactive Display',
    desc:'Create an interactive display with sound feedback.',
    requires:['oled','bt_speaker'], hint:'Connect OLED Display + Bluetooth Speaker' },
  { id:'m7', title:'Mission 7', name:'Multisensor Alarm',
    desc:'Combine sensors for a powerful alarm response.',
    requires:['ultrasonic','touch','buzzer'], hint:'Connect Ultrasonic, Touch Sensor, and Buzzer' },
];

// ── STATE ─────────────────────────────────────
const state = {
  mode: 'sandbox',
  activeMission: null,
  completedMissions: new Set(),
  docked: {},          // cubeId → true (each slot accepts only its own cube)
  drag: null,
  sim: { distance: 50, brightness: 70 },
  gates: {
    and: { a: false, b: false },
    or:  { a: false, b: false },
    xor: { a: false, b: false },
  },
  intervals: {},
};

// ── DOM ───────────────────────────────────────
const boardEl       = document.getElementById('board');
const svgEl         = document.getElementById('circuit-svg');
const cubeListEl    = document.getElementById('cube-list');
const simPanelEl    = document.getElementById('sim-panel');
const puzzlePanel   = document.getElementById('puzzle-panel');
const missionListEl = document.getElementById('mission-list');
const missionDisp   = document.getElementById('mission-display');
const toastEl       = document.getElementById('toast');
const ghostEl       = document.getElementById('drag-ghost');

// ── AUDIO ─────────────────────────────────────
const actx = new (window.AudioContext || window.webkitAudioContext)();

function playClick() {
  const o = actx.createOscillator(), g = actx.createGain();
  o.connect(g); g.connect(actx.destination);
  o.frequency.setValueAtTime(900, actx.currentTime);
  o.frequency.exponentialRampToValueAtTime(400, actx.currentTime + 0.1);
  g.gain.setValueAtTime(0.25, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.12);
  o.start(); o.stop(actx.currentTime + 0.12);
}
function playBeep(freq = 880, dur = 0.15) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'square'; o.connect(g); g.connect(actx.destination);
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.12, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
  o.start(); o.stop(actx.currentTime + dur);
}
function playSuccess() {
  [523,659,784,1047].forEach((f,i) => setTimeout(() => playBeep(f, 0.18), i*100));
}

// ── INIT ──────────────────────────────────────
function init() {
  buildInventory();
  buildMissionList();
  setupModeButtons();
  setupSlotDropTargets();
  setupGateControls();
  setupCodeToggle();
  updateAll();
  requestAnimationFrame(() => requestAnimationFrame(drawCircuits));
}

function setupCodeToggle() {
  const toggleBtn = document.getElementById('toggle-code-btn');
  const showBtn = document.getElementById('show-code-btn');
  const codeSection = document.getElementById('hardware-code');
  const compactBar = document.getElementById('hardware-code-compact');
  if (!toggleBtn || !showBtn || !codeSection || !compactBar) return;

  toggleBtn.addEventListener('click', () => {
    codeSection.classList.add('hidden');
    compactBar.classList.remove('hidden');
  });

  showBtn.addEventListener('click', () => {
    codeSection.classList.remove('hidden');
    compactBar.classList.add('hidden');
  });
}

// ── INVENTORY ─────────────────────────────────
function buildInventory() {
  cubeListEl.innerHTML = '';
  CUBES.forEach(cube => {
    const el = document.createElement('div');
    el.className = 'cube-card';
    el.dataset.cubeId = cube.id;
    el.style.borderColor = cube.color + '55';
    el.innerHTML = `<span class="cube-icon">${cube.icon}</span><span class="cube-name">${cube.name}</span>`;
    setupDrag(el, cube.id);
    cubeListEl.appendChild(el);
  });
}

function refreshInventory() {
  document.querySelectorAll('.cube-card[data-cube-id]').forEach(el => {
    el.classList.toggle('in-use', !!state.docked[el.dataset.cubeId]);
  });
}

// ── DRAG & DROP ───────────────────────────────
function setupDrag(el, cubeId) {
  el.addEventListener('mousedown', e => startDrag(e, cubeId));
  el.addEventListener('touchstart', e => startDrag(e, cubeId), { passive: false });
}

function startDrag(e, cubeId) {
  if (state.docked[cubeId]) return;
  actx.resume();
  e.preventDefault();
  const cube = CUBES.find(c => c.id === cubeId);
  ghostEl.innerHTML = `<span class="cube-icon">${cube.icon}</span><span class="cube-name">${cube.name}</span>`;
  ghostEl.style.borderColor = cube.color;
  ghostEl.classList.remove('hidden');
  state.drag = { cubeId };
  document.querySelector(`.cube-card[data-cube-id="${cubeId}"]`).classList.add('dragging');
  moveGhost(e);
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onEnd);
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd);
}

function getXY(e) {
  return e.touches ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
                   : { x: e.clientX, y: e.clientY };
}

function moveGhost(e) {
  const { x, y } = getXY(e);
  ghostEl.style.left = x + 'px';
  ghostEl.style.top  = y + 'px';
}

function onMove(e) {
  e.preventDefault();
  moveGhost(e);
  const { x, y } = getXY(e);
  // Highlight matching slot
  SLOT_IDS.forEach(id => {
    const slot = document.getElementById('slot-' + id);
    if (!slot) return;
    const br = slot.getBoundingClientRect();
    const inside = x >= br.left && x <= br.right && y >= br.top && y <= br.bottom;
    const canDrop = inside && id === state.drag?.cubeId && !state.docked[id];
    slot.classList.toggle('snap-ready', canDrop);
  });
}

function onEnd(e) {
  document.removeEventListener('mousemove', onMove);
  document.removeEventListener('mouseup', onEnd);
  document.removeEventListener('touchmove', onMove);
  document.removeEventListener('touchend', onEnd);
  ghostEl.classList.add('hidden');
  document.querySelectorAll('.module-slot.snap-ready').forEach(s => s.classList.remove('snap-ready'));

  const { x, y } = getXY(e.changedTouches ? { changedTouches: e.changedTouches } : e);
  const cubeId = state.drag?.cubeId;
  document.querySelector(`.cube-card[data-cube-id="${cubeId}"]`)?.classList.remove('dragging');
  state.drag = null;

  if (!cubeId) return;
  // Find slot under cursor that matches this cube
  const slot = document.getElementById('slot-' + cubeId);
  if (!slot) return;
  const br = slot.getBoundingClientRect();
  const cx = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
  const cy = e.changedTouches ? e.changedTouches[0].clientY : e.clientY;
  if (cx >= br.left && cx <= br.right && cy >= br.top && cy <= br.bottom && !state.docked[cubeId]) {
    dock(cubeId);
  }
}

// ── DOCK / UNDOCK ─────────────────────────────
function dock(cubeId) {
  state.docked[cubeId] = true;
  playClick();
  renderSlot(cubeId);
  refreshInventory();
  drawCircuits();
  updateAll();
  checkMission();
}

function undock(cubeId) {
  delete state.docked[cubeId];
  renderSlot(cubeId);
  refreshInventory();
  drawCircuits();
  updateAll();
}

function renderSlot(cubeId) {
  const slot = document.getElementById('slot-' + cubeId);
  if (!slot) return;
  const cube = CUBES.find(c => c.id === cubeId);
  const statusEl = document.getElementById('status-' + cubeId);
  slot.querySelector('.slot-remove')?.remove();

  if (state.docked[cubeId]) {
    slot.classList.add('occupied');
    slot.style.borderColor = cube.color;
    slot.style.boxShadow = `0 0 14px ${cube.color}55`;
    if (statusEl) { statusEl.textContent = '✓ Connected'; statusEl.className = 'slot-status active'; }

    const btn = document.createElement('button');
    btn.className = 'slot-remove';
    btn.title = 'Disconnect';
    btn.textContent = '✕';
    btn.addEventListener('click', e => { e.stopPropagation(); undock(cubeId); });
    slot.appendChild(btn);

    // Animate component SVG
    animateComponent(cubeId, true);
  } else {
    slot.classList.remove('occupied');
    slot.style.borderColor = '';
    slot.style.boxShadow = '';
    if (statusEl) { statusEl.textContent = 'Empty — drag here'; statusEl.className = 'slot-status'; }
    animateComponent(cubeId, false);
  }
}

// ── COMPONENT ANIMATIONS ──────────────────────
function animateComponent(cubeId, active) {
  if (cubeId === 'ultrasonic') {
    document.querySelectorAll('.pulse-ring').forEach(r => {
      r.style.animationPlayState = active ? 'running' : 'paused';
      r.style.opacity = active ? '' : '0';
    });
  }
  if (cubeId === 'buzzer') {
    const core = document.getElementById('buzzer-core-svg');
    if (core) core.style.opacity = active ? '0.6' : '0.3';
  }
  if (cubeId === 'ldr_led') {
    const glow = document.getElementById('led-glow-svg');
    if (glow) glow.style.opacity = active ? '0.15' : '0.05';
  }
}

// ── SLOT DROP TARGETS (also allow dropping by clicking slot) ──
function setupSlotDropTargets() {
  SLOT_IDS.forEach(id => {
    const slot = document.getElementById('slot-' + id);
    if (!slot) return;
    // Allow click-to-dock when dragging
    slot.addEventListener('mouseenter', () => {
      if (state.drag?.cubeId === id && !state.docked[id]) slot.classList.add('snap-ready');
    });
    slot.addEventListener('mouseleave', () => slot.classList.remove('snap-ready'));
  });
}

function setupGateControls() {
  document.querySelectorAll('.gate-switch').forEach(btn => {
    btn.addEventListener('click', () => {
      const gate = btn.dataset.gate;
      const input = btn.dataset.input;
      if (!gate || !input) return;
      state.gates[gate][input] = !state.gates[gate][input];
      updateGateUI(gate);
      updateGateStates();
    });
  });
  ['and','or','xor'].forEach(updateGateUI);
}

function updateGateUI(gate) {
  const stateGate = state.gates[gate];
  if (!stateGate) return;
  ['a','b'].forEach(input => {
    const btn = document.querySelector(`.gate-switch[data-gate="${gate}"][data-input="${input}"]`);
    if (!btn) return;
    btn.textContent = `${input.toUpperCase()}: ${stateGate[input] ? '1' : '0'}`;
    btn.classList.toggle('on', stateGate[input]);
  });
  const led = document.getElementById(`gate-${gate}-led`);
  if (led) led.classList.toggle('on', getGateOutput(gate));
}

function getGateOutput(gate) {
  const g = state.gates[gate];
  if (!g) return false;
  if (gate === 'and') return g.a && g.b;
  if (gate === 'or') return g.a || g.b;
  if (gate === 'xor') return g.a !== g.b;
  return false;
}

// ── CIRCUIT SVG LINES ─────────────────────────
function drawCircuits() {
  svgEl.innerHTML = '';
  const boardBR = boardEl.getBoundingClientRect();

  // Draw lines between gate connectors and their two slots
  const pairs = [
    { top: 'ultrasonic', bot: 'oled',      gate: 'gate-and', color: '#00d4ff' },
    { top: 'touch',      bot: 'buzzer',    gate: 'gate-or',  color: '#ff6b35' },
    { top: 'ldr_led',    bot: 'bt_speaker',gate: 'gate-xor', color: '#00ff88' },
  ];

  pairs.forEach(({ top, bot, gate, color }) => {
    const topSlot  = document.getElementById('slot-' + top);
    const botSlot  = document.getElementById('slot-' + bot);
    const gateEl   = document.getElementById(gate);
    if (!topSlot || !botSlot || !gateEl) return;

    const active = getGateOutput(gate.replace('gate-', ''));
    const tBR = topSlot.getBoundingClientRect();
    const bBR = botSlot.getBoundingClientRect();
    const gBR = gateEl.getBoundingClientRect();

    const tx = tBR.left - boardBR.left + tBR.width / 2;
    const ty = tBR.bottom - boardBR.top;
    const bx = bBR.left - boardBR.left + bBR.width / 2;
    const by = bBR.top - boardBR.top;
    const gmy = gBR.top - boardBR.top + gBR.height / 2;

    // Top slot → gate
    drawLine(tx, ty, tx, gmy - 16, color, active);
    // Gate → bottom slot
    drawLine(bx, gmy + 16, bx, by, color, active);

    // Highlight gate connector
    gateEl.classList.toggle('active', !!active);
  });

  // Horizontal lines connecting columns (ESP32 backbone)
  const cols = [
    document.getElementById('col-0'),
    document.getElementById('col-1'),
    document.getElementById('col-2'),
  ];
  if (cols[0] && cols[1] && cols[2]) {
    const c0 = cols[0].getBoundingClientRect();
    const c1 = cols[1].getBoundingClientRect();
    const c2 = cols[2].getBoundingClientRect();
    const midY = c0.top - boardBR.top + (c0.height / 2);

    const x0 = c0.right - boardBR.left;
    const x1l = c1.left - boardBR.left;
    const x1r = c1.right - boardBR.left;
    const x2l = c2.left - boardBR.left;

    const a01 = state.docked['ultrasonic'] || state.docked['oled'] || state.docked['touch'] || state.docked['buzzer'];
    const a12 = state.docked['touch'] || state.docked['buzzer'] || state.docked['ldr_led'] || state.docked['bt_speaker'];

    drawLine(x0, midY, x1l, midY, '#00d4ff', a01);
    drawLine(x1r, midY, x2l, midY, '#00d4ff', a12);
  }
}

function drawLine(x1, y1, x2, y2, color, active) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  path.setAttribute('x1', x1); path.setAttribute('y1', y1);
  path.setAttribute('x2', x2); path.setAttribute('y2', y2);
  path.setAttribute('stroke', color);
  path.setAttribute('stroke-width', '1.5');
  path.classList.add('cline');
  if (!active) path.classList.add('off');
  else path.style.filter = `drop-shadow(0 0 3px ${color})`;
  svgEl.appendChild(path);
}

// ── LOGIC ENGINE ──────────────────────────────
function updateAll() {
  clearAllIntervals();
  renderSimPanel();
  updateGateStates();
  updateOledSvg();
  updateLedSvg();
}

function clearAllIntervals() {
  Object.values(state.intervals).forEach(clearInterval);
  state.intervals = {};
}

function updateGateStates() {
  const andActive = getGateOutput('and');
  styleGate('gate-and', andActive, '#00d4ff');

  const orActive = getGateOutput('or');
  styleGate('gate-or', orActive, '#ff6b35');

  const xorActive = getGateOutput('xor');
  styleGate('gate-xor', xorActive, '#00ff88');
}

function styleGate(id, active, color) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.opacity = active ? '1' : '0.35';
  const wires = el.querySelectorAll('.gate-wire');
  wires.forEach(w => { w.style.opacity = active ? '1' : '0.3'; });
}

function updateOledSvg() {
  const el = document.getElementById('oled-svg-text');
  if (!el) return;
  if (state.docked['ultrasonic'] && state.docked['oled']) {
    el.textContent = state.sim.distance + ' cm';
    el.style.fill = '#00ff88';
  } else {
    el.textContent = '-- cm';
    el.style.fill = '#7c3aed';
  }
}

function updateLedSvg() {
  const glow = document.getElementById('led-glow-svg');
  const r1 = document.getElementById('led-ray1');
  const r2 = document.getElementById('led-ray2');
  const on = state.docked['ldr_led'] && state.sim.brightness < 30;
  if (glow) glow.style.opacity = on ? '0.5' : '0.05';
  if (r1)   r1.style.opacity   = on ? '1'   : '0.2';
  if (r2)   r2.style.opacity   = on ? '1'   : '0.2';
}

// ── SIM PANEL WIDGETS ─────────────────────────
function renderSimPanel() {
  simPanelEl.innerHTML = '';
  const d = state.docked;

  if (d['ultrasonic'] && d['oled'])   addDistWidget();
  if (d['touch'] && d['buzzer'])      addTouchWidget();
  if (d['ldr_led'])                   addLDRWidget();
  if (d['ultrasonic'] && d['buzzer'] && !d['touch']) addAlarmWidget();
  if (d['bt_speaker'])                addSpeakerWidget();

  if (Object.keys(state.docked).length === 0) {
    simPanelEl.innerHTML = `<div class="widget" style="color:var(--muted);font-size:0.75rem;max-width:300px;">
      Drag component blocks from the inventory onto their matching slots above.</div>`;
  }
}

function addDistWidget() {
  const w = mkWidget('📡 Distance → OLED', true);
  w.innerHTML += `
    <input type="range" min="2" max="200" value="${state.sim.distance}" id="w-dist">
    <div class="oled-screen" id="w-oled">${state.sim.distance} cm</div>`;
  simPanelEl.appendChild(w);
  w.querySelector('#w-dist').addEventListener('input', e => {
    state.sim.distance = +e.target.value;
    w.querySelector('#w-oled').textContent = state.sim.distance + ' cm';
    updateOledSvg();
  });
  state.intervals.dist = setInterval(() => {
    const sl = w.querySelector('#w-dist'); if (!sl) return;
    const v = Math.max(2, Math.min(200, state.sim.distance + Math.round((Math.random()-0.5)*4)));
    w.querySelector('#w-oled').textContent = v + ' cm';
    updateOledSvg();
  }, 700);
}

function addTouchWidget() {
  const w = mkWidget('👆 Touch → 🔔 Buzzer', true);
  w.innerHTML += `
    <button class="touch-btn" id="w-touch">👆</button>
    <div class="buzzer-ring" id="w-buzz" style="margin-top:8px;">🔔</div>`;
  simPanelEl.appendChild(w);
  const btn = w.querySelector('#w-touch'), buz = w.querySelector('#w-buzz');
  const press = () => { btn.classList.add('pressed'); buz.classList.add('beeping'); playBeep(440, 0.2); };
  const rel   = () => { btn.classList.remove('pressed'); buz.classList.remove('beeping'); };
  btn.addEventListener('mousedown', press);
  btn.addEventListener('touchstart', e => { e.preventDefault(); press(); });
  btn.addEventListener('mouseup', rel);
  btn.addEventListener('mouseleave', rel);
  btn.addEventListener('touchend', rel);
}

function addLDRWidget() {
  const dark = state.sim.brightness < 30;
  const w = mkWidget('💡 LDR + LED', true);
  w.innerHTML += `
    <div class="widget-title">Room Brightness</div>
    <input type="range" min="0" max="100" value="${state.sim.brightness}" id="w-ldr">
    <div class="widget-value" id="w-lval">${state.sim.brightness}%</div>
    <div class="led-dot ${dark ? 'on' : ''}" id="w-led"></div>
    <div style="font-size:0.6rem;color:var(--muted);margin-top:3px;" id="w-lstat">
      ${dark ? '🟡 LED ON' : '⚫ LED OFF'}</div>`;
  simPanelEl.appendChild(w);
  w.querySelector('#w-ldr').addEventListener('input', e => {
    state.sim.brightness = +e.target.value;
    const dk = state.sim.brightness < 30;
    w.querySelector('#w-lval').textContent = state.sim.brightness + '%';
    w.querySelector('#w-led').classList.toggle('on', dk);
    w.querySelector('#w-lstat').textContent = dk ? '🟡 LED ON' : '⚫ LED OFF';
    updateLedSvg();
  });
}

function addAlarmWidget() {
  const w = mkWidget('🚨 Proximity Alarm', true);
  w.innerHTML += `
    <input type="range" min="2" max="200" value="${state.sim.distance}" id="w-alarm">
    <div class="widget-value" id="w-adist">${state.sim.distance} cm</div>
    <div class="buzzer-ring" id="w-abuzz" style="margin-top:6px;">🔔</div>
    <div style="font-size:0.6rem;margin-top:3px;" id="w-astat">Monitoring...</div>`;
  simPanelEl.appendChild(w);
  const upd = () => {
    const v = +w.querySelector('#w-alarm').value;
    state.sim.distance = v;
    w.querySelector('#w-adist').textContent = v + ' cm';
    const alarm = v < 40;
    w.querySelector('#w-abuzz').classList.toggle('beeping', alarm);
    const st = w.querySelector('#w-astat');
    st.textContent = alarm ? '⚠️ INTRUDER!' : 'Monitoring...';
    st.style.color = alarm ? 'var(--red)' : 'var(--muted)';
  };
  w.querySelector('#w-alarm').addEventListener('input', upd);
  state.intervals.alarm = setInterval(() => {
    if (!w.querySelector('#w-alarm')) return;
    if (state.sim.distance < 40) playBeep(660, 0.1);
  }, 500);
}

function addSpeakerWidget() {
  const w = mkWidget('🔊 BT Speaker', true);
  w.innerHTML += `
    <div class="spk-bars">
      ${[1,2,3,4,5].map(i=>`<div class="spk-bar" style="height:${4+i*4}px"></div>`).join('')}
    </div>
    <div style="font-size:0.6rem;color:var(--muted);margin-top:5px;">♪ Streaming...</div>`;
  simPanelEl.appendChild(w);
}

function mkWidget(title, active = false) {
  const w = document.createElement('div');
  w.className = 'widget' + (active ? ' active' : '');
  w.innerHTML = `<div class="widget-title">${title}</div>`;
  return w;
}

// ── PUZZLE MODE ───────────────────────────────
function buildMissionList() {
  missionListEl.innerHTML = '';
  MISSIONS.forEach(m => {
    const card = document.createElement('div');
    card.className = 'mission-card';
    card.dataset.mid = m.id;
    card.innerHTML = `
      <div class="mission-title">${m.title}: ${m.name}</div>
      <div class="mission-desc">${m.desc}</div>
      <div class="mission-req">${m.requires.map(r=>`<span class="req-tag">${CUBES.find(c=>c.id===r).icon} ${CUBES.find(c=>c.id===r).name}</span>`).join('')}</div>
      <div class="mission-status pending" id="mstat-${m.id}">⏳ Pending</div>`;
    card.addEventListener('click', () => selectMission(m.id));
    missionListEl.appendChild(card);
  });
}

function selectMission(id) {
  state.activeMission = id;
  const m = MISSIONS.find(x => x.id === id);
  missionDisp.textContent = `🎯 ${m.title}: ${m.hint}`;
  missionDisp.classList.remove('hidden');
  document.querySelectorAll('.mission-card').forEach(c => c.classList.toggle('active', c.dataset.mid === id));
  SLOT_IDS.forEach(id => { if (state.docked[id]) undock(id); });
  showToast(`🎯 ${m.title} — ${m.hint}`);
}

function checkMission() {
  if (state.mode !== 'puzzle' || !state.activeMission) return;
  const m = MISSIONS.find(x => x.id === state.activeMission);
  if (!m) return;
  if (m.requires.every(r => state.docked[r]) && !state.completedMissions.has(m.id)) {
    state.completedMissions.add(m.id);
    playSuccess();
    showToast(`✅ ${m.title} Complete! "${m.name}" built!`);
    document.getElementById('mstat-' + m.id).textContent = '✅ Completed!';
    document.getElementById('mstat-' + m.id).className = 'mission-status done';
    document.querySelector(`.mission-card[data-mid="${m.id}"]`).classList.replace('active','completed');
    state.activeMission = null;
    missionDisp.classList.add('hidden');
  }
}

// ── MODE BUTTONS ──────────────────────────────
function setupModeButtons() {
  document.getElementById('btn-sandbox').addEventListener('click', () => setMode('sandbox'));
  document.getElementById('btn-puzzle').addEventListener('click',  () => setMode('puzzle'));
}

function setMode(mode) {
  state.mode = mode;
  state.activeMission = null;
  missionDisp.classList.add('hidden');
  document.getElementById('btn-sandbox').classList.toggle('active', mode === 'sandbox');
  document.getElementById('btn-puzzle').classList.toggle('active',  mode === 'puzzle');
  puzzlePanel.classList.toggle('hidden', mode === 'sandbox');
  SLOT_IDS.forEach(id => { if (state.docked[id]) undock(id); });
  showToast(mode === 'sandbox' ? '🛠️ Sandbox — connect freely!' : '🧩 Puzzle Mode — pick a mission!');
}

// ── TOAST ─────────────────────────────────────
let _tt;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(_tt);
  _tt = setTimeout(() => toastEl.classList.remove('show'), 3000);
}

// ── RESIZE ────────────────────────────────────
window.addEventListener('resize', drawCircuits);

// ── START ─────────────────────────────────────
init();
