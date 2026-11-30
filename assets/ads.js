/* Ad loader. Injects the AdSense tag once, then initialises each slot the
   page declared. If a page has no .adslot elements nothing is loaded, so the
   script is safe on the policy pages too. */
(function () {
  'use strict';
  var CLIENT = 'ca-pub-8593643365115736';
  var slots = document.querySelectorAll('.adslot');
  if (!slots.length || !CLIENT) return;

  var tag = document.createElement('script');
  tag.async = true;
  tag.crossOrigin = 'anonymous';
  tag.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' +
    encodeURIComponent(CLIENT);
  document.head.appendChild(tag);

  for (var i = 0; i < slots.length; i++) {
    var box = slots[i];
    if (box.firstChild) continue;
    var ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.setAttribute('data-ad-client', CLIENT);
    ins.setAttribute('data-ad-slot', box.getAttribute('data-ad-slot') || 'auto');
    ins.setAttribute('data-ad-format', 'auto');
    ins.setAttribute('data-full-width-responsive', 'true');
    box.appendChild(ins);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {
      /* Blocked by an extension or offline: leave the reserved space empty. */
    }
  }
})();
