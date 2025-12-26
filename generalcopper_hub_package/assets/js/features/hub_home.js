(function(){
  function go(url){ window.location.href = url; }

  var b1 = document.getElementById("btnGoPolveri");
  if(b1) b1.addEventListener("click", function(){ go("./hub_linea_polveri.html"); });

  function wireComingSoon(id, url){
    var b = document.getElementById(id);
    if(!b) return;
    b.addEventListener("click", function(){
      go(url);
    });
  }

  wireComingSoon("btnGoLiquidi", "./hub_linea_liquidi.html");
  wireComingSoon("btnGoGranulari", "./hub_linea_granulari.html");
  wireComingSoon("btnGoMagazzino", "./hub_gestione_magazzino.html");
  wireComingSoon("btnGoBuste", "./hub_buste_paga.html");
})(); 
