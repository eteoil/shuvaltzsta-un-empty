// 憲法②⑫：Beat は AudioContext.currentTime から計算する。Beat↔時刻の変換はここだけ
export class BeatManager {
  constructor(clock, config) {
    this.clock = clock;
    this.spb = 60 / config.bpm;
    this.battleStartTime = 0;
    this.latency = 0;
  }

  // beatZeroTime：Beat 0 の音が出力される AudioContext 上の時刻
  start(beatZeroTime) {
    this.battleStartTime = beatZeroTime;
    // outputLatency は毎フレーム揺れるので、戦闘中は固定する。
    // ただし開始の瞬間は AudioContext を動かし直した直後のことがあり、値が落ち着いているか分からない。
    // READY（ノーツが来る前）でもう一度だけ読み直す（refreshLatency）
    this.latency = this.clock.latency;
    this.logLatency('start');
  }

  // ノーツが来る前に1度だけ呼ぶ。5ms 以上ちがっていたら、新しい値に合わせる
  refreshLatency() {
    const next = this.clock.latency;
    const moved = Math.abs(next - this.latency) * 1000;
    this.logLatency(`ready（前回との差 ${moved.toFixed(1)}ms）`);
    if (moved >= 5) this.latency = next;
  }

  // 実機で値を確かめるためのログ。確かめ終わったら消してよい
  logLatency(when) {
    const c = this.clock.ctx;
    const ms = (s) => ((s || 0) * 1000).toFixed(1);
    console.info(`[latency] ${when}: base ${ms(c.baseLatency)}ms / output ${ms(c.outputLatency)}ms / 調整 ${this.clock.offsetMs}ms → 合計 ${ms(this.clock.latency)}ms`);
  }

  beatToTime(beat) {
    return this.battleStartTime + beat * this.spb;
  }

  timeToBeat(time) {
    return (time - this.battleStartTime) / this.spb;
  }

  // 「いま耳に届いている」時刻と Beat
  get perceivedNow() {
    return this.clock.now - this.latency;
  }

  get currentBeat() {
    return this.timeToBeat(this.perceivedNow);
  }

  perceivedBeatAt(rawTime) {
    return this.timeToBeat(rawTime - this.latency);
  }

  // 入力時刻（生の currentTime）が beat からどれだけずれているか
  deltaMs(rawTime, beat) {
    return (rawTime - this.latency - this.beatToTime(beat)) * 1000;
  }
}
