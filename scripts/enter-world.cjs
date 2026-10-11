// Compatibility helper for retained external-browser checks. Their policy
// guard must run first; current gameplay checks use the in-app browser.
module.exports = async function enterWorld(page) {
  await page.waitForFunction(
    () => window.game?.active && !game.changing && game.ui.state !== "loading",
    null,
    { timeout: 60000 },
  );
  if (await page.evaluate(() => game.ui.state === "playing" && !game.locked)) {
    await page.locator("#game").click();
    await page.waitForFunction(() => game.locked);
  }
};
