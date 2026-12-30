/* Lumen: terminal typing, opt-in scroll reveal, pointer glow, copy buttons. No cookies, no storage; every feature fails silently. */
(function () {
    'use strict';
    var d = document, w = window, root = d.documentElement;
    var reduce = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var io = 'IntersectionObserver' in w;
    function all(sel, ctx) { return Array.prototype.slice.call((ctx || d).querySelectorAll(sel)); }
    function whenSeen(els, fn, opts) {
        if (!io) { els.forEach(fn); return; }
        var o = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) { o.unobserve(e.target); fn(e.target); }
            });
        }, opts || { threshold: 0.3 });
        els.forEach(function (el) { o.observe(el); });
    }

    /* Reveal (opt-in): shown once, never hidden again; a sweep covers what fast scrolling skips. */
    function reveal() {
        var els = all('[data-lm-reveal],.lm-reveal');
        if (!els.length || reduce || !io) { return; }
        root.classList.add('lm-js');
        function show(el) { el.classList.add('lm-in'); }
        function sweep() {
            var limit = (w.innerHeight || root.clientHeight) + 200;
            els = els.filter(function (el) {
                if (el.getBoundingClientRect().top < limit) { show(el); return false; }
                return true;
            });
        }
        var o = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { if (e.isIntersecting) { o.unobserve(e.target); show(e.target); } });
        }, { threshold: 0, rootMargin: '200px 0px 200px 0px' });
        els.forEach(function (el) { o.observe(el); });
        var queued = false;
        function later() { if (!queued) { queued = true; w.requestAnimationFrame(function () { queued = false; sweep(); }); } }
        w.addEventListener('scroll', later, { passive: true });
        w.addEventListener('resize', later);
        sweep();
        w.addEventListener('load', function () { w.setTimeout(sweep, 2500); });
        w.setTimeout(sweep, 2500);
    }

    /* Terminal: prompts are typed once, only if on screen. */
    function type(term) {
        var body = term.querySelector('.lm-term-body');
        var lines = all('.lm-line', term);
        if (!body || !lines.length) { return; }
        body.style.minHeight = body.offsetHeight + 'px';
        var texts = lines.map(function (l) { return l.textContent; });
        lines.forEach(function (l) { l.textContent = ''; l.classList.add('lm-pending'); });
        var i = 0;
        function next() {
            if (i >= lines.length) { body.style.minHeight = ''; return; }
            var line = lines[i], text = texts[i], k = 0;
            i++;
            line.classList.remove('lm-pending');
            if (line.getAttribute('data-kind') !== 'prompt') {
                line.textContent = text;
                w.setTimeout(next, 140);
                return;
            }
            line.classList.add('lm-caret');
            (function tick() {
                if (k < text.length) {
                    line.textContent = text.slice(0, ++k);
                    w.setTimeout(tick, 16 + Math.random() * 34);
                } else {
                    line.classList.remove('lm-caret');
                    w.setTimeout(next, 320);
                }
            })();
        }
        next();
    }
    function terminals() {
        var els = all('[data-lm-term]');
        if (!els.length || reduce || !io) { return; }
        whenSeen(els, function (el) {
            var r = el.getBoundingClientRect();
            if (r.bottom > 0 && r.top < (w.innerHeight || 0)) { type(el); }
        }, { threshold: 0.4 });
    }

    /* Pointer glow. */
    function glow() {
        if (reduce || !all('.lm-glow').length) { return; }
        var sel = '.lm-glow .qs-feature,.lm-glow .qs-plan,.lm-glow .qs-quote,.lm-glow .qs-card,.lm-glow .qs-stat';
        d.addEventListener('pointermove', function (e) {
            if (e.pointerType === 'touch' || !e.target.closest) { return; }
            var c = e.target.closest(sel);
            if (!c) { return; }
            var r = c.getBoundingClientRect();
            c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
            c.style.setProperty('--my', (e.clientY - r.top) + 'px');
        }, { passive: true });
    }

    /* Copy buttons; a refused clipboard does nothing. */
    function copy() {
        if (!w.navigator || !w.navigator.clipboard) { return; }
        all('.qs-prose pre').forEach(function (pre) {
            if (pre.parentNode.classList.contains('lm-code')) { return; }
            var wrap = d.createElement('div'), btn = d.createElement('button');
            wrap.className = 'lm-code';
            btn.type = 'button'; btn.className = 'lm-copy'; btn.textContent = 'Copy'; btn.setAttribute('aria-label', 'Copy code');
            pre.parentNode.insertBefore(wrap, pre);
            wrap.appendChild(pre); wrap.appendChild(btn);
            btn.addEventListener('click', function () {
                try {
                    w.navigator.clipboard.writeText(pre.innerText).then(function () {
                        btn.textContent = 'Copied';
                        w.setTimeout(function () { btn.textContent = 'Copy'; }, 1600);
                    }, function () { /* refused */ });
                } catch (err) { /* refused */ }
            });
        });
    }

    function init() {
        try { reveal(); terminals(); glow(); copy(); } catch (err) { /* a theme script never breaks the page */ }
    }
    if (d.readyState === 'loading') { d.addEventListener('DOMContentLoaded', init); } else { init(); }
})();
