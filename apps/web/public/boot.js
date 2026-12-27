// Runs before the first paint so a saved language or theme never flashes the wrong way round.
(function () {
  var root = document.documentElement;
  var theme = null;
  try {
    var locale = localStorage.getItem('locale');
    if (locale === 'en' || locale === 'ar') {
      root.lang = locale;
      root.dir = locale === 'ar' ? 'rtl' : 'ltr';
    }
    theme = localStorage.getItem('theme');
  } catch (e) {
    /* Storage can be blocked; the defaults are fine. */
  }
  // Same rule as src/app/theme.ts: without a choice, follow the device.
  var dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.content = dark ? '#0f1524' : '#fcfdff';
})();
