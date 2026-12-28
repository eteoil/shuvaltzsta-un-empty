// ホーム画面への追加（Web アプリとしてのインストール）まわり。
//
// ・Android の Chrome などは、条件がそろうと beforeinstallprompt が届くので、それを取っておいて
//   ボタンから追加の確認を出せる（promptInstall）。届くのは、ページを一度タップして 30 秒ほど見たあとなど、
//   ブラウザが決めた条件を満たしてから。追加済みなら届かない
// ・iPhone / iPad の Safari には、ページから追加を出す方法が無い。共有メニューの「ホーム画面に追加」を案内するだけ
// ・ホーム画面から開いたかどうかは isStandalone で分かる
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();   // ブラウザが勝手に出す案内は止めて、ゲームの画面から出す
  deferred = e;
});
window.addEventListener('appinstalled', () => { deferred = null; });

export function isStandalone() {
  return navigator.standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches;
}

// iPhone / iPad（iPadOS の Safari は Mac のふりをするので、タッチできる Mac も iPad とみなす）
export function isIOS() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function canPrompt() {
  return deferred !== null;
}

// 追加の確認を出す。追加されたら true。確認は1回しか出せないので、出したら手放す
export async function promptInstall() {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    return outcome === 'accepted';
  } catch {
    return false;
  }
}
