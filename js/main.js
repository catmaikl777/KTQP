/* KOSATKA — bootstrap */
(function () {
  const canvas = document.getElementById('game');
  Game.init(canvas, {
    onWin: (idx, stats) => UI.handleWin(idx, stats),
    onDefeat: () => UI.handleDefeat(),
    onHud: (h) => UI.updateHud(h)
  });
  UI.init();
})();