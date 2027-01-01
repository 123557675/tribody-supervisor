(() => {
  'use strict';

  const live = !new URLSearchParams(location.search).has('demo');
  const I18N = {
    zh: {
      appTitle: '监工台',
      newTask: '新建任务',
      remaining: '余量',
      roleHub: '协调派工',
      roleExec: '执行交付',
      roleGate: '按需顾问 · 3 Gates',
      orbitSub: 'Gemini ⇄ Codex 高频协作；仅触发 3 道关卡时唤醒 Claude 橙色光流',
      resetView: '重置视角',
      pauseMotion: '暂停运动',
      resumeMotion: '恢复运动',
      runDemo: 'Demo 演示',
      orbitHint: '单指/鼠标拖拽旋转 · 滚轮缩放 · 双击复位',
      queueTitle: '进行中与派工队列',
      dispatchTitle: 'Dispatch log'
    },
    en: {
      appTitle: 'Supervisor',
      newTask: 'New Task',
      remaining: 'Left',
      roleHub: 'Coordinate',
      roleExec: 'Execute',
      roleGate: 'Advisor · 3 Gates',
      orbitSub: 'High-freq Gemini ⇄ Codex loop; Claude wakes only on the 3 Gates',
      resetView: 'Reset View',
      pauseMotion: 'Pause Motion',
      runDemo: 'Run Demo',
      orbitHint: 'Drag to rotate · Scroll to zoom · Double-click to reset',
      queueTitle: 'Active & Dispatch Queue',
      dispatchTitle: 'Dispatch log'
    }
  };

  const GATE_NAME = {
    '01': '01 审美定调',
    '02': '02 攻克难题',
    '03': '03 监管审查'
  };

  const STATUS_LABEL = {
    running: '运行中',
    stuck: '卡住',
    review: '待拍板',
    done: '已完成'
  };

  const CIRC = 2 * Math.PI * 36; // 226.19

  const state = {
    lang: 'zh',
    mode: 'demo',
    env: null,
    codexTier: 'gpt-6.3-astra',
    persistentMode: true,
    quotas: { gemini: 82, codex: 68, claude: 62 },
    claudeTokenBars: 3, // out of 8 (low usage!)
    claudeAwakeUntil: 0,
    activeGate: null,
    filter: 'all',
    steerTargetId: null,
    motionPaused: false,
    demoRunning: false,
    reqSeq: 4,
    tasks: [
      {
        id: 'req-20261228-01',
        short: '任务一',
        title: 'Gemini: 重构核心数据管线与接口联调',
        owner: 'codex',
        codexTier: 'gpt-6.3-astra',
        persistent: true,
        media: 'bug-repro-voice.mp4',
        status: 'running',
        gates: ['02', '03'],
        steerNotes: ['已注入约束：保持旧版 /v2/feed 字段兼容'],
        updatedAt: new Date(Date.now() - 4 * 60000).toISOString()
      },
      {
        id: 'req-20261228-02',
        short: '任务二',
        title: 'Gemini: 自动化回归测试与边界用例校验',
        owner: 'codex',
        codexTier: 'gpt-6.2-sol',
        persistent: false,
        media: '',
        status: 'running',
        gates: ['03'],
        steerNotes: [],
        updatedAt: new Date(Date.now() - 9 * 60000).toISOString()
      },
      {
        id: 'req-20261228-03',
        short: '任务三',
        title: 'Gemini: 排查渲染异常并修复内存泄漏',
        owner: 'codex',
        codexTier: 'gpt-6.3-astra',
        persistent: true,
        media: 'ui-jitter-clip.mov',
        status: 'stuck',
        gates: ['02'],
        steerNotes: [],
        updatedAt: new Date(Date.now() - 18 * 60000).toISOString()
      },
      {
        id: 'req-20261228-04',
        short: '任务四',
        title: 'Gemini: 平板看板暗黑星环视觉定调',
        owner: 'codex',
        codexTier: 'gpt-6.2-sol',
        persistent: false,
        media: '',
        status: 'done',
        gates: ['01'],
        steerNotes: [],
        updatedAt: new Date(Date.now() - 32 * 60000).toISOString()
      }
    ],
    dispatchLogs: [
      {
        route: 'Antigravity → Codex',
        kind: 'to-codex',
        reqId: 'req-20261228-01',
        status: 'Persistent ∞ · 6.3 Astra',
        msg: '已挂载录屏 bug-repro-voice.mp4，开启持续模式自主迭代。',
        ts: new Date(Date.now() - 4 * 60000).toISOString()
      },
      {
        route: 'Antigravity → Codex',
        kind: 'to-codex',
        reqId: 'req-20261228-02',
        status: 'Thread active · 6.2 Sol',
        msg: '日常测试任务分流至 6.2 Sol，节省 6.3 旗舰配额。',
        ts: new Date(Date.now() - 9 * 60000).toISOString()
      },
      {
        route: 'Antigravity → Claude [Gate 01]',
        kind: 'to-claude',
        reqId: 'req-20261228-04',
        status: 'Gate passed · 休眠',
        msg: '仅传 2 张截图确认视觉定调后立即释放 Claude。',
        ts: new Date(Date.now() - 30 * 60000).toISOString()
      }
    ]
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  function updateSyncStamp() {
    $('syncStamp').textContent = 'Synced ' + new Date().toTimeString().slice(0, 8);
  }

  function setGauge(id, pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    $(id).style.strokeDashoffset = String(CIRC * (1 - clamped / 100));
  }

  function renderGauges() {
    setGauge('ringGemini', state.quotas.gemini);
    setGauge('ringCodex', state.quotas.codex);
    setGauge('ringClaude', state.quotas.claude);
    $('pctGemini').textContent = `${Math.round(state.quotas.gemini)}%`;
    $('pctCodex').textContent = `${Math.round(state.quotas.codex)}%`;
    $('pctClaude').textContent = `${Math.round(state.quotas.claude)}%`;

    const activeRun = state.tasks.filter((t) => t.status === 'running').length;
    $('geminiStat').textContent = `已派发 ${state.tasks.length} 单`;
    $('codexStat').textContent = `并行 Session ${activeRun}`;

    // Claude 8-bar token meter
    const meter = $('claudeTokenMeter');
    meter.innerHTML = Array.from({ length: 8 }, (_, i) =>
      `<span class="tok-bar ${i < state.claudeTokenBars ? 'on' : ''}"></span>`
    ).join('');

    const awake = Date.now() < state.claudeAwakeUntil;
    $('cardClaude').classList.toggle('active', awake);
    $('claudeStateCap').textContent = awake ? `过闸 ${state.activeGate || ''}` : '休眠省额';
    $('cardCodex').classList.toggle('active', activeRun > 0);
    $('cardGemini').classList.add('active');

    document.querySelectorAll('.gate-chip').forEach((btn) => {
      btn.classList.toggle('lit', awake && state.activeGate === btn.dataset.gate);
    });

    $('legendCodexTier').textContent = state.codexTier === 'gpt-6.3-astra' ? '6.3 Astra' : '6.2 Sol';
    $('legendPersist').textContent = state.persistentMode ? '∞' : '';
  }

  function renderQueue() {
    const all = state.tasks.length;
    const run = state.tasks.filter((t) => t.status === 'running').length;
    const stuck = state.tasks.filter((t) => t.status === 'stuck').length;
    const rev = state.tasks.filter((t) => t.status === 'review').length;
    const done = state.tasks.filter((t) => t.status === 'done').length;

    $('cntAll').textContent = all;
    $('cntRun').textContent = run;
    $('cntStuck').textContent = stuck;
    $('cntReview').textContent = rev;
    $('cntDone').textContent = done;

    const list = state.tasks.filter((t) => state.filter === 'all' || t.status === state.filter);
    const box = $('taskQueue');
    if (!list.length) {
      box.innerHTML = `<div class="mini-note" style="text-align:center;padding:24px 0;">当前筛选下暂无任务</div>`;
      return;
    }

    box.innerHTML = list.map((t) => {
      const tierCls = t.codexTier === 'gpt-6.3-astra' ? 'astra' : 'sol';
      const tierLabel = t.codexTier === 'gpt-6.3-astra' ? '6.3 Astra' : '6.2 Sol';
      const otherTier = t.codexTier === 'gpt-6.3-astra' ? '6.2 Sol' : '6.3 Astra';
      const steerHtml = t.steerNotes.map((n) =>
        `<div class="q-steer-note">∞ ${escapeHtml(n)}</div>`
      ).join('');
      const mediaTag = t.media ? `<span class="tag media">🎬 ${escapeHtml(t.media)}</span>` : '';
      const persistTag = t.persistent ? `<span class="tag persist">∞ 持续模式</span>` : '';
      const gateTag = t.gates.length ? `<span class="tag">Gates: ${t.gates.join('/')}</span>` : '';

      return `
        <div class="q-card ${t.status}">
          <div class="q-top">
            <span class="q-title">${escapeHtml(t.title)}</span>
            <span class="q-badge ${t.status}">${STATUS_LABEL[t.status] || t.status}</span>
          </div>
          <div class="q-meta">
            <span class="tag">${t.id}</span>
            <span class="tag ${tierCls}">${tierLabel}</span>
            ${persistTag}
            ${mediaTag}
            ${gateTag}
          </div>
          ${steerHtml}
          <div class="q-actions">
            ${t.status !== 'done' ? `<button class="act-btn steer" data-act="steer" data-id="${t.id}">∞ 途中插话</button>` : ''}
            <button class="act-btn" data-act="toggleTier" data-id="${t.id}">⇄ 切 ${otherTier}</button>
            <button class="act-btn gate" data-act="gate02" data-id="${t.id}">请 Claude 过闸</button>
            ${t.status !== 'done' ? `<button class="act-btn" data-act="complete" data-id="${t.id}">✓ 放行完成</button>` : ''}
          </div>
        </div>`;
    }).join('');
  }

  function renderDispatchLog() {
    $('dispatchCount').textContent = `${state.dispatchLogs.length} 条记录`;
    const box = $('dispatchLog');
    box.innerHTML = state.dispatchLogs.map((l) => `
      <div class="d-row">
        <div class="d-row-top">
          <span class="d-route ${l.kind}">${escapeHtml(l.route)}</span>
          <span class="d-req">${escapeHtml(l.reqId)}</span>
        </div>
        <div class="d-msg">${escapeHtml(l.msg)}</div>
        <div class="d-row-foot">
          <span>${escapeHtml(l.status)}</span>
          <span>${escapeHtml(l.ts)}</span>
        </div>
      </div>`).join('');
  }

  function pushDispatch(route, kind, reqId, status, msg) {
    state.dispatchLogs.unshift({
      route, kind, reqId, status, msg,
      ts: new Date().toISOString()
    });
    if (state.dispatchLogs.length > 40) state.dispatchLogs.pop();
    renderDispatchLog();
    updateSyncStamp();
  }

  function wakeClaudeGate(gateCode, reqId, reason) {
    state.activeGate = gateCode;
    state.claudeAwakeUntil = Date.now() + 5500;
    state.claudeTokenBars = Math.min(8, state.claudeTokenBars + 1);
    state.quotas.claude = Math.max(12, state.quotas.claude - 2);
    pushDispatch(
      `Antigravity → Claude [Gate ${gateCode}]`,
      'to-claude',
      reqId || 'gate-' + gateCode,
      `Gate ${gateCode} active · 精简上下文`,
      reason || `触发 ${GATE_NAME[gateCode]}，仅传入关键 diff 与摘要，处理后立即回到休眠。`
    );
    renderGauges();
    toast(`已唤醒 Claude · ${GATE_NAME[gateCode]}`);
    setTimeout(() => renderGauges(), 5700);
  }

  function saveStateToServer() {} // 演示仅保留在当前页面

  async function loadEnv() {
    try {
      const r = await fetch('/api/status');
      if (r.ok) state.env = await r.json();
    } catch {
      state.env = null;
    }
    const env = state.env;
    if (env) {
      $('lanIpText').textContent = live?(env.channel?'手机端':'手机连接'):`${env.lanIp}:${env.port}`;
      $('lanStatusLabel').textContent = env.channel==='cloud'?'免费浏览器':env.channel==='remote'?'Tailscale':env.channel==='lan'?'局域网':'电脑端';
      ['gemini', 'codex', 'claude'].forEach((k) => {
        const cap = k[0].toUpperCase() + k.slice(1);
        const dot = $(`cliDot${cap}`);
        const ok = env.tools?.[k]?.installed;
        if(!dot)return;
        dot.textContent = ok ? '已检测' : '未安装';
        dot.classList.toggle('ok', Boolean(ok));
      });
      const list = $('envList');
      list.innerHTML = ['gemini', 'codex', 'node'].map((k) => {
        const info = env.tools[k];
        if (!info) return '';
        return `
          <div class="env-item">
            <div>
              <div class="env-item-name">${k}${info.version ? ` (${escapeHtml(info.version)})` : ''}</div>
              <div class="env-item-note">${escapeHtml(info.path || info.note || '')}</div>
            </div>
            <span class="env-pill ${info.installed ? 'ok' : 'miss'}">${info.installed ? '已检测' : '未安装'}</span>
          </div>`;
      }).join('');
    }
    updateSyncStamp();
  }

  async function loadRules() {
    try {
      const r = await fetch('/api/rules');
      if (r.ok) {
        const d = await r.json();
        $('rulesEditor').value = d.content || '';
      }
    } catch {}
  }

  function applyLang() {
    const dict = I18N[state.lang];
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.dataset.i18n;
      if (dict[k]) el.textContent = dict[k];
    });
    $('orbitPauseBtn').textContent = state.motionPaused ? dict.resumeMotion : dict.pauseMotion;
  }

  // ---- Demo Sequence ----
  async function runOrbitDemo() {
    if (state.demoRunning) return;
    state.demoRunning = true;
    const reqId = `req-20261228-${String(++state.reqSeq).padStart(2, '0')}`;
    const newTask = {
      id: reqId,
      short: `任务${state.reqSeq}`,
      title: 'Gemini: 跨仓依赖迁移与异常恢复测试',
      owner: 'codex',
      codexTier: 'gpt-6.3-astra',
      persistent: true,
      media: 'bug-repro-voice.mp4',
      status: 'running',
      gates: ['02', '03'],
      steerNotes: [],
      updatedAt: new Date().toISOString()
    };
    state.tasks.unshift(newTask);
    state.quotas.gemini = Math.max(10, state.quotas.gemini - 1.5);
    pushDispatch('Antigravity → Codex', 'to-codex', reqId, 'Persistent ∞ · 6.3 Astra', '翻译需求并挂载录屏附件，派发 Codex 6.3 Astra 长时自主执行。');
    renderQueue();
    renderGauges();
    toast('Demo 1/4：Gemini 已派单给 Codex 6.3 Astra');

    await sleep(2200);
    newTask.steerNotes.push('途中插话：忽略 legacy/ 目录，仅重构 src/ 下的异步队列');
    pushDispatch('User → Codex [Steer ∞]', 'to-codex', reqId, 'Steered mid-run', '持续模式接收新约束，原目标未丢失。');
    renderQueue();
    toast('Demo 2/4：∞ 持续模式已注入途中约束');

    await sleep(2200);
    newTask.status = 'review';
    wakeClaudeGate('02', reqId, 'Codex 遇到并发死锁疑难，仅传 28 行栈摘要唤醒 Claude 02 攻克难题。');
    renderQueue();

    await sleep(2600);
    newTask.status = 'done';
    state.quotas.codex = Math.max(10, state.quotas.codex - 3);
    pushDispatch('Codex → Antigravity', 'to-gemini', reqId, 'Completed · 回归通过', '已按 Claude 建议修复死锁并完成测试，Claude 自动回落休眠。');
    renderQueue();
    renderGauges();
    saveStateToServer();
    toast('Demo 完成：Claude 仅唤醒 1 次，省额闭环跑通 ✓');
    state.demoRunning = false;
  }

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  // ---- Interactive 3D Three-Body Orbit Canvas ----
  const canvas = $('orbitCanvas');
  const ctx = canvas.getContext('2d');
  const cam = { rotY: -0.25, rotX: 0.32, zoom: 1, dragging: false, lx: 0, ly: 0 };
  let simTime = 0;

  const stars = Array.from({ length: 110 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: Math.random() * 1.3 + 0.3,
    a: Math.random() * 0.55 + 0.15
  }));

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(200, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function project(x, y, z, w, h) {
    // Rotate Y
    const cy = Math.cos(cam.rotY), sy = Math.sin(cam.rotY);
    let x1 = x * cy - z * sy;
    let z1 = x * sy + z * cy;
    // Rotate X
    const cx = Math.cos(cam.rotX), sx = Math.sin(cam.rotX);
    let y2 = y * cx - z1 * sx;
    let z2 = y * sx + z1 * cx;

    const fov = 560 * cam.zoom;
    const dist = 540;
    const scale = fov / Math.max(120, dist + z2) * Math.min(1,w/535);
    return {
      sx: w / 2 + x1 * scale,
      sy: h / 2 + y2 * scale,
      scale,
      z: z2
    };
  }

  function drawArcFlow(p1, p2, ctrlY, color, count, speed, alpha, w, h) {
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2 + ctrlY;
    const mz = (p1.z + p2.z) / 2;

    const sp1 = project(p1.x, p1.y, p1.z, w, h);
    const sp2 = project(p2.x, p2.y, p2.z, w, h);
    const sm = project(mx, my, mz, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sp1.sx, sp1.sy);
    ctx.quadraticCurveTo(sm.sx, sm.sy, sp2.sx, sp2.sy);
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * 0.45;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Flowing light particles
    for (let i = 0; i < count; i++) {
      const t = ((simTime * speed + i / count) % 1 + 1) % 1;
      const omt = 1 - t;
      const px = omt * omt * sp1.sx + 2 * omt * t * sm.sx + t * t * sp2.sx;
      const py = omt * omt * sp1.sy + 2 * omt * t * sm.sy + t * t * sp2.sy;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOrbitRing(rx, rz, tiltX, tiltZ, color, alpha, w, h) {
    ctx.save();
    ctx.beginPath();
    const steps = 90;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.cos(a) * rx;
      const z = Math.sin(a) * rz;
      const y = Math.sin(a) * tiltX + Math.cos(a) * tiltZ;
      const p = project(x, y, z, w, h);
      if (i === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  function drawSphereNode(pos, radius, color, coreColor, title, sub, glowStrength, showInfinity, w, h) {
    const p = project(pos.x, pos.y, pos.z, w, h);
    const r = radius * p.scale;

    ctx.save();
    // Outer halo
    const grad = ctx.createRadialGradient(p.sx, p.sy, r * 0.2, p.sx, p.sy, r * 2.8);
    grad.addColorStop(0, coreColor);
    grad.addColorStop(0.38, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = glowStrength;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, r * 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Sphere body
    ctx.globalAlpha = 1;
    const bodyGrad = ctx.createRadialGradient(p.sx - r * 0.35, p.sy - r * 0.35, r * 0.1, p.sx, p.sy, r);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.28, coreColor);
    bodyGrad.addColorStop(1, color);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
    ctx.fill();

    // Persistent Mode ∞ ring around Codex
    if (showInfinity) {
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(p.sx, p.sy, r * 1.65, r * 0.56, -0.35 + Math.sin(simTime * 0.8) * 0.08, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Label
    ctx.font = `700 ${Math.max(11, Math.round(13 * p.scale))}px -apple-system, "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(title, p.sx, p.sy + r + 17);
    ctx.font = `500 ${Math.max(9.5, Math.round(10.5 * p.scale))}px ui-monospace, sans-serif`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(sub, p.sx, p.sy + r + 31);
    ctx.restore();
  }

  function renderOrbit() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    // Background stars
    for (const s of stars) {
      ctx.fillStyle = `rgba(210, 225, 255, ${s.a * (0.7 + 0.3 * Math.sin(simTime * 1.5 + s.x * 20))})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Orbital rings (Three-body armillary sphere feel)
    drawOrbitRing(220, 145, 26, -12, '#4ea8ff', 0.24, w, h);
    drawOrbitRing(195, 195, -42, 34, '#22d396', 0.16, w, h);
    drawOrbitRing(148, 120, 74, 24, '#f08a5d', Date.now() < state.claudeAwakeUntil ? 0.36 : 0.12, w, h);

    // Core 3-body positions
    const geminiPos = { x: -82, y: 26, z: 32 };
    const codexPos = { x: 132, y: 34, z: -26 };
    const claudePos = { x: 8, y: -96, z: -48 };

    const claudeAwake = Date.now() < state.claudeAwakeUntil;

    // Never show live traffic for an idle, stale or disconnected queue.
    const executing = live && Date.now() < state.activeUntil ? state.activeModel : null;
    const showGemini = !live || executing === 'gemini';
    const showCodex = !live || executing === 'codex';
    drawArcFlow(geminiPos, codexPos, -34, '#4ea8ff', showGemini ? 3 : 0, 0.42, showGemini ? 0.9 : 0.24, w, h);
    drawArcFlow(codexPos, geminiPos, 32, '#22d396', showCodex ? 2 : 0, 0.36, showCodex ? 0.85 : 0.24, w, h);

    // Selective Claude Gate arcs
    drawArcFlow(geminiPos, claudePos, -24, '#f08a5d', live ? 0 : claudeAwake ? 3 : 1, claudeAwake ? 0.52 : 0.15, claudeAwake ? 0.95 : 0.22, w, h);
    drawArcFlow(codexPos, claudePos, -22, '#f08a5d', live ? 0 : claudeAwake ? 2 : 0, 0.48, claudeAwake ? 0.9 : 0.18, w, h);

    // Orbiting task satellites
    const satTasks = state.tasks.slice(0, 6);
    satTasks.forEach((t, idx) => {
      const ang = (!live || (executing && t.status === "running") ? simTime : 0) * 0.32 + (idx / Math.max(1, satTasks.length)) * Math.PI * 2;
      const sx = Math.cos(ang) * 212;
      const sz = Math.sin(ang) * 140;
      const sy = Math.sin(ang) * 24 - Math.cos(ang) * 12;
      const p = project(sx, sy, sz, w, h);
      const col = t.status === 'stuck' ? '#fbbf24' : t.status === 'review' ? '#f08a5d' : t.status === 'done' ? '#4ea8ff' : '#22d396';

      ctx.save();
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 4.2 * p.scale, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.fill();

      ctx.font = `600 ${Math.max(10, Math.round(10.5 * p.scale))}px -apple-system, "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = 'rgba(235, 242, 255, 0.88)';
      const label=t.short || t.id
      const labelW=ctx.measureText(label).width
      const right=p.sx+labelW+12>w
      ctx.textAlign=right?'right':'left'
      ctx.fillText(label,right?Math.max(labelW+4,p.sx-8):Math.max(4,p.sx+8),p.sy+3)
      ctx.restore();
    });

    // Depth-sort spheres
    const nodes = [
      { pos: geminiPos, r: 22, col: '#1d4ed8', core: '#7cc4ff', title: 'Gemini', sub: live?(state.geminiRole||'文献阅读 · 写作'):'协调派工 · HUB', glow: 0.72, inf: false },
      { pos: codexPos, r: 20, col: '#059669', core: '#5ef2c0', title: 'Codex', sub: live?(state.codexRole||'规划 · 审核'):state.codexTier === 'gpt-6.3-astra' ? '6.3 Astra' : '6.2 Sol', glow: 0.72, inf: state.persistentMode },
      { pos: claudePos, r: 17, col: '#c2410c', core: '#ffb088', title: 'Claude', sub: live?'预留 · 未接入':claudeAwake ? `GATE ${state.activeGate}` : '休眠省额 · 3 Gates', glow: claudeAwake ? 1.0 : 0.3, inf: false }
    ].sort((a, b) => project(b.pos.x, b.pos.y, b.pos.z, w, h).z - project(a.pos.x, a.pos.y, a.pos.z, w, h).z);

    nodes.forEach((n) => drawSphereNode(n.pos, n.r, n.col, n.core, n.title, n.sub, n.glow, n.inf, w, h));

    if (!state.motionPaused) simTime += 0.016;
    requestAnimationFrame(renderOrbit);
  }

  function bindOrbitPointer() {
    const wrap = $('canvasWrap');
    const fingers = new Map();
    let pinch=0, lastTap=0, moved=false;
    function distance(){
      const [a,b]=Array.from(fingers.values())
      return Math.hypot(a.x-b.x,a.y-b.y)
    }
    wrap.addEventListener('pointerdown',e=>{
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
      moved=fingers.size>1
      if(fingers.size===2)pinch=distance()
      wrap.setPointerCapture(e.pointerId)
    })
    wrap.addEventListener('pointermove',e=>{
      const last=fingers.get(e.pointerId)
      if(!last)return
      const dx=e.clientX-last.x,dy=e.clientY-last.y
      if(Math.abs(dx)+Math.abs(dy)>1)moved=true
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
      if(fingers.size===2){
        const d=distance()
        if(pinch>0)cam.zoom=Math.max(.65,Math.min(1.55,cam.zoom*d/pinch))
        pinch=d
      }else if(fingers.size===1){
        cam.rotY+=dx*.007
        cam.rotX=Math.max(-.9,Math.min(1.05,cam.rotX+dy*.006))
      }
    })
    for(const key of ['pointerup','pointercancel','lostpointercapture'])wrap.addEventListener(key,e=>{
      if(!fingers.delete(e.pointerId))return
      if(key==='pointerup'&&e.pointerType==='touch'&&!moved&&!fingers.size){
        if(Date.now()-lastTap<320)Object.assign(cam,{rotY:-.25,rotX:.32,zoom:1})
        lastTap=Date.now()
      }
    })
    new ResizeObserver(resizeCanvas).observe(wrap)
    wrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      cam.zoom = Math.max(0.65, Math.min(1.55, cam.zoom - e.deltaY * 0.0008));
    }, { passive: false });
    wrap.addEventListener('dblclick', () => {
      cam.rotY = -0.25; cam.rotX = 0.32; cam.zoom = 1;
    });
  }

  // ---- Events ----
  function bindEvents() {
    $('lanBadge').addEventListener('click', () => {
      document.querySelector('[data-dtab="env"]').click();
      toast('仅本机访问，演示不调用模型');
    });

    $('langToggleBtn').addEventListener('click', () => {
      state.lang = state.lang === 'zh' ? 'en' : 'zh';
      applyLang();
    });

    $('refreshBtn').addEventListener('click', () => {
      loadEnv();
      loadRules();
      toast('已刷新本机 CLI 与规则状态');
    });

    $('modeToggleBtn').onclick=()=>location.search='';
    $('modeText').textContent='演示中 · 返回真实队列';
    // Codex 6.3 tier switch
    document.querySelectorAll('.tier-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tier-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.codexTier = btn.dataset.tier;
        renderGauges();
        toast(`默认执行档位已切换为 ${state.codexTier}`);
      });
    });

    $('persistToggle').addEventListener('click', () => {
      state.persistentMode = !state.persistentMode;
      $('persistToggle').classList.toggle('active', state.persistentMode);
      renderGauges();
      toast(state.persistentMode ? '已开启 Codex 6.3 持续模式 (∞)' : '已关闭持续模式，改用单次执行');
    });

    // Manual Claude 3 Gates
    document.querySelectorAll('.gate-chip').forEach((chip) => {
      chip.addEventListener('click', () => wakeClaudeGate(chip.dataset.gate));
    });

    $('orbitResetBtn').addEventListener('click', () => {
      cam.rotY = -0.25; cam.rotX = 0.32; cam.zoom = 1;
    });
    $('orbitPauseBtn').addEventListener('click', () => {
      state.motionPaused = !state.motionPaused;
      applyLang();
    });
    $('orbitDemoBtn').addEventListener('click', runOrbitDemo);

    // Filter bar
    document.querySelectorAll('.f-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.f-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.filter = btn.dataset.filter;
        renderQueue();
      });
    });

    // Task Queue actions
    $('taskQueue').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const t = state.tasks.find((x) => x.id === btn.dataset.id);
      if (!t) return;
      const act = btn.dataset.act;
      if (act === 'steer') {
        state.steerTargetId = t.id;
        $('steerTargetInfo').textContent = `目标任务：${t.id} · ${t.title}`;
        $('steerInput').value = '';
        $('steerBackdrop').classList.remove('hidden');
      } else if (act === 'toggleTier') {
        t.codexTier = t.codexTier === 'gpt-6.3-astra' ? 'gpt-6.2-sol' : 'gpt-6.3-astra';
        pushDispatch('Antigravity → Codex', 'to-codex', t.id, `Switched · ${t.codexTier}`, `已动态切换该任务模型至 ${t.codexTier}`);
        renderQueue();
      } else if (act === 'gate02') {
        t.status = 'review';
        wakeClaudeGate('02', t.id, `任务「${t.short}」请求 Claude 02 攻克难题，仅传入关键卡点证据。`);
        renderQueue();
      } else if (act === 'complete') {
        t.status = 'done';
        pushDispatch('Codex → Antigravity', 'to-gemini', t.id, 'Completed · 人类放行', `任务「${t.short}」已确认完成交付。`);
        renderQueue();
        renderGauges();
        saveStateToServer();
      }
    });

    // New Task Modal
    const closeNew = () => $('modalBackdrop').classList.add('hidden');
    $('newTaskBtn').addEventListener('click', () => {
      $('newTitle').value = '';
      $('modalBackdrop').classList.remove('hidden');
    });
    $('closeModalBtn').addEventListener('click', closeNew);
    $('cancelModalBtn').addEventListener('click', closeNew);
    $('submitTaskBtn').addEventListener('click', async () => {
      const title = $('newTitle').value.trim();
      if (!title) { toast('请先输入任务标题'); return; }
      const codexTier = $('newCodexTier').value;
      const media = $('newMedia').value;
      const persistent = $('newPersist').checked;
      const gates = Array.from(document.querySelectorAll('.new-gate:checked')).map((i) => i.value);
      const reqId = `req-20261228-${String(++state.reqSeq).padStart(2, '0')}`;

      const task = {
        id: reqId,
        short: `任务${state.reqSeq}`,
        title: `Gemini: ${title}`,
        owner: 'codex',
        codexTier,
        persistent,
        media,
        status: 'running',
        gates,
        steerNotes: [],
        updatedAt: new Date().toISOString()
      };
      state.tasks.unshift(task);
      pushDispatch(
        'Antigravity → Codex',
        'to-codex',
        reqId,
        `${persistent ? 'Persistent ∞ · ' : ''}${codexTier}`,
        `已派发「${title}」${media ? `（附带音视频 ${media}）` : ''}。`
      );
      closeNew();
      renderQueue();
      renderGauges();
      saveStateToServer();

      toast('仅演示，未调用模型');
    });

    // Steer Modal
    const closeSteer = () => $('steerBackdrop').classList.add('hidden');
    $('closeSteerBtn').addEventListener('click', closeSteer);
    $('cancelSteerBtn').addEventListener('click', closeSteer);
    $('submitSteerBtn').addEventListener('click', () => {
      const note = $('steerInput').value.trim();
      const t = state.tasks.find((x) => x.id === state.steerTargetId);
      if (!t || !note) { toast('请输入要注入的约束'); return; }
      t.steerNotes.push(`途中插话：${note}`);
      t.status = 'running';
      pushDispatch('User → Codex [Steer ∞]', 'to-codex', t.id, 'Steered mid-run', note);
      closeSteer();
      renderQueue();
      saveStateToServer();
      toast('约束已注入当前运行中的 Session');
    });

    // Drawer tabs
    document.querySelectorAll('.d-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.d-tab').forEach((x) => x.classList.remove('active'));
        document.querySelectorAll('.d-panel').forEach((x) => x.classList.remove('active'));
        tab.classList.add('active');
        $(`dtab-${tab.dataset.dtab}`).classList.add('active');
      });
    });

    $('saveRulesBtn').disabled=true;
    $('rulesEditor').readOnly=true;
    // Copy commands
    document.querySelectorAll('.copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copy);
          toast('命令已复制');
        } catch {
          toast('复制失败，请手动选中复制');
        }
      });
    });

    window.addEventListener('resize', resizeCanvas);
  }

  resizeCanvas();
  bindOrbitPointer();
  if(live){
    window.startLive({state,$,escapeHtml,toast,setGauge,applyLang,I18N,renderDispatchLog,loadEnv,loadRules,updateSyncStamp,resizeCanvas,cam});
    requestAnimationFrame(renderOrbit);
    return;
  }
  bindEvents();
  renderGauges();
  renderQueue();
  renderDispatchLog();
  loadEnv();
  loadRules();
  requestAnimationFrame(renderOrbit);
})();

