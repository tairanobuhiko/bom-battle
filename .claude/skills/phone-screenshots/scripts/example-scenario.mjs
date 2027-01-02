// 見本のシナリオ: ホーム画面と、2人が入った待機画面を、幅 360 と 390 で撮り、ゲームを始めて数秒後の画面も撮る
// 新しいシナリオは、これを写して、Issue で変えた画面に合わせて書きかえる
export default async function ({ makePage, createRoom, joinRoom, sleep, report }) {
  for (const [w, h] of [[360, 740], [390, 844]]) {
    const home = await makePage({ width: w, height: h });
    await home.go("/");
    report[`${w} ホームのボタン`] = await home.texts("#screen-top button:not([hidden])");
    await home.shot(`${w}-0-home.png`);

    const a = await makePage({ width: w, height: h });
    const code = await createRoom(a, { name: "あき" });
    const b = await makePage({ width: w, height: h });
    report[`${w} 2人目が入ったあとの画面`] = await joinRoom(b, code, { name: "ぶん" });
    // ホストの一覧の最後の行は「CPU を いれる」なので、行の数ではなく、2人目の名前で待つ
    await a.waitFor(`document.getElementById("lobby-members").textContent.includes("ぶん")`);
    report[`${w} 待機画面の人`] = await a.texts("#lobby-members li");
    report[`${w} ステージ`] = await a.texts("#stage-choices > *");
    report[`${w} スタート`] = (await a.disabled("#btn-start")) ? "押せない" : "押せる";
    report[`${w} 待機画面の高さ`] = { ...(await a.fit("lobby")), スタート: await a.box("#btn-start") };
    await a.shot(`${w}-1-lobby-host.png`);
    await b.shot(`${w}-2-lobby-other.png`);
  }
  // ゲームを始めて、3秒後の画面を撮る
  const a = await makePage({ touch: true });
  const code = await createRoom(a, { name: "しの" });
  await joinRoom(await makePage(), code, { name: "ちい" });
  await a.waitFor(`!document.getElementById("btn-start").disabled`);
  await a.click("#btn-start");
  await a.waitFor(`!document.getElementById("screen-game").hidden`);
  await sleep(3000);
  report["ゲーム画面の上"] = await a.text("#hud");
  report["送ったメッセージ"] = (await a.take()).sent.map((m) => m.t);
  await a.shot("390-3-game.png");
}
