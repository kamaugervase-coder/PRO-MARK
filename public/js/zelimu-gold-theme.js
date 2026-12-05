/* ZELIMU CBC — dashboard startup hook.
   The dark "Gold Command Centre" decorations (animated greeting, sparklines and
   the report-card showcase banner) were retired because they made the light
   portal hard to read. This file now only loads small add-ons for the portal. */
(function () {
  'use strict';
  var version = '3';
  ['zelimu-fees-workspace', 'zelimu-official-theme'].forEach(function (name) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/css/' + name + '.css?v=' + version;
    document.head.appendChild(css);
  });
  var js = document.createElement('script');
  js.src = '/js/zelimu-fees-workspace.js?v=' + version;
  document.head.appendChild(js);
})();
