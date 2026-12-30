/* Summit: sticky header state, and day tabs plus track filters for the schedule block. No dependencies, no cookies, no storage.
   Without this script the schedule is a plain list of every day. */
(function () {
    'use strict';
    var doc = document;
    var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };

    function header() {
        var el = doc.querySelector('.qs-header');
        var busy = false;
        if (!el) { return; }
        function update() {
            busy = false;
            el.classList.toggle('is-scrolled', (window.pageYOffset || doc.documentElement.scrollTop) > 6);
        }
        window.addEventListener('scroll', function () {
            if (!busy) { busy = true; window.requestAnimationFrame(update); }
        }, { passive: true });
        update();
    }

    function make(tag, cls, text) {
        var el = doc.createElement(tag);
        if (cls) { el.className = cls; }
        if (text) { el.textContent = text; }
        return el;
    }

    function schedule(root, n) {
        var days = root.querySelectorAll('[data-su-day]');
        var sessions = root.querySelectorAll('.su-session');
        var current = 0;
        var track = '';
        var tabs = [];
        var head = root.querySelector('.su-sched-head');

        function apply() {
            each(days, function (day, i) {
                var on = i === current;
                day.hidden = !on;
                if (tabs[i]) {
                    tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
                    tabs[i].tabIndex = on ? 0 : -1;
                }
            });
            each(sessions, function (s) {
                s.hidden = !!track && s.getAttribute('data-track') !== track;
            });
        }

        try {
            if (days.length > 1) {
                var bar = make('div', 'su-tabs');
                bar.setAttribute('role', 'tablist');
                bar.setAttribute('aria-label', 'Days');
                each(days, function (day, i) {
                    var id = 'su-' + n + '-' + i;
                    var tab = make('button', 'su-tab');
                    tab.type = 'button';
                    tab.id = id + '-tab';
                    tab.setAttribute('role', 'tab');
                    tab.setAttribute('aria-controls', id);
                    tab.appendChild(make('span', 'su-tab-num', day.getAttribute('data-su-num') || String(i + 1)));
                    tab.appendChild(make('span', 'su-tab-lab', day.getAttribute('data-su-label') || ''));
                    day.id = id;
                    day.setAttribute('role', 'tabpanel');
                    day.setAttribute('aria-labelledby', id + '-tab');
                    tab.addEventListener('click', function () { current = i; apply(); });
                    tab.addEventListener('keydown', function (e) {
                        var k = e.key;
                        var to = k === 'ArrowRight' ? (i + 1) % days.length : k === 'ArrowLeft' ? (i + days.length - 1) % days.length : k === 'Home' ? 0 : k === 'End' ? days.length - 1 : -1;
                        if (to > -1) { e.preventDefault(); current = to; apply(); tabs[to].focus(); }
                    });
                    tabs.push(tab);
                    bar.appendChild(tab);
                });
                head.parentNode.insertBefore(bar, head.nextSibling);
            }
            var names = [];
            each(sessions, function (s) {
                var t = s.getAttribute('data-track');
                if (t && names.indexOf(t) < 0) { names.push(t); }
            });
            if (names.length > 1) {
                var chips = make('div', 'su-filters');
                chips.setAttribute('role', 'group');
                chips.setAttribute('aria-label', 'Filter by track');
                ['All tracks'].concat(names).forEach(function (name, i) {
                    var chip = make('button', 'su-filter', name);
                    chip.type = 'button';
                    chip.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
                    if (i > 0) { chip.setAttribute('data-track', name); }
                    chip.addEventListener('click', function () {
                        track = i === 0 ? '' : name;
                        each(chips.children, function (c) { c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'); });
                        apply();
                    });
                    chips.appendChild(chip);
                });
                head.parentNode.insertBefore(chips, tabs.length ? tabs[0].parentNode.nextSibling : head.nextSibling);
            }
            root.classList.add('is-tabs');
            apply();
        } catch (err) {
            root.classList.remove('is-tabs');
            each(days, function (d) { d.hidden = false; });
            each(sessions, function (s) { s.hidden = false; });
        }
    }

    function init() {
        header();
        each(doc.querySelectorAll('[data-su-sched]'), function (root, i) { schedule(root, i); });
    }
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', init); } else { init(); }
}());
