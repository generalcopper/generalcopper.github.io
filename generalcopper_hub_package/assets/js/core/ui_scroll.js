/* UI-only: collassa il titolo header quando si scrolla (desktop), senza toccare logiche Google/Firebase */
(function(){
  function isDesk(){ return window.matchMedia && window.matchMedia("(min-width: 1024px)").matches; }
  const wrap = document.querySelector(".wrap");
  function getScrollTop(){
    if(wrap){
      const oy = getComputedStyle(wrap).overflowY;
      if(oy && oy !== "visible") return wrap.scrollTop || 0;
    }
    return window.scrollY || document.documentElement.scrollTop || 0;
  }

  // UI: onScroll (kept minimal). Serve per evitare ReferenceError e riallineare elementi top (banner/spacer).
  function onScroll(){
    try{ syncAlertSpacerHeight(); }catch(_e){}
  }
  /* UI-DESKTOP: header scroll-hide removed */
window.addEventListener("resize", onScroll, {passive:true});
  window.addEventListener("pageshow", onScroll, {passive:true});
  onScroll();
})();
