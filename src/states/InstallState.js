import { STATES } from '../core/constants.js';
import { COLORS, text, panel, wrap } from '../core/draw.js';
import { writeSave } from '../core/SaveData.js';
import { isIOS, canPrompt, promptInstall } from '../core/Install.js';

const WARN = 'ブラウザのまま遊ぶと、7日ほど開かなかったときに、セーブデータが消えることがあります（iPhone・iPad の Safari など）。';

// 初回起動（ブラウザで開いたとき）に、ホーム画面への追加をすすめる。
//   ask      追加しますか？ はい → guide（Chrome などで追加の確認が出せるなら、すぐ出す）／いいえ → confirm
//   guide    追加のやり方の案内。iPhone・iPad はページから追加できないので、案内だけ
//   added    追加できた（Android の Chrome など）。このままリズム調整へ
//   confirm  消えることがあるけど、ブラウザのまま始める？ はい → リズム調整／いいえ → ask
// リズム調整へ進んだら system.askedInstall を立てて、このブラウザではもう聞かない
export class InstallState {
  name = STATES.MENU;

  constructor(game, onProceed) {
    this.game = game;
    this.onProceed = onProceed;
    this.phase = 'ask';
    this.sel = 0;          // 0：はい　1：いいえ
    this.busy = false;     // 追加の確認を出している間
  }

  update(dt, presses) {
    if (this.busy) return;
    for (const { btn } of presses) {
      if (this.phase === 'ask' || this.phase === 'confirm') {
        if (btn === 'left' || btn === 'right' || btn === 'up' || btn === 'down') {
          this.sel = 1 - this.sel;
          this.game.sfx.play('select');
        } else if (btn === 'a' || btn === 'start') {
          this.choose(this.sel === 0);
          return;
        } else if (btn === 'b' && this.phase === 'confirm') {
          this.go('ask');
          return;
        }
      } else if (this.phase === 'guide') {
        if ((btn === 'a' || btn === 'start') && canPrompt()) { this.install(); return; }
        if (btn === 'b') { this.go('ask'); return; }
      } else if (this.phase === 'added') {
        if (btn === 'a' || btn === 'start') { this.proceed(); return; }
      }
    }
  }

  choose(yes) {
    if (this.phase === 'ask') {
      if (!yes) { this.go('confirm', 1); return; }
      if (canPrompt()) { this.install(); return; }
      this.go('guide');
      return;
    }
    // confirm
    if (yes) this.proceed();
    else this.go('ask');
  }

  go(phase, sel = 0) {
    this.phase = phase;
    this.sel = sel;
    this.game.sfx.play('select');
  }

  async install() {
    this.busy = true;
    const ok = await promptInstall();
    this.busy = false;
    if (ok) {
      this.game.sfx.play('confirm');
      this.phase = 'added';
    } else {
      this.go('ask');
    }
  }

  proceed() {
    const { save } = this.game;
    save.system.askedInstall = true;
    writeSave(save);
    this.game.sfx.play('confirm');
    this.game.states.pop();
    this.onProceed?.();
  }

  render(g) {
    const W = this.game.config.screen.width;
    const H = this.game.config.screen.height;
    g.fillStyle = 'rgba(11,12,24,0.85)';
    g.fillRect(0, 0, W, H);
    panel(g, 40, 24, W - 80, H - 48);
    const body = (str, y, opts = {}) => {
      const lines = wrap(g, str, W - 124, 14);
      lines.forEach((l, i) => text(g, l, 62, y + i * 20, { size: 14, ...opts }));
      return y + lines.length * 20;
    };
    const choices = (yesLabel, noLabel) => {
      [yesLabel, noLabel].forEach((label, i) => {
        const x = W / 2 + (i === 0 ? -70 : 70);
        const active = i === this.sel;
        text(g, label, x, 238, { align: 'center', color: active ? COLORS.ink : COLORS.muted });
        if (active) text(g, '▶', x - label.length * 8 - 18, 238, { color: COLORS.signal });
      });
    };

    if (this.phase === 'ask') {
      text(g, 'ホーム画面に追加', W / 2, 38, { size: 24, color: COLORS.brass, align: 'center' });
      let y = body('このゲームは、ホーム画面に追加して、アプリとして遊ぶのがおすすめです。', 76);
      y = body(WARN, y + 8, { color: COLORS.rose });
      text(g, 'ホーム画面に追加しますか？', W / 2, 206, { align: 'center' });
      choices('はい', 'いいえ');
    } else if (this.phase === 'confirm') {
      text(g, '確認', W / 2, 38, { size: 24, color: COLORS.brass, align: 'center' });
      body(WARN, 76, { color: COLORS.rose });
      text(g, 'このまま、ブラウザで始めますか？', W / 2, 206, { align: 'center' });
      choices('はい', 'いいえ');
    } else if (this.phase === 'guide') {
      text(g, 'ホーム画面に追加', W / 2, 38, { size: 24, color: COLORS.brass, align: 'center' });
      let y = 76;
      if (isIOS()) {
        y = body('1. 共有ボタン（□ に ↑ のマーク）を押す。見当たらなければ「…」の中にあります', y);
        y = body('2.「ホーム画面に追加」を選ぶ', y + 4);
        y = body('3. 追加したアイコンから、ひらき直す', y + 4);
        body('ブラウザとアプリでは、セーブが別々になります。', y + 10, { color: COLORS.muted });
      } else {
        y = body('ブラウザのメニューから「ホーム画面に追加」か「アプリをインストール」を選んで、追加したアイコンから、ひらき直してください。', y);
      }
      const hint = canPrompt() ? 'A：追加する　B：もどる' : 'B：もどる';
      text(g, hint, W / 2, 252, { size: 14, align: 'center', color: COLORS.muted });
    } else {
      text(g, 'ホーム画面に追加', W / 2, 38, { size: 24, color: COLORS.brass, align: 'center' });
      body('追加しました。次からは、ホーム画面のアイコンから遊べます。', 90);
      body('つづけて、リズム調整をします。', 140);
      text(g, 'A：つぎへ', W / 2, 252, { size: 14, align: 'center', color: COLORS.muted });
    }
  }
}
