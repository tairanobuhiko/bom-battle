// 指が触れたときのブラウザの標準の動きを止める。DOM の型は使わない（テストから読み込むため）

/**
 * 指が触れたときの iOS の標準の動きを止める。
 * iPhone のホーム画面から開いたとき、名前の欄でキーボードを出したあとに2回続けてタップすると、
 * iOS が画面をキーボードの高さだけ上にずらすことがある（#31）。touch-action: none だけでは止まらなかった。
 * 盤面となぞる場所の操作は pointerdown などで受けるので、touchstart を止めても動く
 */
export function blockNativeTaps(targets: EventTarget[]): void {
  const stop = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };
  for (const t of targets) t.addEventListener("touchstart", stop, { passive: false });
}
