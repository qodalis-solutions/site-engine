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

    /* Scroll reveal: only elements with data-lm-reveal (or the class lm-reveal); the hiding rule needs .lm-js, which is set here. */
    function reveal() {
        var els = all('[data-lm-reveal],.lm-reveal');
        if (!els.length || reduce || !io) { return; }
        root.classList.add('lm-js');
        whenSeen(els, function (el) { el.classList.add('lm-in'); }, { threshold: 0.1, rootMargin: '0px 0px -5% 0px' });
        // never leave something hidden if the observer is slow
        w.setTimeout(function () { els.forEach(function (el) { el.classList.add('lm-in'); }); }, 4000);
    }

    /* Terminal: the prompt lines are typed once, when the window is on screen; without this script the text is all there. */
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
        whenSeen(els, type, { threshold: 0.4 });
    }

    /* Pointer glow: cards inside .lm-glow follow the pointer (custom properties only; the styles live in the CSS). */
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

    /* Copy buttons on code blocks of prose (the clipboard may be refused: nothing happens then). */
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
