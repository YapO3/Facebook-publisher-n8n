/* Apply the saved theme before the stylesheet paints the page. */
(function () {
  let theme = 'light';
  try {
    theme = localStorage.getItem('fb_theme') === 'dark' ? 'dark' : 'light';
    // Keep the saved desktop rail state available before the async sidebar is inserted.
    if (localStorage.getItem('fb_rail') === '1') {
      document.documentElement.classList.add('rail-preload');
    }
  } catch (_) {}
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
})();
