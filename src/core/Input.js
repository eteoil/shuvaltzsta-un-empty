// 十字は矢印キーか WASD（十字キーの無いキーボード向け）。
// A・B は反対の手で押せるように、矢印キー派は X・Z、WASD 派は K・J
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyX: 'a', KeyK: 'a', Space: 'a',
  KeyZ: 'b', KeyJ: 'b',
  Enter: 'start', NumpadEnter: 'start',
  KeyP: 'pause', Escape: 'pause',
};

const DPAD = new Set(['up', 'down', 'left', 'right']);

// 主処理が詰まっていると、iOS は preventDefault の返事を待たずに拡大してしまう。
// 拡大されたら、viewport の指定を書き換え直して等倍へ戻させる
function undoZoom() {
  const vv = window.visualViewport;
  const meta = document.querySelector('meta[name="viewport"]');
  if (!vv || !meta) return;
  const base = meta.content;
  let pending = false;
  vv.addEventListener('resize', () => {
    if (vv.scale <= 1.01 || pending) return;
    pending = true;
    meta.content = `${base},minimum-scale=1`;
    requestAnimationFrame(() => {
      meta.content = base;
      pending = false;
    });
  });
}

// 押した瞬間の AudioContext 時刻を添えてキューに積む。判定は各 State がこの時刻で行う
export class Input {
  constructor(clock, root) {
    this.clock = clock;
    this.held = new Map();      // btn → 押している入力元の数
    this.queue = [];
    this.drained = [];          // 直前の drain で渡した入力（このコマの入力）
    this.pointers = new Map();  // pointerId → btn
    this.buttons = new Map();   // btn → 画面上のボタン要素
    for (const el of root.querySelectorAll('[data-btn]')) this.buttons.set(el.dataset.btn, el);
    this.led = document.getElementById('led');

    // iOS Safari は viewport の user-scalable=no を無視し、連打をダブルタップとみなして拡大する。
    // ボタンは pointer イベントで受けているので、タッチの既定動作（拡大・スクロール・選択）はすべて止める
    const stop = (e) => { if (e.cancelable) e.preventDefault(); };
    for (const target of [document, root]) {
      for (const type of ['touchstart', 'touchmove', 'touchend']) target.addEventListener(type, stop, { passive: false });
    }
    for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(type, stop);
    undoZoom();

    // iOS Safari は指を離したとき（touchend）にしか音を許可しないことがあるので、離すときにも許可を取りにいく
    for (const type of ['touchend', 'pointerup', 'keyup']) window.addEventListener(type, () => this.clock.unlock(), true);

    window.addEventListener('keydown', (e) => {
      const btn = KEYMAP[e.code];
      if (!btn) return;
      e.preventDefault();
      if (!e.repeat) this.press(btn, e.timeStamp);
    });
    window.addEventListener('keyup', (e) => {
      const btn = KEYMAP[e.code];
      if (btn) this.release(btn);
    });
    // 裏へ回ると、押していた指を離したこと（pointerup・keyup）が届かないことがある。
    // 押しっぱなしのまま残ると、ほかの方向を押しても歩けなくなるので、裏へ回るときと戻ったときに全部離す
    window.addEventListener('blur', () => this.releaseAll());
    window.addEventListener('pagehide', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => this.releaseAll());

    root.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest?.('[data-btn]')?.dataset.btn;
      if (!btn) return;
      e.preventDefault();
      e.target.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, btn);
      this.press(btn, e.timeStamp);
    });
    // 指を十字ボタンの上で滑らせたら、押している方向を切り替える
    root.addEventListener('pointermove', (e) => {
      const cur = this.pointers.get(e.pointerId);
      if (!cur || !DPAD.has(cur)) return;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-btn]')?.dataset.btn;
      if (over && over !== cur && DPAD.has(over)) {
        this.release(cur);
        this.pointers.set(e.pointerId, over);
        this.press(over);
      }
    });
    const end = (e) => {
      const btn = this.pointers.get(e.pointerId);
      if (!btn) return;
      this.pointers.delete(e.pointerId);
      this.release(btn);
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // stamp：イベントの timeStamp（performance.now() と同じ時計の ms）。
  // 受け取った瞬間の currentTime は、描画や GC で主処理が詰まったぶん遅れるので、
  // 「押してから今までに過ぎた時間」を今の AudioContext 時刻から引いて、押した瞬間の時刻に直す
  press(btn, stamp) {
    this.clock.unlock();
    const n = this.held.get(btn) || 0;
    this.held.set(btn, n + 1);
    if (n > 0) return;
    this.queue.push({ btn, t: this.eventTime(stamp) });
    this.buttons.get(btn)?.classList.add('on');
    this.led?.classList.add('on');
  }

  eventTime(stamp) {
    const now = this.clock.now;
    // 止まっている時計（音の許可待ち・ポーズ中）からは引かない。stamp が無い（指を滑らせた）ときもそのまま
    if (stamp == null || !this.clock.running) return now;
    const lag = (performance.now() - stamp) / 1000;
    // 未来の値や、古すぎる値（250ms 超）は信用しない。環境によって時計の扱いが違うことへの保険
    if (!(lag >= 0 && lag < 0.25)) return now;
    return now - lag;
  }

  release(btn) {
    const n = (this.held.get(btn) || 0) - 1;
    if (n > 0) { this.held.set(btn, n); return; }
    this.held.delete(btn);
    this.buttons.get(btn)?.classList.remove('on');
    if (!this.held.size) this.led?.classList.remove('on');
  }

  releaseAll() {
    for (const btn of [...this.held.keys()]) {
      this.held.set(btn, 1);
      this.release(btn);
    }
    this.pointers.clear();
  }

  isDown(btn) {
    return this.held.has(btn);
  }

  // btns のうち押している物で、一番あとに押し始めた物。十字ボタンを2つ押しているときは、あとから押した方へ歩く。
  // 押していなくても、このコマのうちに押して離した物（1コマより短い素早いタップ）があればそれ。無ければ null
  latest(btns) {
    let found = null;
    for (const btn of this.held.keys()) if (btns.includes(btn)) found = btn;
    if (found) return found;
    for (const { btn } of this.drained) if (btns.includes(btn)) found = btn;
    return found;
  }

  drain() {
    const q = this.queue;
    this.queue = [];
    this.drained = q;
    return q;
  }
}
