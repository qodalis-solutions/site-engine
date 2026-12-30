/* Verde: closes the phone menu, marks today in an hours table ("Open now"), filters services by group.
   Without JavaScript the menu opens, every service shows and the table stays a plain table. No cookies, no storage. */
(function () {
    'use strict';
    var doc = document;
    var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };

    function menu() {
        var box = doc.querySelector('.qs-mobile');
        if (!box) { return; }
        var close = function () { box.removeAttribute('open'); };
        box.addEventListener('click', function (e) {
            var a = e.target && e.target.closest ? e.target.closest('a') : null;
            if (a) { close(); }
        });
        doc.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && box.hasAttribute('open')) {
                close();
                var s = box.querySelector('summary');
                if (s) { s.focus(); }
            }
        });
    }

    var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    function daysOf(label) {
        var t = label.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
        var set = [];
        var i;
        if (/(daily|every day)/.test(t)) { return [0, 1, 2, 3, 4, 5, 6]; }
        if (/weekend/.test(t)) { return [0, 6]; }
        if (/weekday/.test(t)) { return [1, 2, 3, 4, 5]; }
        var found = [];
        DAYS.forEach(function (d, n) {
            var at = t.search(new RegExp('\\b' + d));
            if (at > -1) { found.push({ at: at, n: n }); }
        });
        found.sort(function (a, b) { return a.at - b.at; });
        if (found.length === 2 && /( to | until |^| )(to|until|through|thru)( |$)/.test(t)) {
            i = found[0].n;
            while (true) { set.push(i); if (i === found[1].n || set.length > 7) { break; } i = (i + 1) % 7; }
            return set;
        }
        return found.map(function (f) { return f.n; });
    }
    function spanOf(text) {
        var m = text.toLowerCase().match(/(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)?\s*(?:-|\u2013|\u2014|to)\s*(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)?/);
        if (!m) { return null; }
        var clock = function (h, mi, ap) {
            h = parseInt(h, 10);
            if (ap === 'pm' && h < 12) { h += 12; }
            if (ap === 'am' && h === 12) { h = 0; }
            return h * 60 + (mi ? parseInt(mi, 10) : 0);
        };
        return { from: clock(m[1], m[2], m[3]), to: clock(m[4], m[5], m[6]) };
    }
    function clockText(min) {
        var h = Math.floor(min / 60) % 24;
        var m = min % 60;
        return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }
    function hours() {
        each(doc.querySelectorAll('.vd-table-hours'), function (box) {
            var rows = box.querySelectorAll('tbody tr');
            var now = new Date();
            var today = now.getDay();
            var minutes = now.getHours() * 60 + now.getMinutes();
            var span = null;
            var known = false;
            each(rows, function (row) {
                var cells = row.children;
                if (cells.length < 2) { return; }
                var days = daysOf(cells[0].textContent || '');
                if (days.indexOf(today) < 0) { return; }
                known = true;
                row.className += ' is-today';
                row.setAttribute('aria-current', 'date');
                span = spanOf(cells[1].textContent || '');
            });
            if (!known) { return; }
            var p = doc.createElement('p');
            var open = span && minutes >= span.from && minutes < span.to;
            p.className = 'vd-hours-status';
            p.setAttribute('role', 'status');
            p.setAttribute('data-state', open ? 'open' : 'closed');
            p.textContent = open ? 'Open now \u00b7 until ' + clockText(span.to) : (span ? 'Closed now' : 'Closed today');
            box.insertBefore(p, box.firstChild);
        });
    }

    function filters() {
        var seen = [];
        each(doc.querySelectorAll('.vd-service'), function (card) {
            var grid = card.closest('.qs-grid-block') || card.parentNode;
            if (!grid || seen.indexOf(grid) > -1) { return; }
            seen.push(grid);
            var cards = grid.querySelectorAll('.vd-service');
            var groups = [];
            each(cards, function (c) {
                var g = c.getAttribute('data-group');
                if (g && g !== 'all' && groups.indexOf(g) < 0) { groups.push(g); }
            });
            if (groups.length < 2) { return; }
            var bar = doc.createElement('div');
            bar.className = 'vd-service-filter';
            bar.setAttribute('role', 'group');
            bar.setAttribute('aria-label', 'Filter services');
            var pick = function (value) {
                each(bar.children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-value') === value ? 'true' : 'false'); });
                each(cards, function (c) {
                    var g = c.getAttribute('data-group');
                    (c.closest('.qs-x-verde-service') || c).hidden = !(value === 'all' || g === 'all' || g === value);
                });
            };
            ['all'].concat(groups).forEach(function (g) {
                var b = doc.createElement('button');
                b.type = 'button';
                b.setAttribute('data-value', g);
                b.textContent = g === 'all' ? 'Everyone' : g.charAt(0).toUpperCase() + g.slice(1);
                b.addEventListener('click', function () { pick(g); });
                bar.appendChild(b);
            });
            grid.parentNode.insertBefore(bar, grid);
            pick('all');
        });
    }

    function start() { menu(); hours(); filters(); }
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', start); } else { start(); }
})();
