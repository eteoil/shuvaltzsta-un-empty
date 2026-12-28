// セーブデータ。このブラウザの localStorage に、1つの塊（JSON）として覚える。
// オプション（core/Options.js）とは別のキー。
//
// 形（VERSION 1）
//   v        形の版。形を変えたら VERSION を上げて、migrate で古い形を新しい形に直す
//   savedAt  最後に書いた時刻（ms）
//   system   ゲームの進みとは関係ない記録
//     calibrated    初回のリズム調整を済ませたか（済ませていなければ、PRESS START のあとにリズム調整を出す）
//     askedInstall  ブラウザで開いたときの「ホーム画面に追加しますか？」に答えて、ブラウザのまま進んだか
//   game は、ゲームの進み（session）をセーブできるようになったらここへ足す（TODO.md）
//
// 消えることがある場面（どれも、消えたら「初めて起動した」扱いに戻るだけで、遊べなくはならない）
//   ・localStorage が使えない環境では、その回かぎり
//   ・iPhone などの Safari では、Safari を使った7日のあいだ一度もこのサイトを開かないと消える。
//     ホーム画面に追加した Web アプリは Safari とは別の数え方で、使っていれば消えない（保存場所も Safari とは別）
import { isStandalone } from './Install.js';

const KEY = 'shuvaltzsta-un-empty.save';
const VERSION = 1;

const fresh = () => ({ v: VERSION, savedAt: 0, system: { calibrated: false, askedInstall: false } });

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? migrate(JSON.parse(raw)) : fresh();
  } catch {
    return fresh();
  }
}

// 書けたら true。書けなくても遊べるので、失敗しても止めない
export function writeSave(save) {
  save.v = VERSION;
  save.savedAt = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    return false;
  }
  requestPersist();
  return true;
}

// 古い形・壊れた形を、いまの形に直す。知らない項目は残す（新しい版で書かれたものを消さないため）
function migrate(data) {
  const base = fresh();
  if (!data || typeof data !== 'object') return base;
  return { ...base, ...data, system: { ...base.system, ...(data.system ?? {}) } };
}

// ホーム画面から開いたときだけ、ブラウザに「消さないで」と頼む（navigator.storage.persist）。
// Safari はホーム画面の Web アプリなら認めることがある。ふつうのタブで頼むと、
// Firefox は許可を聞く窓を出すので、タブでは頼まない
let asked = false;
function requestPersist() {
  if (asked) return;
  asked = true;
  if (!isStandalone() || !navigator.storage?.persist) return;
  navigator.storage.persisted()
    .then((done) => done || navigator.storage.persist())
    .catch(() => {});
}
