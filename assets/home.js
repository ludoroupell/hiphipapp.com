/* Hip Hip! home page: the small interactions. The scroll motion is all CSS (assets/home.css).
   Made from website direction D3b (board 26g) on 8 December 2026 and edited by hand from then on. */
function setup(root) {
  var off = [];
  function on(el, type, fn, opts) { el.addEventListener(type, fn, opts); off.push(function () { el.removeEventListener(type, fn, opts); }); }
  var still = !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia && window.matchMedia("(pointer: fine)").matches;

  // The candle leans towards the pointer and the words lean away, a few pixels each.
  var panel = root.querySelector(".panel");
  if (panel && fine && !still) {
    on(panel, "pointermove", function (e) {
      var b = panel.getBoundingClientRect();
      var mx = ((e.clientX - b.left) / b.width - 0.5) * 2;
      var my = ((e.clientY - b.top) / b.height - 0.5) * 2;
      panel.style.setProperty("--mx", mx.toFixed(3));
      panel.style.setProperty("--my", my.toFixed(3));
    });
    on(panel, "pointerleave", function () { panel.style.setProperty("--mx", "0"); panel.style.setProperty("--my", "0"); });
  }

  // The closing button pops confetti from where it was pressed, and pulls gently towards the pointer.
  var cheer = root.querySelector(".cheer");
  var burst = root.querySelector(".closing .burst");
  var closing = root.querySelector(".closing");
  if (cheer && burst && closing) {
    on(cheer, "click", function (e) {
      if (still) return;
      var box = closing.getBoundingClientRect();
      var b = cheer.getBoundingClientRect();
      var x = e.clientX || b.left + b.width / 2;
      var y = e.clientY || b.top + b.height / 2;
      burst.style.left = (x - box.left) + "px";
      burst.style.top = (y - box.top) + "px";
      burst.classList.remove("go");
      void burst.offsetWidth;
      burst.classList.add("go");
      // It's the App Store link now: let the confetti go off before the page leaves, unless
      // they asked for a new tab or window.
      if (cheer.href && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)) {
        e.preventDefault();
        setTimeout(function () { location.href = cheer.href; }, 450);
      }
    });
    if (fine && !still) {
      on(cheer, "pointermove", function (e) {
        var b = cheer.getBoundingClientRect();
        var dx = (e.clientX - (b.left + b.width / 2)) * 0.16;
        var dy = (e.clientY - (b.top + b.height / 2)) * 0.26;
        cheer.style.translate = dx.toFixed(1) + "px " + dy.toFixed(1) + "px";
      });
      on(cheer, "pointerleave", function () { cheer.style.translate = ""; });
    }
  }
  // Phones and narrow windows: the screens sit in a row you swipe. The dots follow along and take you to a screen.
  var track = root.querySelector(".car-track");
  var dots = Array.prototype.slice.call(root.querySelectorAll(".car-dots button"));
  if (track && dots.length) {
    var slides = Array.prototype.slice.call(track.querySelectorAll(".car-slide"));
    var shown = -1;
    var gapTo = function (slide) {
      var pad = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
      return slide.getBoundingClientRect().left - track.getBoundingClientRect().left - pad;
    };
    var mark = function () {
      var best = 0;
      if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) best = slides.length - 1;
      else slides.forEach(function (s, i) { if (Math.abs(gapTo(s)) < Math.abs(gapTo(slides[best]))) best = i; });
      if (best === shown) return;
      shown = best;
      dots.forEach(function (d, i) { if (i === best) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current"); });
    };
    on(track, "scroll", mark, { passive: true });
    dots.forEach(function (d, i) {
      on(d, "click", function () { track.scrollBy({ left: gapTo(slides[i]), behavior: still ? "auto" : "smooth" }); });
    });
  }

  // The candle's frames load a row at a time. Once the page is in, fetch and decode the rows for
  // this screen size, so each is ready before the scroll reaches it. Kept in an array so the
  // browser doesn't drop them.
  var sprite = root.querySelector(".candle .sprite");
  var moving = !still && window.CSS && CSS.supports("animation-timeline: view()");
  if (sprite && moving) {
    var rows = [];
    var warmRows = function () {
      var set = window.matchMedia("(max-width: 900px)").matches ? "candle-row-sm-" : "candle-row-";
      for (var r = 1; r <= 6; r++) {
        var img = new Image();
        img.decoding = "async";
        img.src = "assets/candle/" + set + r + ".webp";
        if (img.decode) img.decode().catch(function () {});
        rows.push(img);
      }
    };
    var later = function () {
      if ("requestIdleCallback" in window) window.requestIdleCallback(warmRows, { timeout: 1500 });
      else window.setTimeout(warmRows, 300);
    };
    if (document.readyState === "complete") later();
    else on(window, "load", later, { once: true });
  }

  return function () { off.forEach(function (f) { f(); }); };
}
setup(document.querySelector(".hh"));
