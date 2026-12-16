// Keeps the main content's top edge lined up with wherever the
// (vertically-centered, fixed) sidebar's title actually renders, since
// that position shifts with viewport height. The navbar itself is now
// compiled straight into the page by Jekyll (see _includes/navbar.html),
// so there's no fetch/injection step to wait on here anymore.
(function () {
  function alignContentTop() {
    var nav = document.querySelector('header nav');
    // Usually one .content per page; password-locked pages have two (the
    // lock screen and the hidden page body), and whichever is showing has
    // to line up — so align them all.
    var contents = document.querySelectorAll('.content');
    if (!nav || !contents.length) return;

    var fixed = getComputedStyle(nav).position === 'fixed';
    var navHead = nav.querySelector('.navhead');
    if (fixed && !navHead) return;
    // Mobile layout: nav stacks above the content instead of sitting
    // beside it, so let the stylesheet's own margin-top apply.
    var marginTop = fixed ? Math.max(navHead.getBoundingClientRect().top, 0) + 'px' : '';
    for (var i = 0; i < contents.length; i++) {
      contents[i].style.marginTop = marginTop;
    }
  }

  alignContentTop();
  window.addEventListener('resize', alignContentTop);
  // Custom fonts can still be loading at this point; their metrics differ
  // from the fallback font, so re-measure once they're in.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(alignContentTop);
  }
})();
