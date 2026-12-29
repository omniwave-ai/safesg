// Follow the actual disclosure path for the current breakpoint, including
// nested sections of the phone menu and the no-script static reader.
export async function followNavigation(page, selector, action = "click") {
  const link = page.locator(selector);
  const menu = page.locator("header .sg-menu:not([open]) > summary");
  if (selector.startsWith("header ") && await menu.isVisible())
    await menu[action]();
  for (const group of await link.locator("xpath=ancestor::details").all()) {
    if ((await group.getAttribute("open")) === null)
      await group.locator(":scope > summary")[action]();
  }
  await link[action]();
}

// The same range is a native picker on phones and a button group on desktop.
export async function chooseRange(page, days) {
  if (await page.isVisible("#range")) await page.selectOption("#range", String(days));
  else await page.click('.period[data-h="' + days + '"]');
}
