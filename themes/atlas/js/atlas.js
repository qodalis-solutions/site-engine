(function () {
'use strict';
var d = document;
var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };

/* The header gets a firmer rule once the page has scrolled. Without script it keeps the hairline. */
var head = d.querySelector('.qs-header');
if (head) {
var busy = false;
var tick = function () {
busy = false;
if (window.scrollY > 8) { head.classList.add('is-stuck'); } else { head.classList.remove('is-stuck'); }
};
addEventListener('scroll', function () { if (!busy) { busy = true; raf(tick); } }, { passive: true });
tick();
}

/* Key figures count up once when they scroll into view. The final value is in the page from the start:
   nothing is hidden, and the count is skipped when the figure is already visible, for reduced motion,
   without IntersectionObserver, and for anything that is not a plain number. */
var nodes = [].slice.call(d.querySelectorAll('[data-at-count], .at-stats-ledger .qs-stat-value'));
if (!('IntersectionObserver' in window) || calm || !nodes.length) { return; }
var pattern = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/;
var run = function (el, pre, num, post) {
var final = parseFloat(num.replace(/,/g, ''));
var dec = (num.split('.')[1] || '').length;
var group = num.indexOf(',') > -1;
var t0 = null, span = 900;
var fmt = function (v) {
var s = v.toFixed(dec);
if (group) { s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
return pre + s + post;
};
var step = function (t) {
if (t0 === null) { t0 = t; }
var p = Math.min(1, (t - t0) / span);
var e = 1 - Math.pow(1 - p, 3);
el.textContent = fmt(final * e);
if (p < 1) { raf(step); } else { el.textContent = pre + num + post; }
};
raf(step);
};
var io = new IntersectionObserver(function (entries) {
entries.forEach(function (en) {
if (!en.isIntersecting) { return; }
io.unobserve(en.target);
var el = en.target, txt = el.getAttribute('data-at-final') || '';
var m = pattern.exec(txt);
if (m) { run(el, m[1], m[2], m[3]); }
});
}, { threshold: 0.4 });
nodes.forEach(function (el) {
var txt = (el.textContent || '').trim();
var r = el.getBoundingClientRect();
if (!pattern.test(txt) || (r.top < window.innerHeight && r.bottom > 0)) { return; }
el.setAttribute('data-at-final', txt);
io.observe(el);
});
})();
