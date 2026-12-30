/* Manual: small, optional helpers. Every page is complete without this file. */
(function () {
'use strict';
var d = document;
var $$ = function (s, r) { return [].slice.call((r || d).querySelectorAll(s)); };
var MAIN = d.querySelector('.mn-container-main') || d.querySelector('.qs-main');

/* Key caps: `Ctrl+C`, `Enter`, `Up` written as inline code become <kbd>. */
var NAMED = /^(Ctrl|Control|Cmd|Command|Alt|Option|Shift|Enter|Return|Esc|Escape|Tab|Backspace|Delete|Del|Space|Fn|Up|Down|Left|Right|Home|End|PageUp|PageDown|F[0-9]{1,2})$/;
$$('code').forEach(function (c) {
if (c.closest('pre') || c.closest('kbd')) { return; }
var parts = c.textContent.split('+');
if (parts.length > 4 || !NAMED.test(parts[0]) || (parts.length > 1 && !parts.every(function (p) { return p.length === 1 || NAMED.test(p); }))) { return; }
var span = d.createElement('span');
span.className = 'mn-keys';
parts.forEach(function (p, i) {
if (i) { span.appendChild(d.createTextNode('+')); }
var k = d.createElement('kbd');
k.textContent = p;
span.appendChild(k);
});
c.parentNode.replaceChild(span, c);
});

/* Anchors on headings that have an id. */
$$('h2[id], h3[id], h4[id]', MAIN).forEach(function (h) {
var a = d.createElement('a');
a.className = 'mn-anchor';
a.href = '#' + h.id;
a.textContent = '#';
a.setAttribute('aria-label', 'Link to this section');
h.appendChild(a);
});

/* Copy buttons and language labels on code blocks. */
$$('pre').forEach(function (pre) {
var code = pre.querySelector('code');
if (!code) { return; }
var m = /language-([a-z0-9]+)/.exec(code.className);
if (m) { pre.setAttribute('data-lang', m[1]); }
if (!navigator.clipboard || !navigator.clipboard.writeText) { return; }
var b = d.createElement('button');
b.type = 'button';
b.className = 'mn-copy';
b.textContent = 'Copy';
b.addEventListener('click', function () {
navigator.clipboard.writeText(code.textContent.replace(/\n$/, '')).then(function () {
b.textContent = 'Copied';
setTimeout(function () { b.textContent = 'Copy'; }, 1600);
}, function () { b.textContent = 'Not copied'; });
});
pre.appendChild(b);
});

/* The side navigation scrolls to the current page. */
$$('.mn-container-nav').forEach(function (nav) {
var cur = nav.querySelector('[aria-current="page"]');
if (cur && nav.scrollHeight > nav.clientHeight) { nav.scrollTop = Math.max(0, cur.offsetTop - nav.clientHeight / 3); }
});

/* "On this page": mark the heading in view. */
var toc = $$('.mn-text-toc a[href^="#"]');
if (toc.length && 'IntersectionObserver' in window) {
var map = {}, seen = {};
var heads = toc.map(function (a) {
var h = d.getElementById(a.getAttribute('href').slice(1));
if (h) { map[h.id] = a; }
return h;
}).filter(Boolean);
var mark = function () {
var cur = null;
heads.forEach(function (h) { if (!cur && seen[h.id]) { cur = h; } });
if (!cur) { heads.forEach(function (h) { if (h.getBoundingClientRect().top < 80) { cur = h; } }); }
toc.forEach(function (a) { a.removeAttribute('aria-current'); });
if (cur && map[cur.id]) { map[cur.id].setAttribute('aria-current', 'location'); }
};
var io = new IntersectionObserver(function (es) {
es.forEach(function (e) { seen[e.target.id] = e.isIntersecting; });
mark();
}, { rootMargin: '-72px 0px -65% 0px' });
heads.forEach(function (h) { io.observe(h); });
mark();
}

/* "/" jumps to the search field. */
d.addEventListener('keydown', function (e) {
var t = e.target, tag = t && t.tagName;
if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) { return; }
var s = d.querySelector('.mn-buttons-search a, .mn-buttons-search-lg a');
if (s) { e.preventDefault(); s.focus(); }
});
})();
