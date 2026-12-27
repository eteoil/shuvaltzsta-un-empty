import { STATES } from '../core/constants.js';
import { COLORS, text, panel } from '../core/draw.js';
import { saveOptions } from '../core/Options.js';
import { writeSave } from '../core/SaveData.js';

const BPM = 100;
const WARMUP = 4;      // 最初の数拍は数えない（入りの迷い）
const TAPS = 16;       // 集める回数
const LOOKAHEAD = 0.3; // クリック音を予約しておく先読み（秒）

// リズム調整。一定のテンポで鳴るクリックに合わせて A（か B）を押してもらい、
// 「ブラウザが教えてくれる遅れ」との差を測って audioOffsetMs にする。
// 測れるのは「音が耳に届くまで」と「押してからゲームに届くまで」の合計（タップテストでは分けられない）。
// 画面は拍に合わせて光らせない。目で合わせると音の遅れが測れなくなるため。
// first：初回起動のとき（TitleState から）。B でやめると、次に起動したときにまた出る
export class CalibrationState {
  name = STATES.MENU;

  constructor(game, onDone, { first = false } = {}) {
    this.game = game;
    this.onDone = onDone;
    this.first = first;
    this.spb = 60 / BPM;
    this.zero = null;      // 1拍目のクリックが鳴る AudioContext 時刻（予約時刻）
    this.next = 0;         // 次に予約するクリックの番号
    this.samples = [];     // 各タップの拍からのずれ（秒、遅れが +）
    this.result = null;    // 測り終えた値（ms）
  }

  exit() {
    this.zero = null;
  }

  update(dt, presses) {
    const { clock } = this.game;
    if (this.zero === null && clock.running) this.zero = clock.now + 0.5;
    this.schedule();

    for (const { btn, t } of presses) {
      if (this.result !== null) {
        if (btn === 'a' || btn === 'start') return this.finish(true);
        if (btn === 'b') return this.finish(false);
        continue;
      }
      if (btn === 'b' && this.samples.length === 0) return this.finish(false);
      if ((btn !== 'a' && btn !== 'b') || this.zero === null) continue;
      // 押した時刻を「耳に届いた拍」の時間軸に直す（今の調整値は使わない）
      const heard = t - clock.reportedLatency;
      const beat = (heard - this.zero) / this.spb;
      if (beat < WARMUP - 0.5) continue;
      const err = (beat - Math.round(beat)) * this.spb;
      this.samples.push(err);
      this.game.sfx.play('select');
      if (this.samples.length >= TAPS) this.result = trimmedMeanMs(this.samples);
    }
    return undefined;
  }

  // クリックを少し先まで予約する（拍の頭は高い音）
  schedule() {
    const { clock, sfx } = this.game;
    if (this.zero === null || this.result !== null || !clock.running) return;
    for (;;) {
      const at = this.zero + this.next * this.spb;
      if (at > clock.now + LOOKAHEAD) break;
      if (at >= clock.now) sfx.tone(this.next % 4 === 0 ? 1320 : 880, 0.04, { vol: 0.5, when: at });
      this.next++;
    }
  }

  finish(save) {
    const { clock, options } = this.game;
    if (save && this.result !== null) {
      options.audioOffsetMs = this.result;
      clock.setOffsetMs(this.result);
      saveOptions(options);
      // 値を決めたら、初回の調整は済み（OPTION から測った場合も）
      this.game.save.system.calibrated = true;
      writeSave(this.game.save);
      this.game.sfx.play('confirm');
    } else {
      this.game.sfx.play('select');
    }
    this.game.states.pop();
    this.onDone?.();
  }

  render(g) {
    const W = this.game.config.screen.width;
    const H = this.game.config.screen.height;
    g.fillStyle = 'rgba(11,12,24,0.85)';
    g.fillRect(0, 0, W, H);
    panel(g, 40, 24, W - 80, H - 48);
    text(g, 'リズム調整', W / 2, 38, { size: 24, color: COLORS.brass, align: 'center' });
    if (this.first) text(g, 'はじめに、音と操作のずれを測ります', W / 2, 66, { size: 14, align: 'center', color: COLORS.muted });
    if (this.result === null) {
      const lines = this.zero === null
        ? ['ボタンを押すと始まります']
        : ['クリックの音に合わせて', 'A ボタンを押してください', '（画面ではなく、音を聞いて）'];
      lines.forEach((l, i) => text(g, l, W / 2, 96 + i * 24, { align: 'center' }));
      const counted = this.samples.length;
      text(g, `${counted} / ${TAPS}`, W / 2, 190, { size: 24, align: 'center', color: COLORS.signal });
      text(g, this.first ? 'B：あとで（次の起動でまた出ます）' : 'B：やめる', W / 2, 240, { size: 14, align: 'center', color: COLORS.muted });
    } else {
      const sign = this.result > 0 ? '+' : '';
      text(g, `${sign}${this.result} ms`, W / 2, 110, { size: 32, align: 'center', color: COLORS.perfect });
      const hint = this.result > 0 ? '（音が遅れて聞こえている）' : this.result < 0 ? '（早めに押すくせがある）' : '';
      text(g, hint, W / 2, 150, { size: 14, align: 'center', color: COLORS.muted });
      text(g, `いまの設定：${this.game.clock.offsetMs} ms`, W / 2, 180, { size: 14, align: 'center', color: COLORS.muted });
      text(g, 'A：この値にする　B：やめる', W / 2, 240, { size: 14, align: 'center' });
    }
  }
}

// 外れ値（極端に早い・遅いタップ）を上下 1/7 ずつ捨てて平均する
function trimmedMeanMs(samples) {
  const s = [...samples].sort((a, b) => a - b);
  const cut = Math.floor(s.length / 7);
  const mid = s.slice(cut, s.length - cut);
  const mean = mid.reduce((a, b) => a + b, 0) / mid.length;
  return Math.round(mean * 1000);
}
