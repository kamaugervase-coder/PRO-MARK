/* ZELIMU CBC — dashboard startup hook.
   The dark "Gold Command Centre" decorations (animated greeting, sparklines and
   the report-card showcase banner) were retired because they made the light
   portal hard to read. This file now only loads small add-ons for the portal. */
(function () {
  'use strict';
  var version = '5';
  ['zelimu-fees-workspace', 'zelimu-official-theme', 'zelimu-clear-text'].forEach(function (name) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/css/' + name + '.css?v=' + version;
    document.head.appendChild(css);
  });
  ['zelimu-instant-period', 'zelimu-fees-workspace'].forEach(function (name) {
    var js = document.createElement('script');
    js.src = '/js/' + name + '.js?v=' + version;
    document.head.appendChild(js);
  });
})();
