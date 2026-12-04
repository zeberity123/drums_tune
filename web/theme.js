// Applies the saved theme before the first paint so the window does not flash.
(function () {
  try {
    var theme = localStorage.getItem('drums-tune-theme');
    if (['light', 'dark'].includes(theme)) document.documentElement.dataset.theme = theme;
  } catch (e) {}
})();
