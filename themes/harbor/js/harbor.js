/* Harbor: scroll reveal, header shadow, before/after slider, "open now". No dependencies, no cookies, no storage. */
(function () {
    'use strict';
    var doc = document;
    var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function header() {
        var el = doc.querySelector('.qs-header');
        var busy = false;
        function update() {
            busy = false;
            el.classList.toggle('is-scrolled', (window.pageYOffset || doc.documentElement.scrollTop) > 6);
        }
        if (el) {
            window.addEventListener('scroll', function () {
                if (!busy) { busy = true; window.requestAnimationFrame(update); }
            }, { passive: true });
            update();
        }
    }

    /* data-hb-reveal elements and section blocks fade in on scroll; only those below the fold are hidden, only by this script. "off" opts out. */
    function reveal() {
        if (reduce || !window.IntersectionObserver) { return; }
        var vh = window.innerHeight || doc.documentElement.clientHeight;
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) { e.target.setAttribute('data-hb-state', 'in'); io.unobserve(e.target); }
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
        each(doc.querySelectorAll('[data-hb-reveal]:not([data-hb-reveal="off"]), .qs-section-inner > .qs-b:not([data-hb-reveal="off"])'), function (el, i) {
            if (el.getBoundingClientRect().top >= vh * 0.92) {
                el.style.setProperty('--hb-i', String(i % 4));
                el.setAttribute('data-hb-state', 'pre');
                io.observe(el);
            }
        });
    }

    /* Two images become one with a slider: a native range input, so keyboard and touch work. */
    function compare() {
        each(doc.querySelectorAll('[data-hb-compare]'), function (box) {
            var input = doc.createElement('input');
            var line = doc.createElement('span');
            var knob = doc.createElement('span');
            input.type = 'range';
            input.min = '0';
            input.max = '100';
            input.value = '50';
            input.className = 'hb-compare-range';
            input.setAttribute('aria-label', box.getAttribute('data-hb-label') || 'Drag to compare');
            line.className = 'hb-compare-line';
            knob.className = 'hb-compare-knob';
            line.setAttribute('aria-hidden', 'true');
            knob.setAttribute('aria-hidden', 'true');
            input.addEventListener('input', function () {
                box.style.setProperty('--hb-pos', input.value + '%');
                input.setAttribute('aria-valuetext', input.value + '% before, ' + (100 - input.value) + '% after');
            });
            box.appendChild(line);
            box.appendChild(input);
            box.appendChild(knob);
            box.classList.add('is-live');
        });
    }

    var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    function covers(days, key) {
        var d = (days || '').toLowerCase();
        return d === key || d === 'daily' || (d === 'weekdays' && key !== 'sat' && key !== 'sun') || (d === 'weekend' && (key === 'sat' || key === 'sun'));
    }
    function ranges(text) {
        var out = [];
        var re = /(\d{1,2})[:.](\d{2})\s*(?:-|\u2013|\u2014|to)\s*(\d{1,2})[:.](\d{2})/g;
        var m;
        while ((m = re.exec(text || ''))) {
            var a = +m[1] * 60 + +m[2];
            var b = +m[3] * 60 + +m[4];
            out.push([a, b <= a ? b + 1440 : b]);
        }
        return out;
    }
    function clock(zone) {
        var d = new Date();
        try {
            if (zone) {
                var p = {};
                new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
                    .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
                return { key: String(p.weekday).slice(0, 3).toLowerCase(), min: +p.hour * 60 + +p.minute };
            }
        } catch (e) { /* unknown zone: the visitor's own clock */ }
        return { key: DAYS[d.getDay()], min: d.getHours() * 60 + d.getMinutes() };
    }

    /* Rows: data-days (mon..sun, weekdays, weekend, daily), data-hours ("09:00 - 17:30"). */
    function hours() {
        each(doc.querySelectorAll('[data-hb-hours]'), function (box) {
            var t = clock(box.getAttribute('data-hb-zone'));
            var yest = DAYS[(DAYS.indexOf(t.key) + 6) % 7];
            var open = false;
            each(box.querySelectorAll('[data-days]'), function (row) {
                var days = row.getAttribute('data-days');
                var rs = ranges(row.getAttribute('data-hours'));
                var on = covers(days, t.key) && rs.some(function (r) { return t.min >= r[0] && t.min < r[1]; });
                on = on || (covers(days, yest) && rs.some(function (r) { return t.min + 1440 < r[1]; }));
                row.setAttribute('data-hb-today', covers(days, t.key) ? 'true' : 'false');
                if (on) { row.setAttribute('data-hb-open', 'true'); open = true; }
            });
            var s = box.querySelector('[data-hb-status]');
            if (s) {
                s.textContent = (open ? s.getAttribute('data-yes') : s.getAttribute('data-no')) || (open ? 'Open now' : 'Closed now');
                s.setAttribute('data-state', open ? 'open' : 'closed');
                s.removeAttribute('hidden');
            }
        });
    }

    function init() { header(); compare(); hours(); reveal(); }
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', init); } else { init(); }
})();
