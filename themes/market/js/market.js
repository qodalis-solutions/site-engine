/* Market: promo bar close button, header shadow, swatch picker. No dependencies, no cookies, no storage.
   Without this script every swatch is a plain labelled item, the promo bar stays, nothing is hidden. */
(function () {
    'use strict';
    var doc = document;
    var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };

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

    /* A close button on the promo bar. It hides the bar for this page view only. */
    function promo() {
        each(doc.querySelectorAll('.mk-promo'), function (bar) {
            var x = doc.createElement('button');
            x.type = 'button';
            x.className = 'mk-promo-x';
            x.setAttribute('aria-label', 'Close this message');
            x.textContent = '\u00d7';
            x.addEventListener('click', function () { bar.hidden = true; });
            bar.appendChild(x);
        });
    }

    /* Swatches become a small choice: pick one and its name is shown under the list. */
    function swatches() {
        each(doc.querySelectorAll('.mk-sw-list'), function (list) {
            var items = list.querySelectorAll('.mk-sw');
            var out = doc.createElement('p');
            out.className = 'mk-sw-chosen';
            out.setAttribute('aria-live', 'polite');
            list.parentNode.insertBefore(out, list.nextSibling);
            function choose(item) {
                each(items, function (i) { i.setAttribute('aria-pressed', i === item ? 'true' : 'false'); });
                var name = item.querySelector('.mk-sw-name');
                out.textContent = 'Chosen: ' + (name ? name.textContent : '');
            }
            each(items, function (item) {
                item.setAttribute('role', 'button');
                item.setAttribute('tabindex', '0');
                item.setAttribute('aria-pressed', 'false');
                item.addEventListener('click', function () { choose(item); });
                item.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(item); }
                });
            });
        });
    }

    function init() { header(); promo(); swatches(); }
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', init); } else { init(); }
}());
