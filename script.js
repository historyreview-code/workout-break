/* =====================================================
 * 工间健身操 · 跟着小橘动起来
 * 游戏逻辑 + Web Audio 合成配乐
 * ===================================================== */

/* ---------------- 动作数据 ---------------- */
const MOVES = [
  { id: 'sway',    name: '热身摇摆', desc: '左右摇摆身体，唤醒全身',   duration: 20 },
  { id: 'neck',    name: '颈部伸展', desc: '缓慢侧倾，缓解颈椎疲劳',   duration: 25 },
  { id: 'shoulder',name: '肩部环绕', desc: '手臂画圈，放松肩颈',       duration: 25 },
  { id: 'chest',   name: '扩胸运动', desc: '双臂打开，舒展胸腔',       duration: 25 },
  { id: 'twist',   name: '转体运动', desc: '左右转体，活动腰部',       duration: 25 },
  { id: 'arms-up', name: '手臂上举', desc: '向上伸展，拉伸侧腰',       duration: 25 },
  { id: 'march',   name: '原地踏步', desc: '轻快踏步，提升心率',       duration: 30 },
  { id: 'squat',   name: '活力深蹲', desc: '缓慢下蹲，锻炼腿部',       duration: 25 },
  { id: 'breathe', name: '放松呼吸', desc: '深呼吸，放松身心',         duration: 20 },
];

const ENCOURAGEMENTS = [
  '加油！', '坚持住！', '做得漂亮！', '跟着节奏～', '你是最棒的！',
  '放松～深呼吸', '保持微笑！', '动起来！', '元气满满！', '再坚持一下！',
];

const PRAISES = [
  '你坚持完成了整套工间操，太棒了！',
  '久坐克星就是你！身体感谢你～',
  '元气已充满，继续高效工作吧！',
  '完美！记得每小时都动一动哦～',
];

/* ---------------- 音频引擎 ---------------- */
const AudioEngine = {
  ctx: null,
  master: null,
  musicGain: null,
  sfxGain: null,
  musicOn: true,
  playing: false,
  tempo: 120,
  step: 0,          // 当前 8 分音符步序号
  nextTime: 0,
  timerId: null,
  noiseBuf: null,

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 1;
    this.musicGain.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 1;
    this.sfxGain.connect(this.master);

    // 噪声缓冲（鼓点用）
    const len = this.ctx.sampleRate * 0.5;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  },

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); },

  freq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); },

  /* ---- 配乐：8 小节欢快循环 ---- */
  // [midi, 拍数]
  MELODY: [
    [76,1],[79,1],[81,1],[79,1],   // E5 G5 A5 G5
    [76,1],[72,1],[74,1],[76,1],   // E5 C5 D5 E5
    [77,1],[81,1],[79,1],[77,1],   // F5 A5 G5 F5
    [76,1],[74,1],[76,1],[72,1],   // E5 D5 E5 C5
    [76,1],[79,1],[81,1],[84,1],   // E5 G5 A5 C6
    [81,1],[79,1],[76,1],[79,1],   // A5 G5 E5 G5
    [77,1],[76,1],[74,1],[77,1],   // F5 E5 D5 F5
    [76,1],[74,1],[72,2],          // E5 D5 C5-
  ],
  BASS: [
    [48,2],[48,2],  // C3
    [43,2],[43,2],  // G2
    [45,2],[45,2],  // A2
    [43,2],[43,2],  // G2
    [41,2],[41,2],  // F2
    [43,2],[43,2],  // G2
    [48,2],[48,2],  // C3
    [43,2],[48,2],  // G2 C3
  ],

  buildEvents(score) {
    // 把 [midi, 拍] 序列转成 { step: [ {midi, durSteps} ] }
    const events = {};
    let step = 0;
    for (const [midi, beats] of score) {
      const durSteps = Math.round(beats * 2);
      (events[step] = events[step] || []).push({ midi, durSteps });
      step += durSteps;
    }
    return events;
  },

  startMusic() {
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.06;
    this.melodyEvents = this.buildEvents(this.MELODY);
    this.bassEvents = this.buildEvents(this.BASS);
    this.timerId = setInterval(() => this.scheduler(), 25);
  },

  stopMusic() {
    this.playing = false;
    if (this.timerId) { clearInterval(this.timerId); this.timerId = null; }
  },

  scheduler() {
    if (!this.playing) return;
    const stepDur = 60 / this.tempo / 2; // 8 分音符时长
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      if (this.musicOn) this.playStep(this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % 64;
    }
  },

  playStep(step, t, stepDur) {
    // 旋律
    const m = this.melodyEvents[step];
    if (m) for (const n of m) this.tone(this.freq(n.midi), t, n.durSteps * stepDur * 0.92, 'triangle', 0.32);
    // 贝斯
    const b = this.bassEvents[step];
    if (b) for (const n of b) this.tone(this.freq(n.midi), t, n.durSteps * stepDur * 0.9, 'sine', 0.3);
    // 鼓点：每拍(2步)底鼓/军鼓，每步踩镲
    const beat = step % 8; // 一小节 8 步
    if (beat === 0 || beat === 4) this.kick(t);
    if (beat === 2 || beat === 6) this.snare(t);
    this.hat(t, beat % 2 === 1 ? 0.09 : 0.05);
  },

  tone(freq, t, dur, type, vol, dest) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(dest || this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  },

  kick(t) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(this.musicGain);
    osc.start(t); osc.stop(t + 0.16);
  },

  hat(t, vol) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 7000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(f).connect(g).connect(this.musicGain);
    src.start(t); src.stop(t + 0.05);
  },

  snare(t) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(f).connect(g).connect(this.musicGain);
    src.start(t); src.stop(t + 0.1);
  },

  /* ---- 音效 ---- */
  beep(freq = 880, dur = 0.12) {
    if (!this.ctx) return;
    this.tone(freq, this.ctx.currentTime, dur, 'square', 0.18, this.sfxGain);
  },

  chime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(this.freq(76), t, 0.18, 'triangle', 0.3, this.sfxGain);
    this.tone(this.freq(79), t + 0.12, 0.3, 'triangle', 0.3, this.sfxGain);
  },

  fanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [72, 76, 79, 84, 79, 84];
    notes.forEach((m, i) => this.tone(this.freq(m), t + i * 0.13, 0.35, 'triangle', 0.32, this.sfxGain));
    this.tone(this.freq(72), t + 0.8, 0.8, 'triangle', 0.25, this.sfxGain);
    this.tone(this.freq(76), t + 0.8, 0.8, 'triangle', 0.25, this.sfxGain);
    this.tone(this.freq(79), t + 0.8, 0.8, 'triangle', 0.25, this.sfxGain);
  },

  toggleMusic() {
    this.musicOn = !this.musicOn;
    return this.musicOn;
  },
};

/* ---------------- 彩带 ---------------- */
const Confetti = {
  canvas: null, ctx: null, pieces: [], raf: null,
  COLORS: ['#ff8c42', '#4ecdc4', '#ffd93d', '#ff6b6b', '#5b8def', '#ff9ff3'],

  init() {
    this.canvas = document.getElementById('confettiCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },
  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  },
  burst(count = 120) {
    for (let i = 0; i < count; i++) {
      this.pieces.push({
        x: Math.random() * this.canvas.width,
        y: -20 - Math.random() * this.canvas.height * 0.3,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 8,
        color: this.COLORS[(Math.random() * this.COLORS.length) | 0],
        vy: 2 + Math.random() * 3,
        vx: -1.5 + Math.random() * 3,
        rot: Math.random() * Math.PI * 2,
        vr: -0.12 + Math.random() * 0.24,
      });
    }
    if (!this.raf) this.loop();
  },
  loop() {
    this.raf = requestAnimationFrame(() => this.loop());
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.pieces = this.pieces.filter(p => p.y < this.canvas.height + 30);
    if (this.pieces.length === 0) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
      return;
    }
    for (const p of this.pieces) {
      p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      this.ctx.save();
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rot);
      this.ctx.fillStyle = p.color;
      this.ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      this.ctx.restore();
    }
  },
};

/* ---------------- 游戏 ---------------- */
const $ = id => document.getElementById(id);
const stage = $('stage');

const Game = {
  state: 'idle',          // idle | countdown | exercise | rest | paused | done
  moveIndex: 0,
  timeLeft: 0,
  elapsed: 0,             // 已运动秒数
  tickId: null,
  bubbleId: null,
  pausedFrom: null,

  RING_LEN: 194.8,

  init() {
    Confetti.init();
    this.buildDots();
    this.bindEvents();
    this.updateHUD();
  },

  buildDots() {
    const wrap = $('dots');
    wrap.innerHTML = '';
    MOVES.forEach(() => {
      const d = document.createElement('div');
      d.className = 'dot';
      wrap.appendChild(d);
    });
  },

  bindEvents() {
    $('startBtn').addEventListener('click', () => this.start());
    $('againBtn').addEventListener('click', () => this.restart());
    $('closeBtn').addEventListener('click', () => this.backToIdle());
    $('pauseBtn').addEventListener('click', () => this.togglePause());
    $('skipBtn').addEventListener('click', () => this.skip());
    $('restartBtn').addEventListener('click', () => this.restart());
    $('musicBtn').addEventListener('click', () => this.toggleMusic());

    document.addEventListener('keydown', e => {
      if (e.code === 'Space' && (this.state === 'exercise' || this.state === 'paused')) {
        e.preventDefault();
        this.togglePause();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'exercise') this.pause();
    });
  },

  /* ---- 流程 ---- */
  start() {
    AudioEngine.init();
    AudioEngine.resume();
    AudioEngine.startMusic();
    $('startScreen').classList.remove('show');
    this.moveIndex = 0;
    this.elapsed = 0;
    this.runCountdown(() => this.startMove(0), `第一节 · ${MOVES[0].name}`);
  },

  restart() {
    this.clearTimers();
    $('completeScreen').classList.remove('show');
    AudioEngine.resume();
    AudioEngine.startMusic();
    this.moveIndex = 0;
    this.elapsed = 0;
    this.setPauseBtn(false);
    this.runCountdown(() => this.startMove(0), `第一节 · ${MOVES[0].name}`);
  },

  backToIdle() {
    this.clearTimers();
    $('completeScreen').classList.remove('show');
    this.state = 'idle';
    this.moveIndex = 0;
    stage.dataset.move = 'idle';
    $('moveCount').textContent = '准备活动';
    $('moveName').textContent = '跟着小橘动起来';
    $('moveDesc').textContent = '点击开始按钮，做一次元气工间操吧～';
    $('timerNum').textContent = '--';
    $('ringFg').style.strokeDashoffset = 0;
    $('progressFill').style.width = '0%';
    this.updateDots();
    this.setPauseBtn(false);
    $('startScreen').classList.add('show');
    AudioEngine.stopMusic();
  },

  runCountdown(done, label) {
    this.state = 'countdown';
    $('cdNext').textContent = label;
    $('countdownOverlay').classList.add('show');
    let n = 3;
    $('cdNum').textContent = n;
    AudioEngine.beep(880, 0.12);
    const id = setInterval(() => {
      n--;
      if (n <= 0) {
        clearInterval(id);
        $('countdownOverlay').classList.remove('show');
        AudioEngine.beep(1320, 0.3);
        done();
      } else {
        $('cdNum').textContent = n;
        // 重新触发数字动画
        $('cdNum').style.animation = 'none';
        void $('cdNum').offsetWidth;
        $('cdNum').style.animation = '';
        AudioEngine.beep(880, 0.12);
      }
    }, 1000);
    this.tickId = this.tickId; // 占位，倒计时独立管理
    this._cdId = id;
  },

  startMove(i) {
    this.moveIndex = i;
    const move = MOVES[i];
    this.state = 'exercise';
    this.timeLeft = move.duration;
    stage.dataset.move = move.id;
    this.updateHUD();
    this.updateDots();
    this.showBubble(move.name + '！', 1800);

    this.tickId = setInterval(() => this.tick(), 1000);
    this.scheduleBubbles();
  },

  tick() {
    this.timeLeft--;
    this.elapsed++;
    if (this.timeLeft <= 3 && this.timeLeft > 0) AudioEngine.beep(660, 0.08);
    if (this.timeLeft <= 0) {
      this.finishMove();
      return;
    }
    this.updateHUD();
  },

  finishMove() {
    clearInterval(this.tickId);
    clearInterval(this.bubbleId);
    AudioEngine.chime();
    const next = this.moveIndex + 1;
    if (next >= MOVES.length) {
      this.complete();
    } else {
      this.state = 'rest';
      stage.dataset.move = 'idle';
      this.runCountdown(() => this.startMove(next), `下一节 · ${MOVES[next].name}`);
    }
  },

  complete() {
    this.state = 'done';
    stage.dataset.move = 'idle';
    AudioEngine.fanfare();
    Confetti.burst(160);

    const mm = Math.floor(this.elapsed / 60);
    const ss = String(this.elapsed % 60).padStart(2, '0');
    $('statMoves').textContent = MOVES.length;
    $('statTime').textContent = `${mm}:${ss}`;
    $('statKcal').textContent = Math.round(this.elapsed * 0.12);
    $('completePraise').textContent = PRAISES[(Math.random() * PRAISES.length) | 0];
    $('completeScreen').classList.add('show');
    this.updateDots(true);
    $('progressFill').style.width = '100%';
  },

  /* ---- 暂停 / 跳过 ---- */
  togglePause() {
    if (this.state === 'exercise') this.pause();
    else if (this.state === 'paused') this.resumeGame();
  },

  pause() {
    if (this.state !== 'exercise') return;
    this.state = 'paused';
    clearInterval(this.tickId);
    clearInterval(this.bubbleId);
    stage.classList.add('paused');
    AudioEngine.suspend();
    this.setPauseBtn(true);
    $('moveDesc').textContent = '已暂停，按空格或点击按钮继续';
  },

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'exercise';
    stage.classList.remove('paused');
    AudioEngine.resume();
    this.setPauseBtn(false);
    $('moveDesc').textContent = MOVES[this.moveIndex].desc;
    this.tickId = setInterval(() => this.tick(), 1000);
    this.scheduleBubbles();
  },

  skip() {
    if (this.state !== 'exercise' && this.state !== 'paused') return;
    clearInterval(this.tickId);
    clearInterval(this.bubbleId);
    stage.classList.remove('paused');
    AudioEngine.resume();
    this.setPauseBtn(false);
    this.finishMove();
  },

  toggleMusic() {
    AudioEngine.init();
    const on = AudioEngine.toggleMusic();
    $('musicBtn').textContent = on ? '🎵' : '🔇';
    $('musicBtn').classList.toggle('off', !on);
  },

  setPauseBtn(paused) {
    $('pauseBtn').textContent = paused ? '▶ 继续' : '⏸ 暂停';
  },

  clearTimers() {
    clearInterval(this.tickId);
    clearInterval(this.bubbleId);
    clearInterval(this._cdId);
    stage.classList.remove('paused');
    $('countdownOverlay').classList.remove('show');
  },

  /* ---- HUD ---- */
  updateHUD() {
    const move = MOVES[this.moveIndex];
    $('moveCount').textContent = `第 ${this.moveIndex + 1} / ${MOVES.length} 节`;
    $('moveName').textContent = move.name;
    $('moveDesc').textContent = move.desc;
    $('timerNum').textContent = this.timeLeft;

    const ratio = this.timeLeft / move.duration;
    $('ringFg').style.strokeDashoffset = this.RING_LEN * (1 - ratio);
    $('ringFg').style.stroke = this.timeLeft <= 5 ? '#ff6b6b' : '#ff8c42';

    const total = MOVES.reduce((s, m) => s + m.duration, 0);
    const doneBefore = MOVES.slice(0, this.moveIndex).reduce((s, m) => s + m.duration, 0);
    const pct = ((doneBefore + (move.duration - this.timeLeft)) / total) * 100;
    $('progressFill').style.width = pct + '%';
  },

  updateDots(allDone = false) {
    const dots = $('dots').children;
    for (let i = 0; i < dots.length; i++) {
      dots[i].className = 'dot';
      if (allDone || i < this.moveIndex) dots[i].classList.add('done');
      else if (i === this.moveIndex && this.state !== 'idle') dots[i].classList.add('active');
    }
  },

  /* ---- 鼓励气泡 ---- */
  scheduleBubbles() {
    clearInterval(this.bubbleId);
    this.bubbleId = setInterval(() => {
      const text = ENCOURAGEMENTS[(Math.random() * ENCOURAGEMENTS.length) | 0];
      this.showBubble(text, 2200);
    }, 9000);
  },

  showBubble(text, ms) {
    const b = $('bubble');
    b.textContent = text;
    b.classList.add('pop');
    clearTimeout(this._bubbleTimer);
    this._bubbleTimer = setTimeout(() => b.classList.remove('pop'), ms);
  },
};

/* ---------------- 启动 ---------------- */
Game.init();
