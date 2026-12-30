/* Folio: the header steps aside while reading, the project index picture follows the pointer, email addresses can be copied.
   Everything is optional: without this script every page is complete. No cookies, no storage. */
(function () {
    'use strict';
    var d = document;
    var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };

    /* 1. The sticky header slides away when scrolling down and returns on the way up (never while the menu is open or focused). */
    var head = d.querySelector('.qs-header');
    if (head) {
        var last = window.pageYOffset || 0;
        var busy = false;
        var tick = function () {
            busy = false;
            var y = window.pageYOffset || 0;
            var menu = head.querySelector('details.qs-mobile');
            var held = (menu && menu.open) || head.contains(d.activeElement) && d.activeElement !== d.body;
            if (held || y < 240 || y < last - 6) {
                head.classList.remove('fo-hide');
            } else if (y > last + 8) {
                head.classList.add('fo-hide');
            }
            last = y;
        };
        window.addEventListener('scroll', function () {
            if (!busy) { busy = true; raf(tick); }
        }, { passive: true });
        head.addEventListener('focusin', function () { head.classList.remove('fo-hide'); });
    }

    /* 2. In the project index the preview picture sits where the pointer is. */
    var rows = d.querySelectorAll('.fo-cards-index .qs-card');
    if (rows.length && window.matchMedia && matchMedia('(hover: hover)').matches) {
        [].forEach.call(rows, function (row) {
            row.addEventListener('pointermove', function (e) {
                var r = row.getBoundingClientRect();
                var x = Math.max(0.2, Math.min(0.88, (e.clientX - r.left) / r.width));
                row.style.setProperty('--fo-px', (x * 100).toFixed(1) + '%');
            });
        });
    }

    /* 3. An email address marked with the "Copy" label of the contact blocks can be copied with one click. */
    var mails = d.querySelectorAll('.fo-text-copy a[href^="mailto:"]');
    if (mails.length && navigator.clipboard && navigator.clipboard.writeText) {
        [].forEach.call(mails, function (a) {
            var b = d.createElement('button');
            b.type = 'button';
            b.className = 'fo-copy';
            b.textContent = 'Copy';
            b.setAttribute('aria-label', 'Copy the email address');
            var timer;
            b.addEventListener('click', function () {
                var address = a.getAttribute('href').replace(/^mailto:/i, '').split('?')[0];
                navigator.clipboard.writeText(address).then(function () {
                    b.textContent = 'Copied';
                    clearTimeout(timer);
                    timer = setTimeout(function () { b.textContent = 'Copy'; }, 1800);
                }, function () { });
            });
            a.parentNode.insertBefore(b, a.nextSibling);
        });
    }
}());
