  // ===============================
  // CONFIG
  // ===============================
  const XML_PROXY_CFG = {
      proxyUrl: "https://script.google.com/macros/s/AKfycbzQEYEOPDlhVx6bS-Se8-L21AUtW1RbjsJyjIMvm_7nNoCj0R2DBa7LcsAE8xccxdcz/exec",
      cacheKey: "EASYFATT_XML_CACHE_V1"
    };
  const ADMIN_PW = "12345";
  const FIREBASE_IMPORT_APP = "https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js";
  const FIREBASE_IMPORT_FS  = "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js";
  const FIREBASE_IMPORT_AUTH = "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";
  const FIREBASE_IMPORT_MSG  = "https://www.gstatic.com/firebasejs/12.7.0/firebase-messaging.js";
  const firebaseConfig = {
    apiKey: "AIzaSyBiyB4pilnPpVj8vImD4PI6LF2_RtyDnv4",
    authDomain: "tabellone-produzione-liv-e313e.firebaseapp.com",
    projectId: "tabellone-produzione-liv-e313e",
    storageBucket: "tabellone-produzione-liv-e313e.firebasestorage.app",
    messagingSenderId: "537555699968",
    appId: "1:537555699968:web:4d04cb9596b67bfb0e4be5"
  };
  // Web Push (FCM): incolla qui la *Public key* (VAPID) da Firebase Console → Project settings → Cloud Messaging → Web Push certificates
  const FCM_VAPID_KEY = "PASTE_PUBLIC_VAPID_KEY_HERE";
  const AUTH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const LS_AUTH_OK = "hub_auth_ok_ts_v1";
  const LS_AUTH_EMAIL = "hub_auth_last_email_v1";
  const RESTORE_TIMEOUT_MS = 6000;

  // Email su segnalazione problemi (richiede Firebase Extension: firestore-send-email)
  const ISSUE_EMAIL_ENABLED = false; // metti true quando l'estensione è installata
  const ISSUE_EMAIL_TO = "matteo@generalcoppersrl.com";
  const FAT_VALUE_KEY = "FATTURATO_EUR_CACHE";
  const NOTIF_READ_KEY = "POLVERI_NOTIF_READ_V1";
  const NOTIF_DISMISS_KEY = "powder_notif_dismissed_v1";
  let notifDismissCache = null;

  const NOTIF_COLLECTION = "powderNotifications";
  const MAIL_COLLECTION = "email"; // Collezione email (match con addIssue)
  const EMAIL_TO_MATTEO = "matteo@generalcoppersrl.com";

  async function enqueueMatteoEmail(subject, text, htmlBody){
    try{
      if(!state.firebase.ok) return;
      const fs = state.firebase.api;
      const db = state.firebase.db;
      const col = fs.collection(db, MAIL_COLLECTION);
      const msg = { subject: subject||"Hub Linea Polveri", text: text||"" };
      if(htmlBody) msg.html = htmlBody;
      await fs.addDoc(col, {
        to: EMAIL_TO_MATTEO,
        message: msg,
        createdAt: fs.serverTimestamp(),
        line: "polveri",
        createdBy: state.user?.fullName || "Sistema"
      });
    }catch(e){
      console.warn("enqueueMatteoEmail error", e);
    }
  }

  const NOTIF_LIMIT = 40;
  const ALLOW_PATH = { col: "hub_config", doc: "hub_linea_polveri_mobile_allowlist" };
  const ALLOW_DOC_PATH = `${ALLOW_PATH.col}/${ALLOW_PATH.doc}`;
  const ALERT_DOC_PATH = { col:"hub_alerts", doc:"active" };
  const ALERT_DISMISS_LS_KEY = "dismissedAlertId";
  const MAG_FILTERS_KEY = "gc_magazzino_filters_v1";
  const OP_RANK_SORT_KEY = "gc_op_rank_sort_v1";


  const OPERATORS = ["Hassan","Ahmed","Muhammed","Mustapha","Youssef"];
  const NON_PERTINENT_CODES = new Set(["mast250viri","mast500viri","codmast250viri","codmast500viri"]);
  // CODEX: Distinta base magazzino (default per sacchi 5kg/1kg, valida per tutti i prodotti)
  const MAGAZZINO_DEFAULT_PACKS = {
    5: {
      prodottoKgPerBag: 5,
      bobine: { "Bobina blu f830": { perBag: 20, unit:"g" } },
      etichettePerBag: 1,
      scatole: { "Scatola americana | 20 kg": 0.25 },
      divisori: { "Divisorio Z": 0.25 },
      altri: {}
    },
    1: {
      prodottoKgPerBag: 1,
      bobine: { "Bobina blu f480": { perBag: 10, unit:"g" } },
      etichettePerBag: 1,
      scatole: { "Scatola americana | 20 kg": 0.05 },
      divisori: { "Divisorio Croce texo": 0.05 },
      altri: {}
    }
  };
  const MAGAZZINO_BOM = { // CODEX: Distinta base estendibile per calcolo magazzino (desktop)
    defaultByPackKg: MAGAZZINO_DEFAULT_PACKS, // CODEX: fallback per qualsiasi prodotto (match per formato sacco)
    byCode: {
      // Esempio: "CODICE": { packs: { 5: { prodottoKgPerBag:5, bobine:{ "tipo":{perBag:20, unit:"g"} }, etichettePerBag:1, scatole:{ "model":0.2 }, divisori:{ "tipo":0.1 }, altri:{ "nome":0.1 } } } }
    },
    byName: {
      // Nome normalizzato senza peso → packKg → componenti per singolo sacco/confezione
      "ossicloruro di rame 50%": { packs: MAGAZZINO_DEFAULT_PACKS }
    }
  };

  // UI-FIX: anticache
  try{
    if("serviceWorker" in navigator){
      navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(r=>r.unregister())).catch(()=>{});
    }
  }catch(_e){}

  // ===============================
  // STATE
  // ===============================
  const state = {
    lastAuthErrorMsg: "",

    xmlModifiedTime: null,
    lastFetchAt: null,
    docs: [],
    fatturatoLordo: null, // CODEX: cache fatturato lordo lato client
    powderOrders: [],
    activeProductions: [],
    history: [],
    historyReady: false,
    globalStats: { ready:false, data:{ concludedCountTotal:0, concludedKgTotal:0, updatedAt:null, updatedBy:"" }, source:"init", error:"" },
    user: null,
    operator: null,
    selectedLines: new Map(), // CODEX: selezione multi-ordine persistente
    prodModalOpenedAt: 0,
    startedThisSession: false,
    prodModalTouched: false,
    firebase: {
      ok: false,
      db: null,
      api: null,
    },
    magFilters: loadMagazzinoFilters(),
    magazzinoOverview: [],
    magazzinoDetailLookup: new Map(),
    mobileAllowlist: { ready:false, keys:new Set(), updatedAt:null, updatedBy:"", allowAll:true, docExists:false, error:"", lastError:"", lastSyncTs:null, pendingRender:false },
    mobileAllowSelection: new Set(),
    mobileAllowDirty: false,
    mobileAllowSaveState: "idle",
    mobileAllowSearchTerm: "",
    mobileAllowReset: { confirm:false, status:"idle", lastError:"" },
    notifications: { inbox: [], ready:false, unavailable:false, error:"" },
    notifUnsub: null,
    push: { supported:false, permission:'default', token:'', enabled:false },
    alerts: { unsub:null, data:null },
    alertSaving: false,
  };
  globalThis.__ALLOW_KEYS__ = (globalThis.__ALLOW_KEYS__ instanceof Set) ? globalThis.__ALLOW_KEYS__ : new Set();
  globalThis.__ALLOW_META__ = globalThis.__ALLOW_META__ || { updatedAt:null, updatedBy:"", lastError:"", lastSyncTs:null };
  globalThis.__ALLOWLIST_LISTEN_STARTED__ = Boolean(globalThis.__ALLOWLIST_LISTEN_STARTED__);
  globalThis.__ALLOWLIST_CACHE_CLEANED__ = Boolean(globalThis.__ALLOWLIST_CACHE_CLEANED__);
  globalThis.__ALLOW_LOADED__ = Boolean(globalThis.__ALLOW_LOADED__);
  globalThis.__CONCLUDE_INFLIGHT__ = (globalThis.__CONCLUDE_INFLIGHT__ instanceof Map) ? globalThis.__CONCLUDE_INFLIGHT__ : new Map();
  globalThis.__CONCLUDE_RECENT__ = (globalThis.__CONCLUDE_RECENT__ instanceof Map) ? globalThis.__CONCLUDE_RECENT__ : new Map();
  globalThis.__CONCLUDE_HANDLER_BOUND__ = Boolean(globalThis.__CONCLUDE_HANDLER_BOUND__);
  globalThis.__GLOBAL_STATS__ = (globalThis.__GLOBAL_STATS__ && typeof globalThis.__GLOBAL_STATS__==="object") ? globalThis.__GLOBAL_STATS__ : { concludedCountTotal:0, concludedKgTotal:0, updatedAt:null, updatedBy:"" };
  globalThis.__GLOBAL_STATS_READY__ = Boolean(globalThis.__GLOBAL_STATS_READY__);
  globalThis.__STATS_CLEAR_TS__ = Number(globalThis.__STATS_CLEAR_TS__||0);
  globalThis.__RESTORE_TIMER__ = globalThis.__RESTORE_TIMER__ || null;
  globalThis.__AUTH_LISTENER_BOUND__ = Boolean(globalThis.__AUTH_LISTENER_BOUND__);
  globalThis.__AUTH_RESUME_BOUND__ = Boolean(globalThis.__AUTH_RESUME_BOUND__);
  let authGateState = "unknown";
  let restoreExpireHandler = null;
  let __allOrdersCache = [];
  let __allOrdersKeySet = new Set();
  globalThis.__allowCommitted = (globalThis.__allowCommitted instanceof Set) ? globalThis.__allowCommitted : new Set(Array.from(globalThis.__ALLOW_KEYS__||[]));
  globalThis.__allowDraft = (globalThis.__allowDraft instanceof Set) ? globalThis.__allowDraft : new Set(globalThis.__allowCommitted);
  globalThis.__allowDraftDirty = Boolean(globalThis.__allowDraftDirty);
  const LEGACY_ALLOW_CACHE_KEYS = ["allowKeys","mobileAllowlist","hub_allowlist","mobileSendKeys","assignedOrders"];
  function cleanupLegacyAllowlistCaches(){
    if(globalThis.__ALLOWLIST_CACHE_CLEANED__) return;
    globalThis.__ALLOWLIST_CACHE_CLEANED__ = true;
    const stores = [];
    try{ if(typeof localStorage!=="undefined") stores.push(localStorage); }catch(_e){}
    try{ if(typeof sessionStorage!=="undefined") stores.push(sessionStorage); }catch(_e){}
    for(const store of stores){
      try{
        for(const k of LEGACY_ALLOW_CACHE_KEYS){
          store.removeItem(k);
        }
      }catch(_e){}
    }
  }
  cleanupLegacyAllowlistCaches();
  const GLOBAL_STATS_LOCAL_KEY = "hub_linea_polveri_global_stats_v1";
  const GLOBAL_STATS_PATH = { col: "hub_config", doc: "hub_linea_polveri_global_stats" };
  const STATS_CLEAR_TS_KEY = "hub_linea_polveri_stats_clear_ts";
  const PROD_HISTORY_RESET_KEY = "gc_prod_history_reset_ts_v1";
  const LEGACY_STATS_KEYS = [
    "powderProdHistory",
    "powderProdHistoryCache",
    "powderProdStats",
    "powderProdStats_v1",
    "powder_stats_cache",
    "powder_stats_history",
    "powder_stats_history_v1",
    "powder_history",
    "prod_history",
    "ordiniConclusi",
    "statsHistory",
    "statsHistoryCache",
    "hub_linea_polveri_history"
  ];
  const LEGACY_STATS_PREFIXES = [
    "powderStats_",
    "powderProdHistory_",
    "powderProdStats_",
    "hub_prod_stats_"
  ];

  // ===============================
  // UTILS
  // ===============================
  const $ = (id)=>document.getElementById(id);
  const loader = {
    indicator: $("pillSync"),
    indicatorText: $("txtSync"),
    indicatorDot: $("dotSync"),
    firstRenderDone: false,
    inError: false
  };
  let syncInFlight = false;
  let syncQueued = false;
  let syncRetryTimer = null;
  let syncBackoffMs = 0;
  let currentSyncPromise = null;

  function yieldFrame(){
    return new Promise((resolve)=>requestAnimationFrame(()=>resolve()));
  }
  async function appendChunked(listEl, items, renderFn, chunkSize=90){
    if(!listEl) return;
    listEl.innerHTML = "";
    const frag = document.createDocumentFragment();
    for(let i=0;i<(items?.length||0);i++){
      frag.appendChild(renderFn(items[i], i));
      const reachedChunk = (i+1) % chunkSize === 0;
      if(reachedChunk){
        listEl.appendChild(frag);
        await yieldFrame();
      }
    }
    listEl.appendChild(frag);
  }
  function _msSwapStep(wrapEl, fromEl, toEl, dir /* 'next'|'prev' */){
    if(!wrapEl || !fromEl || !toEl || fromEl===toEl) return;

    // set wrapper height to avoid jump
    const fromH = fromEl.offsetHeight;
    wrapEl.style.height = fromH + "px";

    // prep entering
    toEl.classList.add("isActive");
    toEl.classList.add(dir === "next" ? "isEnterNext" : "isEnterPrev");

    // force reflow
    void toEl.offsetWidth;

    // animate out + in
    fromEl.classList.add(dir === "next" ? "isExitNext" : "isExitPrev");
    toEl.classList.remove(dir === "next" ? "isEnterNext" : "isEnterPrev");

    // animate wrapper height to new
    const toH = toEl.offsetHeight;
    wrapEl.style.height = toH + "px";

    // cleanup
    const done = () => {
      fromEl.classList.remove("isActive","isExitNext","isExitPrev");
      wrapEl.style.height = "auto";
      fromEl.removeEventListener("transitionend", done);
    };
    fromEl.addEventListener("transitionend", done);
  }
  function _bringRowsIntoView(modalEl){
    if(!modalEl) return;
    const target =
      modalEl.querySelector(".rowsWrap, .listWrap, .tableWrap, .linesWrap, .ordersTable, .modalRows") ||
      modalEl.querySelector("table") ||
      null;
    if(!target) return;
    requestAnimationFrame(()=>{
      target.scrollIntoView({ block:"start", inline:"nearest" });
    });
  }
  const emptyGlobalStats = ()=>({ concludedCountTotal:0, concludedKgTotal:0, updatedAt:null, updatedBy:"" });
  function readLocalGlobalStats(){
    try{
      if(typeof localStorage==="undefined") return null;
      const raw = localStorage.getItem(GLOBAL_STATS_LOCAL_KEY);
      if(!raw) return null;
      const parsed = JSON.parse(raw);
      if(parsed && typeof parsed==="object") return parsed;
    }catch(_e){}
    return null;
  }
  function persistLocalGlobalStats(stats){
    try{
      if(typeof localStorage==="undefined") return;
      localStorage.setItem(GLOBAL_STATS_LOCAL_KEY, JSON.stringify(stats));
    }catch(_e){}
  }
  function getGlobalStatsData(){
    if(!(globalThis.__GLOBAL_STATS__ && typeof globalThis.__GLOBAL_STATS__==="object")){
      globalThis.__GLOBAL_STATS__ = emptyGlobalStats();
    }
    if(!state.globalStats){
      state.globalStats = { ready:false, data: emptyGlobalStats(), source:"init", error:"" };
    }
    return globalThis.__GLOBAL_STATS__;
  }
  function applyGlobalStats(stats, source="local"){
    const merged = { ...emptyGlobalStats(), ...(stats||{}) };
    globalThis.__GLOBAL_STATS__ = merged;
    globalThis.__GLOBAL_STATS_READY__ = true;
    state.globalStats = { ...(state.globalStats||{}), data: merged, ready:true, source, error:"" };
    persistLocalGlobalStats(merged);
    return merged;
  }
  async function loadGlobalStats(){
    let stats = emptyGlobalStats();
    let source = "init";
    const local = readLocalGlobalStats();
    if(local){
      stats = { ...stats, ...local };
      source = "localstorage";
    }
    if(state.firebase?.ok){
      try{
        const fs = state.firebase.api;
        const db = state.firebase.db;
        const snap = await fs.getDoc(fs.doc(db, GLOBAL_STATS_PATH.col, GLOBAL_STATS_PATH.doc));
        if(snap.exists()){
          const data = snap.data() || {};
          stats = {
            ...stats,
            concludedCountTotal: Number(data.concludedCountTotal||0),
            concludedKgTotal: Number(data.concludedKgTotal||0),
            updatedAt: data.updatedAt || data.concludedAt || data.at || null,
            updatedBy: data.updatedBy || data.user || ""
          };
          source = "firestore";
        }
      }catch(err){
        console.warn("load global stats failed", err);
        state.globalStats = { ...(state.globalStats||{}), error: String(err?.message||err||"") };
      }
    }
    const applied = applyGlobalStats(stats, source);
    renderGlobalStatsSummary();
    return applied;
  }
  async function saveGlobalStats(stats){
    const merged = applyGlobalStats(stats, state.globalStats?.source || "local");
    if(state.firebase?.ok){
      try{
        const fs = state.firebase.api;
        const db = state.firebase.db;
        await fs.setDoc(fs.doc(db, GLOBAL_STATS_PATH.col, GLOBAL_STATS_PATH.doc), {
          concludedCountTotal: Number(merged.concludedCountTotal||0),
          concludedKgTotal: Number(merged.concludedKgTotal||0),
          updatedAt: fs.serverTimestamp(),
          updatedBy: state.user?.email || state.user?.fullName || ""
        }, { merge:true });
        state.globalStats = { ...(state.globalStats||{}), source:"firestore", error:"" };
      }catch(err){
        console.warn("persist global stats failed", err);
        state.globalStats = { ...(state.globalStats||{}), error: String(err?.message||err||"") };
      }
    }
    renderGlobalStatsSummary();
    return merged;
  }
  async function bumpGlobalStats(deltaCount=0, deltaKg=0){
    const cur = getGlobalStatsData();
    const next = {
      concludedCountTotal: Number(cur.concludedCountTotal||0) + Number(deltaCount||0),
      concludedKgTotal: Number(cur.concludedKgTotal||0) + Number(deltaKg||0),
      updatedAt: nowIso(),
      updatedBy: state.user?.email || state.user?.fullName || ""
    };
    return saveGlobalStats(next);
  }
  function getStatsClearTs(){
    const tryGet = (store, key=STATS_CLEAR_TS_KEY)=>{
      try{
        if(store && typeof store.getItem==="function"){
          const raw = store.getItem(key);
          if(raw!=null) return raw;
        }
      }catch(_e){}
      return null;
    };
    const raw = tryGet(localStorage) ?? tryGet(sessionStorage) ?? (globalThis.__STATS_CLEAR_TS__!=null ? String(globalThis.__STATS_CLEAR_TS__) : null);
    const resetRaw = tryGet(localStorage, PROD_HISTORY_RESET_KEY) ?? tryGet(sessionStorage, PROD_HISTORY_RESET_KEY);
    const ts = Math.max(parseInt(raw || "0", 10), parseInt(resetRaw || "0", 10));
    return Number.isFinite(ts) ? ts : 0;
  }
  function setStatsClearTs(ts){
    globalThis.__STATS_CLEAR_TS__ = ts;
    try{ localStorage?.setItem(STATS_CLEAR_TS_KEY, String(ts)); }catch(_e){}
    try{ sessionStorage?.setItem(STATS_CLEAR_TS_KEY, String(ts)); }catch(_e){}
    try{ localStorage?.setItem(PROD_HISTORY_RESET_KEY, String(ts)); }catch(_e){}
    try{ sessionStorage?.setItem(PROD_HISTORY_RESET_KEY, String(ts)); }catch(_e){}
  }
  function purgeLocalStatsStorage(){
    const keys = [GLOBAL_STATS_LOCAL_KEY, ...LEGACY_STATS_KEYS];
    const prefixes = ["hub_linea_polveri_global_stats_", "hub_linea_polveri_stats_", ...LEGACY_STATS_PREFIXES];
    const stores = [];
    try{ if(typeof localStorage!=="undefined") stores.push(localStorage); }catch(_e){}
    try{ if(typeof sessionStorage!=="undefined") stores.push(sessionStorage); }catch(_e){}
    let removed = 0;
    for(const store of stores){
      try{
        const toRemove = new Set();
        for(let i=0;i<store.length;i++){
          const k = store.key(i);
          if(!k) continue;
          if(k === PROD_HISTORY_RESET_KEY) continue;
          if(keys.includes(k) || prefixes.some(p=>k.startsWith(p))){
            toRemove.add(k);
          }
        }
        toRemove.forEach(k=>{ try{ store.removeItem(k); removed += 1; }catch(_e){} });
      }catch(_e){}
    }
    return { removedKeys: removed, stores: stores.length };
  }
  function getStatsHistoryEntries(){
    const hist = (state.history||[]).filter(x=>x && x.operator);
    const clearAfter = getStatsClearTs();
    if(!clearAfter) return hist;
    return hist.filter((x)=> tsFromId(x.id||x.at||0) > clearAfter);
  }
  function getStatsHistoryEntriesAll(){
    const hist = Array.isArray(state.history) ? state.history : [];
    const clearAfter = getStatsClearTs();
    if(!clearAfter) return hist;
    return hist.filter((x)=> tsFromId(x.id||x.at||0) > clearAfter);
  }
  function getCurrentMonthRange(){
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime() - 1;
    return { start, end, label: "Questo mese" };
  }
  function readOpRankSort(){
    try{
      const raw = localStorage.getItem(OP_RANK_SORT_KEY);
      return raw === "kg" ? "kg" : "orders";
    }catch(_e){
      return "orders";
    }
  }
  function saveOpRankSort(mode){
    try{ localStorage.setItem(OP_RANK_SORT_KEY, mode); }catch(_e){}
  }
  function resolveEventTs(ev){
    const probes = [ev?.endedAt, ev?.startedAt, ev?.at];
    for(const raw of probes){
      if(!raw) continue;
      const dt = new Date(raw);
      if(Number.isFinite(dt.getTime())) return dt.getTime();
    }
    const fromId = tsFromId(ev?.id || ev?.at || 0);
    return Number.isFinite(fromId) ? fromId : null;
  }
  function cleanOperatorLabel(raw){
    if(raw==null) return "";
    let txt = String(raw||"").trim();
    if(!txt) return "";
    if(txt.includes("@")){
      const [beforeAt] = txt.split("@");
      if(beforeAt) txt = beforeAt.trim();
    }
    return txt.replace(/\s+/g, "").trim();
  }
  function resolveOperatorLabel(ev){
    const candidates = [
      ev?.operator,
      ev?.operatorName,
      ev?.user,
      ev?.fullName,
      ev?.displayName,
      ev?.operatorEmail,
      ev?.email,
      ev?.uid,
      ev?.operatorUid
    ];
    for(const c of candidates){
      const cleaned = cleanOperatorLabel(c);
      if(cleaned) return cleaned;
    }
    return "Sconosciuto";
  }
  function computeOperatorLeaderboard(events, startTs, endTs){
    const start = Number(startTs) || 0;
    const end = Number(endTs) || 0;
    const map = new Map();
    for(const ev of (Array.isArray(events) ? events : [])){
      const ts = resolveEventTs(ev);
      if(ts==null) continue;
      if(start && ts < start) continue;
      if(end && ts > end) continue;
      const label = resolveOperatorLabel(ev);
      const cleaned = cleanOperatorLabel(label);
      const key = cleaned ? cleaned.toLowerCase() : "sconosciuto";
      const kgVal = Number(ev?.kg);
      const entry = map.get(key) || { operatorLabel: cleaned || "Sconosciuto", orders:0, kg:0, eventsCount:0 };
      entry.orders += 1;
      entry.eventsCount += 1;
      if(Number.isFinite(kgVal)) entry.kg += kgVal;
      map.set(key, entry);
    }
    return Array.from(map.values()).map(it=>({ ...it, kg: Number(it.kg)||0, orders: Number(it.orders)||0, eventsCount: Number(it.eventsCount)||0 }));
  }
  function clearProdStatsHistoryHard(){
    const ts = Date.now();
    setStatsClearTs(ts);
    const { removedKeys, stores } = purgeLocalStatsStorage();
    state.history = [];
    state.historyReady = true;
    const empty = emptyGlobalStats();
    applyGlobalStats(empty, "cleared");
    renderGlobalStatsSummary();
    renderStats();
    try{ renderHeaderKpis(); }catch(_e){}
    try{ renderCompletedSection(); }catch(_e){}
    const fb = document.getElementById("statsClearFeedback");
    if(fb) fb.textContent = "Dati storici eliminati";
    try{ console.info(`[stats-reset] cleared history caches: ${removedKeys} key(s) across ${stores} storage(s) @${ts}`); }catch(_e){}
    showToast("Dati storici eliminati", "Statistiche azzerate su questo dispositivo.");
  }

  function showLoader(statusText="Aggiornamento…", opts={}){
    loader.inError = opts.kind === "error";
    const el = loader.indicator;
    if(!el) return;
    el.style.display = "flex";
    if(loader.indicatorText){
      loader.indicatorText.textContent = statusText || "Aggiornamento…";
    }
    if(loader.indicatorDot){
      loader.indicatorDot.className = "dot";
      loader.indicatorDot.classList.add(loader.inError ? "bad" : "warn");
    }
  }
  function hideLoader(){
    const el = loader.indicator;
    if(el) el.style.display = "none";
    loader.inError = false;
  }
  function markFirstRenderDone(){
    loader.firstRenderDone = true;
    if(loader.inError) return;
    setTimeout(()=> hideLoader(), 140);
  }
  function showLoaderError(msg){
    loader.inError = true;
    showLoader(msg || "Connessione instabile. Riprovo…", { kind:"error" });
  }
  function resetSyncBackoff(){
    syncBackoffMs = 0;
    if(syncRetryTimer){
      clearTimeout(syncRetryTimer);
      syncRetryTimer = null;
    }
  }
  function scheduleSyncRetry(){
    if(syncRetryTimer) return;
    syncBackoffMs = syncBackoffMs ? Math.min(syncBackoffMs * 2, 20000) : 2000;
    syncRetryTimer = setTimeout(()=>{
      syncRetryTimer = null;
      queuedSyncOrders(false, "retry");
    }, syncBackoffMs);
    showLoaderError("Connessione instabile. Riprovo…");
  }

  function nowIso(){ return new Date().toISOString(); }
  function fmtTime(d){
    const dt = (d instanceof Date) ? d : new Date(d);
    const hh = String(dt.getHours()).padStart(2,"0");
    const mm = String(dt.getMinutes()).padStart(2,"0");
    return `${hh}:${mm}`;
  }
  function fmtDateTime(d){
    const dt = (d instanceof Date) ? d : new Date(d);
    const dd = String(dt.getDate()).padStart(2,"0");
    const mo = String(dt.getMonth()+1).padStart(2,"0");
    const yy = dt.getFullYear();
    return `${dd}/${mo}/${yy} ${fmtTime(dt)}`;
  }
  function ensureSelectionState(){
    if(!(state.selectedLines instanceof Map)) state.selectedLines = new Map();
    return state.selectedLines;
  }
  function makeSelectionKey(order, line){
    const on = order?.orderNo || order?.number || "";
    const cust = order?.customer || "";
    const lk = line?.lineKey || line?.lineID || line?.id || "";
    return `${on}__${cust}__${lk}`;
  }
  function selectionCount(){
    return ensureSelectionState().size;
  }
  function updateSelectionCounter(){
    const counter = $("selectionCounter");
    if(!counter) return;
    const n = selectionCount();
    if(n>0){
      counter.style.display = "inline-flex";
      counter.innerHTML = `<strong>${n}</strong> righe selezionate`;
    } else {
      counter.style.display = "none";
    }
  }
  function clearSelectionForOrder(order){
    const sel = ensureSelectionState();
    const keys = Array.from(sel.keys());
    for(const k of keys){
      const v = sel.get(k);
      if(v && String(v.orderNo||v.number||"") === String(order?.orderNo||order?.number||"") && String(v.customer||"") === String(order?.customer||"")){
        sel.delete(k);
      }
    }
  }
  function pruneSelectionAgainstOrders(baseOrders){
    const sel = ensureSelectionState();
    if(!sel.size) return;
    const allowed = new Set();
    for(const o of (baseOrders||[])){
      for(const l of (o.lines||[])){
        if(!l || l.status==="active") continue;
        allowed.add(makeSelectionKey(o, l));
      }
    }
    for(const k of Array.from(sel.keys())){
      if(!allowed.has(k)) sel.delete(k);
    }
    updateSelectionCounter();
  }
  function selectedEntriesForOrder(order){
    const out = [];
    const on = String(order?.orderNo||order?.number||"");
    const cust = String(order?.customer||"");
    for(const v of ensureSelectionState().values()){
      if(String(v.orderNo||v.number||"")===on && String(v.customer||"")===cust) out.push(v);
    }
    return out;
  }
  function groupSelectionByOrder(){
    const groups = new Map();
    for(const v of ensureSelectionState().values()){
      const on = String(v.orderNo||v.number||"");
      const cust = String(v.customer||"");
      const key = `${on}__${cust}`;
      if(!groups.has(key)) groups.set(key, { orderNo:on, customer:cust, lines:[] });
      groups.get(key).lines.push(v);
    }
    return groups;
  }
  function norm(s){
    return (s||"").toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
  }
  function safeText(node){
    return (node && node.textContent ? node.textContent : "").trim();
  }
  function parseCurrencyValue(raw){
    if(Number.isFinite(raw)) return Number(raw);
    const strRaw = raw==null ? "" : String(raw).trim();
    if(!strRaw) return null;
    const compact = strRaw.replace(/\s+/g,"");
    const itPattern = /^-?\d{1,3}(?:\.\d{3})*(?:,\d+)?$/;
    const commaDecimal = /^-?\d+(?:,\d+)?$/;
    let normalized = compact;
    if(itPattern.test(compact) || commaDecimal.test(compact)){
      normalized = compact.replace(/\./g,"").replace(",", ".");
    } else {
      normalized = compact.replace(/,/g,"");
    }
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }
  function parseItNumber(raw){ // UI-FIX: kg-totali
    const s = (raw==null ? "" : String(raw)).replace(/\./g,"").replace(",",".").replace(/\s+/g,"");
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }
  function formatKg(value){
    return Number.isFinite(value) ? Math.round(value).toLocaleString("it-IT") : null;
  }
  function setHomeKgTotali(valueKg){
    const el = $("kPowderKg");
    if(!el) return;
    const formatted = formatKg(valueKg);
    el.textContent = formatted!=null ? `${formatted} kg` : "—";
  }
  function formatQtyWithKg(qty, um="kg"){
    const qtyTxt = `${qty ?? 0}`;
    const hasKg = /\bkg\b/i.test(um||"");
    const cleanUm = (um||"").trim();
    if(hasKg) return `${qtyTxt} kg`;
    return cleanUm ? `${qtyTxt} ${cleanUm} · kg` : `${qtyTxt} kg`;
  }
  async function copyKeyToClipboard(text){
    if(!text) return;
    try{
      await navigator.clipboard.writeText(text);
      showToast("Key copiata", "StableKey copiata negli appunti.");
    }catch(_e){
      try{
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
        showToast("Key copiata", "StableKey copiata.");
      }catch(_){}
    }
  }
  function isMobile(){
    const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 640px)") : { matches:false };
    const ua = (navigator.userAgent || navigator.vendor || "").toLowerCase();
    const uaMobile = /\b(android|iphone|ipad|ipod|mobile|iemobile|opera mini)\b/.test(ua);
    const legacyWidth = typeof window !== "undefined" ? (window.innerWidth <= 900) : false;
    return Boolean((mq && mq.matches) || uaMobile || legacyWidth);
  }
  function applyRoleClasses(){
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    document.body.classList.toggle("role-admin", isAdmin);
    document.body.classList.toggle("role-operator", !isAdmin);
    renderAlertAdminUI();
  }
  const ADMIN_ANCHOR_TOKENS = ["admin", "mobilesendcard", "desktopsummarycard", "notifadminbox"];
  function guardAdminAccessOnMobile(){
    if(!isMobile()) return;
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    if(isAdmin) return;
    const hash = (typeof location !== "undefined" ? (location.hash||"") : "").toLowerCase();
    if(!hash) return;
    const shouldGuard = ADMIN_ANCHOR_TOKENS.some(tok=> hash.includes(tok));
    if(!shouldGuard) return;
    showToast("Sezione disponibile solo per admin", "Sezione disponibile solo per admin");
    try{ history.replaceState(null, document.title, location.pathname + location.search); }catch(_e){}
    try{
      const home = document.querySelector(".wrap") || document.body;
      if(home && typeof home.scrollIntoView==="function"){
        home.scrollIntoView({ behavior:"smooth", block:"start" });
      } else {
        window.scrollTo({ top:0, behavior:"smooth" });
      }
    }catch(_e){
      try{ window.scrollTo({ top:0, behavior:"smooth" }); }catch(_e2){}
    }
  }
  let adminHashGuardBound = false;
  function bindAdminHashGuard(){
    if(adminHashGuardBound) return;
    window.addEventListener("hashchange", guardAdminAccessOnMobile);
    adminHashGuardBound = true;
  }
  function debounce(fn, wait=150){
    let t = null;
    return (...args)=>{
      clearTimeout(t);
      t = setTimeout(()=> fn(...args), wait);
    };
  }
  function setHdrH(){
    const h = document.querySelector("header") || document.querySelector(".header") || null;
    const px = h ? h.getBoundingClientRect().height : 64;
    document.documentElement.style.setProperty("--hdrH", `${px}px`);
  }
  globalThis.__MOBILE_AUDIO__ = globalThis.__MOBILE_AUDIO__ || { unlocked:false, ctx:null, lastBeepAt:0, toastShown:false };
  globalThis.__MOBILE_EVENTS__ = globalThis.__MOBILE_EVENTS__ || { prevPartialCount:null, prevProdKey:null, prevAlertKey:null };
  function unlockMobileAudio(){
    if(!isMobile()) return;
    const s = globalThis.__MOBILE_AUDIO__;
    if(s.unlocked) return;
    try{
      const AC = window.AudioContext || window.webkitAudioContext;
      if(!AC) return;
      s.ctx = s.ctx || new AC();
      if(s.ctx.state === "suspended") s.ctx.resume();
      s.unlocked = true;
    }catch(e){}
  }
  window.addEventListener("pointerdown", unlockMobileAudio, { once:true, passive:true });
  window.addEventListener("touchstart", unlockMobileAudio, { once:true, passive:true });
  function mobileChime(kind){
    if(!isMobile()) return;
    const s = globalThis.__MOBILE_AUDIO__;
    const now = Date.now();
    if(now - s.lastBeepAt < 6500) return;
    s.lastBeepAt = now;

    if(navigator.vibrate) navigator.vibrate(kind==="partial" ? [40,40,60] : [30,30,30]);

    if(!s.unlocked || !s.ctx){
      if(!s.toastShown){
        s.toastShown = true;
        showToast("Audio attivo dopo il primo tap", "Tocca una volta per abilitare il trillo.", 2000);
        setTimeout(()=>{ s.toastShown = false; }, 4000);
      }
      return;
    }
    try{
      const ctx = s.ctx;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      const t0 = ctx.currentTime;
      const A = 0.0001;

      g.gain.setValueAtTime(A, t0);
      g.gain.exponentialRampToValueAtTime(0.18, t0+0.02);
      g.gain.exponentialRampToValueAtTime(A, t0+0.18);

      o.frequency.setValueAtTime(kind==="partial" ? 880 : 740, t0);
      if(kind==="partial"){
        g.gain.setValueAtTime(A, t0+0.20);
        g.gain.exponentialRampToValueAtTime(0.16, t0+0.22);
        g.gain.exponentialRampToValueAtTime(A, t0+0.36);
      }

      o.connect(g); g.connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + (kind==="partial" ? 0.40 : 0.20));
    }catch(e){}
  }
  function checkMobileEvents({ partialCount=0, prodKey=null, alertKey=null }={}){
    if(!isMobile()) return;
    const snap = globalThis.__MOBILE_EVENTS__;
    if(snap.prevPartialCount !== null && partialCount > snap.prevPartialCount){
      mobileChime("partial");
    }
    snap.prevPartialCount = partialCount;

    if(prodKey){
      if(snap.prevProdKey !== null && prodKey !== snap.prevProdKey){
        mobileChime("event");
      }
      snap.prevProdKey = prodKey;
    } else {
      snap.prevProdKey = prodKey;
    }

    if(alertKey){
      if(snap.prevAlertKey !== null && alertKey !== snap.prevAlertKey){
        mobileChime("event");
      }
      snap.prevAlertKey = alertKey;
    } else {
      snap.prevAlertKey = alertKey;
    }
  }
  function isKioskViewport(){
    const wide = typeof window !== "undefined" ? (window.innerWidth >= 1200) : false;
    const aspectOk = kioskAspectMq ? kioskAspectMq.matches : false;
    return Boolean(wide || aspectOk);
  }
  function prioritizeMobileSendCard(){
    const card = $("mobileSendCard");
    const anchor = $("mobileSendAnchor");
    const stack = card?.parentElement;
    if(!card || !anchor || !stack) return;
    const shouldPrioritize = Boolean(state.user && state.user.isAdmin && !isMobile() && typeof window !== "undefined" && window.innerWidth >= 1025);
    if(shouldPrioritize){
      const firstEl = stack.firstElementChild;
      if(firstEl !== card){
        stack.insertBefore(card, firstEl || null);
      }
    } else {
      const anchorParent = anchor.parentElement;
      if(anchorParent && card.previousElementSibling !== anchor){
        anchorParent.insertBefore(card, anchor.nextElementSibling);
      }
    }
  }
  function relocateWarehouseCard(){
    const card = $("warehouseCard");
    const anchor = $("warehouseAnchor");
    const opsCard = $("opsCard");
    const grid = opsCard?.parentElement;
    if(!card || !anchor || !opsCard || !grid) return;
    const isMob = (typeof isMobile === "function") ? isMobile() : (typeof window !== "undefined" ? window.innerWidth <= 900 : false);
    const wantsDesktopPlacement = document.body.classList.contains("adminDeskLayout") && !isMobile() && (typeof window !== "undefined" ? window.innerWidth >= 1025 : false);
    if(wantsDesktopPlacement || isMob){
      const ref = opsCard.nextSibling;
      if(card.parentElement !== grid || card.previousElementSibling !== opsCard){
        grid.insertBefore(card, ref);
      }

  function relocateCompletedCard(){
    const card = $("completedCard");
    const mainCol = document.querySelector(".desktopCol.mainCol");
    const sideCol = document.querySelector(".desktopCol.sideCol");
    if(!card || !mainCol || !sideCol) return;
    const isDesktop = (typeof window !== "undefined") ? window.innerWidth >= 900 : false;
    if(isDesktop){
      // Top-right: first element in side column
      if(card.parentElement !== sideCol || card !== sideCol.firstElementChild){
        sideCol.insertBefore(card, sideCol.firstElementChild);
      }
    } else {
      // Back to main column, after opsCard
      const ops = $("opsCard");
      if(ops && card.parentElement !== mainCol){
        mainCol.insertBefore(card, ops.nextElementSibling);
      }
    }
  }
    } else {
      const anchorParent = anchor.parentElement;
      if(anchorParent && card.parentElement !== anchorParent){
        anchorParent.insertBefore(card, anchor.nextElementSibling);
      }
    }
  }
    
  // ===== UI: "Chiama Matteo" in fondo (solo mobile operator) =====
  function relocateCallMatteoCard(){
    const card = $("callMatteoCard");
    const mainCol = document.querySelector(".desktopCol.mainCol");
    if(!card || !mainCol) return;
    const isOp = document.body.classList.contains("role-operator");
    if(isOp && isMobile()){
      if(card.parentElement !== mainCol || card !== mainCol.lastElementChild){
        mainCol.appendChild(card);
      }
    }
  }

// ===== UI: sposta "Ordini conclusi" (desktop -> alto a destra) =====
  function relocateCompletedCard(){
    const card = $("completedCard");
    const mainCol = document.querySelector(".desktopCol.mainCol");
    const sideCol = document.querySelector(".desktopCol.sideCol");
    if(!card || !mainCol || !sideCol) return;

    // salva posizione originale una volta sola (per ripristino fuori dal layout admin desktop)
    if(!state._completedHome){
      state._completedHome = { parent: card.parentElement, next: card.nextElementSibling };
    }

    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const isDesktop = (typeof window !== "undefined") ? window.innerWidth >= 1025 : false;

    if(isAdmin && !isMobile() && isDesktop){
      // Top-right: primo elemento della colonna destra
      if(card.parentElement !== sideCol || card !== sideCol.firstElementChild){
        sideCol.insertBefore(card, sideCol.firstElementChild);
      }
    }else{
      const home = state._completedHome;
      const parent = home?.parent || mainCol;
      const next = home?.next || null;

      if(next && next.parentElement === parent){
        if(card.parentElement !== parent || card.nextElementSibling !== next){
          parent.insertBefore(card, next);
        }
      }else{
        if(card.parentElement !== parent){
          parent.appendChild(card);
        }
      }
    }
  }

function updateAdminDesktopLayout(){
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const isDesktopWidth = typeof window !== "undefined" ? window.innerWidth >= 1025 : false;
    if(!isAdmin || isMobile() || !isDesktopWidth){
      document.body.classList.remove("adminDeskLayout");
      prioritizeMobileSendCard();
      relocateWarehouseCard();
    relocateCompletedCard();
      return;
    }
    document.body.classList.add("adminDeskLayout");
    prioritizeMobileSendCard();
    relocateWarehouseCard();
    relocateCompletedCard();
  }
  function updateDesktopStackClass(){
    // Desktop usa il layout a due colonne (stile iPad). Evita lo stacking "desktopAsMobile".
    document.body.classList.remove("desktopAsMobile");
  }
  const scheduleDesktopStackUpdate = (()=>{
    let t = null;
    return ()=>{
      clearTimeout(t);
      t = setTimeout(()=> updateDesktopStackClass(), 150);
    };
  })();
  function updateKioskAdminMode(){
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const enable = Boolean(isAdmin && !isMobile() && isKioskViewport());
    document.body.classList.toggle("kioskAdmin", enable);
    updateAdminDesktopLayout();
  }
  function updateDesktopV2Class(){
    const isDesktop = !isMobile() && window.innerWidth >= 1025;
    document.body.classList.toggle("desktopV2", isDesktop);
  }
  const handleDesktopResize = debounce(()=>{
    setHdrH();
    updateDesktopV2Class();
  }, 150);
  function djb2HashBase36(str){
    let h = 5381;
    for(let i=0;i<str.length;i++){
      h = ((h << 5) + h) + str.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h >>> 0).toString(36);
  }
  function stableNorm(val){
    const s = (val==null ? "" : String(val))
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g,"")
      .toLowerCase()
      .replace(/[^a-z0-9_.\-\s]/g,"")
      .replace(/\s+/g,"")
      .trim();
    return s;
  }
  function stableKey(order){
    if(!order) return "o_unknown";
    const explicit = order.orderNo || order.number || order.docNumber || order.id || order.orderId || order.numero;
    if(explicit){
      const cleaned = stableNorm(explicit);
      return `o_${djb2HashBase36(cleaned || String(explicit))}`;
    }
    const firstLine = Array.isArray(order.lines) && order.lines.length ? order.lines[0] : {};
    const customer = stableNorm(order.customer || order.cliente || "");
    const product = stableNorm(firstLine.desc || firstLine.code || "");
    const qtyLabel = stableNorm(`${firstLine.qty ?? ""} ${firstLine.um || firstLine.uom || ""}`);
    const dateLabel = stableNorm(order.conclusion || order.date || order.deliveryDate || "");
    const payload = [customer, product, qtyLabel, dateLabel].filter(Boolean).join("|") || "ordine";
    return `o_${djb2HashBase36(payload)}`;
  }
  function getOrderKey(order){
    if(!order) return "o_unknown";
    if(order.__k) return order.__k;
    const k = stableKey(order);
    try{
      Object.defineProperty(order, "__k", { value:k, writable:false, enumerable:false });
    }catch(_e){
      order.__k = k;
    }
    return k;
  }
  async function fetchWithTimeout(url, ms=15000, opts={}){
    const ctrl = new AbortController();
    const t = setTimeout(()=>ctrl.abort(), ms);
    try{
      return await fetch(url, { ...opts, signal: ctrl.signal });
    }finally{
      clearTimeout(t);
    }
  }
  function showToast(title, body, ms=3800){
    $("toastTitle").textContent = title;
    $("toastBody").textContent = body;
    $("toast").classList.add("show");
    setTimeout(()=>$("toast").classList.remove("show"), ms);
  }
  function setBannerOffset(px){
    document.documentElement.style.setProperty("--banner-offset", `${px || 0}px`);
  }
  // Banner annullamento: aggiorna offset per safe-area + padding contenuti
  function showCancelBanner(sub="L’ordine è stato annullato."){
    const b = $("cancelBanner");
    const txt = $("cancelBannerSub");
    if(!b || !txt) return;
    txt.textContent = sub;
    b.classList.add("show");
    requestAnimationFrame(()=>{
      const h = b.getBoundingClientRect().height || 0;
      setBannerOffset(h);
    });
  }
  function hideCancelBanner(){
    const b = $("cancelBanner");
    if(!b) return;
    b.classList.remove("show");
    setBannerOffset(0);
  }

  // ===============================
  // ALERT BANNER (operatori)
  // ===============================
  function alertDoc(fs, db){
    return fs.doc(db, ALERT_DOC_PATH.col, ALERT_DOC_PATH.doc);
  }
  function parseAlertExpiry(raw){
    if(!raw) return 0;
    if(typeof raw.toDate === "function"){
      try{
        const dt = raw.toDate();
        const ms = dt?.getTime?.();
        return Number.isFinite(ms) ? ms : 0;
      }catch(_e){}
    }
    if(raw instanceof Date){
      const ms = raw.getTime();
      return Number.isFinite(ms) ? ms : 0;
    }
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  function normalizeAlertSnap(snap){
    const data = snap?.exists?.() ? (snap.data() || {}) : {};
    const message = (data?.message || "").trim();
    const expiresAt = parseAlertExpiry(data?.expiresAt);
    const ok = Boolean(message && (!expiresAt || Date.now() < expiresAt));
    return {
      ok,
      message,
      id: data?.id ?? "",
      expiresAt,
      raw: data
    };
  }
  function shouldDismissAlert(id){
    const key = String(id ?? "");
    if(!key) return false;
    try{
      return localStorage.getItem(ALERT_DISMISS_LS_KEY) === key;
    }catch(_e){
      return false;
    }
  }
  function recordDismissedAlert(id){
    const key = String(id ?? "");
    if(!key) return;
    try{
      localStorage.setItem(ALERT_DISMISS_LS_KEY, key);
    }catch(_e){}
  }
  function ensureTopAlertElements(){
    let banner = $("topAlertBanner");
    let text = $("topAlertText");
    let closeBtn = $("topAlertClose");
    if(!banner){
      banner = document.createElement("div");
      banner.id = "topAlertBanner";
      text = document.createElement("div");
      text.className = "topAlertText";
      text.id = "topAlertText";
      // Marquee structure (2x testo per scorrimento continuo)
      const track = document.createElement("div");
      track.className = "topAlertTrack";
      track.id = "topAlertTrack";
      const msgA = document.createElement("span");
      msgA.className = "topAlertMsg";
      msgA.id = "topAlertMsgA";
      const msgB = document.createElement("span");
      msgB.className = "topAlertMsg";
      msgB.id = "topAlertMsgB";
      msgB.setAttribute("aria-hidden","true");
      track.appendChild(msgA);
      track.appendChild(msgB);
      text.appendChild(track);
      closeBtn = document.createElement("button");
      closeBtn.id = "topAlertClose";
      closeBtn.type = "button";
      closeBtn.className = "topAlertClose";
      closeBtn.textContent = "Chiudi";
      const openChip = document.createElement("div");
      openChip.className = "topAlertOpen";
      openChip.id = "topAlertOpen";
      openChip.textContent = "Apri";
      openChip.addEventListener("click", (e)=>{ e.stopPropagation(); openAlertModal(); });
      banner.addEventListener("click", (e)=>{ if(e && e.target && e.target.id === "topAlertClose") return; openAlertModal(); });
      banner.appendChild(text);
      banner.appendChild(openChip);
      banner.appendChild(closeBtn);
document.body.appendChild(banner);
    }
    let spacer = $("topAlertSpacer");
    if(!spacer){
      spacer = document.createElement("div");
      spacer.id = "topAlertSpacer";
    }
    const wrap = document.querySelector(".wrap");
    const header = wrap?.querySelector("header.headerRow");
    if(wrap && header){
      if(spacer.parentElement !== wrap || spacer.nextElementSibling !== header){
        wrap.insertBefore(spacer, header);
      }
    } else if(!spacer.parentElement){
      document.body.insertBefore(spacer, document.body.firstChild);
    }
    return { banner, text, closeBtn, spacer };
  }
  function syncAlertSpacerHeight(){
    const banner = $("topAlertBanner");
    const spacer = $("topAlertSpacer");
    if(spacer && spacer.isConnected && banner){
      const h = banner.getBoundingClientRect().height || 0;
      spacer.style.height = `${h}px`;
      setBannerOffset(h);
      return;
    }
    const cancel = $("cancelBanner");
    if(cancel && cancel.classList.contains("show")){
      const h = cancel.getBoundingClientRect().height || 0;
      setBannerOffset(h);
      return;
    }
    setBannerOffset(0);
  }
  function removeOperatorAlertDom(){
    const banner = $("topAlertBanner");
    if(banner) banner.remove();
    const spacer = $("topAlertSpacer");
    if(spacer) spacer.remove();
    syncAlertSpacerHeight();
  }
  function renderAdminLastAlert(message){
    const box = $("adminLastAlert");
    const text = $("adminLastAlertText");
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    if(!box || !text){
      return;
    }
    if(isAdmin && message){
      box.style.display = "block";
      text.textContent = message;
    } else {
      box.style.display = "none";
      text.textContent = "";
    }
  }
  function renderAlertAdminUI(){
    const card = $("alertAdminCard");
    const badge = $("alertAdminStatus");
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    const data = state.alerts?.data || null;
    const ok = Boolean(isAdmin && data && data.ok);
    if(card){
      card.style.display = isAdmin ? "block" : "none";
    }
    if(badge){
      badge.textContent = ok ? "Avviso attivo" : "Nessun avviso";
    }
    renderAdminLastAlert(ok ? data?.message || "" : "");
  }
  function showOperatorAlertBanner(message, id){
    const { banner, text, closeBtn } = ensureTopAlertElements();
    banner.dataset.alertId = String(id ?? "");

    // Set testo marquee (duplicato per loop continuo)
    const a = text?.querySelector?.("#topAlertMsgA");
    const b = text?.querySelector?.("#topAlertMsgB");
    if(a) a.textContent = message || "";
    if(b) b.textContent = message || "";

    // Non-admin: NON possono chiudere
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    if(closeBtn){
      closeBtn.style.display = isAdmin ? "" : "none";
      closeBtn.disabled = !isAdmin;
      closeBtn.onclick = isAdmin ? ()=> dismissOperatorAlert(id) : null;
    }

    banner.classList.add("show");
    syncAlertSpacerHeight();
    requestAnimationFrame(()=> syncAlertSpacerHeight());
  }

  function dismissOperatorAlert(id){
    recordDismissedAlert(id);
    removeOperatorAlertDom();
  }
  function handleAlertSnapshot(snap){
    const info = normalizeAlertSnap(snap);
    state.alerts.data = info;
    renderAlertAdminUI();
    const isAdmin = Boolean(state.user && state.user.isAdmin);
    if(isAdmin){
      removeOperatorAlertDom();
      return;
    }
    const dismissed = shouldDismissAlert(info.id);
    if(!info.ok || dismissed){
      removeOperatorAlertDom();
      return;
    }
    showOperatorAlertBanner(info.message, info.id);
  }

  // ===============================
  // BODY LOCK (no background scroll)
  // ===============================
  let _scrollY = 0;
  function lockBody(){
    _scrollY = window.scrollY || 0;
    document.body.classList.add("noscroll");
    document.body.style.top = `-${_scrollY}px`;
    document.body.style.position = "fixed";
    document.body.style.width = "100%";
  }
  function unlockBody(){
    document.body.classList.remove("noscroll");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.width = "";
    window.scrollTo(0, _scrollY);
  }

  // ===============================
  // BOOT (smooth + fast)
  // ===============================
  const bootFill = $("bootFill");
  const bootMsg = $("bootMsg");
  let bootP = 0;
  function bootSet(p, msg){
    bootP = Math.max(bootP, Math.min(100, p));
    bootFill.style.width = bootP.toFixed(0)+"%";
    if(msg) bootMsg.textContent = msg;
  }
  async function boot(){
    if(globalThis.__BOOT_DONE__){
      const startup = $("startup");
      if(startup) startup.style.display = "none";
      return;
    }
    globalThis.__BOOT_DONE__ = true;
    // Boot super smooth: UI sempre pronta, sync in parallelo (mai blocco al 90%)
    bootSet(10, "AVVIO: inizializzazione interfaccia…");
    await new Promise(r=>setTimeout(r, 220));

    bootSet(25, "DOWNLOAD: ordini in corso…");
    const ordersPromise = queuedSyncOrders(true, "boot");

    bootSet(45, "SYNC: produzione in corso…");
    const livePromise = initLiveSync();

    // Non restare appeso: dopo 3.2s entri comunque nell’hub (sync continua)
    await Promise.race([ordersPromise, new Promise(r=>setTimeout(r, 3200))]);

    bootSet(80, "OTTIMIZZAZIONE: finalizzazione…");
    await Promise.race([livePromise, new Promise(r=>setTimeout(r, 1200))]);

    bootSet(100, "OK: pronto");
    await new Promise(r=>setTimeout(r, 140));
    $("startup").style.display = "none";

    showToast(
      "Operatività",
      "Per avviare un ordine: VAI IN PRODUZIONE → scegli operatore → seleziona righe → INIZIA PRODUZIONE."
    );
  }
