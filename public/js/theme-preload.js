/* Apply the saved theme before the stylesheet paints the page. */
(function () {
  let theme = 'light';
  try {
    theme = localStorage.getItem('fb_theme') === 'dark' ? 'dark' : 'light';
  } catch (_) {}
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
})();
