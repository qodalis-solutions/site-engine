(function () {
'use strict';
var d = document;

/* Header: a soft shadow once the page has moved. */
var head = d.querySelector('.qs-header');
if (head) {
var busy = false;
var mark = function () {
busy = false;
head.classList.toggle('is-stuck', (window.pageYOffset || d.documentElement.scrollTop) > 8);
};
addEventListener('scroll', function () {
if (!busy) { busy = true; (window.requestAnimationFrame || setTimeout)(mark, 16); }
}, { passive: true });
mark();
}

/* Phone menu: it opens without script; this only closes it on a link, Escape or a tap outside. */
var tray = d.querySelector('details.qs-mobile');
if (tray) {
tray.addEventListener('click', function (e) {
if (e.target.closest && e.target.closest('a')) { tray.removeAttribute('open'); }
});
d.addEventListener('keydown', function (e) {
if (e.key === 'Escape' && tray.hasAttribute('open')) {
tray.removeAttribute('open');
var s = tray.querySelector('summary');
if (s) { s.focus(); }
}
});
d.addEventListener('click', function (e) {
if (tray.hasAttribute('open') && !tray.contains(e.target) && !(e.target.closest && e.target.closest('.qs-mobile-panel'))) {
tray.removeAttribute('open');
}
});
}

/* Menu: "Show only" buttons by dietary mark. Without script every dish stays visible. */
var KINDS = [['v', 'Vegetarian'], ['vg', 'Vegan'], ['gf', 'Gluten free']];
[].forEach.call(d.querySelectorAll('[data-em-menu]'), function (menu) {
var dishes = [].slice.call(menu.querySelectorAll('.em-dish'));
var found = KINDS.filter(function (k) { return menu.querySelector('.em-mark-' + k[0] + ':not([aria-hidden])'); });
if (!dishes.length || !found.length) { return; }
var bar = d.createElement('div'), label = d.createElement('span'), status = d.createElement('p');
bar.className = 'em-menu-tools';
bar.setAttribute('role', 'group');
bar.setAttribute('aria-label', 'Filter dishes');
label.className = 'em-menu-tools-label';
label.textContent = 'Show only';
bar.appendChild(label);
status.className = 'em-sr';
status.setAttribute('role', 'status');
var buttons = found.map(function (k) {
var b = d.createElement('button');
b.type = 'button';
b.className = 'em-filter';
b.textContent = k[1];
b.setAttribute('aria-pressed', 'false');
b.addEventListener('click', function () {
var on = b.getAttribute('aria-pressed') !== 'true';
buttons.forEach(function (o) { o.setAttribute('aria-pressed', 'false'); });
b.setAttribute('aria-pressed', on ? 'true' : 'false');
var shown = 0;
dishes.forEach(function (li) {
var ok = !on || li.querySelector('.em-mark-' + k[0] + (k[0] === 'v' ? ',.em-mark-vg' : ''));
if (ok) { li.removeAttribute('data-em-hide'); shown++; } else { li.setAttribute('data-em-hide', ''); }
});
status.textContent = on ? shown + ' of ' + dishes.length + ' dishes shown: ' + k[1].toLowerCase() : 'All ' + dishes.length + ' dishes shown';
});
bar.appendChild(b);
return b;
});
bar.appendChild(status);
var list = menu.querySelector('.em-dishes');
menu.insertBefore(bar, list);
});
})();
