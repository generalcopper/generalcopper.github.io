  // ===============================
  // XML -> Orders (snello)
  // ===============================
  function normalizePackValue(val, opts={}){
    const n = Number(val);
    if(!Number.isFinite(n)) return null;
    const allowed = [0.5, 1, 5, 10];
    for(const a of allowed){
      if(Math.abs(n - a) < 0.011) return a;
    }
    if(opts.strict) return null;
    return n>0 ? n : null;
  }
  function detectPackKg(desc){
    const s = norm(desc||"").replace(/,/g,".");
    if(!s) return null;
    const patterns = [
      { kg:10, re:/\b10\s?kg\b|\bsacco\s?10\b|\bsacchi\s?da\s?10\b/ },
      { kg:5, re:/\b5\s?kg\b|\bsacco\s?5\b|\bsacchi\s?da\s?5\b/ },
      { kg:1, re:/\b1\s?kg\b|\bsacchetto\s?1\b|\bsacchetti\s?da\s?1\b/ },
      { kg:0.5, re:/\b0[.,]5\s?kg\b|\b500\s?g\b|\b0[.,]5kg\b|\bsacchetto\s?500\b/ }
    ];
    for(const { kg, re } of patterns){
      if(re.test(s)) return kg;
    }
    const kgAhead = s.match(/(\d+(?:\.\d+)?)[x\-\s]*kg\b/);
    if(kgAhead){
      const v = normalizePackValue(parseFloat(kgAhead[1]));
      if(v!=null) return v;
    }
    const kgAfter = s.match(/\bkg[x\-\s]*(\d+(?:\.\d+)?)/);
    if(kgAfter){
      const v = normalizePackValue(parseFloat(kgAfter[1]));
      if(v!=null) return v;
    }
    const gMatch = s.match(/(\d+(?:\.\d+)?)[x\-\s]*(?:gr|g|grammi)\b/);
    if(gMatch){
      const v = normalizePackValue(parseFloat(gMatch[1])/1000);
      if(v!=null) return v;
    }
    const packFromBag = s.match(/\b(sacchi|sacchetti|sacco|sacchetto)\s*(?:da\s*)?(\d+(?:\.\d+)?)/);
    if(packFromBag){
      const v = normalizePackValue(parseFloat(packFromBag[2]));
      if(v!=null) return v;
    }
    return null;
  }
  function resolveQtyKg(ctx={}){ // CODEX: sorgente di verità qty -> kg
    const qty = parseItNumber(ctx.qty ?? ctx.quantity);
    if(!Number.isFinite(qty) || qty<=0) return 0;

    const umCandidates = [ctx.um, ctx.uom, ctx.unitaMisura, ctx.unit, ctx.measure];
    const rawUm = umCandidates.find(u => u!=null && String(u).trim()!=="") || "";
    const upperUm = rawUm.toString().toUpperCase().replace(/\./g,"");
    const hasPieces = /\b(PZ|PZS|PCS?|PCE|PEZ|PEZZ[IO]?|NR|SAC|SACCO|SACCHI|SACCHETTO|SACCHETTI|SACCH)\b/.test(upperUm);
    const hasKg = /\bKG\b/.test(upperUm);
    const isKg = hasKg && !hasPieces;
    const isPieces = hasPieces;

    let packKg = ctx.packKg;
    if(!(Number.isFinite(packKg) && packKg>0)){
      const descTxt = ctx.desc || ctx.description || "";
      const detected = detectPackKg(descTxt);
      if(Number.isFinite(detected) && detected>0){
        packKg = detected;
      } else if(rawUm || descTxt){
        const combo = detectPackKg(`${descTxt} ${rawUm}`.trim());
        if(Number.isFinite(combo) && combo>0) packKg = combo;
      }
    }
    const packVal = Number(packKg);
    const hasPack = Number.isFinite(packVal) && packVal>0;

    if(isKg) return qty;
    if(isPieces){
      if(hasPack) return qty * packVal;
      return qty;
    }
    // Anti-inflazione: se ambiguo non moltiplicare
    return qty;
  }
  window.__resolveQtyKg = resolveQtyKg;
  window.__detectPackKg = detectPackKg;
  function detectAlertLine(desc){
    const rawText = desc || "";
    const t = (rawText||"").toUpperCase();
    if(t.includes("SACCHETTO BIANCO")){
      return { label: "SACCHETTO BIANCO", color: "white" };
    }
    const s = norm(rawText);
    if(!s) return null;
    if(!/\b(sacco|sacchetto|bobina)\b/.test(s)) return null;
    const colorMatch = s.match(/\b(blu|azzur\w+|ross\w+|bianc\w+|ner\w+|verd\w+|giall\w+)\b/);
    if(!colorMatch) return null;
    if(/\b(rame|zolfo|caolino|ossicloruro|poltiglia|zeolite)\b/.test(s)) return null;
    const rawColor = colorMatch[1];
    const color = rawColor.includes("azzur")||rawColor.includes("blu") ? "blue"
      : rawColor.includes("ross") ? "red"
      : rawColor.includes("bianc") ? "white"
      : rawColor.includes("ner") ? "black"
      : rawColor.includes("verd") ? "green"
      : rawColor.includes("giall") ? "yellow"
      : "other";
    return { label: (desc||"").trim() || "Avviso", color };
  }
  function machineHintFromLines(lines){
    const packs = [];
    for(const l of (lines||[])){
      if(l.alertInfo) continue;
      const direct = Number(l.packKg);
      const fallback = detectPackKg(l.desc || "");
      const val = Number.isFinite(direct) && direct>0 ? direct : (Number.isFinite(fallback) && fallback>0 ? fallback : null);
      if(val!=null) packs.push(val);
    }
    if(!packs.length) return "large";
    const maxPack = Math.max(...packs);
    if(maxPack >= 5) return "large";
    if(maxPack > 0) return "small";
    return "large";
  }
  function alertPalette(kind){
    switch(kind){
      case "blue": return { bg:"rgba(46,123,255,.12)", border:"rgba(46,123,255,.35)", color:"#0a3a7d" };
      case "red": return { bg:"rgba(255,59,48,.14)", border:"rgba(255,59,48,.4)", color:"#8a1f1a" };
      case "white": return { bg:"rgba(255,255,255,.92)", border:"rgba(255,255,255,.35)", color:"#1c1c1e", shadow:"0 1px 0 rgba(0,0,0,.04), 0 10px 22px rgba(0,0,0,.08)" };
      case "black": return { bg:"#1c1c1e", border:"rgba(0,0,0,.6)", color:"#f5f5f7" };
      case "green": return { bg:"rgba(52,199,89,.14)", border:"rgba(52,199,89,.38)", color:"#0b5d2a" };
      case "yellow": return { bg:"rgba(255,204,0,.18)", border:"rgba(255,204,0,.36)", color:"#5c3b00" };
      default: return { bg:"rgba(0,0,0,.05)", border:"rgba(0,0,0,.12)", color:"#1c1c1e" };
    }
  }
  // CODEX: helper locale per banner sacchetto bianco
  function isWhiteBagRow(row){
    if(!row || typeof row !== "object") return false;
    for(const v of Object.values(row)){
      if(typeof v !== "string") continue;
      const t = v.toUpperCase();
      if(t.includes("**")) return true;
      if(t.includes("SACCHETTO BIANCO")) return true;
    }
    return false;
  }
  function isNonProductionLine(row){
    return isWhiteBagRow(row);
  }
  const kioskAspectMq = (typeof window !== "undefined" && window.matchMedia) ? window.matchMedia("(min-aspect-ratio: 16/10)") : null;
  // CODEX: riposizionamento Statistiche su desktop (colonna sinistra)
  const statsDesktopMq = window.matchMedia("(min-width: 1024px)");
  function relocateStatsCard(){
    const statsCard = $("statsProdCard");
    const anchor = $("statsCardAnchor");
    const opsCard = $("opsCard");
    if(!statsCard || !anchor || !opsCard) return;
    const anchorParent = anchor.parentElement;
    if(anchorParent && statsCard.parentElement !== anchorParent){
      anchorParent.insertBefore(statsCard, anchor.nextElementSibling);
    }
  }
  relocateStatsCard();
  // CODEX: render helper per banner sacchetto bianco
    relocateCallMatteoCard();
  function renderWhiteBagBanner(opts={}){
    const { selectable=true, checked=false, badgeText="" } = opts;
    const badgeLabel = badgeText || (checked ? "✓" : "Seleziona");
    const badgeHtml = selectable ? `<div class="badge">${badgeLabel}</div>` : "";
    return `
      <div class="whiteBagBanner" role="note" aria-label="⚠️ SACCHETTO BIANCO — Devi usare il sacchetto bianco">
        <div class="icon">⚠️</div>
        <div class="txt">
          <div class="t">SACCHETTO BIANCO</div>
          <div class="s">— Devi usare il sacchetto bianco</div>
        </div>
        ${badgeHtml}
      </div>
    `;
  }

  function isPowderLine(code, desc, um){
    const c = norm(code).replace(/\s+/g,"");
    if(c && NON_PERTINENT_CODES.has(c)) return false;

    const s = norm(desc);
    const u = norm(um);

    if(/\b(mastice)\b/.test(s)) return false;
    if(/\b(secchio|tanica|flacone|bottiglia|spray|trigger|pompa|nebul|olio|shampoo|deterg|repel|bio)\b/.test(s)) return false;
    if(/\b\d+(?:[\.,]\d+)?\s*(ml|l|lt)\b/.test(s)) return false;
    if(u === "l" || u === "lt" || u === "ml") return false;

    const packKg = detectPackKg(desc);
    const isBigBag = /\b(big\s*bag|bigbag)\b/.test(s);
    if(packKg != null && packKg > 10.0001 && !isBigBag) return false;
    if(isBigBag && packKg != null && packKg >= 100) return true;

    if(/\b(sacco|sacchetto|busta|bustina|barattolo)\b/.test(s)) return true;
    if(u === "kg" || u === "g") return true;
    if(/\b\d+(?:[\.,]\d+)?\s*(kg|g)\b/.test(s)) return true;

    if(/\b(ossicloruro|poltiglia|caolino|zeolite|zolfo|rame|solfato|idrossido|tribasico|diatomite|agroblumagic|corrobor)\b/.test(s)) return true;

    return false;
  }

  function materialOf(desc, code=""){
    const s = norm(desc);
    const c = norm(code);
    const has = (re) => re.test(s) || re.test(c);

    if(has(/\b(rame|copper|cupr|cu)\b/) || s.includes("bordolese") || s.includes("poltiglia")) return "rame";
    if(has(/\b(zolfo|sulfur|sulf)\b/)) return "zolfo";
    if(has(/\b(caolino|kaolin|caol)\b/)) return "caolino";
    if(has(/\b(zeolite|zeolit)\b/)) return "zeolite";
    if(has(/\b(diatomite|agroblumagic|corrobor)\b/)) return "corroborante";
    return "altro";
  }

  function cleanShort(desc){
    const s = (desc||"").toString();
    return s
      .replace(/\|\s*CONCIME.*$/i,"")
      .replace(/\|\s*CONSENTITO.*$/i,"")
      .replace(/\|\s*AMMESSO.*$/i,"")
      .replace(/\s{2,}/g,"")
      .trim();
  }
  function extractDocTotal(docNode){
    if(!docNode) return null;
    const tags = ["Total","TotalDoc","TotalDocument","TotalAmount","Amount","DocTotal","TotalWithTax","GrossTotal"];
    for(const tag of tags){
      const val = safeText(docNode.getElementsByTagName(tag)[0]);
      const num = parseCurrencyValue(val);
      if(num!=null) return num;
    }
    return null;
  }

  async function parseEasyfattXml(xmlText){
    const outDocs = [];
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, "text/xml");
    const docs = Array.from(doc.getElementsByTagName("Document"));
    for(let di=0; di<docs.length; di++){
      const d = docs[di];
      const customer = safeText(d.getElementsByTagName("CustomerName")[0]) || "Cliente";
      const number = safeText(d.getElementsByTagName("Number")[0]) || "";
      const date = safeText(d.getElementsByTagName("Date")[0]) || "";
      let conclusion = safeText(d.getElementsByTagName("ExpectedConclusion")[0])
        || safeText(d.getElementsByTagName("ExpectedDeliveryDate")[0])
        || safeText(d.getElementsByTagName("DeliveryDate")[0])
        || "";
      const totalDoc = extractDocTotal(d);

      const lines = [];
      const rows = Array.from(d.getElementsByTagName("Row"));
      for(let i=0;i<rows.length;i++){
        if(i && i%90===0) await yieldFrame();
        const r = rows[i];
        const code = safeText(r.getElementsByTagName("Code")[0]) || "";
        const desc = safeText(r.getElementsByTagName("Description")[0]) || safeText(r.getElementsByTagName("Name")[0]) || "";
        const um = safeText(r.getElementsByTagName("UM")[0]) || safeText(r.getElementsByTagName("Unit")[0]) || "";
        let qty = safeText(r.getElementsByTagName("Qty")[0]) || safeText(r.getElementsByTagName("Quantity")[0]) || "0";
        qty = parseFloat(qty.replace(",","."));
        if(!Number.isFinite(qty)) qty = 0;

        const alertInfo = detectAlertLine(desc); // CODEX: banner operativi sacchi/bobine
        const powder = alertInfo ? false : isPowderLine(code, desc, um);
        const packKg = detectPackKg(desc);
        const material = powder ? materialOf(desc, code) : "altro";

        const lineKg = (!powder || alertInfo) ? 0 : resolveQtyKg({ qty, um, packKg, desc });

        const lineKey = `${number}|${i}|${(norm(code)||norm(desc).slice(0,24))}`;

        lines.push({
          lineKey,
          code,
          desc: cleanShort(desc),
          um,
          qty,
          powder,
          packKg,
          lineKg,
          material,
          alertInfo,
        });
      }

      outDocs.push({ customer, number, date, conclusion, totalDoc, lines });
      if(di && di%12===0) await yieldFrame();
    }
    return outDocs;
  }

  async function syncOrders(isBoot=false, reason="manual"){
    try {
      setOnlinePill("warn", "Stato: sincronizzazione…");
      const isFirstPass = !loader.firstRenderDone;
      showLoader(isFirstPass ? "Connessione…" : "Aggiornamento…");
      if(isBoot) bootSet(40, "DOWNLOAD: ordini in corso…");

      const res = await fetchWithTimeout(XML_PROXY_CFG.proxyUrl, 16000, { cache:"no-store" });
      if(!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if(j && j.ok === false) throw new Error(j.error || "Proxy: errore");
      const xmlText = j?.xml;
      if(!xmlText || typeof xmlText !== "string") throw new Error("XML mancante");

      state.xmlModifiedTime = j?.modifiedTime || null;
      state.lastFetchAt = Date.now();
      localStorage.setItem(XML_PROXY_CFG.cacheKey, JSON.stringify({ at: state.lastFetchAt, xml: xmlText, modifiedTime: state.xmlModifiedTime }));

      showLoader(isFirstPass ? "Parsing…" : "Aggiornamento…");
      state.docs = await parseEasyfattXml(xmlText);
      state.fatturatoLordo = computeFatturatoLordo(state.docs); // CODEX: calcolo fatturato lordo da XML

      const powderDocs = [];
      for(const d of state.docs){
        const pLines = d.lines.filter(x=>x.powder);
        if(!pLines.length) continue;
        const totalKg = pLines.reduce((a,x)=>a+(x.lineKg||0),0);
        const alertLines = d.lines.filter(x=>x.alertInfo);
        powderDocs.push({ customer: d.customer, number: d.number, orderNo: d.number, conclusion: d.conclusion, lines: pLines, alerts: alertLines, totalKg });
      }
      state.powderOrders = powderDocs;
      flushAllowlistPendingRender();

      showLoader("Aggiornamento…");
      renderHome();
      setOnlinePill("ok", "Stato: online");
      if(isBoot) bootSet(62, "OK: ordini aggiornati");
      loader.inError = false;
      if(loader.firstRenderDone){
        hideLoader();
      } else {
        requestAnimationFrame(()=> markFirstRenderDone());
      }
      resetSyncBackoff();

    } catch(err) {
      console.warn("syncOrders failed", err);
      showLoaderError("Connessione instabile. Riprovo…");
      const cached = localStorage.getItem(XML_PROXY_CFG.cacheKey);
      if(cached){
        try {
          const c = JSON.parse(cached);
          state.lastFetchAt = c.at || null;
          state.xmlModifiedTime = c.modifiedTime || null;
          state.docs = await parseEasyfattXml(c.xml||"");
          state.fatturatoLordo = computeFatturatoLordo(state.docs); // CODEX: calcolo fatturato da cache
          const powderDocs = [];
          for(const d of state.docs){
            const pLines = d.lines.filter(x=>x.powder);
            if(!pLines.length) continue;
            const totalKg = pLines.reduce((a,x)=>a+(x.lineKg||0),0);
            const alertLines = d.lines.filter(x=>x.alertInfo);
            powderDocs.push({ customer: d.customer, number: d.number, orderNo: d.number, conclusion: d.conclusion, lines: pLines, alerts: alertLines, totalKg });
          }
          state.powderOrders = powderDocs;
          flushAllowlistPendingRender();
        } catch(_e) {}
      }
      renderHome();
      setOnlinePill("bad", "Stato: offline (cache)");
      if(isBoot) bootSet(55, "Connessione lenta… uso cache locale");
      if(!loader.firstRenderDone){
        requestAnimationFrame(()=> markFirstRenderDone());
      }
      scheduleSyncRetry();
    }
  }

  function setOnlinePill(kind, text){
    const dot = $("dotOnline");
    dot.className = "dot";
    if(kind==="ok") dot.classList.add("ok");
    if(kind==="warn") dot.classList.add("warn");
    if(kind==="bad") dot.classList.add("bad");
    $("txtOnline").textContent = text;
  }
  async function queuedSyncOrders(isBoot=false, reason="manual"){
    if(syncInFlight){
      syncQueued = true;
      return currentSyncPromise;
    }
    syncInFlight = true;
    currentSyncPromise = (async()=>{
      try{
        await syncOrders(isBoot, reason);
      }finally{
        syncInFlight = false;
        if(syncQueued){
          syncQueued = false;
          return queuedSyncOrders(false, "queued");
        }
      }
    })();
    return currentSyncPromise;
  }
  let refreshInFlight = false;
  const debounceRefresh = (()=>{ let t=null; return (reason)=>{ clearTimeout(t); t=setTimeout(()=>triggerRefresh(reason), 180); }; })(); // CODEX: debounce auto-refresh (focus/visibility/pageshow)
  async function triggerRefresh(reason="manual"){
    // Refresh leggero per mobile (focus/pageshow/cta)
    if(refreshInFlight) return;
    refreshInFlight = true;
    try{
      await queuedSyncOrders(false, reason);
      renderHome();
      if(reason==="focus" || reason==="pageshow") showToast("Aggiornato", "Dati ricaricati (riapertura).", 1800);
    }finally{
      refreshInFlight = false;
    }
  }
  function setRefreshError(hasError){
    const btn = $("btnHeaderRefresh");
    const badge = $("refreshErrBadge");
    if(btn) btn.classList.toggle("hasError", !!hasError);
    if(badge) badge.style.display = hasError ? "inline-flex" : "none";
  }
  function wireHeaderRefresh(){
    if(globalThis.__REFRESH_BTN_BOUND__) return;
    const btn = $("btnHeaderRefresh");
    if(!btn) return;
    globalThis.__REFRESH_BTN_BOUND__ = true;
    btn.addEventListener("click", async()=>{
      if(globalThis.__updateInFlight__ || refreshInFlight || syncInFlight) return;
      setRefreshError(false);
      btn.classList.add("isSpinning");
      let ok = false;
      try{
        await triggerRefresh("manual_btn");
        ok = !loader.inError;
      }catch(err){
        console.warn("manual refresh failed", err);
      }finally{
        setTimeout(()=> btn.classList.remove("isSpinning"), 850);
        if(!ok) setRefreshError(true);
      }
    });
  }

  
  
  function humanAuthErr(err){
    const code = (err && (err.code||err.message||"")).toString();
    const map = {
      "auth/unauthorized-domain": "Dominio non autorizzato. Verifica in Firebase: Authentication → Settings → Domini autorizzati.",
      "auth/operation-not-allowed": "Provider Google non abilitato. Verifica in Firebase: Authentication → Sign-in method.",
      "auth/popup-blocked": "Popup bloccato dal browser. Riprovo con reindirizzamento…",
      "auth/popup-closed-by-user": "Popup chiuso. Riprova.",
      "auth/cancelled-popup-request": "Richiesta annullata. Riprova.",
      "auth/network-request-failed": "Connessione instabile. Riprova tra qualche secondo.",
      "auth/invalid-api-key": "Config Firebase non valida (apiKey).",
      "auth/invalid-oauth-client-id": "Client OAuth non valido (Google). Controlla la configurazione Web SDK.",
      "auth/redirect-cancelled-by-user": "Accesso annullato. Riprova.",
      "auth/redirect-operation-pending": "Accesso già in corso. Attendi e riprova."
    };
    for (const k in map){ if(code.includes(k)) return map[k]; }
    return "Errore accesso. Controlla rete e riprova.";
  }

// ===============================
  // RENDER
  // ===============================
  function prodRatio(p){
    const startedAt = p.startedAt ? new Date(p.startedAt).getTime() : null;
    if(!startedAt) return 0;
    const elapsed = Date.now() - startedAt;
    const kg = Number(p.totalKg||0);
    const expectedMs = Math.max(1, (kg/500) * 3600 * 1000);
    return elapsed / expectedMs;
  }

  
  function computePartialOrders(){
    const orders = state.powderOrders || [];
    const hist = state.history || [];
    const completedByOrder = new Map();
    for(const h of hist){
      if(!h || !h.orderNo) continue;
      const on = String(h.orderNo);
      const arr = Array.isArray(h.concludedLineKeys) ? h.concludedLineKeys : [];
      if(!completedByOrder.has(on)) completedByOrder.set(on, new Set());
      const set = completedByOrder.get(on);
      for(const k of arr){ if(k) set.add(String(k)); }
    }
    const partial = [];
    const full = [];
    for(const o of orders){
      const on = String(o.orderNo || o.number || "");
      if(!on) continue;
      let autoDone = 0;
      const keys = [];
      for(const l of (o.lines||[])){
        if(isNonProductionLine(l)){
          autoDone++;
          continue;
        }
        const lk = String(l.lineKey||"");
        if(lk) keys.push(lk);
      }
      const total = keys.length + autoDone;
      if(total<=0) continue;
      const doneSet = completedByOrder.get(on) || new Set();
      let doneReal = 0;
      for(const k of keys){ if(doneSet.has(k)) doneReal++; }
      const concludedTotal = doneReal + autoDone;
      const remaining = total - concludedTotal;
      const hasRealProgress = doneReal>0;
      if(hasRealProgress && remaining>0) partial.push({ orderNo:on, customer:o.customer||"", done:concludedTotal, total });
      else if(concludedTotal>0 && remaining<=0) full.push({ orderNo:on, customer:o.customer||"", done:concludedTotal, total });
    }
    return { partial, full };
  }

  function opNormName(s){
    try{
      return norm(String(s||""))
        .replace(/[^a-z0-9\s]/g, "")
        .replace(/\s+/g, "")
        .trim();
    }catch(_e){
      return String(s||"").toLowerCase().trim().replace(/\s+/g,"");
    }
  }
  function sameOperator(a,b){
    const A = opNormName(a);
    const B = opNormName(b);
    if(!A || !B) return false;
    if(A===B) return true;
    if(A.startsWith(B) || B.startsWith(A)) return true;
    const aT = A.split("").filter(Boolean);
    const bT = B.split("").filter(Boolean);
    const short = aT.length<=bT.length ? aT : bT;
    const long = aT.length<=bT.length ? bT : aT;
    const set = new Set(long);
    for(const t of short){ if(t && !set.has(t)) return false; }
    return short.length>0;
  }

  function handlePrimaryCta(){
    const active = state.activeProductions || [];
    const me = (state.user?.fullName || state.operator || "");
    const ownActive = me && active.some(p=>sameOperator(p.operator||p.operatorName||"", me));
    if(ownActive) openRunningModal(); else openProdModal();
  }

  function buildOrderViews(options={}){
    // Filtra righe già concluse e applica priorità/visibilità lato UI (no backend)
    const applyRoleVisibility = options.applyRoleVisibility !== false;
    const includeHidden = options.includeHidden === true;
    const concluded = new Set();
    for(const h of (state.history||[])){
      if(!h || !Array.isArray(h.concludedLineKeys)) continue;
      for(const k of h.concludedLineKeys){ if(k) concluded.add(String(k)); }
    }
    const activeMap = new Map();
    for(const p of (state.activeProductions||[])){
      const keys = Array.isArray(p.selectedLineKeys) ? p.selectedLineKeys : [];
      for(const k of keys){ if(k) activeMap.set(String(k), p); }
    }
    const partialMap = new Map();
    const fullMap = new Map();
    try{
      const { partial, full } = computePartialOrders();
      partial.forEach(p=>partialMap.set(String(p.orderNo), p));
      full.forEach(p=>fullMap.set(String(p.orderNo), p));
    }catch(_e){}

    const isDesktop = window.matchMedia("(min-width: 980px)").matches;
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const isMobileView = isMobile();
    const allowInfo = state.mobileAllowlist || {};
    const allowKeySet = (globalThis.__ALLOW_KEYS__ instanceof Set) ? globalThis.__ALLOW_KEYS__ : new Set();
    const allowLoaded = Boolean(globalThis.__ALLOW_LOADED__);
    const allowFilterActive = Boolean(!isAdmin && isMobileView && allowLoaded);
    const allowGuardActive = Boolean(!isAdmin && isMobileView && !allowLoaded);

    const meOp = (state.user?.fullName || state.operator || "");

    const orders = [];
    const baseOrders = [];
    const orderKeySet = new Set();
    for(const o of (state.powderOrders || [])){
      const orderNo = o.orderNo || o.number || "";
      const note = getOrderNote(o);
      const priorityInfo = computePriorityFromNote(note);
      let autoDone = 0;
      const lines = (o.lines||[]).map(l=>{
        if(isNonProductionLine(l)){
          autoDone++;
          return null;
        }
        const key = String(l.lineKey||"");
        const activeProd = activeMap.get(key) || null;
        const status = concluded.has(key) ? "done" : activeProd ? "active" : "idle";
        const activeOp = activeProd?.operator || activeProd?.operatorName || "";
        const activeIsMe = Boolean(activeProd && sameOperator(activeOp, meOp));
        return { ...l, status, activeProd, activeOp, activeIsMe, conclusion: l.conclusion || o.conclusion || "" };
      }).filter(Boolean).filter(l=>l.status !== "done");
      const alerts = Array.isArray(o.alerts) ? o.alerts : [];
      if(!lines.length){
        if(autoDone>0) continue;
        if(!alerts.length) continue;
      }

      const planDate = priorityInfo.date || extractDateFromText(note);
      const daysAway = planDate ? diffDaysFromNow(planDate) : null;
      const k = getOrderKey(o);
      const baseOrder = { ...o, orderNo, lines, alerts, autoDone, totalLines: lines.length + autoDone, partialInfo: partialMap.get(String(orderNo)) || null, isCompleted: fullMap.has(String(orderNo)), note, priorityInfo, planDate, daysAway };
      baseOrder.__k = k;
      baseOrder.stableKey = k;
      baseOrders.push(baseOrder);
      orderKeySet.add(k);

      let visible = true;
      if(applyRoleVisibility){
        if(isDesktop){
          if(isAdmin){
            visible = true;
          } else {
            const beyondWindow = Boolean(planDate && daysAway!=null && daysAway>3);
            visible = !beyondWindow;
          }
        } else {
          visible = priorityInfo.visible !== false;
        }
      }
      if(visible && allowFilterActive){
        visible = allowKeySet.has(k);
      } else if(allowGuardActive){
        visible = false;
      }
      if(!visible && !includeHidden) continue;
      orders.push(baseOrder);
    }

    return { orders, baseOrders, concluded, activeMap, partialMap, fullMap, orderKeySet, allowKeySet };
  }

  function resolvePackKgForLine(line){
    const parsePackField = (val)=>{
      if(val==null) return null;
      const str = String(val).replace(/,/g,".").trim();
      if(!str) return null;
      const parsed = parseFloat(str);
      return normalizePackValue(parsed);
    };
    const fieldCandidates = [
      line?.packKg, line?.packkg, line?.formatoKg, line?.formato, line?.sizeKg, line?.size,
      line?.pack, line?.packaging, line?.packSize, line?.formatoConfezione
    ];
    for(const f of fieldCandidates){
      const parsed = parsePackField(f);
      if(parsed!=null) return parsed;
    }
    const textCandidates = [
      line?.packKgLabel, line?.formatoLabel, line?.desc, line?.prodotto, line?.product, line?.note, line?.variant, line?.variante,
      `${line?.desc||""} ${line?.um||""}`
    ];
    for(const t of textCandidates){
      const detected = detectPackKg(t||"");
      if(detected!=null) return detected;
    }
    return null;
  }
  function isUnitKg(um){
    const u = norm(um||"");
    return (u==="kg") || /\bkg\b/.test(u);
  }
  function isBagOrPieceUnit(um){
    const u = norm(um||"");
    return /\b(sac|sacco|sacchi|sacchetto|sacchetti)\b/.test(u) || /\b(pz|pez|pezzi|pezzo)\b/.test(u);
  }

  function estimateLineKg(line){
    if(!line) return 0;
    const packParsed = resolvePackKgForLine(line);
    const lineKg = resolveQtyKg({
      qty: line.qty,
      um: line.um,
      uom: line.uom,
      unitaMisura: line.unitaMisura,
      unit: line.unit,
      measure: line.measure,
      packKg: packParsed,
      desc: line.desc || ""
    });
    if(Number.isFinite(lineKg) && lineKg>0) return lineKg;
    const fallback = Number(line.lineKg);
    if(Number.isFinite(fallback) && fallback>0) return fallback;
    return 0;
  }

  function computeVisiblePowderSummary(orders){ // UI-FIX: kg-totali
    const lines = [];
    for(const o of (orders||[])){
      for(const l of (o.lines||[])){ lines.push(l); }
    }
    let totalKg = 0;
    let kg0_5 = 0;
    let kg1 = 0;
    let kg5 = 0;
    let kg10 = 0;
    let kgUnknown = 0;
    const samples = [];
    for(const l of lines){
      const lineKg = estimateLineKg(l);
      if(Number.isFinite(lineKg)) totalKg += lineKg;
      const pack = resolvePackKgForLine(l);
      if(Number.isFinite(lineKg) && lineKg>0){
        const normalizedPack = normalizePackValue(pack, { strict:true });
        if(normalizedPack===0.5){
          kg0_5 += lineKg;
        } else if(normalizedPack===1){
          kg1 += lineKg;
        } else if(normalizedPack===5){
          kg5 += lineKg;
        } else if(normalizedPack===10){
          kg10 += lineKg;
        } else {
          kgUnknown += lineKg;
        }
      }
      if(samples.length < 5) samples.push({ rawQty: l.qty, parsedQty: parseItNumber(l.qty) });
    }
    const kgTotF480 = kg0_5 + kg1;
    const kgTotF830 = kg5 + kg10;
    const filmF480Gr = Math.round(kgTotF480 * 10);
    const filmF830Gr = Math.round(kgTotF830 * 4);
    const bobineF480 = Math.ceil(filmF480Gr / 25000);
    const bobineF830 = Math.ceil(filmF830Gr / 40000);
    const bobine = {
      kg0_5,
      kg1,
      kg5,
      kg10,
      kgTotF480,
      kgTotF830,
      kgUnknown,
      filmF480Gr,
      filmF830Gr,
      bobineF480,
      bobineF830
    };
    return { totalKg, lineCount: lines.length, samples, labels: null, bobine };
  }

  function defaultMagazzinoFilters(){
    return { customer:"", orderQuery:"", item:"" };
  }
  function loadMagazzinoFilters(){
    try{
      const raw = localStorage.getItem(MAG_FILTERS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return { ...defaultMagazzinoFilters(), ...(parsed && typeof parsed==="object" ? parsed : {}) };
    }catch(_e){
      return defaultMagazzinoFilters();
    }
  }
  function saveMagazzinoFilters(filters){
    try{ localStorage.setItem(MAG_FILTERS_KEY, JSON.stringify(filters||defaultMagazzinoFilters())); }catch(_e){}
  }
  function setMagazzinoFilters(next){
    state.magFilters = { ...defaultMagazzinoFilters(), ...(state.magFilters||{}), ...(next||{}) };
    saveMagazzinoFilters(state.magFilters);
  }
  function resetMagazzinoFilters(){
    state.magFilters = defaultMagazzinoFilters();
    saveMagazzinoFilters(state.magFilters);
  }
  function collectMagazzinoItemLabels(detail){
    const labels = [];
    const push = (val)=>{
      if(val==null) return;
      const txt = String(val).trim();
      if(txt) labels.push(txt);
    };
    const order = detail?.order || {};
    for(const l of (order.lines||[])){
      push(l.imballaggio); push(l.imballo); push(l.articolo); push(l.item); push(l.imballaggi); push(l.desc); push(l.code);
    }
    const comp = detail?.comp || {};
    if(Number(comp.productKg)) push("Prodotto da completare");
    comp?.bobine?.forEach?.((_,label)=> push(label));
    if(Number(comp.etichette)) push("Etichette");
    comp?.scatole?.forEach?.((_,label)=> push(label));
    comp?.divisori?.forEach?.((_,label)=> push(label));
    comp?.altri?.forEach?.((_,label)=> push(label));
    if((comp.nonConfig||[]).length) push("Non configurati");
    return labels;
  }
  function collectMagazzinoOptions(orderDetails){
    const customers = new Map();
    const items = new Map();
    const push = (map, label)=>{
      const normVal = stableNorm(label);
      if(!normVal || map.has(normVal)) return;
      map.set(normVal, String(label).trim());
    };
    for(const detail of (orderDetails||[])){
      const order = detail?.order || {};
      const customerRaw = order.customer || order.cliente || order.customerName || order.ragioneSociale || "";
      push(customers, customerRaw);
      const labels = collectMagazzinoItemLabels(detail);
      for(const lbl of labels){ push(items, lbl); }
    }
    const toArr = (map)=> Array.from(map.values()).sort((a,b)=> a.localeCompare(b,"it",{ sensitivity:"base" }));
    return { customers: toArr(customers), items: toArr(items) };
  }
  function collectMagazzinoItemNorms(detail){
    const set = new Set();
    for(const lbl of collectMagazzinoItemLabels(detail)){
      const n = stableNorm(lbl);
      if(n) set.add(n);
    }
    return set;
  }
  function aggregateMagazzinoTotalsFromDetails(orderDetails){
    const totals = { productKg:0, bobine:new Map(), etichette:0, scatole:new Map(), divisori:new Map(), altri:new Map(), nonConfig:[], warnings:[] };
    totals.linesTotal=0; totals.linesOk=0; totals.linesWarn=0; totals.linesNonConfig=0;
    for(const { comp } of (orderDetails||[])){
      const c = comp || {};
      totals.linesTotal += Number(c.linesTotal||0);
      totals.linesOk += Number(c.linesOk||0);
      totals.linesWarn += Number(c.linesWarn||0);
      totals.linesNonConfig += Number(c.linesNonConfig||0);
      totals.productKg += Number(c.productKg||0);
      c?.bobine?.forEach?.((qty,label)=> magAddToMap(totals.bobine, label, qty));
      totals.etichette += Number(c.etichette||0);
      c?.scatole?.forEach?.((qty,label)=> magAddToMap(totals.scatole, label, qty));
      c?.divisori?.forEach?.((qty,label)=> magAddToMap(totals.divisori, label, qty));
      c?.altri?.forEach?.((qty,label)=> magAddToMap(totals.altri, label, qty));
      if(Array.isArray(c.nonConfig)) totals.nonConfig.push(...c.nonConfig);
      if(Array.isArray(c.warnings)) totals.warnings.push(...c.warnings);
    }
    return totals;
  }
  function applyMagazzinoFilters(orderDetails, filters){
    const base = Array.isArray(orderDetails) ? orderDetails : [];
    const applied = { ...defaultMagazzinoFilters(), ...(filters||{}) };
    const custFilter = stableNorm(applied.customer);
    const orderFilter = stableNorm(applied.orderQuery);
    const itemFilter = stableNorm(applied.item);
    const filtered = [];
    for(const detail of base){
      const order = detail?.order || {};
      const customerRaw = order.customer || order.cliente || order.customerName || order.ragioneSociale || "";
      const customerNorm = stableNorm(customerRaw);
      if(custFilter){
        if(customerNorm!==custFilter && !customerNorm.includes(custFilter)) continue;
      }
      if(orderFilter){
        const orderTokens = stableNorm([order.orderNo, order.number, order.docNumber, order.id, order.orderId, order.numero, order.codiceOrdine].filter(Boolean).join(""));
        const lineTokens = stableNorm((order.lines||[]).map(l=>`${l.code||""} ${l.desc||""} ${l.orderNo||""}`).join(""));
        const probe = `${orderTokens} ${lineTokens}`.trim();
        if(!probe || !probe.includes(orderFilter)) continue;
      }
      if(itemFilter){
        const itemNorms = collectMagazzinoItemNorms(detail);
        let ok = false;
        for(const n of itemNorms){
          if(n===itemFilter || n.includes(itemFilter)){ ok=true; break; }
        }
        if(!ok) continue;
      }
      filtered.push(detail);
    }
    const totals = aggregateMagazzinoTotalsFromDetails(filtered);
    return { filteredOrders: filtered, filteredTotals: totals, applied };
  }
  const handleMagOrderInput = debounce((_value)=>{
    // Lo stato viene aggiornato subito su input. Qui persistiamo + re-render.
    try{ saveMagazzinoFilters(state.magFilters); }catch(_e){}
    renderMagazzino();
  }, 180);
  function renderMagFilterChips(container, filters){
    if(!container) return;
    const chips = [];
    const f = { ...defaultMagazzinoFilters(), ...(filters||{}) };
    const push = (key, label, value)=>{
      if(!value) return;
      chips.push(`<button class="magChip" data-key="${key}" type="button">${escapeHtml(label)}: ${escapeHtml(value)} <span class="x" aria-hidden="true">×</span></button>`);
    };
    push("customer", "Cliente", f.customer);
    push("orderQuery", "Ordine", f.orderQuery);
    push("item", "Articolo", f.item);
    container.innerHTML = chips.join("");
    container.style.display = chips.length ? "flex" : "none";
    if(!chips.length) return;
    container.querySelectorAll(".magChip").forEach(chip=>{
      chip.addEventListener("click", ()=>{
        const key = chip.dataset.key;
        if(!key) return;
        setMagazzinoFilters({ [key]: "" });
        renderMagazzino();
      });
    });
  }

  function buildMagazzinoData(){
    const { orders } = buildOrderViews();
    const totals = { productKg:0, bobine:new Map(), etichette:0, scatole:new Map(), divisori:new Map(), altri:new Map(), nonConfig:[], warnings:[] };
    totals.linesTotal=0; totals.linesOk=0; totals.linesWarn=0; totals.linesNonConfig=0;
    const orderDetails = [];
    for(const o of orders){
      const comp = { productKg:0, bobine:new Map(), etichette:0, scatole:new Map(), divisori:new Map(), altri:new Map(), nonConfig:[], warnings:[] };
      comp.linesTotal=0; comp.linesOk=0; comp.linesWarn=0; comp.linesNonConfig=0;
      const status = o.lines.some(l=>l.status==="active") ? "in_produzione" : (o.partialInfo ? "parziale" : "da_fare");
      for(const l of (o.lines||[])){
        const qtyKgRimanenti = magResolveQtyKg(l); // CODEX: kg residui per Statistiche/Magazzino
        const considerLine = (Number.isFinite(qtyKgRimanenti) && qtyKgRimanenti>0);
        if(considerLine){ comp.linesTotal++; totals.linesTotal++; }
        if(considerLine){
          comp.productKg += qtyKgRimanenti;
          totals.productKg += qtyKgRimanenti;
        }
        const packKg = magDetectPackKg(l);
        const { bom, source } = magMatchBom(l, packKg) || {};
        const unsupportedPack = (source==="pack_unsupported");
        if(!packKg || packKg<=0 || !bom){
          const note = unsupportedPack ? "Non configurato (packKg non supportato)" : "";
          const nc = { desc:l.desc, customer:o.customer, orderNo:o.orderNo||o.number, qtyKg:qtyKgRimanenti, packKg, code:l.code||"", note };
          if(considerLine){ comp.linesNonConfig++; totals.linesNonConfig++; }
          comp.nonConfig.push(nc);
          totals.nonConfig.push(nc);
          continue;
        }
        const bags = Number(packKg) ? (qtyKgRimanenti/packKg) : 0;
        let isWarn = false;
        if(!Number.isFinite(bags) || bags<=0){
          const nc = { desc:l.desc, customer:o.customer, orderNo:o.orderNo||o.number, qtyKg:qtyKgRimanenti, packKg, code:l.code||"" };
          if(considerLine){ comp.linesNonConfig++; totals.linesNonConfig++; }
          comp.nonConfig.push(nc);
          totals.nonConfig.push(nc);
          continue;
        }
        if(Math.abs(bags - Math.round(bags)) > 0.01){
          isWarn = true;
          if(considerLine){ comp.linesWarn++; totals.linesWarn++; }
          const warn = `${l.desc} · ${bags.toFixed(2)} sacchi da ${packKg} kg`;
          comp.warnings.push(warn);
          totals.warnings.push(warn);
        }
        if(considerLine && !isWarn){ comp.linesOk++; totals.linesOk++; }
        // CODEX: per i kg totali uso qtyKg (già in kg reali). packKg serve solo per calcolare i sacchi → componenti.
        if(bom.bobine){
          for(const [label,cfg] of Object.entries(bom.bobine)){
            const perBag = Number((cfg && cfg.perBag!=null) ? cfg.perBag : cfg) || 0;
            const unit = (cfg && cfg.unit) || "g";
            const grams = unit==="kg" ? perBag*1000 : perBag;
            magAddToMap(comp.bobine, label, grams * bags);
            magAddToMap(totals.bobine, label, grams * bags);
          }
        }
        if(Number(bom.etichettePerBag)){
          const tot = Number(bom.etichettePerBag||0) * bags;
          comp.etichette += tot;
          totals.etichette += tot;
        }
        if(bom.scatole){
          for(const [label,val] of Object.entries(bom.scatole)){
            const tot = Number(val||0) * bags;
            magAddToMap(comp.scatole, label, tot);
            magAddToMap(totals.scatole, label, tot);
          }
        }
        if(bom.divisori){
          for(const [label,val] of Object.entries(bom.divisori)){
            const tot = Number(val||0) * bags;
            magAddToMap(comp.divisori, label, tot);
            magAddToMap(totals.divisori, label, tot);
          }
        }
        if(bom.altri){
          for(const [label,val] of Object.entries(bom.altri)){
            const tot = Number(val||0) * bags;
            magAddToMap(comp.altri, label, tot);
            magAddToMap(totals.altri, label, tot);
          }
        }
      }
      orderDetails.push({ order:o, comp, status });
    }
    return { totals, orderDetails };
  }
  const WH_MODAL_ALL_KEY = "__wh_all__";
  function buildMagazzinoDetailLookup(orderDetails){
    const map = new Map();
    const push = (key, entry)=>{
      if(!key) return;
      const arr = map.get(key) || [];
      arr.push(entry);
      map.set(key, arr);
    };
    for(const { order, comp } of (orderDetails||[])){
      const orderLabel = `${order.customer||"Cliente"} · Ord. ${order.orderNo||order.number||"—"}`;
      const baseSub = order.conclusion ? `Conclusione: ${order.conclusion}` : "";
      const warnSub = (comp?.warnings?.length ? `Attenzione sacchi: ${comp.warnings.length}` : "");
      const sub = [baseSub, warnSub].filter(Boolean).join(" ·");
      if(comp.productKg){
        push("productKg|Prodotti da completare", { orderLabel, qty: comp.productKg, unit:"kg", desc: sub });
      }
      comp?.bobine?.forEach?.((qty,label)=>{
        push(`bobine|${label}`, { orderLabel, qty, unit:"g", desc: sub });
      });
      if(Number(comp?.etichette)){
        push("etichette|Etichette", { orderLabel, qty: comp.etichette, unit:"pz", desc: sub });
      }
      comp?.scatole?.forEach?.((qty,label)=>{
        push(`scatole|${label}`, { orderLabel, qty, unit:"pz", desc: sub });
      });
      comp?.divisori?.forEach?.((qty,label)=>{
        push(`divisori|${label}`, { orderLabel, qty, unit:"pz", desc: sub });
      });
      comp?.altri?.forEach?.((qty,label)=>{
        push(`altri|${label}`, { orderLabel, qty, unit:"pz", desc: sub });
      });
      for(const nc of (comp?.nonConfig||[])){
        const desc = `${nc.desc||"Prodotto"}${nc.packKg?` · ${nc.packKg} kg`: ""}${nc.note?` · ${nc.note}`:""}`;
        push("nonconfig|Non configurati", { orderLabel, qty: nc.qtyKg||0, unit:"kg", desc });
      }
    }
    return map;
  }
  function buildMagazzinoOverview(totals){
    const items = [];
    const push = (key, label, qty, unit, extra={})=>{
      const numericQty = Number(qty||0);
      if(!Number.isFinite(numericQty) || numericQty<=0) return;
      const sortBase = unit==="g" ? numericQty/1000 : numericQty;
      items.push({ key, label, qty:numericQty, unit: unit||"", type: extra.type||"", subtitle: extra.subtitle||"", sortVal: sortBase });
    };
    push("productKg|Prodotti da completare", "Prodotto da completare", totals.productKg, "kg", { type:"product", subtitle:"Kg totali residui" });
    totals.bobine.forEach((qty,label)=> push(`bobine|${label}`, label, qty, "g", { type:"bobine", subtitle:"Bobine" }));
    push("etichette|Etichette", "Etichette", totals.etichette, "pz", { type:"etichette", subtitle:"Etichette totali" });
    totals.scatole.forEach((qty,label)=> push(`scatole|${label}`, label, qty, "pz", { type:"scatole", subtitle:"Scatole" }));
    totals.divisori.forEach((qty,label)=> push(`divisori|${label}`, label, qty, "pz", { type:"divisori", subtitle:"Divisori" }));
    totals.altri.forEach((qty,label)=> push(`altri|${label}`, label, qty, "pz", { type:"altri", subtitle:"Altri componenti" }));
    if(totals.nonConfig.length){
      push("nonconfig|Non configurati", "Non configurati", totals.nonConfig.length, "pz", { type:"warning", subtitle:"Distinte non configurate" });
    }
    return items.sort((a,b)=> (b.sortVal||0) - (a.sortVal||0));
  }
  function formatWhQty(item){
    if(!item) return "—";
    if(item.unit==="kg") return magFmtKg(item.qty);
    if(item.unit==="g"){
      const asKg = item.qty/1000;
      if(asKg >= 1) return magFmtKg(asKg);
      return magFmtGram(item.qty);
    }
    const base = magFmtFraction(item.qty);
    return item.unit ? `${base} ${item.unit}` : base;
  }
  function formatWhDetailQty(unit, qty){
    const fakeItem = { unit: unit||"", qty };
    return formatWhQty(fakeItem);
  }

  const warehouseCalcHints = {
    "prodotto da completare": "Somma kg di tutti gli ordini non conclusi",
    "kg totali residui": "Kg residui = kg da produrre − kg già prodotti",
    "etichette totali": "Pezzi stimati = numero sacchi totali (1 etichetta per sacco)",
    "scatola americana": "Pezzi stimati = kg ÷ 20",
    "divisorio croce texo": "Pezzi stimati = sacchi per scatola (1 divisorio per scatola)",
    "divisorio z": "Pezzi stimati = sacchi per scatola (1 divisorio per scatola)",
    "bobina blu f480": "Stima bobine = etichette ÷ resa bobina (F480)",
    "bobina f830": "Stima bobine = etichette ÷ resa bobina (F830)"
  };

  function _whNorm(s){
    return String(s || "")
      .toLowerCase()
      .replace(/\s+/g, "")
      .trim();
  }
  function _whBaseTitle(title){
    const t = String(title || "");
    const base = t.split("|")[0];
    return _whNorm(base);
  }

  function getWhCalcHint(titleText, itemObj){
    if(itemObj && itemObj.calcHint) return String(itemObj.calcHint);
    const baseTitle = _whBaseTitle(titleText);
    if(warehouseCalcHints[baseTitle]) return warehouseCalcHints[baseTitle];
    return "";
  }

  function updateMobileAllowUi(ordersList, orderKeySet){
    const allowInfo = state.mobileAllowlist || {};
    const committed = ensureAllowCommittedSet();
    const draft = ensureAllowDraftSet();
    const orderKeySetLocal = (orderKeySet instanceof Set) ? orderKeySet : new Set((ordersList||[]).map(o=>o?.__k || getOrderKey(o)));
    let matchCount = 0;
    for(const k of committed){
      if(orderKeySetLocal.has(k)) matchCount++;
    }
    const totalOrders = Array.isArray(ordersList) ? ordersList.length : 0;
    const selectionCount = committed.size;
    const updatedTxt = fmtAllowlistTs(allowInfo.updatedAt);
    const docCount = committed.size;
    const docMissing = allowInfo.ready && !allowInfo.docExists;
    const updatedLabel = allowInfo.ready
      ? (docMissing ? "Nessuna assegnazione salvata: filtro vuoto." : (allowInfo.allowAll ? "Filtro disattivo: salva per limitare gli ordini." : `Aggiornato ${updatedTxt}${allowInfo.updatedBy ? ` · ${allowInfo.updatedBy}` : ""} · ${docCount} ordini live`))
      : "Sincronizzazione in corso…";
    const lastErrorTxt = allowInfo.lastError || allowInfo.error || (globalThis.__ALLOW_META__||{}).lastError || "";
    const updByEl = $("mobileAllowUpdatedBy");
    if(updByEl) updByEl.textContent = allowInfo.updatedBy ? `Ultimo invio: ${allowInfo.updatedBy}` : "In attesa di primo invio";

    const updEl = $("mobileAllowUpdate");
    if(updEl) updEl.textContent = updatedLabel;
    const totEl = $("mobileAllowTotal");
    if(totEl) totEl.textContent = String(totalOrders);
    const sentEl = $("mobileAllowSent");
    if(sentEl) sentEl.textContent = String(selectionCount);
    const matchEl = $("mobileAllowMatch");
    if(matchEl) matchEl.textContent = String(matchCount);

    refreshAllowDirtyFlag();
    const statusEl = $("mobileAllowStatus");
    const feedback = $("mobileAllowFeedback");
    const status = state.mobileAllowSaveState;
    const hasError = Boolean(lastErrorTxt);
    if(statusEl){
      statusEl.className = "statusBadge";
      if(!allowInfo.ready){
        statusEl.textContent = "Sync…";
      } else if(status==="saving"){
        statusEl.textContent = "Salvataggio…";
        statusEl.classList.add("live");
      } else if(status==="error" || hasError){
        statusEl.textContent = "Errore";
        statusEl.classList.add("error");
      } else if(docMissing){
        statusEl.textContent = "Vuoto";
      } else if(allowInfo.allowAll){
        statusEl.textContent = "Filtro off";
      } else if(state.mobileAllowDirty){
        statusEl.textContent = "Da salvare";
      } else {
        statusEl.textContent = "Salvato";
        statusEl.classList.add("live");
      }
    }
    if(feedback){
      feedback.className = "saveBadge";
      if(!allowInfo.ready){
        feedback.textContent = "Stato: caricamento allowlist…";
      } else if(status==="saving"){
        feedback.textContent = "Salvataggio in corso…";
      } else if(status==="error" || hasError){
        feedback.classList.add("error");
        feedback.textContent = `Salvataggio non consentito${lastErrorTxt ? ` · ${lastErrorTxt}` : ""}`;
      } else if(state.mobileAllowDirty){
        feedback.textContent = "Modifiche locali non salvate.";
      } else if(docMissing){
        feedback.textContent = "Assegnazioni vuote: nessun ordine inviato.";
      } else {
        feedback.classList.add("live");
        const modeTxt = allowInfo.allowAll ? "Filtro disattivo." : "Filtro attivo.";
        feedback.textContent = `${modeTxt} Match: ${matchCount}/${totalOrders}`;
      }
    }
  }

  function renderAdminMobileSendList(allOrders, searchText){
    const list = $("mobileSendList");
    const source = Array.isArray(allOrders) ? allOrders : [];
    const term = norm(searchText || "");
    const filtered = term ? source.filter(o=>{
      const probe = `${o.customer||""} ${o.orderNo||o.number||""} ${o.conclusion||""} ${(o.lines&&o.lines[0]?.desc)||""}`;
      return norm(probe).includes(term);
    }) : source;
    if(!list) return { filteredOrders: filtered, total: source.length };
    list.innerHTML = "";
    if(!filtered.length){
      list.innerHTML = `<div class="muted">Nessun ordine trovato.</div>`;
      return { filteredOrders: [], total: source.length };
    }
    const draft = ensureAllowDraftSet();
    const frag = document.createDocumentFragment();
    for(const o of filtered){
      const key = o.__k || o.stableKey || getOrderKey(o);
      const checked = draft.has(key);
      const line = (o.lines && o.lines[0]) || {};
      const qtyLabel = formatQtyWithKg(line.qty, line.um);
      const row = document.createElement("div");
      row.className = "mobileSendRow";
      if(checked) row.classList.add("selected");
      row.dataset.k = key;
      row.innerHTML = `
        <div class="info">
          <div class="name">${escapeHtml(o.customer||"Cliente")} · Ord. ${escapeHtml(o.orderNo||o.number||"—")}</div>
          <div class="meta">${escapeHtml(line.desc||"Prodotto")} · ${escapeHtml(qtyLabel)}${o.conclusion?` · Consegna: ${escapeHtml(o.conclusion)}`:""}</div>
        </div>
        <div class="mobileSendToggle" role="switch" aria-checked="${checked ? "true" : "false"}">
          <div class="knob"></div>
        </div>`;
      frag.appendChild(row);
    }
    list.appendChild(frag);
    return { filteredOrders: filtered, total: source.length };
  }

  function renderMobileAllowPanel(baseOrders=__allOrdersCache, orderKeySet=__allOrdersKeySet){
    const panel = $("mobileSendCard");
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const isMobileView = isMobile();
    if(!panel) return;
    panel.style.display = isAdmin ? "block" : "none";
    panel.classList.toggle("isMobileAdmin", Boolean(isAdmin && isMobileView));
    panel.classList.toggle("isDesktopAdmin", Boolean(isAdmin && !isMobileView));
    if(!isAdmin) return;

    const ordersList = Array.isArray(baseOrders) ? baseOrders : (__allOrdersCache||[]);
    const orderKeySetLocal = (orderKeySet instanceof Set) ? orderKeySet : (__allOrdersKeySet instanceof Set ? __allOrdersKeySet : new Set((ordersList||[]).map(o=>o?.__k || getOrderKey(o))));
    __allOrdersCache = Array.isArray(ordersList) ? [...ordersList] : [];
    __allOrdersKeySet = new Set(orderKeySetLocal);

    updateMobileAllowUi(ordersList, orderKeySetLocal);
    const status = state.mobileAllowSaveState;
    const resetState = state.mobileAllowReset || {};
    const resetConfirm = Boolean(resetState.confirm);

    const searchInput = $("mobileAllowSearch");
    if(searchInput){
      if(searchInput.value !== (state.mobileAllowSearchTerm||"")){
        searchInput.value = state.mobileAllowSearchTerm || "";
      }
      searchInput.oninput = (e)=>{
        state.mobileAllowSearchTerm = e.target.value || "";
        renderMobileAllowPanel(ordersList, orderKeySetLocal);
      };
    }

    const list = $("mobileSendList");
    const { filteredOrders } = renderAdminMobileSendList(ordersList, state.mobileAllowSearchTerm || "");
    if(list){
      list.__filteredOrders = filteredOrders;
      list.__allOrders = ordersList;
      list.__orderKeySet = orderKeySetLocal;
    }
    if(list){
      if(!list.dataset.bound){
        list.dataset.bound = "1";
        list.addEventListener("click", (e)=>{
          if(e.target.closest("#mobileSendCard")){ e.preventDefault(); e.stopPropagation(); }
          if(e.target.closest("input") || e.target.closest("button") || e.target.closest("textarea")) return;
          const row = e.target.closest(".mobileSendRow");
          if(!row) return;
          const key = row.dataset.k;
          if(!key) return;
          e.preventDefault();
          e.stopPropagation();
          const draft = ensureAllowDraftSet();
          const next = !draft.has(key);
          if(next) draft.add(key); else draft.delete(key);
          refreshAllowDirtyFlag();
          row.classList.toggle("selected", next);
          const toggle = row.querySelector(".mobileSendToggle");
          if(toggle) toggle.setAttribute("aria-checked", next ? "true" : "false");
          updateMobileAllowUi(list.__allOrders || ordersList, list.__orderKeySet || orderKeySetLocal);
        });
      }
    }

    const selectAllBtn = $("btnAllowSelectAll");
    if(selectAllBtn){
      selectAllBtn.onclick = ()=>{
        const set = ensureAllowDraftSet();
        const filtered = (list && Array.isArray(list.__filteredOrders)) ? list.__filteredOrders : filteredOrders;
        for(const o of filtered){
          set.add(o.__k || o.stableKey || getOrderKey(o));
        }
        refreshAllowDirtyFlag();
        const res = renderAdminMobileSendList(list?.__allOrders || ordersList, state.mobileAllowSearchTerm || "");
        if(list) list.__filteredOrders = res.filteredOrders;
        updateMobileAllowUi(list?.__allOrders || ordersList, list?.__orderKeySet || orderKeySetLocal);
      };
    }
    const clearBtn = $("btnAllowClear");
    if(clearBtn){
      clearBtn.onclick = ()=>{
        const set = ensureAllowDraftSet();
        const filtered = (list && Array.isArray(list.__filteredOrders)) ? list.__filteredOrders : filteredOrders;
        for(const o of filtered){
          set.delete(o.__k || o.stableKey || getOrderKey(o));
        }
        refreshAllowDirtyFlag();
        const res = renderAdminMobileSendList(list?.__allOrders || ordersList, state.mobileAllowSearchTerm || "");
        if(list) list.__filteredOrders = res.filteredOrders;
        updateMobileAllowUi(list?.__allOrders || ordersList, list?.__orderKeySet || orderKeySetLocal);
      };
    }
    const saveBtn = $("btnSaveMobileAllow");
    if(saveBtn){
      saveBtn.disabled = status==="saving";
      saveBtn.onclick = ()=> saveMobileAllowlist();
    }
    const resetBtn = $("btnResetMobileAllow");
    if(resetBtn){
      const saving = resetState.status === "saving";
      resetBtn.textContent = resetConfirm ? "Conferma reset" : "Reset invio mobile";
      resetBtn.disabled = saving;
      if(!resetBtn.dataset.bound){
        resetBtn.dataset.bound = "1";
        resetBtn.onclick = ()=> handleMobileAllowResetClick();
      }
    }
    const resetBadge = $("mobileAllowResetStatus");
    if(resetBadge){
      resetBadge.className = "saveBadge";
      const statusTxt = resetState.status || "idle";
      if(statusTxt === "success"){
        resetBadge.classList.add("live");
        resetBadge.textContent = "Reset completato ✅";
      } else if(statusTxt === "error"){
        resetBadge.classList.add("error");
        const err = resetState.lastError || "";
        resetBadge.textContent = `Reset non consentito${err ? ` (${err})` : ""}`;
      } else if(statusTxt === "saving"){
        resetBadge.textContent = "Reset in corso…";
      } else {
        resetBadge.textContent = resetConfirm ? "Premi ancora per confermare" : "Pronto al reset";
      }
    }
  }

  function computeFatturatoLordo(docs){
    let tot = 0;
    let found = false;
    for(const d of (docs||[])){
      const raw = d?.totalDoc;
      const num = Number.isFinite(raw) ? Number(raw) : parseCurrencyValue(raw);
      if(Number.isFinite(num)){
        tot += num;
        found = true;
      }
    }
    return found ? tot : null;
  }

  function resolveFatturatoValue(){
    try{
      if(state.fatturatoLordo!=null && Number.isFinite(state.fatturatoLordo)) return state.fatturatoLordo;
      if((state.fatturatoLordo==null) && (state.docs && state.docs.length)){
        const computed = computeFatturatoLordo(state.docs); // CODEX: calcolo on-demand da XML già in memoria
        if(computed!=null){
          state.fatturatoLordo = computed;
          return computed;
        }
      }
      const el = $("fatValue");
      if(el && el.dataset && el.dataset.value){
        const n = parseCurrencyValue(el.dataset.value);
        if(n!=null) return n;
      }
      const saved = parseCurrencyValue(localStorage.getItem(FAT_VALUE_KEY));
      if(saved!=null) return saved;
    }catch(_e){}
    return null;
  }
  function updateFatturatoUI(){
    const el = $("fatValue");
    const sub = $("fatSubtitle");
    if(!el) return;
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const isWide = window.matchMedia("(min-width: 980px)").matches;
    const shouldReveal = isAdmin || isWide;
    const val = resolveFatturatoValue();
    const numericVal = Number.isFinite(val) ? Number(val) : parseCurrencyValue(val);
    state.fatturatoLordo = numericVal;
    if(numericVal!=null){
      el.dataset.value = String(numericVal);
      try{ localStorage.setItem(FAT_VALUE_KEY, String(numericVal)); }catch(_e){}
    } else {
      delete el.dataset.value;
    }
    const formatted = numericVal!=null ? new Intl.NumberFormat("it-IT", { style:"currency", currency:"EUR" }).format(numericVal) : "Dati non disponibili";
    if(shouldReveal){
      el.classList.add("reveal");
      el.classList.remove("blur");
      el.textContent = formatted;
      if(sub) sub.textContent = isAdmin ? "Fatturato lordo visibile agli amministratori ovunque." : "Fatturato lordo visibile su schermi larghi.";
    } else {
      el.classList.add("blur");
      if(el.classList.contains("reveal")){
        el.textContent = formatted;
      } else {
        el.textContent = "€ —";
      }
      if(sub) sub.textContent = "Tocca per mettere a fuoco il fatturato lordo.";
    }
  }

  function getOrderNote(order){
    try{
      const overridesRaw = localStorage.getItem("ORDER_NOTE_OVERRIDES") || "";
      if(overridesRaw){
        const map = JSON.parse(overridesRaw);
        const key = order.orderNo || order.number || "";
        if(key && map && map[key]) return map[key];
      }
    }catch(_e){}
    return order.note || order.comment || order.internalNote || "";
  }

  function extractDateFromText(text){
    const t = norm(text||"");
    if(!t) return null;
    const monthMap = { "gennaio":0,"febbraio":1,"marzo":2,"aprile":3,"maggio":4,"giugno":5,"luglio":6,"agosto":7,"settembre":8,"ottobre":9,"novembre":10,"dicembre":11 };
    let m = t.match(/(\d{1,2})\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)(?:\s+(\d{4}))?/);
    if(m){
      const d = parseInt(m[1],10);
      const mo = monthMap[m[2]];
      const y = m[3] ? parseInt(m[3],10) : (new Date()).getFullYear();
      if(!isNaN(d) && mo!=null) return new Date(y, mo, d);
    }
    m = t.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
    if(m){
      const d = parseInt(m[1],10);
      const mo = parseInt(m[2],10)-1;
      let y = m[3] ? parseInt(m[3],10) : (new Date()).getFullYear();
      if(y<100) y = 2000 + y;
      if(!isNaN(d) && mo>=0) return new Date(y, mo, d);
    }
    return null;
  }

  function diffDaysFromNow(date){
    if(!date) return null;
    const now = new Date();
    const tzNow = new Date(now.toLocaleString("en-US", { timeZone:"Europe/Rome" }));
    const tzTarget = new Date(date.toLocaleString("en-US", { timeZone:"Europe/Rome" }));
    return Math.floor((tzTarget - tzNow)/(24*3600*1000));
  }

  function computePriorityFromNote(note){
    // Parsing leggero per note di priorità (giorno prima/giorno stesso)
    const n = norm(note||"");
    if(!n) return { priority:"normal", visible:true };
    if(/da\s*fare\s*oggi/.test(n)){
      return { priority:"today", visible:true, reason:"Da fare oggi" };
    }
    const target = extractDateFromText(n);
    if(target){
      const diffDays = diffDaysFromNow(target);
      if(diffDays != null){
        const tzTarget = new Date(target.toLocaleString("en-US", { timeZone:"Europe/Rome" }));
        if(diffDays >= 2) return { priority:"scheduled", visible:false, date: tzTarget };
        if(diffDays >= 1) return { priority:"scheduled", visible:true, date: tzTarget, reason:"Da iniziare domani" };
        if(diffDays >= 0) return { priority:"scheduled", visible:true, date: tzTarget, reason:"Da iniziare oggi" };
      }
    }
    return { priority:"normal", visible:true };
  }

  // CODEX: helper magazzino (match robusto su nome/codice + pack)
  function magNormalizeName(name){
    return norm(name).replace(/\bkg\b/g,"").replace(/\b\d+(?:[\.,]\d+)?\b/g,"").replace(/\s+/g,"").trim();
  }
  function magDetectPackKg(line){
    return resolvePackKgForLine(line);
  }
  function magResolveQtyKg(line){ // CODEX: kg rimanenti realistici per Statistiche/Magazzino
    const kg = resolveQtyKg({
      qty: line?.qty,
      um: line?.um,
      uom: line?.uom,
      unitaMisura: line?.unitaMisura,
      unit: line?.unit,
      measure: line?.measure,
      packKg: magDetectPackKg(line),
      desc: line?.desc || ""
    });
    if(Number.isFinite(kg) && kg>0) return kg;
    const lineKg = Number(line?.lineKg);
    if(Number.isFinite(lineKg) && lineKg>0) return lineKg;
    return 0;
  }
  function magFindPackEntry(packs, packKg){
    if(!packs || packKg==null) return null;
    if(packs[packKg]) return packs[packKg];
    if(packs[String(packKg)]) return packs[String(packKg)];
    const nearKey = Object.keys(packs||{}).find(k=>Math.abs(Number(k||0)-Number(packKg))<0.011);
    return nearKey ? packs[nearKey] : null;
  }
  function magMatchBom(line, packKg){
    const codeKey = norm(line.code||"").replace(/\s+/g,"");
    const normalizedPack = Number(packKg);
    if(codeKey && MAGAZZINO_BOM.byCode[codeKey]){
      const entry = magFindPackEntry(MAGAZZINO_BOM.byCode[codeKey].packs, packKg);
      if(entry) return { bom: entry, source:"code" };
    }
    const nameKey = magNormalizeName(line.desc||"");
    if(nameKey && MAGAZZINO_BOM.byName[nameKey]){
      const entry = magFindPackEntry(MAGAZZINO_BOM.byName[nameKey].packs, packKg);
      if(entry) return { bom: entry, source:"name" };
    }
    const defaultEntry = magFindPackEntry(MAGAZZINO_BOM.defaultByPackKg, packKg);
    if(defaultEntry) return { bom: defaultEntry, source:"default" };
    if(Number.isFinite(normalizedPack)) return { bom:null, source:"pack_unsupported" };
    return { bom:null, source:"not_found" };
  }
  function magFmtKg(val){
    const n = Number(val||0);
    if(!Number.isFinite(n)) return "—";
    return `${n.toFixed(2).replace(/\.0+$/,"").replace(/(\.\d*[1-9])0+$/,"$1")} kg`;
  }
  function magFmtGram(val){
    const n = Number(val||0);
    if(!Number.isFinite(n)) return "—";
    const g = n%1===0 ? n.toFixed(0) : n.toFixed(1); // CODEX: bobine in grammi con max 1 decimale
    return `${g.replace(/\.0$/,"")} g`;
  }
  function magFmtFraction(val){
    const n = Number(val||0);
    if(!Number.isFinite(n)) return "—";
    return n.toFixed(2).replace(/\.0+$/,"").replace(/(\.\d*[1-9])0+$/,"$1");
  }
  function magAddToMap(map, key, delta){
    if(!key) return;
    const cur = Number(map.get(key)||0);
    const add = Number(delta||0);
    if(!Number.isFinite(add)) return;
    map.set(key, cur + add);
  }


function escapeHtml(s){
  return String(s==null?"":s).replace(/[&<>"']/g, (c)=>({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c]));
}

function tsFromId(id){
  try{
    const n = Number(String(id||"").split("_")[0]);
    return Number.isFinite(n) ? n : 0;
  }catch(_e){ return 0; }
}

function renderCompletedSection(){
  const list = $("completedList");
  const empty = $("completedEmpty");
  const badge = $("completedBadge");
  if(!list || !empty || !badge) return;

  const hist = Array.isArray(state.history) ? state.history.slice() : [];
  hist.sort((a,b)=> tsFromId(b.id||b.at||0) - tsFromId(a.id||a.at||0));

  const entries = hist.filter(h=>h && (h.orderNo || h.customer || h.operator)).slice(0, 10);
  badge.textContent = entries.length ? String(entries.length) : "0";

  list.innerHTML = "";
  if(!entries.length){
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";
  const isAdmin = Boolean(state.user && state.user.isAdmin);
  let adminBox = document.getElementById("completedAdmin");
  if(isAdmin){
    if(!adminBox){
      adminBox = document.createElement("div");
      adminBox.id = "completedAdmin";
      adminBox.style.margin = "10px 0";
      adminBox.innerHTML = `<button class="btn bad" id="btnClearCompleted" style="width:100%;">Cancella tutti conclusi</button>`;
      list.parentElement.appendChild(adminBox);
    }
    const btn = adminBox.querySelector("#btnClearCompleted");
    if(btn) btn.onclick = ()=> clearCompletedHistory();
    adminBox.style.display = "block";
  } else if(adminBox){
    adminBox.style.display = "none";
  }

  // status maps (in base all'XML corrente)
  let partialSet = new Set(), fullSet = new Set();
  try{
    const { partial, full } = computePartialOrders();
    for(const p of partial) partialSet.add(String(p.orderNo));
    for(const f of full) fullSet.add(String(f.orderNo));
  }catch(_e){}

  for(const h of entries){
    const orderNo = h.orderNo ? String(h.orderNo) : "—";
    const customer = h.customer || "";
    const operator = h.operator || h.operatorName || (h.userName||"") || "Operatore";
    const at = h.at ? fmtDateTime(h.at) : "";
    const kg = (()=>{
      try{
        if(Array.isArray(h.perLine) && h.perLine.length){
          return Math.round(h.perLine.reduce((a,x)=>a + (Number(x.producedKg||0)||0), 0));
        }
      }catch(_e){}
      return null;
    })();

    let status = "Produzione registrata";
    if(fullSet.has(orderNo)) status = "Ordine concluso";
    else if(partialSet.has(orderNo)) status = "Ordine parzialmente concluso";

    const div = document.createElement("div");
    div.className = "item completedItem rowPress";
    div.innerHTML = `
      <div class="top">
        <div>
          <div class="name ellipsis" title="Ordine n. ${escapeHtml(orderNo)} ${customer?`· ${escapeHtml(customer)}`:""}">Ordine n. ${escapeHtml(orderNo)} ${customer?`· ${escapeHtml(customer)}`:""}</div>
          <div class="completedMeta">
            <div><b>${escapeHtml(operator)}</b></div>
            ${at?`<div class="kv">${escapeHtml(at)}</div>`:""}
            ${kg!=null?`<div class="kv"><b>${kg}</b> kg</div>`:""}
            <div>${escapeHtml(status)}</div>
          </div>
        </div>
        <div class="badge">Dettagli</div>
      </div>
    `;
    div.addEventListener("click", ()=> openHistModal(h.id));
    list.appendChild(div);
  }
}

function openHistModal(id){
  const h = (state.history||[]).find(x=>x && x.id===id);
  if(!h) return;

  const orderNo = h.orderNo ? String(h.orderNo) : "—";
  const customer = h.customer || "";
  const operator = h.operator || h.operatorName || "Operatore";
  $("histTitle").textContent = `Ordine n. ${orderNo}${customer?` · ${customer}`:""}`;
  $("histSub").textContent = `Operatore: ${operator}${h.at?` · ${fmtDateTime(h.at)}`:""}`;

  const body = $("histBody");
  const lines = Array.isArray(h.perLine) ? h.perLine : [];
  const lineHtml = lines.length ? lines.map(l=>`
    <div class="item" style="margin-bottom:10px;">
      <div class="top">
        <div>
          <div class="name">${escapeHtml(l.desc||"")}</div>
          <div class="muted">Pianificati: <b>${escapeHtml(String(l.plannedKg??"—"))}</b> kg · Prodotti: <b>${escapeHtml(String(l.producedKg??"—"))}</b> kg</div>
        </div>
        <div class="badge">${escapeHtml(String(l.qty??""))} ${escapeHtml(String(l.um??""))}</div>
      </div>
      ${l.code?`<div class="muted" style="margin-top:6px;">Codice: <b>${escapeHtml(String(l.code))}</b></div>`:""}
    </div>
  `).join("") : `<div class="muted">Nessun dettaglio righe disponibile.</div>`;

  const sig = h.signature ? `<div style="margin-top:14px;"><div class="muted" style="margin-bottom:6px;">Firma</div><img src="${h.signature}" alt="Firma" style="width:100%; max-width:520px; border:1px solid var(--stroke); border-radius:14px; background:#fff;"></div>` : "";

  body.innerHTML = `
    <div class="muted">Stato: <b>${escapeHtml((()=>{ try{ const {partial,full}=computePartialOrders(); const ps=new Set(partial.map(x=>String(x.orderNo))); const fs=new Set(full.map(x=>String(x.orderNo))); if(fs.has(orderNo)) return "Ordine concluso"; if(ps.has(orderNo)) return "Ordine parzialmente concluso"; }catch(_e){} return "Storico"; })())}</b></div>
    <div style="height:12px"></div>
    ${lineHtml}
    ${sig}
  `;

  $("histModal").classList.add("show");
  lockBody();
}

function renderHome(){
    if(!loader.firstRenderDone){
      showLoader("");
    }
    let partialCount = 0;
    let prodKey = null;
    let alertKey = null;
    relocateStatsCard(); // CODEX: mantiene Statistiche nella colonna panoramica
    try{ const el=$('homeWelcome'); if(el && state.user){ el.textContent = `Benvenuto, ${state.user.fullName}`; } }catch(e){}

    const views = buildOrderViews();
    pruneSelectionAgainstOrders(views.baseOrders);
    updateSelectionCounter();
    const visibleOrders = views.orders; // UI-FIX: kg-totali
    const kgSummary = computeVisiblePowderSummary(visibleOrders); // UI-FIX: kg-totali
    $("kPowderLines").textContent = kgSummary.lineCount ? kgSummary.lineCount.toString() : "0"; // UI-FIX: kg-totali
    setHomeKgTotali(kgSummary.totalKg); // UI-FIX: kg-totali
    const kPowderMeta = $("kPowderMeta"); // UI-FIX: kg-totali
    if(kPowderMeta) kPowderMeta.textContent = `Calcolato su ${kgSummary.lineCount} righe visibili`; // UI-FIX: kg-totali
    const bobine = kgSummary.bobine;
    const kBobineF480 = $("kBobineF480");
    const kBobineF830 = $("kBobineF830");
    const kBobineF480Meta = $("kBobineF480Meta");
    const kBobineF830Meta = $("kBobineF830Meta");
    const kBobineUnknown = $("kBobineUnknown");
    const fmtInt = (n)=> Number.isFinite(n) ? Math.max(0, Math.round(n)).toLocaleString("it-IT") : "0";
    const fmtKg = (n)=>{
      const num = Number(n||0);
      if(!Number.isFinite(num)) return "0";
      return num.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
    };
    const fmtFilm = (n)=>{
      const num = Number(n||0);
      if(!Number.isFinite(num)) return "0";
      return Math.round(num).toLocaleString("it-IT");
    };
    if(kBobineF480 && kBobineF830){
      if(bobine){
        const capF480Valid = Number.isFinite(bobine.bobineF480);
        const capF830Valid = Number.isFinite(bobine.bobineF830);
        kBobineF480.textContent = capF480Valid && bobine.bobineF480!=null ? fmtInt(bobine.bobineF480) : "—";
        kBobineF830.textContent = capF830Valid && bobine.bobineF830!=null ? fmtInt(bobine.bobineF830) : "—";
        if(kBobineF480Meta){
          kBobineF480Meta.textContent = capF480Valid ? "" : "Stima non disponibile";
          if(capF480Valid){
            kBobineF480Meta.innerHTML = `Kg 0,5: ${fmtKg(bobine.kg0_5)} • Kg 1: ${fmtKg(bobine.kg1)}<br>Tot F480: ${fmtKg(bobine.kgTotF480)} kg<br>Film: ${fmtFilm(bobine.filmF480Gr)} g • Bobina: 25 kg`;
          }
        }
        if(kBobineF830Meta){
          kBobineF830Meta.textContent = capF830Valid ? "" : "Stima non disponibile";
          if(capF830Valid){
            kBobineF830Meta.innerHTML = `Kg 5: ${fmtKg(bobine.kg5)} • Kg 10: ${fmtKg(bobine.kg10)}<br>Tot F830: ${fmtKg(bobine.kgTotF830)} kg<br>Film: ${fmtFilm(bobine.filmF830Gr)} g • Bobina: 40 kg`;
          }
        }
        if(kBobineUnknown){
          const unknown = Number(bobine.kgUnknown||0);
          if(unknown>0){
            kBobineUnknown.style.display = "block";
            kBobineUnknown.textContent = `Non classificati: ${fmtKg(unknown)} kg`;
          } else {
            kBobineUnknown.style.display = "none";
          }
        }
      } else {
        kBobineF480.textContent = "—";
        kBobineF830.textContent = "—";
        if(kBobineF480Meta) kBobineF480Meta.textContent = "Stima non disponibile";
        if(kBobineF830Meta) kBobineF830Meta.textContent = "Stima non disponibile";
        if(kBobineUnknown) kBobineUnknown.style.display = "none";
      }
    }
    const pOrders = state.powderOrders || [];
    const badgeEl = $("badgeCounts");
    if(badgeEl){
      const isAdmin = Boolean(state.user && state.user.isAdmin);
      const allowInfo = state.mobileAllowlist || {};
      const allowLoaded = Boolean(globalThis.__ALLOW_LOADED__);
      const mobileView = isMobile();
      if(mobileView && !isAdmin && !allowLoaded){
        badgeEl.textContent = "— ordini";
      } else {
        const count = (mobileView && !isAdmin) ? visibleOrders.length : pOrders.length;
        const noun = count === 1 ? "ordine" : "ordini";
        badgeEl.textContent = `${count} ${noun}`;
      }
    }
    const alertOrder = pOrders.find(o=>Array.isArray(o.alerts) && o.alerts.length);
    if(alertOrder){
      const a = (alertOrder.alerts || [])[0] || {};
      const label = (a.desc || a.alertInfo?.label || "").trim();
      const orderId = alertOrder.number || alertOrder.orderNo || "";
      const customer = alertOrder.customer || "";
      const base = [orderId, label || customer].filter(Boolean).join("|");
      alertKey = base ? base.slice(0,160) : null;
    }
    renderMobileAllowPanel(views.baseOrders, views.orderKeySet);
    const mobileInfo = $("mobileAllowInfo");
    if(mobileInfo){
      const showMobileInfo = isMobile() && state.user && !(state.user && state.user.isAdmin);
      mobileInfo.style.display = showMobileInfo ? "block" : "none";
      if(showMobileInfo){
        const allowInfo = state.mobileAllowlist || {};
        const allowLoaded = Boolean(globalThis.__ALLOW_LOADED__);
        const count = visibleOrders.length;
        const docMissing = allowLoaded && !allowInfo.docExists;
        if(docMissing){
          mobileInfo.textContent = "Assegnazioni non configurate";
        } else if(allowLoaded && count===0){
          mobileInfo.textContent = "Nessun ordine assegnato dall’admin";
        } else {
          mobileInfo.innerHTML = `Ordini assegnati: <span id=\"mobileAllowCount\">${count}</span><span id=\"mobileAllowMsg\" style=\"margin-left:6px; color:var(--muted); font-weight:800;\"></span>`;
          const countEl = $("mobileAllowCount");
          const msgEl = $("mobileAllowMsg");
          if(countEl) countEl.textContent = String(count);
          if(msgEl) msgEl.textContent = "";
          if(allowLoaded && count===0 && msgEl){
            msgEl.textContent = "Assegnazioni attive: nessun ordine";
          }
        }
      }
    }

    let txt = "Ordini: ";
    if(state.xmlModifiedTime) txt += `aggiornati ${state.xmlModifiedTime}`;
    else if(state.lastFetchAt) txt += `aggiornati ${fmtDateTime(state.lastFetchAt)}`;
    else txt += "in sincronizzazione…";
    $("txtXmlTime").textContent = txt;
    updateFatturatoUI(); // CODEX: aggiornamento UI fatturato lordo

    // Banner ordini parzialmente conclusi (globale)
    try{
      const { partial } = computePartialOrders();
      partialCount = partial.length;
      state.partialOrders = partial;
      const b = $("partialBanner");
      if(b){
        if(partial.length){
          b.dataset.display = "flex";
          b.style.display = "flex";
          requestAnimationFrame(()=> b.classList.add("show"));
          const n = partial.length;
          $("partialBannerTitle").textContent = `Ci sono ${n} ordini parzialmente conclusi in corso`;
          $("partialBannerSub").textContent = `Apri Produzione per completare le righe rimanenti.`;
        } else {
          b.classList.remove("show");
          setTimeout(()=>{ b.style.display = "none"; }, 180);
        }
      }
      if($("partialModal")?.classList.contains("show")) renderPartialOrdersList(); // CODEX: re-render immediato elenco parziali
    }catch(_e){}

    // Ordini conclusi (sezione Home)
    try{ renderCompletedSection(); }catch(_e){}

    const active = state.activeProductions || [];
    const strip = $("prodStrip");
    if(active.length){
      strip.style.display = "block";
      $("prodCount").textContent = String(active.length);
      const parts = active.slice(0,6).map(p=>`${p.operator||"Operatore"}: ${p.customer||"Cliente"} · Ordine n. ${p.orderNo||"—"}`);
      const marqueeTxt = parts.join("   •  ") + (active.length>6 ? "   •   ..." : "");
      $("prodMarquee").textContent = marqueeTxt;
      prodKey = `${active.length}|${marqueeTxt}`.slice(0,160);
      const ratios = active.map(p=>prodRatio(p));
      const r = ratios.length ? Math.max(...ratios) : 0;
      const hue = Math.max(0, 120 - (120 * Math.min(1,r)));
      strip.style.background = `hsla(${hue}, 80%, 45%, .22)`;
      strip.style.borderColor = `hsla(${hue}, 80%, 55%, .35)`;
    } else {
      strip.style.display = "none";
      prodKey = null;
    }
    try{
      const btn = $("btnGoProd");
      if(btn){
        const me = (state.user?.fullName || state.operator || "").toLowerCase();
        const ownActive = me && active.some(p=>String(p.operator||"").toLowerCase()===me);
        btn.textContent = ownActive ? "APRI PRODUZIONE IN CORSO" : "VAI IN PRODUZIONE";
        btn.setAttribute("aria-label", btn.textContent);
      }
    }catch(_e){}

    renderStats();
    renderHeaderKpis();
    renderMagazzino(); // CODEX: re-render magazzino dopo gli stessi filtri degli ordini
    if(isMobile()){
      checkMobileEvents({ partialCount, prodKey, alertKey });
    }
    if(!loader.firstRenderDone){
      showLoader("");
    }
  }

  
  async function bumpOperatorKg(uid, fullName, kg){
    if(!state.firebase.ok || !uid) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const ref = fs.doc(db, "operatorStats", uid);
    await fs.runTransaction(db, async(tx)=>{
      const snap = await tx.get(ref);
      const cur = snap.exists() ? (snap.data()||{}) : {};
      const totalKg = Number(cur.totalKg||0) + Number(kg||0);
      const totalRuns = Number(cur.totalRuns||0) + 1;
      tx.set(ref, { uid, fullName, totalKg, totalRuns, updatedAt: nowIso() }, { merge:true });
    });
  }

  function renderGlobalStatsSummary(){
    const list = $("statsList");
    const badge = $("statsBadge");
    if(!badge) return;
    const clearedAt = getStatsClearTs();
    const statsHist = clearedAt ? getStatsHistoryEntries() : [];
    const stats = clearedAt ? {
      concludedCountTotal: statsHist.length,
      concludedKgTotal: statsHist.reduce((a,h)=>a + Number(h.kg||0), 0),
      updatedAt: null,
      updatedBy: ""
    } : getGlobalStatsData();
    const fmtCount = (n)=> Number.isFinite(n) ? Math.max(0, Math.round(n)).toLocaleString("it-IT") : "—";
    const fmtKg = (n)=> Number.isFinite(n) ? `${Math.round(Math.max(0, Number(n)||0)).toLocaleString("it-IT")} kg` : "—";
    badge.textContent = fmtCount(stats.concludedCountTotal);
    if(!list || !list.parentElement) return;
    let summary = document.getElementById("globalStatsSummary");
    if(!summary){
      summary = document.createElement("div");
      summary.id = "globalStatsSummary";
      summary.style.padding = "12px";
      summary.style.margin = "0 0 12px";
      summary.style.borderRadius = "14px";
      summary.style.border = "1px solid var(--stroke)";
      summary.style.background = "rgba(0,0,0,.02)";
      list.parentElement.insertBefore(summary, list);
    }
    const desc = clearedAt ? "Dati storici eliminati su questo dispositivo." : "Cumulativo totale, indipendente dai record eliminati.";
    summary.innerHTML = `
      <div class="stepTitle" style="margin:0 0 6px 0;">Statistiche globali</div>
      <div class="muted" style="margin-bottom:8px;">${desc}</div>
      <div style="display:flex; align-items:center; justify-content:space-between; font-weight:800;">
        <div class="muted" style="font-weight:800;">Ordini conclusi</div>
        <div>${fmtCount(stats.concludedCountTotal)}</div>
      </div>
      <div style="display:flex; align-items:center; justify-content:space-between; margin-top:8px; font-weight:800;">
        <div class="muted" style="font-weight:800;">Kg totali</div>
        <div>${fmtKg(stats.concludedKgTotal)}</div>
      </div>
    `;
  }
  function renderOperatorLeaderboardSection(data, opts={}){
    const container = $("operatorLeaderboard");
    if(!container) return;
    const canSeeStats = opts.canSeeStats !== false;
    const rangeLabel = opts.rangeLabel || "Questo mese";
    const baseData = Array.isArray(data) ? data : [];
    let currentSort = (opts.sortOverride || readOpRankSort()) === "kg" ? "kg" : "orders";
    if(!canSeeStats){
      container.innerHTML = `<div class="opLbCard"><div class="opLbEmpty">Statistiche complete riservate agli amministratori.</div></div>`;
      return;
    }
    container.innerHTML = `
      <div class="opLbCard">
        <div class="opLbHead">
          <div>
            <div class="opLbTitle">Classifica operatori</div>
            <div class="opLbMeta">${escapeHtml(rangeLabel)} · Ordinata per ${currentSort==="kg" ? "kg prodotti" : "ordini conclusi"}</div>
          </div>
          <div class="opLbToggles" role="group" aria-label="Ordina classifica operatori">
            <button class="opLbToggleBtn" data-sort="orders" type="button">Ordini</button>
            <button class="opLbToggleBtn" data-sort="kg" type="button">Kg</button>
          </div>
        </div>
        <div class="opLbList" id="opLbList"></div>
      </div>`;
    const listEl = container.querySelector("#opLbList");
    const metaEl = container.querySelector(".opLbMeta");
    const buttons = Array.from(container.querySelectorAll(".opLbToggleBtn"));
    const applySort = (mode)=>{
      currentSort = mode === "kg" ? "kg" : "orders";
      saveOpRankSort(currentSort);
      buttons.forEach(btn=>{
        const active = (btn.dataset.sort === currentSort);
        btn.classList.toggle("active", active);
        if(active) btn.setAttribute("aria-pressed","true"); else btn.setAttribute("aria-pressed","false");
      });
      if(metaEl){
        metaEl.textContent = `${rangeLabel} · Ordinata per ${currentSort==="kg" ? "kg prodotti" : "ordini conclusi"}`;
      }
      if(!listEl) return;
      const sorted = baseData.slice().sort((a,b)=>{
        if(currentSort==="kg"){
          const diff = (b.kg||0) - (a.kg||0);
          if(diff!==0) return diff;
          return (b.orders||0) - (a.orders||0);
        }
        const diff = (b.orders||0) - (a.orders||0);
        if(diff!==0) return diff;
        return (b.kg||0) - (a.kg||0);
      });
      if(!sorted.length){
        listEl.innerHTML = `<div class="opLbEmpty">Nessun dato disponibile.</div>`;
        return;
      }
      const rowsHtml = sorted.map((item, idx)=>{
        const rank = idx + 1;
        const badgeClass = rank<=3 ? ` top${rank}` : "";
        const label = escapeHtml(item.operatorLabel || "Sconosciuto");
        const kgTxt = formatMonthlyKg(item.kg);
        const ordTxt = formatMonthlyOrders(item.orders);
        const eventsTxt = formatMonthlyOrders(item.eventsCount);
        return `
          <div class="opLbRow${badgeClass}">
            <div class="opLbRank">#${rank}</div>
            <div>
              <div class="opLbName">${label}</div>
              <div class="opLbSub">Attività: ${eventsTxt}</div>
            </div>
            <div class="opLbMetrics">
              <div class="opLbMetric">
                <div class="lbl">Kg mese</div>
                <div class="val">${kgTxt}</div>
              </div>
              <div class="opLbMetric">
                <div class="lbl">Ordini mese</div>
                <div class="val">${ordTxt}</div>
              </div>
            </div>
          </div>`;
      }).join("");
      listEl.innerHTML = rowsHtml;
    };
    buttons.forEach(btn=>{
      btn.addEventListener("click", ()=>{
        applySort(btn.dataset.sort === "kg" ? "kg" : "orders");
      });
    });
    applySort(currentSort);
  }

  function renderStats(){
    const list = $("statsList");
    const canSeeStats = Boolean((state.user && state.user.isAdmin) || window.matchMedia("(min-width: 980px)").matches);
    const statsHist = getStatsHistoryEntries();
    const statsHistAll = getStatsHistoryEntriesAll();
    const { start, end, label: rangeLabel } = getCurrentMonthRange();
    const leaderboardData = computeOperatorLeaderboard(statsHistAll, start, end);
    renderOperatorLeaderboardSection(leaderboardData, { canSeeStats, rangeLabel });
    const badgeEl = $("statsBadge");
    const badgeValue = statsHist.length ? Math.max(0, Math.round(statsHist.length||0)).toString() : "0";
    if(badgeEl) badgeEl.textContent = badgeValue;
    if(!canSeeStats){
      list.innerHTML = `<div class="muted">Statistiche complete riservate agli amministratori.</div>`;
      return;
    }
    renderGlobalStatsSummary();

    // Admin: reset storico
    try{
      const adminBoxId = "adminStatsBox";
      let box = document.getElementById(adminBoxId);
      if(state.user && state.user.isAdmin){
        if(!box){
          box = document.createElement("div");
          box.id = adminBoxId;
          box.style.marginTop = "12px";
          box.innerHTML = `
            <div class="divider"></div>
            <div class="stepTitle" style="font-size:14px; margin-top:0;">Admin</div>
            <button class="btn bad" id="btnClearHistory" style="width:100%;">Elimina dati storici</button>
            <div class="muted" id="statsClearFeedback" style="margin-top:8px;">Attenzione: operazione irreversibile.</div>
          `;
          list.parentElement.appendChild(box);
        }
      } else {
        if(box) box.remove();
      }
    }catch(_e){}
    const hist = statsHist;
    const cleared = getStatsClearTs();
    if(!hist.length){
      const clearedMsg = cleared ? `<div class="muted" style="margin-top:6px;">Dati storici eliminati su questo dispositivo.</div>` : "";
      list.innerHTML = `<div class="muted">Nessun dato storico disponibile (in attesa delle prime produzioni).</div>${clearedMsg}`;
      return;
    }
    const agg = new Map();
    for(const h of hist){
      const op = h.operator;
      const kg = Number(h.kg||0);
      const ms = Number(h.durationMs||0);
      const a = agg.get(op) || { kg:0, ms:0, n:0 };
      a.kg += kg; a.ms += ms; a.n += 1;
      agg.set(op, a);
    }
    const rows = Array.from(agg.entries()).map(([op,a])=>{
      const hours = a.ms/3600000;
      const speed = hours>0 ? (a.kg/hours) : 0;
      return { op, ...a, speed };
    }).sort((x,y)=>y.kg-x.kg);

    list.innerHTML = "";
    for(const r of rows){
      const div = document.createElement("div");
      div.className = "item";
      div.innerHTML = `
        <div class="top">
          <div>
            <div class="name">${r.op}</div>
            <div class="sub">${r.n} produzioni · Velocità media: ${Math.round(r.speed)} kg/h</div>
          </div>
          <div class="badge">${Math.round(r.kg)} kg</div>
        </div>`;
        list.appendChild(div);
    }
  }
  function wireStatsClearAction(){
    if(globalThis.__STATS_CLEAR_HANDLER_BOUND__) return;
    globalThis.__STATS_CLEAR_HANDLER_BOUND__ = true;
    document.addEventListener("click", (e)=>{
      const btn = e.target?.closest("#btnClearHistory");
      if(!btn) return;
      if(!(state.user && state.user.isAdmin)){
        showToast("Accesso limitato", "Solo gli amministratori possono azzerare le statistiche.");
        return;
      }
      const msg = "Confermi eliminazione dati storici? Questa azione non è reversibile.";
      if(!confirm(msg)) return;
      clearProdStatsHistoryHard();
    });
  }

  function getWarehouseRowKey(target){
    return target?.closest?.(".whOverviewRow")?.dataset?.key || "";
  }
  function handleWarehouseListActivation(event){
    const isClick = event.type === "click";
    const isKeyboard = event.type === "keydown" && (event.key === "Enter" || event.key === " ");
    if(!isClick && !isKeyboard) return;
    const key = getWarehouseRowKey(event.target);
    if(!key) return;
    if(isKeyboard){
      event.preventDefault();
    } else if(event.detail === 0){
      // Evita doppio trigger per attivazione tastiera (il keydown gestisce già)
      return;
    }
    openWhModal(key);
  }
  function bindWarehouseListDelegation(container){
    const body = container || $("warehouseBody");
    if(!body || body.dataset.whDelegated === "true") return;
    body.dataset.whDelegated = "true";
    body.addEventListener("click", handleWarehouseListActivation);
    body.addEventListener("keydown", handleWarehouseListActivation);
  }

  function _magId(prefix, base){
    return prefix ? `${prefix}${base}` : base;
  }
  function _magSel(root, selector){
    return root ? root.querySelector(selector) : null;
  }

  // Render UI magazzino dentro un container specifico (supporta modal + desktop senza rompere i filtri)
  function renderMagazzinoPanel(bodyEl, badgeEl, data, prefix=""){
    if(!bodyEl || !badgeEl) return;

    const {
      orderDetails,
      sortedDetails,
      overviewItems,
      visibleItems,
      needsSeeAll,
      filteredTotals,
      applied,
      options
    } = data;

    // Badge
    badgeEl.textContent = `${sortedDetails.length || 0}`;
    badgeEl.title = `Ordini filtrati: ${sortedDetails.length} / Totale: ${orderDetails.length}`;

    // Preserve focus (input ordine) + scroll
    const active = document.activeElement;
    const orderInputId = _magId(prefix, "magFilterOrder");
    const wasOrderFocused = !!(active && bodyEl.contains(active) && active.id === orderInputId);
    const rawOrderValue = wasOrderFocused ? String(active.value || "") : null;
    const selStart = (wasOrderFocused && typeof active.selectionStart === "number") ? active.selectionStart : null;
    const selEnd = (wasOrderFocused && typeof active.selectionEnd === "number") ? active.selectionEnd : null;

    const prevOverview = _magSel(bodyEl, `#${_magId(prefix, "whOverview")}`);
    const prevOverviewScroll = prevOverview ? prevOverview.scrollTop : 0;

    const updatedTxt = state.xmlModifiedTime || (state.lastFetchAt ? fmtDateTime(state.lastFetchAt) : "—");
    const critCount = (filteredTotals.warnings?.length||0) + (filteredTotals.nonConfig?.length||0);
    const kpisHtml = `<div class="whKpiRow">
        <div class="whKpi"><span class="v">${overviewItems.length || 0}</span><span>Articoli monitorati</span></div>
        <div class="whKpi"><span class="v">${critCount}</span><span>Criticità</span></div>
        <div class="whKpi"><span class="v">${escapeHtml(updatedTxt)}</span><span>Aggiornato</span></div>
      </div>`;


    // Manager overview (OK / Warning / Non configurati / Totali + Kg/Etichette se disponibili)
    const warnLines = Number((filteredTotals && filteredTotals.linesWarn)!=null ? filteredTotals.linesWarn : (filteredTotals.warnings?.length||0)) || 0;
    const nonLines = Number((filteredTotals && filteredTotals.linesNonConfig)!=null ? filteredTotals.linesNonConfig : (filteredTotals.nonConfig?.length||0)) || 0;
    const totalLines = Number((filteredTotals && filteredTotals.linesTotal)!=null ? filteredTotals.linesTotal : (warnLines + nonLines)) || 0;
    const okLines = Number((filteredTotals && filteredTotals.linesOk)!=null ? filteredTotals.linesOk : Math.max(0, totalLines - warnLines - nonLines)) || 0;

    const totKg = Number(filteredTotals.productKg||0) || 0;
    const totLab = Number(filteredTotals.etichette||0) || 0;
    const showKg = Number.isFinite(totKg) && totKg>0;
    const showLab = Number.isFinite(totLab) && totLab>0;

    const donutTotal = Math.max(1, okLines + warnLines + nonLines);
    const okDeg = Math.round((okLines / donutTotal) * 360);
    const warnDeg = Math.round((warnLines / donutTotal) * 360);
    const nonDeg = Math.max(0, 360 - okDeg - warnDeg);
    const donutBg = `conic-gradient(var(--whOk) 0deg ${okDeg}deg, var(--whWarn) ${okDeg}deg ${okDeg+warnDeg}deg, var(--whNon) ${okDeg+warnDeg}deg 360deg)`;

    const fmtInt = (n)=> (Number.isFinite(n) ? Math.round(n).toLocaleString("it-IT") : "—");
    const fmtKg = (n)=> (Number.isFinite(n) ? n.toLocaleString("it-IT", { maximumFractionDigits: 0 }) : "—");

    const mgrKpis = [
      { v: fmtInt(totalLines), l:"Totali", tone:"" },
      { v: fmtInt(okLines), l:"OK", tone:"ok" },
      { v: fmtInt(warnLines), l:"Warning", tone:"warn" },
      { v: fmtInt(nonLines), l:"Non configurati", tone:"non" },
      ...(showKg ? [{ v: fmtKg(totKg), l:"Kg residui", tone:"" }] : []),
      ...(showLab ? [{ v: fmtInt(totLab), l:"Etichette", tone:"" }] : [])
    ];

    const mgrKpisHtml = `<div class="whMgrKpis">` + mgrKpis.map(k=>{
      const toneAttr = k.tone ? ` data-tone="${k.tone}"` : "";
      return `<div class="whMgrKpi"${toneAttr}><div class="v">${escapeHtml(String(k.v))}</div><div class="l">${escapeHtml(String(k.l))}</div></div>`;
    }).join("") + `</div>`;

    const mgrHtml = `<div class="whMgr">
      <div class="whMgrCard">
        <div class="whMgrHead">
          <div>
            <div class="whMgrTitle">Overview</div>
            <div class="whMgrSub">Distribuzione stato righe (filtri applicati)</div>
          </div>
          <div class="whMgrMeta">${escapeHtml(updatedTxt)}</div>
        </div>
        ${mgrKpisHtml}
      </div>
      <div class="whMgrCard">
        <div class="whMgrHead">
          <div>
            <div class="whMgrTitle">Stato</div>
            <div class="whMgrSub">OK / Warning / Non configurati</div>
          </div>
        </div>
        <div class="whMgrViz">
          <div class="whDonut" style="background:${donutBg}">
            <div class="whDonutCenter">
              <div class="v">${escapeHtml(String(fmtInt(totalLines)))}</div>
              <div class="l">righe</div>
            </div>
          </div>
          <div class="whLegend">
            <div class="whLegendItem"><span class="whDot"></span><span class="name">OK</span><span class="val">${escapeHtml(String(fmtInt(okLines)))}</span></div>
            <div class="whLegendItem"><span class="whDot warn"></span><span class="name">Warning</span><span class="val">${escapeHtml(String(fmtInt(warnLines)))}</span></div>
            <div class="whLegendItem"><span class="whDot non"></span><span class="name">Non configurati</span><span class="val">${escapeHtml(String(fmtInt(nonLines)))}</span></div>
          </div>
        </div>
      </div>
    </div>`;


    const overviewHtml = visibleItems.length
      ? visibleItems.map(it=>{
        const calcHint = (getWhCalcHint(it.label, it) || "").trim();
        const calcHintHtml = calcHint ? `<div class="calcHint">(${escapeHtml(calcHint)})</div>` : "";
        return `
        <button class="whOverviewRow rowPress" data-key="${escapeHtml(it.key)}" type="button">
          <div style="flex:1; min-width:0;">
            <div class="whOverviewName">${escapeHtml(it.label)}</div>
            ${calcHintHtml}
            ${it.subtitle ? `<div class="whOverviewSub">${escapeHtml(it.subtitle)}</div>`:""}
          </div>
          <div class="whOverviewVal">${formatWhQty(it)}</div>
        </button>`;
      }).join("")
      : `<div class="muted">${orderDetails.length ? "Nessun ordine corrisponde ai filtri." : "Nessun ordine disponibile."}</div>`;

    const critAlert = (()=>{
      const crit = [];
      if((filteredTotals.warnings||[]).length) crit.push(`<div class="badge" style="background:rgba(255,159,10,.14); border-color:rgba(255,159,10,.3);">Solleciti sacchi: ${filteredTotals.warnings.length}</div>`);
      if((filteredTotals.nonConfig||[]).length) crit.push(`<div class="badge" style="background:rgba(255,149,0,.12); border-color:rgba(255,149,0,.3);">Distinte mancanti: ${filteredTotals.nonConfig.length}</div>`);
      return crit.join("");
    })();

    const hasFilters = Boolean(applied.customer || applied.orderQuery || applied.item);

    const idCustomer = _magId(prefix, "magFilterCustomer");
    const idOrder = _magId(prefix, "magFilterOrder");
    const idItem = _magId(prefix, "magFilterItem");
    const idReset = _magId(prefix, "magFiltersReset");
    const idChips = _magId(prefix, "magFilterChips");
    const idResult = _magId(prefix, "magResultBadge");
    const idOverview = _magId(prefix, "whOverview");
    const idSeeAll = _magId(prefix, "whSeeAll");
    const idScrollTop = _magId(prefix, "whScrollTop");

    const filterBarHtml = `<div class="magFilterBar">
      <div class="magFilterField">
        <label class="magFilterLabel" for="${idCustomer}">Cliente</label>
        <select id="${idCustomer}" class="magFilterInput">
          <option value="">Tutti</option>
          ${options.customers.map(c=>`<option value="${escapeHtml(c)}"${stableNorm(c)===stableNorm(applied.customer)?" selected":""}>${escapeHtml(c)}</option>`).join("")}
        </select>
      </div>
      <div class="magFilterField">
        <label class="magFilterLabel" for="${idOrder}">Ordine</label>
        <input id="${idOrder}" class="magFilterInput" type="search" placeholder="Cerca ordine…" value="${escapeHtml(applied.orderQuery||"")}" autocomplete="off" inputmode="search" />
      </div>
      <div class="magFilterField">
        <label class="magFilterLabel" for="${idItem}">Articolo (imballaggio)</label>
        <select id="${idItem}" class="magFilterInput">
          <option value="">Tutti</option>
          ${options.items.map(i=>`<option value="${escapeHtml(i)}"${stableNorm(i)===stableNorm(applied.item)?" selected":""}>${escapeHtml(i)}</option>`).join("")}
        </select>
      </div>
      <div class="magFilterActions">
        <div class="magResultBadge" id="${idResult}">Risultati: ${overviewItems.length} · Ordini: ${sortedDetails.length}</div>
        <button class="btn ghost" id="${idReset}" type="button"${hasFilters ? "" : " style=\"opacity:.8;\""}>Pulisci filtri</button>
      </div>
    </div>
    <div class="magFilterChips" id="${idChips}"></div>`;

    bodyEl.innerHTML = `<div class="magSimple">
      <div class="magTitle">Panoramica magazzino</div>
      ${mgrHtml}
      ${filterBarHtml}
      ${kpisHtml}
      ${critAlert?`<div class="whCritRow">${critAlert}</div>`:""}
      <div id="${idOverview}" class="whOverview rowsScroll">${overviewHtml}</div>
      <div class="row2 whActions" style="margin-top:10px;">
        <button class="btn ghost" id="${idSeeAll}" type="button"${needsSeeAll ? "" : " style=\"opacity:.65;\""}>Apri elenco completo</button>
        <button class="btn" type="button" id="${idScrollTop}">Torna in cima</button>
      </div>
    </div>`;

    // Delegation (righe -> dettaglio)
    bindWarehouseListDelegation(bodyEl);

    // Actions
    const seeAllBtn = _magSel(bodyEl, `#${idSeeAll}`);
    if(seeAllBtn){
      seeAllBtn.addEventListener("click", ()=> openWhModal(WH_MODAL_ALL_KEY));
    }
    const scrollTopBtn = _magSel(bodyEl, `#${idScrollTop}`);
    if(scrollTopBtn){
      scrollTopBtn.addEventListener("click", ()=>{
        const wrap = _magSel(bodyEl, `#${idOverview}`);
        if(wrap) wrap.scrollTo({ top:0, behavior:"smooth" });
      });
    }

    // Filters
    const customerSelect = _magSel(bodyEl, `#${idCustomer}`);
    if(customerSelect){
      customerSelect.onchange = (e)=>{
        const nextCustomer = e.target.value || "";
        const cur = state.magFilters || defaultMagazzinoFilters();
        // Filtri "a cascata": se cambio cliente, l'elenco articoli deve riflettere SOLO quel cliente.
        const scoped = applyMagazzinoFilters(orderDetails, { ...cur, customer: nextCustomer, item:"" }).filteredOrders || [];
        const scopedItems = collectMagazzinoOptions(scoped).items || [];
        const curItemNorm = stableNorm(cur.item || "");
        const itemStillValid = !curItemNorm || scopedItems.some(i=> stableNorm(i) === curItemNorm);
        setMagazzinoFilters(itemStillValid ? { customer: nextCustomer } : { customer: nextCustomer, item: "" });
        renderMagazzino();
      };
    }

    const orderInput = _magSel(bodyEl, `#${idOrder}`);
    if(orderInput){
      // Se l'utente sta digitando e arriva un refresh, NON sovrascrivere il valore in corso
      orderInput.value = wasOrderFocused ? rawOrderValue : (applied.orderQuery || "");
      orderInput.oninput = (e)=>{
        const v = e.target.value || "";
        // aggiorna subito lo stato (così i refresh non "resettano" l'input)
        state.magFilters = { ...defaultMagazzinoFilters(), ...(state.magFilters||{}), orderQuery: v };
        handleMagOrderInput(v);
      };
    }

    const itemSelect = _magSel(bodyEl, `#${idItem}`);
    if(itemSelect){
      itemSelect.onchange = (e)=>{
        setMagazzinoFilters({ item: e.target.value || "" });
        renderMagazzino();
      };
    }

    const resetBtn = _magSel(bodyEl, `#${idReset}`);
    if(resetBtn){
      resetBtn.addEventListener("click", ()=>{
        resetMagazzinoFilters();
        renderMagazzino();
      });
    }

    renderMagFilterChips(_magSel(bodyEl, `#${idChips}`), applied);

    const resultBadge = _magSel(bodyEl, `#${idResult}`);
    if(resultBadge){
      resultBadge.textContent = `Risultati: ${overviewItems.length} · Ordini: ${sortedDetails.length}`;
    }

    // Restore scroll + focus
    const newOverview = _magSel(bodyEl, `#${idOverview}`);
    if(newOverview && typeof prevOverviewScroll === "number"){
      newOverview.scrollTop = prevOverviewScroll;
    }
    if(wasOrderFocused){
      const input = _magSel(bodyEl, `#${idOrder}`);
      if(input){
        try{ input.focus({ preventScroll:true }); }catch(_e){ try{ input.focus(); }catch(__e){} }
        if(typeof selStart === "number" && typeof selEnd === "number"){
          const max = (input.value || "").length;
          const a = Math.max(0, Math.min(selStart, max));
          const b = Math.max(0, Math.min(selEnd, max));
          try{ input.setSelectionRange(a,b); }catch(_e){}
        }
      }
    }
  }


  // HOME: panoramica (fuori dal modale) — KPI + grafico + top voci
  function renderMagazzinoHomePanel(bodyEl, badgeEl, data){
    if(!bodyEl || !badgeEl) return;
    const {
      orderDetails,
      sortedDetails,
      overviewItems,
      filteredTotals,
      updatedTxt,
      topLimit
    } = data || {};

    const totalOrders = (orderDetails||[]).length;
    const shownOrders = (sortedDetails||[]).length;
    badgeEl.textContent = `${shownOrders || 0}`;
    badgeEl.title = `Ordini: ${shownOrders} / Totale: ${totalOrders}`;

    const warnLines = Number((filteredTotals && filteredTotals.linesWarn)!=null ? filteredTotals.linesWarn : (filteredTotals?.warnings?.length||0)) || 0;
    const nonLines  = Number((filteredTotals && filteredTotals.linesNonConfig)!=null ? filteredTotals.linesNonConfig : (filteredTotals?.nonConfig?.length||0)) || 0;
    const totalLines = Number((filteredTotals && filteredTotals.linesTotal)!=null ? filteredTotals.linesTotal : (warnLines + nonLines)) || 0;
    const okLines = Number((filteredTotals && filteredTotals.linesOk)!=null ? filteredTotals.linesOk : Math.max(0, totalLines - warnLines - nonLines)) || 0;

    const totKg = Number(filteredTotals?.productKg||0) || 0;
    const totLab = Number(filteredTotals?.etichette||0) || 0;
    const showKg = Number.isFinite(totKg) && totKg>0;
    const showLab = Number.isFinite(totLab) && totLab>0;

    const donutTotal = Math.max(1, okLines + warnLines + nonLines);
    const okDeg = Math.round((okLines / donutTotal) * 360);
    const warnDeg = Math.round((warnLines / donutTotal) * 360);
    const donutBg = `conic-gradient(var(--whOk) 0deg ${okDeg}deg, var(--whWarn) ${okDeg}deg ${okDeg+warnDeg}deg, var(--whNon) ${okDeg+warnDeg}deg 360deg)`;

    const fmtInt = (n)=> (Number.isFinite(n) ? Math.round(n).toLocaleString("it-IT") : "—");
    const fmtKg = (n)=> (Number.isFinite(n) ? n.toLocaleString("it-IT", { maximumFractionDigits: 0 }) : "—");

    const mgrKpis = [
      { v: fmtInt(totalLines), l:"Totali" },
      { v: fmtInt(okLines), l:"OK", tone:"ok" },
      { v: fmtInt(warnLines), l:"Warning", tone:"warn" },
      { v: fmtInt(nonLines), l:"Non configurati", tone:"non" },
      ...(showKg ? [{ v: fmtKg(totKg), l:"Kg residui" }] : []),
      ...(showLab ? [{ v: fmtInt(totLab), l:"Etichette" }] : [])
    ];

    const mgrKpisHtml = `<div class="whMgrKpis">` + mgrKpis.map(k=>{
      const toneAttr = k.tone ? ` data-tone="${k.tone}"` : "";
      return `<div class="whMgrKpi"${toneAttr}><div class="v">${escapeHtml(String(k.v))}</div><div class="l">${escapeHtml(String(k.l))}</div></div>`;
    }).join("") + `</div>`;

    const mgrHtml = `<div class="whMgr">
      <div class="whMgrCard">
        <div class="whMgrHead">
          <div>
            <div class="whMgrTitle">Overview</div>
            <div class="whMgrSub">Totale magazzino (senza filtri)</div>
          </div>
          <div class="whMgrMeta">${escapeHtml(updatedTxt||"—")}</div>
        </div>
        ${mgrKpisHtml}
      </div>
      <div class="whMgrCard">
        <div class="whMgrHead">
          <div>
            <div class="whMgrTitle">Stato</div>
            <div class="whMgrSub">OK / Warning / Non configurati</div>
          </div>
        </div>
        <div class="whMgrViz">
          <div class="whDonut" style="background:${donutBg}">
            <div class="whDonutCenter">
              <div class="v">${escapeHtml(String(fmtInt(totalLines)))}</div>
              <div class="l">righe</div>
            </div>
          </div>
          <div class="whLegend">
            <div class="whLegendItem"><span class="whDot"></span><span class="name">OK</span><span class="val">${escapeHtml(String(fmtInt(okLines)))}</span></div>
            <div class="whLegendItem"><span class="whDot warn"></span><span class="name">Warning</span><span class="val">${escapeHtml(String(fmtInt(warnLines)))}</span></div>
            <div class="whLegendItem"><span class="whDot non"></span><span class="name">Non configurati</span><span class="val">${escapeHtml(String(fmtInt(nonLines)))}</span></div>
          </div>
        </div>
      </div>
    </div>`;

    const critCount = (filteredTotals?.warnings?.length||0) + (filteredTotals?.nonConfig?.length||0);
    const kpisHtml = `<div class="whKpiRow">
        <div class="whKpi"><span class="v">${escapeHtml(String(overviewItems?.length||0))}</span><span>Articoli monitorati</span></div>
        <div class="whKpi"><span class="v">${escapeHtml(String(critCount||0))}</span><span>Criticità</span></div>
        <div class="whKpi"><span class="v">${escapeHtml(String(updatedTxt||"—"))}</span><span>Aggiornato</span></div>
      </div>`;

    const critAlert = (()=>{
      const crit = [];
      if((filteredTotals?.warnings||[]).length) crit.push(`<div class="badge" style="background:rgba(255,159,10,.14); border-color:rgba(255,159,10,.3);">Solleciti sacchi: ${filteredTotals.warnings.length}</div>`);
      if((filteredTotals?.nonConfig||[]).length) crit.push(`<div class="badge" style="background:rgba(255,149,0,.12); border-color:rgba(255,149,0,.3);">Distinte mancanti: ${filteredTotals.nonConfig.length}</div>`);
      return crit.join("");
    })();

    const limit = Math.max(0, Number(topLimit||0) || 0) || 6;
    const top = (overviewItems||[]).slice(0, limit);
    const topHtml = top.length ? `<div class="whOverview">` + top.map(it=>`
        <div class="whOverviewRow whStatic">
          <div style="flex:1; min-width:0;">
            <div class="whOverviewName">${escapeHtml(it.label||"Articolo")}</div>
            ${it.subtitle ? `<div class="whOverviewSub">${escapeHtml(it.subtitle)}</div>` : ""}
          </div>
          <div class="whOverviewVal">${formatWhQty(it)}</div>
        </div>
      `).join("") + `</div>` : `<div class="muted">Nessun dato disponibile.</div>`;

    bodyEl.innerHTML = `<div class="magSimple">
      ${mgrHtml}
      ${kpisHtml}
      ${critAlert ? `<div class="whCritRow">${critAlert}</div>` : ""}
      ${topHtml}
      <div class="muted" style="margin-top:8px; font-size:12px;">Apri gestione magazzino per filtri e dettaglio.</div>
    </div>`;
  }

  function renderMagazzino(forceModal=false){
    // Distinta base lato client (UI-only) - usa dati già filtrati dall'UI ordini
    const card = $("warehouseCard");
    const body = $("warehouseBody");
    const badge = $("warehouseBadge");
    if(!card || !body || !badge) return;

    const isDesk = window.matchMedia("(min-width: 1025px)").matches;
    const isMob = (typeof isMobile === "function") ? isMobile() : window.matchMedia("(max-width: 900px)").matches;

    const shouldShow = Boolean(isDesk || isMob);
    card.style.display = shouldShow ? "block" : "none";
    document.body.classList.toggle("desktopV2", Boolean(isDesk));

    if(!shouldShow){
      body.innerHTML = "";
      badge.textContent = "—";
      return;
    }

    const { orderDetails } = buildMagazzinoData();

    const updatedTxt = state.xmlModifiedTime || (state.lastFetchAt ? fmtDateTime(state.lastFetchAt) : "—");

    // HOME (fuori dal modale): panoramica senza filtri
    const homeRes = applyMagazzinoFilters(orderDetails, defaultMagazzinoFilters());
    const homeSorted = (homeRes.filteredOrders||[]).slice().sort((a,b)=>`${a.order.customer||""}`.localeCompare(`${b.order.customer||""}`) || `${a.order.orderNo||a.order.number||""}`.localeCompare(`${b.order.orderNo||b.order.number||""}`));
    const homeOverview = buildMagazzinoOverview(homeRes.filteredTotals||{ productKg:0, bobine:new Map(), etichette:0, scatole:new Map(), divisori:new Map(), altri:new Map(), nonConfig:[], warnings:[] });
    const topLimit = window.matchMedia("(max-width: 900px)").matches ? 4 : 6;
    renderMagazzinoHomePanel(body, badge, {
      orderDetails,
      sortedDetails: homeSorted,
      overviewItems: homeOverview,
      filteredTotals: homeRes.filteredTotals||{},
      updatedTxt,
      topLimit
    });

    // MODAL: pannello completo con filtri
    const filters = state.magFilters || defaultMagazzinoFilters();
    const { filteredOrders, filteredTotals, applied } = applyMagazzinoFilters(orderDetails, filters);
    const filtersNoItem = { ...(filters||defaultMagazzinoFilters()), item:"" };
    const scopedOrders = applyMagazzinoFilters(orderDetails, filtersNoItem).filteredOrders || [];
    const optionsAll = collectMagazzinoOptions(orderDetails);
    const optionsScoped = collectMagazzinoOptions(scopedOrders);
    const options = { customers: optionsAll.customers, items: optionsScoped.items };

    const sortedDetails = (filteredOrders||[]).slice().sort((a,b)=>`${a.order.customer||""}`.localeCompare(`${b.order.customer||""}`) || `${a.order.orderNo||a.order.number||""}`.localeCompare(`${b.order.orderNo||b.order.number||""}`));
    const detailLookup = buildMagazzinoDetailLookup(sortedDetails);
    const overviewItems = buildMagazzinoOverview(filteredTotals);

    state.magazzinoDetailLookup = detailLookup;
    state.magazzinoOverview = overviewItems;

    const TOP_LIMIT = 12;
    const visibleItems = overviewItems.slice(0, TOP_LIMIT);
    const needsSeeAll = overviewItems.length > visibleItems.length;

    const panelData = {
      orderDetails,
      sortedDetails,
      overviewItems,
      visibleItems,
      needsSeeAll,
      filteredTotals,
      applied,
      options
    };

    const modal = $("warehouseModal");
    const modalOpen = !!(modal && (modal.classList.contains("show") || forceModal));
    if(modalOpen){
      const mBody = $("warehouseModalBody");
      const mBadge = $("warehouseBadgeModal");
      if(mBody && mBadge){
        renderMagazzinoPanel(mBody, mBadge, panelData, "m_");
      }
    }
  }

  function renderWhModalContent(key){
    const modalTitle = $("whModalTitle");
    const modalSub = $("whModalSub");
    const modalCalc = $("whModalCalc");
    const modalBody = $("whModalBody");
    if(!modalTitle || !modalSub || !modalBody || !modalCalc) return;
    const renderCalcHint = (titleText, itemObj)=>{
      const hint = (getWhCalcHint(titleText, itemObj) || "").trim();
      if(hint){
        modalCalc.textContent = `(${hint})`;
        modalCalc.style.display = "";
      }else{
        modalCalc.textContent = "";
        modalCalc.style.display = "none";
      }
    };
    const overview = Array.isArray(state.magazzinoOverview) ? state.magazzinoOverview : [];
    const lookup = (state.magazzinoDetailLookup instanceof Map) ? state.magazzinoDetailLookup : new Map();
    const renderSection = (item)=>{
      const entries = lookup.get(item.key) || [];
      const rows = entries.length ? entries.map(e=>`
        <div class="whModalRow">
          <div style="flex:1; min-width:0;">
            <div class="whModalName">${escapeHtml(e.orderLabel||"Ordine")}</div>
            ${e.desc ? `<div class="whModalSub">${escapeHtml(e.desc)}</div>`:""}
          </div>
          <div class="whModalVal">${formatWhDetailQty(e.unit, e.qty)}</div>
        </div>`).join("") : `<div class="muted">Nessun dettaglio disponibile.</div>`;
      return `<div class="whModalSection">
        <div class="tit">${escapeHtml(item.label)}</div>
        ${rows}
      </div>`;
    };

    if(key === WH_MODAL_ALL_KEY){
      modalTitle.textContent = "Dettaglio magazzino";
      modalSub.textContent = "Elenco completo articoli e ordini";
      renderCalcHint(modalTitle.textContent);
      modalBody.innerHTML = overview.length ? overview.map(renderSection).join("") : `<div class="muted">Nessun dato disponibile.</div>`;
      return;
    }

    const item = overview.find(it=>it.key===key);
    modalTitle.textContent = item?.label || "Dettaglio articolo";
    modalSub.textContent = item?.subtitle || "Ripartizione per cliente/ordine";
    renderCalcHint(modalTitle.textContent, item);
    modalBody.innerHTML = renderSection(item || { key, label:"Articolo", subtitle:"" });
  }

  function openWhModal(key){
    const modal = $("whModal");
    if(!modal) return;
    renderWhModalContent(key || WH_MODAL_ALL_KEY);
    modal.classList.remove("hidden");
    requestAnimationFrame(()=> modal.classList.add("show"));
    lockBody();
  }
  function closeWhModal(){
    const modal = $("whModal");
    if(!modal || !modal.classList.contains("show")) return;
    modal.classList.remove("show");
    setTimeout(()=> modal.classList.add("hidden"), 160);
    unlockBody();
  }

  function getOperatorName(){
    const fromState = (state.user?.fullName || "").trim();
    if(fromState) return fromState;
    const authUser = state.firebase?.auth?.currentUser;
    const dn = (authUser?.displayName || "").trim();
    if(dn) return dn;
    const email = (state.user?.email || authUser?.email || "").trim();
    if(email && email.includes("@")){
      const [beforeAt] = email.split("@");
      if(beforeAt) return beforeAt;
    }
    return "Operatore";
  }

  function formatMonthlyKg(kg){
    const safe = Math.max(0, Number(kg) || 0);
    const rounded = Math.round(safe * 10) / 10;
    const hasDecimal = Math.abs(Math.round(rounded * 10) % 10) !== 0;
    return new Intl.NumberFormat("it-IT", { minimumFractionDigits: hasDecimal ? 1 : 0, maximumFractionDigits: 1 }).format(rounded);
  }

  function formatMonthlyOrders(n){
    const val = Math.max(0, Math.round(Number(n) || 0));
    return val.toLocaleString("it-IT");
  }

  function getMonthlyKpiFromExistingStats(){
    const hist = getStatsHistoryEntries();
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const nameKey = norm(getOperatorName() || "");
    const uid = state.user?.uid || "";
    const filtered = hist.filter(h=>{
      const rawDate = h?.startedAt || h?.endedAt || h?.at;
      if(!rawDate) return false;
      const dt = new Date(rawDate);
      if(!Number.isFinite(dt.getTime())) return false;
      if(dt.getFullYear()!==y || dt.getMonth()!==m) return false;
      if(uid && h.operatorUid) return h.operatorUid === uid;
      if(nameKey) return norm(h.operator||"") === nameKey;
      return false;
    });
    if(!filtered.length) return { kg:0, orders:0 };
    const totKg = filtered.reduce((a,h)=>{
      const v = Number(h.kg);
      return Number.isFinite(v) ? a + v : a;
    }, 0);
    return {
      kg: Number.isFinite(totKg) ? totKg : 0,
      orders: filtered.length
    };
  }

  function renderMobileWelcome(){
    const box = $("mobileWelcome");
    if(!box) return;
    const name = escapeHtml(getOperatorName() || "Operatore");
    const { kg, orders } = getMonthlyKpiFromExistingStats();
    const kgTxt = formatMonthlyKg(kg);
    const ordTxt = formatMonthlyOrders(orders);
    box.innerHTML = `Benvenuto operatore <span class="highlight">${name}</span>, questo mese hai prodotto <span class="kpi">${kgTxt}</span> kg e hai concluso <span class="kpi">${ordTxt}</span> ordini.`;
  }

  function scrollToStatsSection(){
    const target = document.getElementById("statsProduzione") || document.getElementById("statsProdCard") || document.getElementById("statsCardAnchor");
    if(target){
      const nextCard = target.nextElementSibling && target.nextElementSibling.classList?.contains("card") ? target.nextElementSibling : null;
      const el = target.closest(".card") || nextCard || target;
      try{
        el.scrollIntoView({ behavior:"smooth", block:"start" });
      }catch(_e){
        const rect = el.getBoundingClientRect();
        const top = rect.top + window.pageYOffset - 12;
        window.scrollTo({ top, behavior:"smooth" });
      }
      return;
    }
    window.scrollTo({ top: document.body.scrollHeight, behavior:"smooth" });
  }

  function renderHeaderKpis(){
    const kgEl = $("hdrMonthKg");
    const ordEl = $("hdrMonthOrders");
    const deskKgEl = $("deskMonthKg");
    const deskOrdEl = $("deskMonthOrders");
    if(!kgEl || !ordEl) return;
    let kgTxt = "0";
    let ordTxt = "0";
    try{
      const { kg, orders } = getMonthlyKpiFromExistingStats();
      kgTxt = formatMonthlyKg(kg);
      ordTxt = formatMonthlyOrders(orders);
    }catch(_e){}
    kgEl.textContent = kgTxt;
    ordEl.textContent = ordTxt;
    if(deskKgEl) deskKgEl.textContent = kgTxt;
    if(deskOrdEl) deskOrdEl.textContent = ordTxt;
    renderMobileWelcome();
  }

  // ===============================
  // NOTIFICATIONS (inbox + badge)
  // ===============================
  let notifReadCache = null;
  function getNotifReadSet(){
    if(notifReadCache instanceof Set) return notifReadCache;
    try{
      const raw = localStorage.getItem(NOTIF_READ_KEY) || "[]";
      const arr = JSON.parse(raw);
      notifReadCache = new Set(Array.isArray(arr) ? arr.filter(Boolean) : []);
    }catch(_e){
      notifReadCache = new Set();
    }
    return notifReadCache;
  }
  function saveNotifReadSet(set){
    try{ localStorage.setItem(NOTIF_READ_KEY, JSON.stringify(Array.from(set||[]))); }catch(_e){}
    notifReadCache = set instanceof Set ? set : new Set();
  }

  function getNotifDismissSet(){
    if(notifDismissCache instanceof Set) return notifDismissCache;
    try{
      const raw = localStorage.getItem(NOTIF_DISMISS_KEY) || "[]";
      const arr = JSON.parse(raw);
      notifDismissCache = new Set(Array.isArray(arr) ? arr.filter(Boolean) : []);
    }catch(_e){
      notifDismissCache = new Set();
    }
    return notifDismissCache;
  }
  function saveNotifDismissSet(set){
    try{ localStorage.setItem(NOTIF_DISMISS_KEY, JSON.stringify(Array.from(set||[]))); }catch(_e){}
    notifDismissCache = set instanceof Set ? set : new Set();
  }
  function getVisibleNotifications(){
    const inbox = (state.notifications && Array.isArray(state.notifications.inbox)) ? state.notifications.inbox : [];
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const dismissed = getNotifDismissSet();
    return inbox.filter(it=>{
      if(!it || !it.id) return false;
      if(dismissed.has(it.id)) return false;
      // Filtra messaggi admin-only per non-admin
      if(!isAdmin && (it.audience === "admin" || it.adminOnly === true)) return false;
      return true;
    });
  }

  function clearNotifsForThisDevice(){
    const dismissed = getNotifDismissSet();
    const ids = getVisibleNotifications().map(n=>n.id).filter(Boolean);
    let changed = false;
    for(const id of ids){
      if(id && !dismissed.has(id)){
        dismissed.add(id);
        changed = true;
      }
    }
    if(changed) saveNotifDismissSet(dismissed);
    // Segnaliamole anche come lette per azzerare badge
    markNotificationsRead(ids);
    updateNotificationBadge();
    renderNotifCenter();
  }

  function markNotificationsRead(ids){
    if(!ids || !ids.length) return;
    const set = getNotifReadSet();
    let changed = false;
    for(const id of ids){
      if(id && !set.has(id)){
        set.add(id);
        changed = true;
      }
    }
    if(changed) saveNotifReadSet(set);
  }
  function markAllNotificationsRead(){
    const ids = getVisibleNotifications().map(n=>n.id).filter(Boolean);
    markNotificationsRead(ids);
    updateNotificationBadge();
  }
  function notifUnreadCount(){
    const set = getNotifReadSet();
    const inbox = getVisibleNotifications();
    let n = 0;
    for(const it of inbox){
      if(it && it.id && !set.has(it.id)) n++;
    }
    return n;
  }
  function updateNotificationBadge(){
    const badge = $("pillPushBadge");
    if(!badge) return;
    const unread = notifUnreadCount();
    if(unread>0){
      badge.textContent = unread>99 ? "99+" : String(unread);
      badge.style.display = "inline-flex";
    } else {
      badge.style.display = "none";
    }
  }
  function renderNotifCenter(){
    const list = $("notifList");
    const empty = $("notifEmpty");
    const status = $("notifStatus");
    const unavailable = $("notifUnavailable");
    const adminBox = $("notifAdminBox");
    const toggleBtn = $("btnTogglePush");
    const sub = $("notifSub");
    if(adminBox) adminBox.style.display = state.user && state.user.isAdmin ? "block" : "none";
    const notifs = getVisibleNotifications();
    const isUnavailable = Boolean(state.notifications?.unavailable || !state.firebase.ok);
    if(unavailable) unavailable.style.display = isUnavailable ? "flex" : "none";
    if(sub) sub.textContent = isUnavailable ? "UI non disponibile (permessi Firebase)." : "Push, messaggi interni e registro.";
    if(status){
      if(isUnavailable){
        status.textContent = "Centro notifiche non disponibile (permessi o connessione).";
      } else if(state.notifications?.ready){
        status.textContent = notifs.length ? `${notifs.length} notifiche recenti` : "Nessuna notifica recente";
      } else {
        status.textContent = "Caricamento notifiche…";
      }
    }
    if(list){
      list.innerHTML = "";
      if(!isUnavailable && notifs.length){
        const readSet = getNotifReadSet();
        const frag = document.createDocumentFragment();
        for(const n of notifs){
          const div = document.createElement("div");
          const isUnread = n?.id && !readSet.has(n.id);
          div.className = `notifItem${isUnread ? " unread" : ""}`;
          let dateTxt = "—";
          try{
            const raw = n?.createdAt;
            const dt = raw && typeof raw.toDate==="function" ? raw.toDate() : raw ? new Date(raw) : null;
            if(dt && Number.isFinite(dt.getTime())) dateTxt = fmtDateTime(dt);
          }catch(_e){}
          const creator = n?.createdBy ? ` · Da ${escapeHtml(n.createdBy)}` : "";
          div.innerHTML = `
            <div class="notifTitle">${escapeHtml(n?.title || "Aggiornamento")}</div>
            <div class="notifBody">${escapeHtml(n?.body || "")}</div>
            <div class="notifMeta"><span>${escapeHtml(dateTxt)}</span>${creator?`<span>${creator}</span>`:""}</div>`;
          frag.appendChild(div);
        }
        list.appendChild(frag);
      }
      if(empty) empty.style.display = (!isUnavailable && state.notifications?.ready && !notifs.length) ? "block" : "none";
    }
    if(toggleBtn){
      const perm = (typeof Notification !== "undefined") ? Notification.permission : "unsupported";
      toggleBtn.textContent = perm === "granted" ? "Disattiva push" : "Attiva push";
    }
    updateNotificationBadge();
  }
  async function addAbsenceRequest(entry){
    if(!state.firebase.ok) throw new Error("Firebase non disponibile");
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const id = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const payload = {
      ...entry,
      id,
      at: nowIso(),
      createdAt: fs.serverTimestamp(),
      createdBy: state.user?.fullName || "",
      createdByUid: state.user?.uid || "",
      createdByEmail: state.user?.email || ""
    };
    await fs.setDoc(fs.doc(db, "powderAbsenceRequests", id), payload);
    return payload;
  }
  async function initNotificationsInbox(){
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    if(state.notifUnsub){
      try{ state.notifUnsub(); }catch(_e){}
      state.notifUnsub = null;
    }
    try{
      const q = fs.query(
        fs.collection(db, NOTIF_COLLECTION),
        fs.orderBy("createdAt","desc"),
        fs.limit(NOTIF_LIMIT)
      );
      state.notifications.ready = false;
      state.notifications.unavailable = false;
      state.notifUnsub = fs.onSnapshot(q, (snap)=>{
        const arr = [];
        snap.forEach(doc=>arr.push({ id: doc.id, ...doc.data() }));
        state.notifications.inbox = arr;
        state.notifications.ready = true;
        state.notifications.unavailable = false;
        renderNotifCenter();
        updateNotificationBadge();
      }, (err)=>{
        console.warn("notif snapshot err", err);
        state.notifications.unavailable = true;
        state.notifications.ready = true;
        state.notifications.error = err?.code || String(err);
        renderNotifCenter();
      });
    }catch(err){
      console.warn("init notifications failed", err);
      state.notifications.unavailable = true;
      state.notifications.ready = true;
      state.notifications.error = err?.code || String(err);
      renderNotifCenter();
    }
  }
  async function sendAdminNotification(title, body){
    if(!state.firebase.ok) throw new Error("Firebase non disponibile");
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const col = fs.collection(db, NOTIF_COLLECTION);
    await fs.addDoc(col, {
      title: title || "Aggiornamento",
      body: body || "",
      line: "polveri",
      createdAt: fs.serverTimestamp(),
      createdBy: state.user?.fullName || "Admin",
      createdByUid: state.user?.uid || "",
      audience: "all"});
  
    // Email a Matteo (riepilogo)
    try{ await enqueueMatteoEmail(`[Hub Polveri] ${title||'Notifica'}`, `${body||''}

—
Da: ${state.user?.fullName||'Sistema'}
Linea: polveri`, null); }catch(_e){}
}

  async function sendAdminOnlyNotification(title, body){
    if(!state.firebase.ok) throw new Error("Firebase non disponibile");
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const col = fs.collection(db, NOTIF_COLLECTION);
    await fs.addDoc(col, {
      title: title || "Richiesta",
      body: body || "",
      line: "polveri",
      createdAt: fs.serverTimestamp(),
      createdBy: state.user?.fullName || "Operatore",
      createdByUid: state.user?.uid || "",
      audience: "admin",
      adminOnly: true
    });
    // Email a Matteo (admin-only)
    try{ await enqueueMatteoEmail(`[Hub Polveri] ${title||"Notifica"}`, `${body||""}\n\n—\nDa: ${state.user?.fullName||"Sistema"}\nLinea: polveri`, null); }catch(_e){}
  }
  function openNotifModal(){
    const modal = $("notifModal");
    if(!modal) return;
    modal.classList.add("show");
    lockBody();
    renderNotifCenter();
    markAllNotificationsRead();
  }
  function closeNotifModal(){
    const modal = $("notifModal");
    if(!modal) return;
    modal.classList.remove("show");
    unlockBody();
    updateNotificationBadge();
  }

  function openAlertModal(){
    const modal = $("alertModal");
    const text = $("alertModalText");
    if(!modal || !text) return;
    const msg = (state.operatorAlert && state.operatorAlert.message) ? String(state.operatorAlert.message) : "Nessun avviso attivo.";
    text.textContent = msg;
    modal.classList.add("show");
    lockBody();
  }
  function closeAlertModal(){
    const modal = $("alertModal");
    if(!modal) return;
    modal.classList.remove("show");
    unlockBody();
  }

  function focusCompletedFromNotif(){
    closeNotifModal();
    const card = $("completedCard");
    if(card){
      card.scrollIntoView({ behavior:"smooth", block:"start" });
      card.classList.add("pressCard");
      setTimeout(()=>card.classList.remove("pressCard"), 1200);
    }
  }
  async function togglePushFromCenter(){
    if(typeof Notification === "undefined"){
      showToast("Non supportato", "Questo browser non supporta le notifiche.");
      return;
    }
    const perm = Notification.permission;
    if(perm === "granted"){
      const ok = confirm("Vuoi DISATTIVARE le notifiche push su questo dispositivo?");
      if(ok) await pushDisableFlow();
    } else {
      await pushEnableFlow();
    }
    renderNotifCenter();
    updatePushPill();
  }

  // ===============================
  // PRODUCTION MODAL FLOW
  // ===============================
  async function openProdModal(){
    if(!state.user){
      renderAuthLogin("Per iniziare un ordine devi prima accedere con un account autorizzato.");
      return;
    }
    state.prodModalOpenedAt = Date.now();
    state.startedThisSession = false;
    state.prodModalTouched = false;
    const modal = $("prodModal");
    if(!modal) return;
    modal.classList.add("show");
    lockBody();
    updateSelectionCounter();
    await renderProdStepOrders();
    _bringRowsIntoView(modal);
  }

  function closeProdModalRequest(){
    // UI-FIX: remove-motivazione
    $("prodModal").classList.remove("show");
    unlockBody();
  }
  function ensureProdModalStep(stepKey){
    const wrap = $("prodModalBody");
    if(!wrap) return { wrap:null, step:null };
    wrap.classList.add("modalStepWrap");
    let step = wrap.querySelector(`.modalStep[data-step="${stepKey}"]`);
    if(!step){
      step = document.createElement("div");
      step.className = "modalStep";
      step.dataset.step = stepKey;
      wrap.appendChild(step);
    }
    step.classList.remove("isEnterNext","isEnterPrev","isExitNext","isExitPrev");
    return { wrap, step };
  }
  function activateProdModalStep(stepEl, dir="next"){
    const wrap = $("prodModalBody");
    if(!wrap || !stepEl) return;
    const modal = $("prodModal");
    wrap.classList.add("modalStepWrap");

    // FIX: i passi non attivi devono sparire dal flow, altrimenti vedi "bianco" e devi scrollare per trovare la UI
    wrap.querySelectorAll(".modalStep").forEach(s=>{
      if(s !== stepEl){
        s.classList.remove("isActive","isEnterNext","isEnterPrev","isExitNext","isExitPrev");
      }
    });

    stepEl.classList.add("isActive");
    wrap.style.height = "auto";

    // Sempre in alto quando cambi step (esperienza più prevedibile)
    try{
      const scroller = wrap.closest(".sbd") || modal?.querySelector(".sbd");
      if(scroller) scroller.scrollTop = 0;
    }catch(_e){}

    _bringRowsIntoView(modal);
  }

  function renderPartialOrdersList(){
    const body = $("partialBody");
    if(!body) return;
    let partial = [];
    try{ partial = computePartialOrders().partial || []; }catch(_e){ partial = []; }
    const partialSet = new Set(partial.map(p=>String(p.orderNo||p.number||"")));
    const { baseOrders } = buildOrderViews({ applyRoleVisibility:false, includeHidden:true });
    const rows = baseOrders.filter(o=>partialSet.has(String(o.orderNo||o.number||"")));
    if(!rows.length){
      body.innerHTML = `<div class="muted">Nessun ordine parzialmente concluso.</div>`;
      return;
    }
    body.innerHTML = `<div class="list" id="partialList"></div>`;
    const list = body.querySelector("#partialList");
    list.classList.add("chunkyList");
    rows.forEach(o=>{
      const done = o.partialInfo?.done || 0;
      const total = o.partialInfo?.total || (done + (o.lines?.length||0) + (o.autoDone||0));
      const div = document.createElement("div");
      div.className = "item pressCard rowPress";
      div.innerHTML = `
        <div class="top">
          <div>
            <div class="name ellipsis" title="${escapeHtml(o.customer||"Cliente")} · Ordine ${escapeHtml(o.orderNo||o.number||"")}">${escapeHtml(o.customer||"Cliente")} · Ordine ${escapeHtml(o.orderNo||o.number||"")}</div>
            <div class="sub">Conclusione prevista: <b>${escapeHtml(o.conclusion||"—")}</b></div>
            <div class="muted" style="margin-top:6px;">Righe concluse: ${done}/${total} · Kg: ${Math.round(o.totalKg||0)}</div>
          </div>
          <div class="badge" style="border-color:var(--warn); color:var(--warn);">Parziale</div>
        </div>`;
      div.onclick = ()=>{
        $("partialModal").classList.remove("show");
        unlockBody();
        openProdModal();
        setTimeout(()=>renderOrderDetail(o), 60);
      };
      list.appendChild(div);
    });
  }

  async function startSelectedProductions(contextOrder){
    const { baseOrders } = buildOrderViews({ applyRoleVisibility:false, includeHidden:true });
    pruneSelectionAgainstOrders(baseOrders);
    const groups = groupSelectionByOrder();
    updateSelectionCounter();
    if(!groups.size){
      showToast("Seleziona righe", "Non hai selezionato righe da avviare.");
      return;
    }
    const opName = (state.user?.fullName || state.operator || 'Operatore');
    const baseMap = new Map(baseOrders.map(o=>[`${o.orderNo||o.number||""}__${o.customer||""}`, o]));
    let launched = 0;
    let totalLines = 0;
    for(const [key, group] of groups.entries()){
      const base = baseMap.get(key);
      if(!base) continue;
      const availableLines = (base.lines||[]).filter(l=>l.status!=="active");
      const selectedKeys = new Set((group.lines||[]).map(l=>String(l.lineKey||"")));
      const selectedLines = availableLines.filter(l=>selectedKeys.has(String(l.lineKey||"")));
      if(!selectedLines.length) continue;
      const isFullOrderStart = availableLines.length>0 && availableLines.every(l=>selectedKeys.has(String(l.lineKey||"")));
      const totalKg = selectedLines.reduce((a,l)=>a + estimateLineKg(l), 0) || base.totalKg || 0;
      const prod = {
        operator: opName,
        customer: base.customer,
        orderNo: base.orderNo || base.number,
        conclusion: base.conclusion || "",
        totalKg,
        selectedLineKeys: selectedLines.map(l=>l.lineKey),
        isFullOrderStart,
        startedAt: nowIso(),
        active: true
      };
      await upsertActiveProduction(prod);
      const machineHint = machineHintFromLines(selectedLines);
      const machineMsg = machineHint==="small" ? " Utilizzare macchina piccola per fare questo ordine." : " Utilizzare macchina grande.";
      speak(`Ordine: operatore ${opName} ha avviato ordine ${prod.orderNo} del cliente ${prod.customer}.${machineMsg}`);
      launched++;
      totalLines += selectedLines.length;
    }
    if(!launched){
      showToast("Selezione non valida", "Seleziona righe non già in produzione.");
      return;
    }
    state.startedThisSession = true;
    ensureSelectionState().clear();
    updateSelectionCounter();
    $("prodModal").classList.remove("show");
    unlockBody();
    const targetOrder = contextOrder ? `Ordine n. ${contextOrder.orderNo||contextOrder.number||""}` : "Ordini selezionati";
    showToast("Produzione avviata", `${targetOrder} · ${launched} ordini · ${totalLines} righe`);
  }

  function renderProdStepOperator(){
    // (disattivato) operatore già identificato da accesso
    renderProdStepOrders();
  }

  async function renderProdStepOrders(dir="next"){
    $("prodModalTitle").textContent = "Produzione · Ordini";
    const { step: body } = ensureProdModalStep("orders");
    if(!body) return;
    const { orders, baseOrders } = buildOrderViews();
    pruneSelectionAgainstOrders(baseOrders);
    updateSelectionCounter();
    orders.sort((a,b)=>{
      const ra = a.priorityInfo?.priority==="today" ? 0 : a.priorityInfo?.priority==="scheduled" ? 1 : 2;
      const rb = b.priorityInfo?.priority==="today" ? 0 : b.priorityInfo?.priority==="scheduled" ? 1 : 2;
      return ra - rb;
    });
    const isDesktop = window.matchMedia("(min-width: 980px)").matches;
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    let planMessageHtml = "";
    if(isDesktop){
      if(isAdmin){
        planMessageHtml = `<div class="planMessage"><div class="headline">Vista admin</div><div class="muted">Tutti gli ordini (anche oltre 3 giorni) sono visibili per la pianificazione.</div></div>`; // CODEX: messaggio visibilità admin desktop
      } else {
        const windowOrders = baseOrders.filter(o=>o.daysAway==null || o.daysAway<=3);
        const listHtml = windowOrders.slice(0,8).map(o=>`<li>${escapeHtml(o.customer||"Cliente")} · Ord. ${escapeHtml(o.orderNo||o.number||"—")}${o.conclusion?` · ${escapeHtml(o.conclusion)}`:""}</li>`).join("") || `<li>Nessuna data pianificata disponibile.</li>`;
        planMessageHtml = `<div class="planMessage"><div class="headline">Ci sono ${baseOrders.length} ordini da fare. In base alla pianificazione, puoi andare in produzione con questi ${windowOrders.length} ordini:</div><ul>${listHtml}</ul></div>`; // CODEX: messaggio finestra 3 giorni per operatori desktop
      }
    }
    body.innerHTML = `
      <div class="stepTitle">Ordini disponibili</div>
      <div class="muted">Operatore: <b>${state.user?.fullName || "—"}</b>. Tocca un cliente: vedrai gli ordini separati per numero.</div>
      ${planMessageHtml}
      <div style="height:10px"></div>
      <div class="list" id="orderList"></div>
    `;

    const list = body.querySelector("#orderList");
    list.classList.add("chunkyList");
    if(!orders.length){
      const windowHasOrders = baseOrders.some(o=>o.daysAway==null || o.daysAway<=3);
      const emptyMsg = (isDesktop && !isAdmin && baseOrders.length && !windowHasOrders)
        ? "Nessun ordine pianificato entro i prossimi 3 giorni."
        : "Nessun ordine disponibile (attendi sincronizzazione).";
      list.innerHTML = `<div class="muted">${emptyMsg}</div>
        <div style="height:10px"></div>
        <button class="btn" id="btnRetry" style="width:100%;">Riprova sincronizzazione</button>`;
      body.querySelector("#btnRetry").onclick = async()=>{
        body.querySelector("#btnRetry").textContent = "Sincronizzo…";
        await queuedSyncOrders(false, "manual_retry");
        renderProdStepOrders("next");
      };
      activateProdModalStep(body, dir);
      return;
    }

    const byCust = new Map();
    for(const o of orders){
      const key = o.customer || "Cliente";
      if(!byCust.has(key)) byCust.set(key, []);
      byCust.get(key).push(o);
    }

    const groups = Array.from(byCust.entries());
    await appendChunked(list, groups, ([cust, arr])=>{
      const sec = document.createElement("div");
      sec.className = "item";
      sec.innerHTML = `<div class="top"><div><div class="name">${cust}</div><div class="sub">${arr.length} ordini</div></div><div class="badge">Apri</div></div>`;
      sec.style.cursor = "pointer";
      sec.onclick = ()=>{ renderCustomerOrders(cust, arr); };
      return sec;
    }, 120);
    activateProdModalStep(body, dir);
  }

  async function renderCustomerOrders(cust, orders, dir="next"){
    $("prodModalTitle").textContent = `Produzione · ${cust}`;
    const { step: body } = ensureProdModalStep("customer");
    if(!body) return;
    body.innerHTML = `
      <div class="stepTitle">Ordini per ${cust}</div>
      <div class="muted">Ordini separati per numero. Apri un ordine per vedere le righe.</div>
      <div style="height:10px"></div>
      <div class="list" id="custOrders"></div>
      <div style="height:12px"></div>
      <button class="btn ghost" id="btnBackOrders" style="width:100%;">← Torna alla lista clienti</button>
    `;
    body.querySelector("#btnBackOrders").onclick = ()=>renderProdStepOrders("prev");

    const list = body.querySelector("#custOrders");
    list.classList.add("chunkyList");
    await appendChunked(list, orders, (o)=>{
      const div = document.createElement("div");
      div.className = "item";
      div.style.cursor = "pointer";
      const totalQty = o.lines.reduce((a,l)=>a + Number(l.qty||0), 0);
      const priority = o.priorityInfo?.priority || "normal";
      const badgeText = priority==="today" ? "Priorità" : o.partialInfo ? "Parziale" : "Apri";
      const alertTag = (o.alerts&&o.alerts.length) ? `<div class="muted" style="margin-top:6px;">Avvisi: ${o.alerts.length}</div>` : "";
      const selectedCount = selectedEntriesForOrder(o).length;
      const selectionTag = selectedCount ? `<div class="muted" style="margin-top:6px; color:rgba(10,58,125,.92); font-weight:900;">Righe selezionate: ${selectedCount}</div>` : "";
      div.innerHTML = `
        <div class="top">
          <div>
            <div class="name">Ordine n. ${o.orderNo || o.number}</div>
            <div class="sub">Righe: ${o.lines.length} · Quantità: ${formatQtyWithKg(totalQty, "kg")} · Conclusione: ${o.conclusion||"—"}</div>
            ${o.partialInfo ? `<div class="muted" style="margin-top:6px;">Ordine parzialmente concluso (${o.partialInfo.done}/${o.partialInfo.total}).</div>`:""}
            ${o.priorityInfo?.reason ? `<div class="muted" style="margin-top:6px;">${escapeHtml(o.priorityInfo.reason)}</div>`:""}
            ${alertTag}
            ${selectionTag}
          </div>
          <div class="badge">${badgeText}</div>
        </div>`;
      div.onclick = ()=>renderOrderDetail(o);
      return div;
    }, 120);
    activateProdModalStep(body, dir);
  }

  function renderOrderDetail(order, dir="next"){
    const orderNo = order.orderNo || order.number;
    $("prodModalTitle").textContent = `Ordine n. ${orderNo}`;
    const { step: body } = ensureProdModalStep("detail");
    if(!body) return;
    const lines = order.lines || [];
    const alerts = order.alerts || [];
    const alertHtml = alerts.length ? `<div style="display:flex; flex-direction:column; gap:8px; margin:10px 0 6px;">${alerts.map(a=>{
      const palette = alertPalette(a.alertInfo?.color);
      const style = `background:${palette.bg};border-color:${palette.border};color:${palette.color};${palette.shadow?`box-shadow:${palette.shadow};`:``}`;
      return `<div class="alertBanner" style="${style}"><div class="label">${escapeHtml(a.desc||a.alertInfo?.label||"Avviso operativo")}</div><div class="hint">Avviso operativo</div></div>`;
    }).join("")}</div>` : "";
    body.innerHTML = `
      <div class="stepTitle">${order.customer}</div>
      <div class="muted">Seleziona le righe da produrre, poi avvia. (Seleziona tutto = ordine completo)</div>
      ${order.partialInfo ? `<div class="warnBanner" style="margin:10px 0 6px;">
        <div class="icon">ℹ️</div>
        <div class="txt">
          <div class="t">Ordine parzialmente concluso</div>
          <div class="s">Restano ${order.partialInfo.total - order.partialInfo.done} righe da completare.</div>
        </div>
      </div>` : ``}
      ${alertHtml}
      ${order.conclusion ? `<div class="muted" style="margin:6px 0 8px; font-weight:800;">Conclusione prevista: <b>${escapeHtml(order.conclusion)}</b></div>`:""}
      <div style="height:10px"></div>
      <div class="row2">
        <button class="btn" id="btnSelAll">Seleziona tutto</button>
        <button class="btn ghost" id="btnClrAll">Deseleziona</button>
      </div>
      <div style="height:10px"></div>
      <div class="list" id="lineList"></div>
      <div style="height:12px"></div>
      <button class="btn good" id="btnStartProd" style="width:100%;">INIZIA PRODUZIONE</button>
      <div style="height:10px"></div>
      <button class="btn ghost" id="btnBackCust" style="width:100%;">← Torna agli ordini cliente</button>
    `;

    const globalSelection = ensureSelectionState();
    const selected = new Set(selectedEntriesForOrder(order).map(x=>String(x.lineKey)));
    const lineList = body.querySelector("#lineList");
    lineList.classList.add("chunkyList");

    async function rerenderLines(){
      selected.clear();
      selectedEntriesForOrder(order).forEach(x=>selected.add(String(x.lineKey)));
      await appendChunked(lineList, lines, (l)=>{
        const id = l.lineKey;
        const selectionKey = makeSelectionKey(order, l);
        const div = document.createElement("div");
        const checked = selected.has(id) || globalSelection.has(selectionKey);
        const isActive = l.status === "active";
        const isMineActive = Boolean(isActive && l.activeIsMe && l.activeProd);
        const isBlocked = isActive && !isMineActive;
        div.className = `item pressCard selectableLine${checked ? " selected" : ""}`;
        div.style.cursor = isBlocked ? "not-allowed" : "pointer";
        const qtyLabel = formatQtyWithKg(l.qty, l.um);
        div.innerHTML = `
          <div class="top">
            <div>
              <div class="name">${l.desc}</div>
              <div class="sub" style="font-size:13px; font-weight:900;">Quantità: <span style="font-size:15px;">${qtyLabel}</span></div>
              ${l.code?`<div class="muted" style="margin-top:6px;">Cod: <b>${l.code}</b></div>`:""}
              ${l.conclusion ? `<div class="muted" style="margin-top:6px;">Conclusione prevista: ${escapeHtml(l.conclusion)}</div>`:""}
              ${isActive ? `<div class="muted" style="margin-top:6px; font-weight:800;">In produzione da ${escapeHtml(isMineActive ? "te" : (l.activeOp||"operatore"))} · ${isMineActive ? "tocca per riaprire." : "riapri la produzione in corso."}</div>` : ""}
            </div>
            <div class="badge">${checked ? "✓" : (isBlocked ? "Bloccato" : "Seleziona")}</div>
          </div>
        `;
        if(!isActive){
          div.onclick = ()=>{
            const meta = {
              orderNo,
              customer: order.customer,
              lineKey: l.lineKey,
              desc: l.desc,
              qty: l.qty,
              um: l.um,
              packKg: l.packKg,
              lineKg: l.lineKg,
              conclusion: l.conclusion || order.conclusion || "",
              orderConclusion: order.conclusion || "",
              totalKg: order.totalKg || 0
            };
            if(selected.has(id) || globalSelection.has(selectionKey)){
              selected.delete(id);
              globalSelection.delete(selectionKey);
            } else {
              selected.add(id);
              globalSelection.set(selectionKey, meta);
            }
            state.prodModalTouched = true;
            rerenderLines();
            updateSelectionCounter();
          };
        } else if(isMineActive){
          div.onclick = ()=>{
            try{
              openRunningModal();
              setTimeout(()=>{ try{ renderRunningDetail(l.activeProd); }catch(_e){} }, 60);
            }catch(_e){}
            showToast("In produzione", "Questa riga è già in produzione da te. Apro la produzione in corso…");
          };
        } else {
          div.onclick = ()=> showToast("In produzione", `Riga già avviata da ${l.activeOp||"un operatore"}.`);
        }
        return div;
      }, 100);
      const totalSelected = selectionCount();
      const startBtn = body.querySelector("#btnStartProd");
      startBtn.disabled = totalSelected===0;
      startBtn.style.opacity = totalSelected===0 ? ".6" : "1";
      startBtn.textContent = totalSelected>0 ? `INIZIA PRODUZIONE (${totalSelected})` : "INIZIA PRODUZIONE";
    }

    body.querySelector("#btnSelAll").onclick = ()=>{
      lines.filter(l=>l.status!=="active").forEach(l=>{
        selected.add(l.lineKey);
        const key = makeSelectionKey(order, l);
        globalSelection.set(key, {
          orderNo,
          customer: order.customer,
          lineKey: l.lineKey,
          desc: l.desc,
          qty: l.qty,
          um: l.um,
          packKg: l.packKg,
          lineKg: l.lineKg,
          conclusion: l.conclusion || order.conclusion || "",
          orderConclusion: order.conclusion || "",
          totalKg: order.totalKg || 0
        });
      });
      state.prodModalTouched = true;
      rerenderLines();
      updateSelectionCounter();
    };
    body.querySelector("#btnClrAll").onclick = ()=>{
      clearSelectionForOrder(order);
      selected.clear();
      state.prodModalTouched = true;
      rerenderLines();
      updateSelectionCounter();
    };
    body.querySelector("#btnBackCust").onclick = ()=>{
      const custOrders = buildOrderViews().orders.filter(o=>o.customer===order.customer);
      renderCustomerOrders(order.customer, custOrders, "prev");
    };

    body.querySelector("#btnStartProd").onclick = async()=>{
      if(selectionCount()===0) return;
      await startSelectedProductions(order);
    };

    rerenderLines();
    activateProdModalStep(body, dir);
  }

  // ===============================
  // RUNNING MODAL
  // ===============================
  function openRunningModal(){
    $("runningModal").classList.add("show");
    lockBody();
    renderRunning();
  }

  function renderRunning(){
    const body = $("runningBody");
    const active = state.activeProductions || [];
    if(!active.length){
      body.innerHTML = `<div class="muted">Nessuna produzione attiva al momento.</div>`;
      return;
    }
    body.innerHTML = `<div class="stepTitle">Attività in corso</div><div class="muted">Apri per vedere dettagli e concludere la produzione.</div><div style="height:10px"></div><div class="list" id="runList"></div>`;
    const list = body.querySelector("#runList");
    list.classList.add("chunkyList");

    active
      .sort((a,b)=> (new Date(a.startedAt||0)) - (new Date(b.startedAt||0)))
      .forEach(p=>{
        const elapsedMin = p.startedAt ? Math.floor((Date.now() - new Date(p.startedAt).getTime())/60000) : 0;
        const ratio = prodRatio(p);
        const hue = Math.max(0, 120 - (120 * Math.min(1,ratio)));
        const div = document.createElement("div");
        div.className = "item";
        div.style.cursor = "pointer";
        div.style.borderColor = `hsla(${hue}, 80%, 55%, .35)`;
        div.style.background = `hsla(${hue}, 80%, 45%, .14)`;
        div.innerHTML = `
          <div class="top">
            <div>
              <div class="name">${p.operator||"Operatore"} · Ordine n. ${p.orderNo||"—"}</div>
              <div class="sub">${p.customer||"Cliente"} · ${Math.round(Number(p.totalKg||0))} kg · In corso da ${elapsedMin} min · Conclusione: ${p.conclusion||"—"}</div>
            </div>
            <div class="badge">Apri</div>
          </div>
        `;
        div.onclick = ()=>renderRunningDetail(p);
        list.appendChild(div);
      });
  }

  function renderRunningDetail(p){
    const body = $("runningBody");
    const order = state.powderOrders.find(o=>o.number===p.orderNo && o.customer===p.customer) || null;
    const selected = new Set(p.selectedLineKeys || []);
    const toConclude = new Set(selected);
    const producedKg = new Map();

    const availableLines = order ? order.lines.filter(l=>selected.has(l.lineKey)) : [];
    const alerts = order?.alerts || [];
    const alertHtml = alerts.length ? `<div style="display:flex; flex-direction:column; gap:8px; margin:10px 0 6px;">${alerts.map(a=>{
      const palette = alertPalette(a.alertInfo?.color);
      const style = `background:${palette.bg};border-color:${palette.border};color:${palette.color};${palette.shadow?`box-shadow:${palette.shadow};`:``}`;
      return `<div class="alertBanner" style="${style}"><div class="label">${escapeHtml(a.desc||a.alertInfo?.label||"Avviso operativo")}</div><div class="hint">Avviso operativo</div></div>`;
    }).join("")}</div>` : "";
    body.innerHTML = `
      <div class="stepTitle">${p.operator||"Operatore"} · Ordine n. ${p.orderNo}</div>
      <div class="muted">${p.customer} · Seleziona cosa stai concludendo, poi premi “Ho concluso la produzione”.</div>
      ${alertHtml}
      <div style="height:10px"></div>
      <div class="row2">
        <button class="btn" id="btnSelAllRun">Seleziona tutto</button>
        <button class="btn ghost" id="btnClrAllRun">Deseleziona</button>
      </div>
      <div style="height:10px"></div>
      <div class="list" id="runLines"></div>
      <div style="height:12px"></div>
      <button class="btn good" id="btnConclude" style="width:100%;">HO CONCLUSO LA PRODUZIONE</button>
      <div style="height:10px"></div>
      <button class="btn bad" id="btnCancelProd" style="width:100%;">Annulla produzione in corso</button>
      <div style="height:10px"></div>
      <button class="btn ghost" id="btnBackRun" style="width:100%;">← Torna a elenco produzioni</button>
    `;

    const runLines = body.querySelector("#runLines");
    function rerender(){
      runLines.innerHTML = "";
      for(const l of availableLines){
        const checked = toConclude.has(l.lineKey);
        const div = document.createElement("div");
        div.className = `item pressCard selectableLine${checked ? " selected" : ""}`;
        const lineConclusion = l.conclusion || (order?.conclusion || "");
        div.style.cursor = "pointer";
        div.style.borderColor = checked ? "rgba(46,123,255,.55)" : "rgba(255,255,255,.12)";
        const isWhiteBag = isWhiteBagRow(l); // CODEX: riga solo banner se sacchetto bianco
        if(isWhiteBag){
          div.innerHTML = renderWhiteBagBanner({ selectable: true, checked });
        } else {
          const qtyLabel = formatQtyWithKg(l.qty, l.um);
          div.innerHTML = `
            <div class="top">
              <div>
                <div class="name">${l.desc}</div>
                <div class="sub">Quantità: ${qtyLabel} · Cod: ${l.code||"—"}${lineConclusion?` · Conclusione: ${lineConclusion}`:""}</div>
                <div style="margin-top:8px; display:flex; gap:10px; align-items:center;">
                  <div class="muted" style="font-size:12px; font-weight:900; min-width:150px;">Quantità prodotta (kg, opzionale)</div>
                  <input class="kgInput" data-k="${l.lineKey}" type="number" inputmode="decimal" step="0.1" placeholder="auto" style="flex:1; padding:10px 10px; border-radius:12px; border:1px solid var(--stroke); background: rgba(0,0,0,.02); font-weight:900;"/>
                </div>
              </div>
              <div class="badge">${checked ? "✓" : "Seleziona"}</div>
            </div>`;
          const inp = div.querySelector(".kgInput");
          if(inp){
            const prev = producedKg.get(l.lineKey);
            if(prev!=null) inp.value = prev;
            inp.addEventListener("click", (e)=>e.stopPropagation());
            inp.addEventListener("touchstart", (e)=>e.stopPropagation(), {passive:true});
            inp.addEventListener("input", ()=>{ producedKg.set(l.lineKey, inp.value); });
          }
        }

        div.onclick = ()=>{
          if(toConclude.has(l.lineKey)) toConclude.delete(l.lineKey); else toConclude.add(l.lineKey);
          rerender();
        };
        runLines.appendChild(div);
      }
      $("btnConclude").disabled = toConclude.size===0;
      $("btnConclude").style.opacity = toConclude.size===0 ? ".6" : "1";
      const btn = $("btnConclude");
      if(btn && btn.classList.contains("isBusy")){
        btn.disabled = true;
        btn.setAttribute("aria-disabled","true");
        btn.style.opacity = ".82";
      } else if(btn){
        btn.removeAttribute("aria-disabled");
      }
    }

    body.querySelector("#btnSelAllRun").onclick = ()=>{
      for(const k of selected) toConclude.add(k);
      rerender();
    };
    body.querySelector("#btnClrAllRun").onclick = ()=>{
      toConclude.clear();
      rerender();
    };
    body.querySelector("#btnBackRun").onclick = renderRunning;
    const orderKey = order ? getOrderKey(order) : stableKey({ orderNo:p.orderNo, number:p.orderNo, id:p.id||p.orderNo, customer:p.customer });

    const canCancel = Boolean(state.user && state.user.isAdmin);
    if(!canCancel){
      body.querySelector("#btnCancelProd").style.display = "none";
    } else {
      body.querySelector("#btnCancelProd").onclick = async()=>{
        if(!confirm("Sei sicuro che vuoi annullare la produzione in corso?")) return;
        await closeActiveProduction(p.id, { cancelled:true });
        showToast("Produzione annullata", `Ordine n. ${p.orderNo} · ${p.customer}`);
        showCancelBanner(`Ordine n. ${p.orderNo} · ${p.customer}`);
        setTimeout(()=>hideCancelBanner(), 6500);
        renderRunning();
        renderHome();
      };
    }

    const concludeBtn = body.querySelector("#btnConclude");
    const inflightMap = globalThis.__CONCLUDE_INFLIGHT__;
    const recentMap = globalThis.__CONCLUDE_RECENT__;

    const setConcludeBusy = (isBusy, label="Conclusione…")=>{
      if(!concludeBtn) return;
      if(!concludeBtn.dataset.defaultLabel){
        concludeBtn.dataset.defaultLabel = concludeBtn.textContent || "HO CONCLUSO LA PRODUZIONE";
      }
      if(isBusy){
        concludeBtn.classList.add("isBusy");
        concludeBtn.setAttribute("aria-disabled","true");
        concludeBtn.disabled = true;
        concludeBtn.innerHTML = `<span class="btnLabel"><span class="miniSpinner" aria-hidden="true"></span>${label}</span>`;
      } else {
        concludeBtn.classList.remove("isBusy");
        concludeBtn.removeAttribute("aria-disabled");
        concludeBtn.disabled = toConclude.size===0;
        concludeBtn.innerHTML = concludeBtn.dataset.defaultLabel;
        concludeBtn.style.opacity = concludeBtn.disabled ? ".6" : "1";
      }
    };
    const markConcludeCompleted = ()=>{
      if(!concludeBtn) return;
      concludeBtn.classList.add("isBusy");
      concludeBtn.disabled = true;
      concludeBtn.setAttribute("aria-disabled","true");
      concludeBtn.innerHTML = `<span class="btnLabel">Concluso</span>`;
      concludeBtn.style.opacity = ".92";
    };
    const isOrderAlreadyConcluded = async()=>{
      try{
        if(!order) return false;
        const totalLines = (order.lines||[]).filter(l=>!isNonProductionLine(l)).length;
        if(totalLines<=0) return false;
        const done = new Set();
        for(const h of (state.history||[])){
          if(!h) continue;
          const same = String(h.orderNo||"")===String(p.orderNo||"") || (h.orderKey && h.orderKey===orderKey);
          if(!same) continue;
          const arr = Array.isArray(h.concludedLineKeys) ? h.concludedLineKeys : [];
          for(const k of arr){ if(k) done.add(String(k)); }
        }
        return done.size >= totalLines;
      }catch(_e){
        return false;
      }
    };

    if(concludeBtn && !concludeBtn.__handlerBound){
      concludeBtn.__handlerBound = true;
      globalThis.__CONCLUDE_HANDLER_BOUND__ = true;
      concludeBtn.addEventListener("click", async()=>{
        if(!toConclude.size) return;

        const now = Date.now();
        if(inflightMap.get(orderKey) === true) return;
        if(now - (recentMap.get(orderKey)||0) < 2500) return;
        inflightMap.set(orderKey, true);
        recentMap.set(orderKey, now);
        let concluded = false;
        try{
          setConcludeBusy(true, "Conclusione…");

          if(await isOrderAlreadyConcluded()){
            markConcludeCompleted();
            showToast("Ordine già concluso", `Ordine n. ${p.orderNo} · ${p.customer}`);
            concluded = true;
            return;
          }

          const allStarted = toConclude.size === selected.size;
          const askConfirm = Boolean(p.isFullOrderStart) && allStarted;
          if(askConfirm && !confirm("Stai concludendo l’intero ordine. Confermi?")) return;

          const startedAtMs = p.startedAt ? new Date(p.startedAt).getTime() : Date.now();
          const durationMs = Date.now() - startedAtMs;

          // calcolo kg + dettagli righe
          let kg = 0;
          const perLine = [];
          if(order){
            const m = new Map(order.lines.map(l=>[l.lineKey,l]));
            for(const k of toConclude){
              const l = m.get(k);
              if(!l) continue;
              const raw = producedKg.get(k);
              const val = raw!=null && String(raw).trim()!=="" ? Number(String(raw).replace(",", ".")) : NaN;
              const fallback = Number(l.qty||0);
              const prodVal = Number.isFinite(val) ? val : (Number.isFinite(fallback) ? fallback : (l.lineKg||0));
              kg += prodVal;
              perLine.push({
                lineKey: k,
                desc: l.desc,
                code: l.code || "",
                plannedKg: Number(l.lineKg||0),
                producedKg: Number(prodVal||0),
                qty: l.qty,
                um: l.um || ""
              });
            }
          } else {
            kg = Number(p.totalKg||0);
          }

          const ctx = `${p.customer} · Ordine n. ${p.orderNo} · ${Math.round(kg)} kg`;
          const concludedOk = await new Promise((resolve)=>{
            openSignModal(ctx, async(signatureDataUrl)=>{
              await closeActiveProduction(p.id, { concluded:true });

              const entry = {
                orderKey,
                operator: (state.user?.fullName || p.operator || "Operatore"),
                operatorUid: state.user?.uid || "",
                customer: p.customer,
                orderNo: p.orderNo,
                kg,
                durationMs,
                startedAt: p.startedAt || nowIso(),
                endedAt: nowIso(),
                concludedLineKeys: Array.from(toConclude),
                totalKgOrder: Number(p.totalKg||0),
                perLine,
                signature: signatureDataUrl,
                statementAccepted: true
              };

              const newId = await addHistory(entry);
              const withId = { ...entry, id: newId || `${Date.now()}_${Math.random().toString(16).slice(2)}`, at: nowIso() };
              // Email automatico a Matteo con riepilogo ordine concluso
              try{
                const subj = `[Hub Polveri] Ordine concluso ${entry.orderNo||""} • ${entry.customer||""}`;
                const txt = [
                  `Ordine: ${entry.orderNo||"—"}`,
                  `Cliente: ${entry.customer||"—"}`,
                  `Operatore: ${entry.operator||state.user?.fullName||"—"}`,
                  `Inizio: ${entry.startedAt||"—"}`,
                  `Fine: ${entry.endedAt||"—"}`,
                  `Totale ordine (kg): ${Number(entry.totalKgOrder||0).toFixed(2)}`,
                  `Kg prodotto (questa chiusura): ${Number(entry.kgProduced||0).toFixed(2)}`,
                  `Linea: polveri`,
                  `Firma: ${entry.signature ? "Acquisita su hub (storico produzione)" : "Non presente"}`
                ].join("\n");
                const htmlSig = entry.signature ? `
                  <div style="font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Arial; font-size:14px; color:#111;">
                    <div style="font-weight:800; margin-bottom:6px;">Firma operatore</div>
                    <img src="${entry.signature}" alt="Firma" style="max-width:320px; width:100%; border:1px solid rgba(0,0,0,.12); border-radius:12px;"/>
                  </div>` : null;
                await enqueueMatteoEmail(subj, txt, htmlSig);}catch(_e){}

              state.history = [...(state.history||[]), withId];
              state.historyReady = true;
              try{ await bumpGlobalStats(1, kg); }catch(_e){}
              try{ renderCompletedSection(); }catch(_e){}
              state.activeProductions = (state.activeProductions||[]).filter(x=>x.id!==p.id);
              try{ state.partialOrders = computePartialOrders().partial; }catch(_e){}
              renderHome();
              renderHeaderKpis();

              // aggiorna classifica kg (aggregato)
              try{
                await bumpOperatorKg(state.user?.uid || "", state.user?.fullName || p.operator || "Operatore", kg);
              }catch(_e){}

              speak(`Ordine concluso da ${(state.user?.fullName||p.operator||"Operatore")} · ordine ${p.orderNo} · cliente ${p.customer}`);

              showToast("Produzione conclusa", `Operatore ${(state.user?.fullName||p.operator||"Operatore")} · Ordine n. ${p.orderNo} · ${Math.round(kg)} kg`);
              showToast("Ordine concluso", `Ordine n. ${p.orderNo} registrato tra i conclusi.`, 2200);
              renderRunning();
              markConcludeCompleted();
              concludeBtn.blur?.();
              resolve(true);
            }, ()=>resolve(false));
          });
          concluded = Boolean(concludedOk);
        } catch(err){
          console.error("Errore conclusione", err);
          showToast("Errore conclusione", "Riprova tra poco o verifica la connessione.");
        } finally{
          inflightMap.set(orderKey, false);
          if(!concluded){
            setConcludeBusy(false, concludeBtn?.dataset?.defaultLabel || "HO CONCLUSO LA PRODUZIONE");
          }
        }
      });
      (async()=>{
        if(await isOrderAlreadyConcluded()){
          markConcludeCompleted();
        }
      })();
    }

    rerender();
  }

  function openPartialModal(){
    $("partialModal").classList.add("show");
    lockBody();
    renderPartialOrdersList();
  }
  function closePartialModal(){
    $("partialModal").classList.remove("show");
    unlockBody();
  }

  
  // ===============================
  // SIGNATURE PAD
  // ===============================
  const sig = { canvas:null, ctx:null, drawing:false, empty:true, last:{x:0,y:0}, dpr:1 };
  function sigInit(){
    if(sig.canvas){ sig.resize?.(); return; }
    sig.canvas = $("signCanvas");
    sig.canvas.style.touchAction = "none";
    sig.canvas.style.pointerEvents = "auto";
    sig.ctx = sig.canvas.getContext("2d");
    sig.ctx.lineCap = "round";
    sig.ctx.lineJoin = "round";
    sig.ctx.lineWidth = 3.2;
    sig.ctx.strokeStyle = "#000";

    function resize(){
      const rect = sig.canvas.getBoundingClientRect();
      sig.dpr = Math.max(1, window.devicePixelRatio || 1);
      sig.canvas.width = Math.floor(rect.width * sig.dpr);
      sig.canvas.height = Math.floor(rect.height * sig.dpr);
      sig.ctx.setTransform(sig.dpr,0,0,sig.dpr,0,0);
      sig.ctx.clearRect(0,0,rect.width,rect.height);
      sig.empty = true;
    }
    sig.resize = resize;
    resize();
    window.addEventListener("resize", resize);

    function pos(e){
      const rect = sig.canvas.getBoundingClientRect();
      const p = (e.touches && e.touches[0]) ? e.touches[0] : e;
      return { x: p.clientX - rect.left, y: p.clientY - rect.top };
    }
    function down(e){
      e.preventDefault();
      sig.drawing = true;
      const p = pos(e);
      sig.last = p;
    }
    function move(e){
      if(!sig.drawing) return;
      e.preventDefault();
      const p = pos(e);
      sig.ctx.beginPath();
      sig.ctx.moveTo(sig.last.x, sig.last.y);
      sig.ctx.lineTo(p.x, p.y);
      sig.ctx.stroke();
      sig.last = p;
      sig.empty = false;
    }
    function up(e){
      if(!sig.drawing) return;
      e.preventDefault();
      sig.drawing = false;
    }

    sig.canvas.addEventListener("pointerdown", down);
    sig.canvas.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    sig.canvas.addEventListener("touchstart", down, {passive:false});
    sig.canvas.addEventListener("touchmove", move, {passive:false});
    window.addEventListener("touchend", up, {passive:false});
  }

  function sigClear(){
    if(!sig.canvas) return;
    const rect = sig.canvas.getBoundingClientRect();
    sig.ctx.clearRect(0,0,rect.width,rect.height);
    sig.empty = true;
  }

  function openSignModal(contextText, onOk, onCancel){
    sigInit();
    $("signCheck").checked = false;
    $("signContext").textContent = contextText;
    sigClear();
    $("signModal").classList.add("show");
    lockBody();
    requestAnimationFrame(()=> sig.resize?.()); // CODEX: forza ridimensionamento firma quando visibile

    let handled = false;
    const close = (wasCancelled=false)=>{
      if(handled) return;
      handled = true;
      $("signModal").classList.remove("show");
      unlockBody();
      $("signOk").onclick = null;
      if(wasCancelled && typeof onCancel==="function"){
        onCancel();
      }
    };

    $("signClose").onclick = ()=>close(true);
    $("signClear").onclick = ()=>sigClear();
    $("signOk").onclick = ()=>{
      if(!$("signCheck").checked){
        showToast("Conferma richiesta", "Spunta la dichiarazione prima di concludere.");
        return;
      }
      if(sig.empty){
        showToast("Firma richiesta", "Inserisci la firma prima di concludere.");
        return;
      }
      const dataUrl = sig.canvas.toDataURL("image/png");
      close();
      onOk(dataUrl);
    };
  }


  // ===============================
  // PUSH (PWA + FCM Web Push)
  // ===============================
  function isIOS(){
    return /iphone|ipad|ipod/i.test(navigator.userAgent || "");
  }
  function isStandalone(){
    // iOS: navigator.standalone; others: display-mode
    return (window.navigator.standalone === true) || window.matchMedia("(display-mode: standalone)").matches;
  }

  function updatePushPill(){
    const dot = $("dotPush");
    const txt = $("txtPush");
    if(!dot || !txt) return;

    const perm = (typeof Notification !== "undefined") ? Notification.permission : "unsupported";
    state.push.permission = perm;

    if(!state.push.supported){
      dot.className = "dot";
      txt.textContent = "Notifiche: non supportate";
      return;
    }
    if(perm !== "granted"){
      dot.className = "dot";
      txt.textContent = "Notifiche: disattive";
      return;
    }
    dot.className = "dot ok";
    txt.textContent = "Notifiche: attive";
  }

  async function registerPushSW(){
    if(!("serviceWorker" in navigator)) throw new Error("Service worker non supportati");
    // Scope: cartella attuale (/tabellone-produzione-live/)
    const swUrl = new URL("firebase-messaging-sw.js", location.href).toString();
    const reg = await navigator.serviceWorker.register(swUrl, { scope: "./" });
    return reg;
  }

  async function savePushToken(token){
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const u = state.user || {};
    const id = await tokenDocId(token);
    const ref = fs.doc(db, "powderPushTokens", id);
    await fs.setDoc(ref, {
      token,
      uid: u.uid || "",
      email: u.email || "",
      displayName: u.fullName || u.displayName || "",
      role: (u.isAdmin ? "admin" : "operator"),
      line: "polveri",
      userAgent: navigator.userAgent || "",
      platform: isIOS() ? "ios" : /android/i.test(navigator.userAgent||"") ? "android" : "desktop",
      enabled: true,
      lastSeenAt: fs.serverTimestamp(),
      createdAt: fs.serverTimestamp()
    }, { merge:true });
  }

  async function deletePushToken(token){
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const id = await tokenDocId(token);
    try{ await fs.deleteDoc(fs.doc(db, "powderPushTokens", id)); }catch(_e){}
  }

  async function tokenDocId(token){
    // doc id robusto e corto (sha256)
    const enc = new TextEncoder().encode(token);
    const hash = await crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,"0")).join("");
  }

  async function pushEnableFlow(){
    if(!state.push.supported){
      showToast("Notifiche non supportate", "Questo browser/dispositivo non supporta le push per questa app.");
      return;
    }

    const perm = await Notification.requestPermission();
    state.push.permission = perm;

    if(perm !== "granted"){
      showToast("Notifiche non abilitate", "Permesso negato o non concesso.");
      updatePushPill();
      return;
    }

    try{
      const fm = state.firebase.msgApi;
      const messaging = state.firebase.messaging;
      const swReg = await registerPushSW();

      const token = await fm.getToken(messaging, {
        vapidKey: FCM_VAPID_KEY,
        serviceWorkerRegistration: swReg
      });

      if(!token){
        showToast("Errore notifiche", "Token non generato. Controlla VAPID key in Firebase Console.");
        updatePushPill();
        return;
      }

      state.push.token = token;
      state.push.enabled = true;

      await savePushToken(token);

      // Foreground messages → toast
      try{
        fm.onMessage(messaging, (payload)=>{
          const title = payload?.notification?.title || "Aggiornamento";
          const body = payload?.notification?.body || "";
          showToast(title, body || "Nuova notifica");
          try{ beep(); }catch(_e){}
        });
      }catch(_e){}

      updatePushPill();
      showToast("Notifiche attive", "Perfetto: questo dispositivo riceverà notifiche anche ad app chiusa.");
    }catch(err){
      console.warn(err);
      showToast("Errore notifiche", String(err?.message || err));
      updatePushPill();
    }
  }

  async function pushDisableFlow(){
    try{
      const perm = Notification.permission;
      if(perm !== "granted"){
        showToast("Già disattive", "Su questo dispositivo le push non risultano attive.");
        updatePushPill();
        return;
      }

      const fm = state.firebase.msgApi;
      const messaging = state.firebase.messaging;

      // Recupera token corrente (serve per delete lato client)
      const swReg = await registerPushSW();
      const token = await fm.getToken(messaging, { vapidKey: FCM_VAPID_KEY, serviceWorkerRegistration: swReg }).catch(()=>null);

      if(token){
        await fm.deleteToken(messaging).catch(()=>{});
        await deletePushToken(token);
      }

      state.push.token = "";
      state.push.enabled = false;

      updatePushPill();
      showToast("Notifiche disattivate", "Ok, questo dispositivo non riceverà più push.");
    }catch(err){
      console.warn(err);
      showToast("Errore", "Impossibile disattivare le notifiche su questo dispositivo.");
    }
  }

  function wirePushUI(){
    const btn = $("pillPush");
    if(btn){
      btn.addEventListener("click", ()=>{
        openNotifModal();
      });
    }
  }

  // UI helpers: print/share (UI-only, no Google/Firebase logic)
  function _extractVisibleText(el){
    if(!el) return "";
    return (el.innerText||"").replace(/\s+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
  }
  function _getAllInlineStylesText(){
    return Array.from(document.querySelectorAll("style")).map(s=> s.textContent || "").join("\n");
  }
  function _escapeHtml(s){
    return String(s||"").replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }

  function _printNodeInIframe(targetEl, title){
    const cssText = _getAllInlineStylesText ? _getAllInlineStylesText() : "";
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden","true");
    frame.style.position="fixed";
    frame.style.right="0";
    frame.style.bottom="0";
    frame.style.width="0";
    frame.style.height="0";
    frame.style.border="0";
    const html = `<!doctype html><html><head><meta charset="utf-8">
      <title>${_escapeHtml(title||"Stampa")}</title>
      <style>${cssText}

</style>
    </head><body>${targetEl.outerHTML}</body></html>`;

    frame.srcdoc = html;
    frame.onload = () => {
      try{ frame.contentWindow.focus(); frame.contentWindow.print(); }catch(_){}
      setTimeout(()=>frame.remove(), 600);
    };
    document.body.appendChild(frame);
  }
  async function _shareText({ title, text } = {}){
    const safeTitle = title || document.title || "Report";
    const safeText = text || "";
    if(navigator.share){
      await navigator.share({ title: safeTitle, text: safeText });
      return;
    }
    try{
      if(navigator.clipboard && navigator.clipboard.writeText){
        await navigator.clipboard.writeText(safeText);
      } else {
        const ta = document.createElement("textarea");
        ta.value = safeText;
        ta.setAttribute("readonly","");
        ta.style.position = "absolute";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      try{ showToast("Copiato", "Testo condiviso copiato negli appunti."); }catch(_e){ alert("Copiato"); }
    }catch(_e){
      try{ showToast("Condivisione non riuscita", "Impossibile condividere il testo."); }catch(_e2){}
    }
  }

  document.addEventListener("click", async (e)=>{
    const btn = e.target.closest("button[data-action]");
    if(!btn) return;
    e.preventDefault(); e.stopPropagation();

    const isAdmin = Boolean(state && state.user && state.user.isAdmin);
    if(!isAdmin) return;

    const targetEl = document.querySelector(btn.dataset.target);
    if(!targetEl) return;

    const stamp = new Date().toLocaleString("it-IT");
    const title = (targetEl.querySelector(".cardTitle, .title, h2, h3")?.innerText || "Report").trim();

    if(btn.dataset.action === "print"){
      _printNodeInIframe(targetEl, title);
      return;
    }

    if(btn.dataset.action === "share"){
      const text = _extractVisibleText(targetEl);
      await _shareText({ title, text: `${title}\n${stamp}\n\n${text}` });
      return;
    }
  });

  async function startHub(){
    if(globalThis.__HUB_BOOTED__) return;
    globalThis.__HUB_BOOTED__ = true;

    primeAuthGateUi();
    wireAuthResumeHandlers();

    try{ statsDesktopMq.addEventListener("change", relocateStatsCard); }catch(_e){ try{ statsDesktopMq.addListener(relocateStatsCard); }catch(_e2){} }
    relocateStatsCard();
    updateDesktopStackClass();
    setHdrH();
    updateDesktopV2Class();
    updateKioskAdminMode();
    window.addEventListener("resize", updateKioskAdminMode);
    window.addEventListener("resize", scheduleDesktopStackUpdate);
    window.addEventListener("resize", handleDesktopResize);
    window.addEventListener("resize", syncAlertSpacerHeight);
    window.addEventListener("orientationchange", handleDesktopResize);
    window.addEventListener("orientationchange", updateKioskAdminMode);
    window.addEventListener("orientationchange", syncAlertSpacerHeight);
    try{ kioskAspectMq && kioskAspectMq.addEventListener("change", updateKioskAdminMode); }catch(_e){ try{ kioskAspectMq && kioskAspectMq.addListener(updateKioskAdminMode); }catch(_e2){} }
    wireStatsClearAction();

    // ===============================
    // HOME interactions
    // ===============================
    $("btnGoProd").addEventListener("click", ()=> handlePrimaryCta());
    try{
      const pb = $("partialBanner");
      pb?.addEventListener("click", ()=> openPartialModal());
      pb?.addEventListener("keydown", (e)=>{ if(e.key==="Enter"||e.key===""){ e.preventDefault(); openPartialModal(); } });
    }catch(_e){}
    try{ $("partialClose").addEventListener("click", ()=> closePartialModal()); }catch(_e){}
    try{ $("partialModal").addEventListener("click", (e)=>{ if(e.target===$("partialModal")) closePartialModal(); }); }catch(_e){}
    $("prodStrip").addEventListener("click", ()=> openRunningModal());
    try{ $("cancelBannerClose").addEventListener("click", ()=> hideCancelBanner()); }catch(_e){}

    $("prodModalClose").addEventListener("click", ()=> closeProdModalRequest());
    $("runningClose").addEventListener("click", ()=> { $("runningModal").classList.remove("show"); unlockBody(); });

    // History modal
    try{
      $("histClose").addEventListener("click", ()=>{ $("histModal").classList.remove("show"); unlockBody(); });
      $("histModal").addEventListener("click", (e)=>{ if(e.target===$("histModal")){ $("histModal").classList.remove("show"); unlockBody(); } });
    }catch(_e){}
    try{
      $("whModalClose")?.addEventListener("click", ()=> closeWhModal());
      $("whModal")?.addEventListener("click", (e)=>{ if(e.target===$("whModal")) closeWhModal(); });
    }catch(_e){}
    window.addEventListener("keydown", (e)=>{ if(e.key==="Escape") closeWhModal(); });
    try{
      $("notifClose").addEventListener("click", ()=> closeNotifModal());
      $("notifModal").addEventListener("click", (e)=>{ if(e.target===$("notifModal")) closeNotifModal(); });
    }catch(_e){}
    try{ $("btnNotifCompleted").addEventListener("click", ()=> focusCompletedFromNotif()); }catch(_e){}
    try{ $("btnTogglePush").addEventListener("click", ()=> togglePushFromCenter()); }catch(_e){}
    try{
      $("btnSendNotif").addEventListener("click", async()=>{
        const fb = $("notifAdminFeedback");
        if(!(state.user && state.user.isAdmin)){
          showToast("Solo admin", "Non hai i permessi per inviare notifiche.");
          if(fb) fb.textContent = "Permesso mancante.";
          return;
        }
        const title = ($("notifTitle")?.value || "").trim();
        const body = ($("notifBodyInput")?.value || "").trim();
        if(!title || !body){
          showToast("Testo mancante", "Inserisci titolo e testo della notifica.");
          if(fb) fb.textContent = "Titolo e testo obbligatori.";
          return;
        }
        if(fb) fb.textContent = "Invio…";
        try{
          await sendAdminOnlyNotification(title, body);
          if(fb) fb.textContent = "Notifica inviata.";
          const bodyEl = $("notifBodyInput");
          if(bodyEl) bodyEl.value = "";
        }catch(err){
          console.warn("send notif error", err);
          if(fb) fb.textContent = "Invio non riuscito (permessi o rete).";
          showToast("Invio non riuscito", "Controlla i permessi Firestore o la rete.");
        }
      });
    }catch(_e){}

    // Fatturato reveal
    $("fatValue").addEventListener("click", ()=>{
      const el = $("fatValue");
      const isAdmin = Boolean(state.user && state.user.isAdmin);
      const isWide = window.matchMedia("(min-width: 980px)").matches;
      if(isAdmin || isWide){
        el.classList.add("reveal");
        updateFatturatoUI();
        return;
      }
      el.classList.toggle("reveal");
      updateFatturatoUI();
    });

    // Call Matteo (numero fisso)
    const MATTEO_TEL = "+393516709334";
    
  $("btnCallMatteoBig")?.addEventListener("click", ()=>{ window.location.href = `tel:${MATTEO_TEL}`; });
$("btnCallMatteo").addEventListener("click", ()=>{
      window.location.href = `tel:${MATTEO_TEL}`;
    });
// Stats helper
    $("btnOpenStats").addEventListener("click", ()=>{
      showToast("Statistiche", "Sezione statistiche completa in fondo alla pagina.");
      window.scrollTo({ top: document.body.scrollHeight, behavior:"smooth" });
    });
    try{
      $("btnMobileStats")?.addEventListener("click", (e)=>{
        e.preventDefault();
        scrollToStatsSection();
      });
    }catch(_e){}

    // Avviso operatori (banner)
    try{
      $("btnSendAlert")?.addEventListener("click", async()=>{
        const fb = $("alertFeedback");
        const isAdmin = Boolean(state.user && state.user.isAdmin);
        if(!isAdmin){
          showToast("Solo admin", "Non hai i permessi per inviare avvisi.");
          if(fb) fb.textContent = "Permesso mancante.";
          return;
        }
        const msgEl = $("alertMessageInput");
        const expEl = $("alertExpireInput");
        const message = (msgEl?.value || "").trim();
        const expRaw = Number(expEl?.value || 0);
        const expMinutes = Number.isFinite(expRaw) ? Math.max(0, expRaw) : 0;
        const expiresAt = expMinutes > 0 ? Date.now() + (expMinutes * 60 * 1000) : 0;
        if(!message){
          showToast("Testo mancante", "Inserisci il messaggio dell’avviso.");
          if(fb) fb.textContent = "Testo avviso obbligatorio.";
          return;
        }
        if(state.alertSaving) return;
        state.alertSaving = true;
        if(fb) fb.textContent = "Invio…";
        try{
          await saveOperatorAlert(message, expiresAt);
          if(fb) fb.textContent = "Avviso inviato.";
          if(msgEl) msgEl.value = "";
        }catch(err){
          console.warn("send alert error", err);
          if(fb) fb.textContent = "Invio non riuscito (permessi o rete).";
          showToast("Invio non riuscito", "Controlla permessi Firestore o la rete.");
        }finally{
          state.alertSaving = false;
        }
      });
    }catch(_e){}

    // Annulla avviso operatori (banner) — SOLO admin
    try{
      $("btnCancelAlert")?.addEventListener("click", async()=>{
        const fb = $("alertFeedback");
        const isAdmin = Boolean(state.user && state.user.isAdmin);
        if(!isAdmin){
          showToast("Solo admin", "Non hai i permessi per annullare avvisi.");
          if(fb) fb.textContent = "Permesso mancante.";
          return;
        }
        if(state.alertSaving) return;
        state.alertSaving = true;
        if(fb) fb.textContent = "Annullamento…";
        try{
          await clearOperatorAlert();
          // rimuovi subito il banner in UI (poi arriva anche lo snapshot)
          removeOperatorAlertDom();
          renderAlertAdminUI();
          if(fb) fb.textContent = "Avviso annullato.";
        }catch(err){
          console.warn("cancel alert error", err);
          if(fb) fb.textContent = "Annullamento non riuscito (permessi o rete).";
          showToast("Annullamento non riuscito", "Controlla permessi Firestore o la rete.");
        }finally{
          state.alertSaving = false;
        }
      });
    }catch(_e){}


    // Issues (registrazione interna)
    $("btnSendIssue").addEventListener("click", async()=>{
      const txt = $("issueText").value.trim();
      if(!txt){
        showToast("Segnalazione", "Scrivi il problema prima di inviare.");
        return;
      }
      if(!state.user){
        renderAuthLogin("Per inviare una segnalazione è necessario accedere.");
        return;
      }
      const op = state.user.fullName || "Operatore";
      const payload = {
        operator: op,
        operatorUid: state.user.uid,
        text: txt,
        when: fmtDateTime(Date.now()),
        kind: "problema_macchina_o_prodotto",
        url: location.href,
        ua: navigator.userAgent
      };
      await addIssue(payload);
      $("issueText").value = "";
      showToast("Segnalazione registrata", "Ok. La segnalazione è stata salvata. Per urgenze: usa “Chiama Matteo”.", 3200);
    });

    document.addEventListener("visibilitychange", ()=>{
      if(!document.hidden) debounceRefresh("focus");
    });
    window.addEventListener("focus", ()=> debounceRefresh("focus"));
    window.addEventListener("pageshow", (e)=>{
      if(e.persisted || !document.hidden) debounceRefresh("pageshow");
    });
    try{ window.matchMedia("(min-width: 980px)").addEventListener("change", ()=> updateFatturatoUI()); }catch(_e){}

    document.documentElement.setAttribute("translate","no");
    document.body.setAttribute("translate","no");

    // Blocca zoom (mobile/Android)
    document.addEventListener("gesturestart", (e)=>e.preventDefault(), {passive:false});
    document.addEventListener("gesturechange", (e)=>e.preventDefault(), {passive:false});
    document.addEventListener("gestureend", (e)=>e.preventDefault(), {passive:false});
    document.addEventListener("wheel", (e)=>{ if(e.ctrlKey) e.preventDefault(); }, {passive:false});

    await boot();
    try{ wirePushUI(); updatePushPill(); renderNotifCenter(); updateNotificationBadge(); }catch(_e){}
    try{ wireHeaderRefresh(); }catch(_e){}
  }




// start
  (async()=>{ await startHub(); })();

  
