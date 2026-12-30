(function () {
'use strict';
var d = document;
var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
var art = d.querySelector('.qk-cols-sticky') || d.querySelector('.qk-article');
var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };

function go(el) {
if (!el) { return; }
el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
if (el.tabIndex < 0) { el.tabIndex = -1; }
try { el.focus({ preventScroll: true }); } catch (e) { }
}
if (art) {
var w = d.createTreeWalker(art, NodeFilter.SHOW_TEXT, null), n, hits = [];
while ((n = w.nextNode())) {
if (/\[\d{1,2}\]/.test(n.nodeValue) && !n.parentNode.closest('a,code,pre,.qk-footnotes')) { hits.push(n); }
}
hits.forEach(function (t) {
var f = d.createDocumentFragment(), parts = t.nodeValue.split(/\[(\d{1,2})\]/);
parts.forEach(function (s, i) {
if (i % 2 === 0) { f.appendChild(d.createTextNode(s)); return; }
var sup = d.createElement('sup'), a = d.createElement('a');
sup.className = 'qk-fn-ref';
a.href = '#fn-' + s; a.id = 'fnref-' + s; a.textContent = s;
a.setAttribute('aria-label', 'Note ' + s);
sup.appendChild(a); f.appendChild(sup);
});
t.parentNode.replaceChild(f, t);
});
[].forEach.call(d.querySelectorAll('.qk-footnotes ol > li'), function (li, i) {
li.id = 'fn-' + (i + 1);
var b = d.createElement('a');
b.className = 'qk-fn-back'; b.href = '#fnref-' + (i + 1); b.textContent = '\u21A9';
b.setAttribute('aria-label', 'Back to the text');
li.appendChild(b);
});
d.addEventListener('click', function (e) {
var a = e.target.closest && e.target.closest('a[href^="#fn"]');
if (!a) { return; }
var t = d.getElementById(a.getAttribute('href').slice(1));
if (t) { e.preventDefault(); go(t); if (history.replaceState) { history.replaceState(null, '', '#' + t.id); } }
});
var bar = d.createElement('div'), fill = d.createElement('i'), busy = false;
bar.className = 'qk-progress'; bar.setAttribute('aria-hidden', 'true');
bar.appendChild(fill); d.body.appendChild(bar);
var tick = function () {
busy = false;
var r = art.getBoundingClientRect(), span = r.height - window.innerHeight * 0.6;
var p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
fill.style.transform = 'scaleX(' + p.toFixed(3) + ')';
};
var ask = function () { if (!busy) { busy = true; raf(tick); } };
addEventListener('scroll', ask, { passive: true });
addEventListener('resize', ask);
tick();
}
[].forEach.call(d.querySelectorAll('[data-qk-toc]'), function (toc) {
var links = [].slice.call(toc.querySelectorAll('a[href^="#"]')), map = {}, seen = {};
var heads = links.map(function (a) {
var h = d.getElementById(a.getAttribute('href').slice(1));
if (h) { map[h.id] = a; }
a.addEventListener('click', function (e) {
if (h) { e.preventDefault(); go(h); if (history.replaceState) { history.replaceState(null, '', '#' + h.id); } }
});
return h;
}).filter(Boolean);
if (!('IntersectionObserver' in window) || !heads.length) { return; }
var mark = function () {
var cur = null;
heads.forEach(function (h) { if (seen[h.id]) { cur = cur || h; } });
if (!cur) {
heads.forEach(function (h) { if (h.getBoundingClientRect().top < 0) { cur = h; } });
}
links.forEach(function (a) { a.classList.remove('is-current'); a.removeAttribute('aria-current'); });
if (cur && map[cur.id]) { map[cur.id].classList.add('is-current'); map[cur.id].setAttribute('aria-current', 'true'); }
};
var io = new IntersectionObserver(function (es) {
es.forEach(function (e) { seen[e.target.id] = e.isIntersecting; });
mark();
}, { rootMargin: '-8% 0px -70% 0px' });
heads.forEach(function (h) { io.observe(h); });
});
})();
