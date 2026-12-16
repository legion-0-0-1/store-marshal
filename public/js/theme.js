// Colours follow the device by default. The footer menu can pin light or dark.
// Loaded in <head> without defer so a pinned theme never flashes the wrong colours.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* private window */ }
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
  function show() {
    var menu = document.getElementById('theme');
    if (menu) menu.value = document.documentElement.dataset.theme || 'system';
  }
  document.addEventListener('DOMContentLoaded', show);
  document.addEventListener('newpage', show);
  document.addEventListener('change', function (e) {
    if (e.target.id !== 'theme') return;
    if (e.target.value === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = e.target.value;
    try { localStorage.setItem('theme', e.target.value); } catch (err) { /* private window */ }
  });
})();
