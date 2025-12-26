  // ===============================
  // LIVE SYNC (Firestore) - lazy import
  // ===============================
  async function initLiveSync(){
    try {
      const timeoutMs = 5500;
      const t = new Promise((_,rej)=>setTimeout(()=>rej(new Error("firebase timeout")), timeoutMs));

      const apiPromise = (async()=>{
        const { initializeApp } = await import(FIREBASE_IMPORT_APP);
        const fs = await import(FIREBASE_IMPORT_FS);
        const fa = await import(FIREBASE_IMPORT_AUTH);
        const fm = await import(FIREBASE_IMPORT_MSG);

        try{ fs.setLogLevel && fs.setLogLevel("error"); }catch(_e){}

        const app = initializeApp(firebaseConfig);
        const db = fs.initializeFirestore(app, { experimentalAutoDetectLongPolling: true, useFetchStreams: false });
        const auth = fa.getAuth(app);
        let messaging = null;

        try { await fa.setPersistence(auth, fa.browserLocalPersistence); } catch(_e){}

        state.firebase.ok = true;
        state.firebase.db = db;
        state.firebase.api = fs;
        state.firebase.authApi = fa;
        state.firebase.auth = auth;
        state.firebase.msgApi = fm;
        try{ state.push.supported = await fm.isSupported(); }catch(_e){ state.push.supported = false; }
        if(state.push.supported){
          try{ messaging = fm.getMessaging(app); }catch(_e){ messaging = null; }
        }
        state.firebase.messaging = messaging;
      })();

      await Promise.race([apiPromise, t]);

      // Auth flow gate
      await ensureAuthFlow();
      __fsBindLifecycle();
      __fsStartListen();

    } catch(err) {
      console.warn("Firebase init failed:", err);
      state.firebase.ok = false;
      state.notifications.unavailable = true;
      renderNotifCenter();
      updateNotificationBadge();
      renderHome();
      renderAuthLogin("Connessione Firebase non disponibile. Verifica rete o contatta il responsabile.");
    }
  }

  async function upsertActiveProduction(prod){
    if(!state.firebase.ok) return null;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const id = prod.id || `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    await fs.setDoc(fs.doc(db, "powderProductions", id), { ...prod, id, active:true }, { merge:true });
    return id;
  }

  async function closeActiveProduction(id, payload={}){
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    await fs.setDoc(fs.doc(db, "powderProductions", id), { active:false, closedAt: nowIso(), ...payload }, { merge:true });
  }

  async function addHistory(entry){
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const id = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    await fs.setDoc(fs.doc(db, "powderProdHistory", id), { ...entry, id, at: nowIso(), concludedAt: entry.endedAt || nowIso() });
    return id;
  }
  async function saveOperatorAlert(message, expiresAt=0){
    if(!state.firebase.ok) throw new Error("Firebase non disponibile");
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const id = `${Date.now()}`;
    const payload = { id, message, createdAt: Date.now(), expiresAt: Number(expiresAt||0) };
    await fs.setDoc(alertDoc(fs, db), payload, { merge:true });
    return payload;
  }
  async function clearOperatorAlert(){
    if(!state.firebase.ok) throw new Error("Firebase non disponibile");
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const id = `${Date.now()}`;
    const payload = { id, message:"", clearedAt: Date.now(), expiresAt: 0 };
    await fs.setDoc(alertDoc(fs, db), payload, { merge:true });
    return payload;
  }

  function mobileAllowlistDoc(fs, db){
    return fs.doc(db, ALLOW_PATH.col, ALLOW_PATH.doc);
  }
  function fmtAllowlistTs(raw){
    try{
      const dt = raw && typeof raw.toDate==="function" ? raw.toDate() : raw ? new Date(raw) : null;
      if(dt && Number.isFinite(dt.getTime())) return fmtDateTime(dt);
    }catch(_e){}
    return "—";
  }
  function ensureAllowCommittedSet(){
    if(!(globalThis.__allowCommitted instanceof Set)){
      const base = (globalThis.__ALLOW_KEYS__ instanceof Set) ? globalThis.__ALLOW_KEYS__ : new Set();
      globalThis.__allowCommitted = new Set(Array.from(base));
    }
    return globalThis.__allowCommitted;
  }
  function ensureAllowDraftSet(){
    if(!(globalThis.__allowDraft instanceof Set)){
      const committed = ensureAllowCommittedSet();
      globalThis.__allowDraft = new Set(Array.from(committed));
    }
    return globalThis.__allowDraft;
  }
  function refreshAllowDirtyFlag(){
    const draft = ensureAllowDraftSet();
    const committed = ensureAllowCommittedSet();
    let dirty = draft.size !== committed.size;
    if(!dirty){
      for(const k of draft){
        if(!committed.has(k)){
          dirty = true;
          break;
        }
      }
      if(!dirty){
        for(const k of committed){
          if(!draft.has(k)){
            dirty = true;
            break;
          }
        }
      }
    }
    state.mobileAllowDirty = dirty;
    globalThis.__allowDraftDirty = dirty;
  }
  let __allowRenderTimer = null;
  let __allowResetTimer = null;
  function scheduleAllowlistRender(){
    if(!state.powderOrders || !state.powderOrders.length){
      state.mobileAllowlist.pendingRender = true;
      return;
    }
    state.mobileAllowlist.pendingRender = false;
    clearTimeout(__allowRenderTimer);
    __allowRenderTimer = setTimeout(()=>{
      renderHome();
    }, 100);
  }
  function flushAllowlistPendingRender(){
    if(state.mobileAllowlist?.pendingRender && state.powderOrders && state.powderOrders.length){
      scheduleAllowlistRender();
    }
  }
  let __allowUnsub = null;
  async function ensureAllowlistListener(){
    if(globalThis.__ALLOWLIST_LISTEN_STARTED__) return;
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    if(!fs || !db) return;
    globalThis.__ALLOWLIST_LISTEN_STARTED__ = true;
    try{
      const ref = mobileAllowlistDoc(fs, db);
      __allowUnsub = fs.onSnapshot(ref, (snap)=>{
        const data = snap.exists() ? (snap.data()||{}) : {};
        const keysArr = Array.isArray(data.keys) ? data.keys.filter(Boolean).map(String) : [];
        const allowSet = new Set(keysArr);
        globalThis.__ALLOW_LOADED__ = true;
        globalThis.__ALLOW_KEYS__ = new Set(keysArr);
        globalThis.__allowCommitted = new Set(keysArr);
        if(!globalThis.__allowDraftDirty){
          globalThis.__allowDraft = new Set(allowSet);
        }
        globalThis.__ALLOW_META__ = {
          updatedAt: data.updatedAt || null,
          updatedBy: data.updatedBy || "",
          lastError: "",
          lastSyncTs: Date.now()
        };
        state.mobileAllowlist = {
          ready: true,
          keys: allowSet,
          updatedAt: data.updatedAt || null,
          updatedBy: data.updatedBy || "",
          allowAll: Boolean(data.allowAll) && snap.exists(),
          docExists: snap.exists(),
          error: "",
          lastError: "",
          lastSyncTs: Date.now(),
          pendingRender: false
        };
        state.mobileAllowSelection = new Set(globalThis.__allowDraft);
        refreshAllowDirtyFlag();
        state.mobileAllowSaveState = "idle";
        scheduleAllowlistRender();
      }, (err)=>{
        console.warn("allowlist snapshot error", err);
        const code = err?.code || "";
        const message = err?.message || String(err);
        globalThis.__ALLOW_LOADED__ = true;
        globalThis.__ALLOW_KEYS__ = new Set();
        globalThis.__allowCommitted = new Set();
        if(!globalThis.__allowDraftDirty){
          globalThis.__allowDraft = new Set();
        }
        globalThis.__ALLOW_META__ = {
          ...(globalThis.__ALLOW_META__||{}),
          lastError: code ? `${code}: ${message}` : message,
          lastSyncTs: Date.now()
        };
        state.mobileAllowlist.error = code || message;
        state.mobileAllowlist.lastError = code || message;
        state.mobileAllowlist.lastSyncTs = Date.now();
        state.mobileAllowlist.ready = true;
        state.mobileAllowlist.keys = new Set();
        state.mobileAllowlist.docExists = false;
        state.mobileAllowlist.allowAll = false;
        state.mobileAllowSelection = new Set();
        state.mobileAllowDirty = false;
        state.mobileAllowSaveState = "error";
        renderHome();
      });
    }catch(err){
      console.warn("allowlist listen failed", err);
      const code = err?.code || "";
      const message = err?.message || String(err);
      globalThis.__ALLOW_LOADED__ = true;
      globalThis.__ALLOW_KEYS__ = new Set();
      globalThis.__allowCommitted = new Set();
      if(!globalThis.__allowDraftDirty){
        globalThis.__allowDraft = new Set();
      }
      globalThis.__ALLOW_META__ = {
        ...(globalThis.__ALLOW_META__||{}),
        lastError: code ? `${code}: ${message}` : message,
        lastSyncTs: Date.now()
      };
      state.mobileAllowlist.error = code || message;
      state.mobileAllowlist.lastError = code || message;
      state.mobileAllowlist.lastSyncTs = Date.now();
      state.mobileAllowlist.ready = true;
      state.mobileAllowlist.keys = new Set();
      state.mobileAllowlist.docExists = false;
      state.mobileAllowlist.allowAll = false;
      state.mobileAllowSelection = new Set();
      state.mobileAllowDirty = false;
      state.mobileAllowSaveState = "error";
    }
  }
  function resetAllowlistInMemory(meta={}){
    globalThis.__ALLOW_LOADED__ = true;
    globalThis.__ALLOW_KEYS__ = new Set();
    globalThis.__allowCommitted = new Set();
    globalThis.__allowDraft = new Set();
    globalThis.__allowDraftDirty = false;
    state.mobileAllowlist = {
      ...(state.mobileAllowlist||{}),
      ready: true,
      keys: new Set(),
      updatedAt: meta.updatedAt || null,
      updatedBy: meta.updatedBy || "",
      allowAll: false,
      docExists: meta.docExists !== false,
      error: "",
      lastError: "",
      lastSyncTs: Date.now(),
      pendingRender: false
    };
    state.mobileAllowSelection = new Set();
    state.mobileAllowDirty = false;
    state.mobileAllowSaveState = "idle";
    globalThis.__ALLOW_META__ = { ...(globalThis.__ALLOW_META__||{}), updatedBy: meta.updatedBy || "", lastError: "", lastSyncTs: Date.now() };
  }
  function handleMobileAllowResetClick(){
    if(state.mobileAllowReset?.status === "saving") return;
    if(state.mobileAllowReset?.confirm){
      performMobileAllowReset();
      return;
    }
    state.mobileAllowReset = { ...(state.mobileAllowReset||{}), confirm:true };
    if(__allowResetTimer) clearTimeout(__allowResetTimer);
    renderMobileAllowPanel(__allOrdersCache, __allOrdersKeySet);
    __allowResetTimer = setTimeout(()=>{
      state.mobileAllowReset = { ...(state.mobileAllowReset||{}), confirm:false };
      renderMobileAllowPanel(__allOrdersCache, __allOrdersKeySet);
    }, 3000);
  }
  async function performMobileAllowReset(){
    if(!(state.user && state.user.isAdmin)){
      state.mobileAllowReset = { confirm:false, status:"error", lastError:"permission-denied" };
      renderMobileAllowPanel(__allOrdersCache, __allOrdersKeySet);
      return;
    }
    if(!state.firebase.ok){
      state.mobileAllowReset = { confirm:false, status:"error", lastError:"firebase-offline" };
      renderMobileAllowPanel(__allOrdersCache, __allOrdersKeySet);
      return;
    }
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const ref = mobileAllowlistDoc(fs, db);
    cleanupLegacyAllowlistCaches();
    state.mobileAllowReset = { confirm:false, status:"saving", lastError:"" };
    renderMobileAllowPanel(__allOrdersCache, __allOrdersKeySet);
    try{
      await fs.setDoc(ref, {
        keys: [],
        updatedAt: fs.serverTimestamp(),
        updatedBy: state.user.email || state.user.fullName || ""
      }, { merge:true });
      resetAllowlistInMemory({ updatedBy: state.user.email || state.user.fullName || "", docExists:true });
      state.mobileAllowReset = { confirm:false, status:"success", lastError:"" };
      refreshAllowDirtyFlag();
      setTimeout(()=> renderHome(), 100);
    }catch(err){
      console.warn("reset allowlist error", err);
      const code = err?.code || "";
      const msg = err?.message || String(err);
      const friendly = code ? code : msg;
      state.mobileAllowReset = { confirm:false, status:"error", lastError:friendly || "errore" };
    }
    if(__allowResetTimer){
      clearTimeout(__allowResetTimer);
      __allowResetTimer = null;
    }
    renderMobileAllowPanel(__allOrdersCache, __allOrdersKeySet);
  }
  async function saveMobileAllowlist(){
    if(!(state.user && state.user.isAdmin)){
      showToast("Solo admin", "Non hai i permessi per inviare ordini al mobile.");
      return;
    }
    if(!state.firebase.ok){
      showToast("Connessione mancante", "Firebase non disponibile.");
      return;
    }
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const ref = mobileAllowlistDoc(fs, db);
    const keys = Array.from(ensureAllowDraftSet());
    state.mobileAllowSaveState = "saving";
    renderHome();
    try{
      await fs.setDoc(ref, {
        keys,
        updatedAt: fs.serverTimestamp(),
        updatedBy: state.user.email || state.user.fullName || ""
      }, { merge:true });
      state.mobileAllowSaveState = "idle";
      state.mobileAllowDirty = false;
      state.mobileAllowlist.error = "";
      state.mobileAllowlist.lastError = "";
      state.mobileAllowlist.keys = new Set(keys);
      state.mobileAllowSelection = new Set(keys);
      globalThis.__allowCommitted = new Set(keys);
      globalThis.__ALLOW_KEYS__ = new Set(keys);
      globalThis.__allowDraft = new Set(keys);
      globalThis.__allowDraftDirty = false;
      globalThis.__ALLOW_META__ = { ...(globalThis.__ALLOW_META__||{}), lastError:"" };
      showToast("Salvato ✅", "Ordini inviati a mobile aggiornati.");
    }catch(err){
      console.warn("save allowlist error", err);
      state.mobileAllowSaveState = "error";
      const code = err?.code || "";
      const msg = err?.message || String(err);
      const friendly = code ? `${code}` : msg;
      state.mobileAllowlist.error = friendly;
      state.mobileAllowlist.lastError = friendly;
      globalThis.__ALLOW_META__ = { ...(globalThis.__ALLOW_META__||{}), lastError: friendly };
      showToast("Salvataggio bloccato", `${friendly || "Errore sconosciuto"}. Controlla le regole Firestore.`);
    }
    renderHome();
  }

  async function clearCompletedHistory(){
    if(!state.firebase.ok || !(state.user && state.user.isAdmin)) return;
    if(!confirm("Eliminare tutti gli ordini conclusi?")) return;
    if(!confirm("Conferma finale: l’operazione è irreversibile.")) return;
    try{
      const fs = state.firebase.api;
      const db = state.firebase.db;
      const snap = await fs.getDocs(fs.collection(db, "powderProdHistory"));
      for(const d of snap.docs){
        await fs.deleteDoc(d.ref);
      }
      state.history = [];
      state.historyReady = true;
      renderCompletedSection();
      renderStats();
      renderHeaderKpis();
      showToast("Cancellati", "Ordini conclusi rimossi.");
    }catch(err){
      console.warn(err);
      showToast("Errore", "Impossibile cancellare i conclusi.");
    }
  }

  async function addAbort(entry){
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const id = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    await fs.setDoc(fs.doc(db, "powderProdAborts", id), { ...entry, id, at: nowIso() });
  }

  async function addIssue(entry){
  if(!state.firebase.ok) return;
  const fs = state.firebase.api;
  const db = state.firebase.db;
  const id = `${Date.now()}_${Math.random().toString(16).slice(2)}`;

  await fs.setDoc(fs.doc(db, "powderProdIssues", id), { ...entry, id, at: nowIso() });

  // (opzionale) invio email via Firestore "Trigger Email" extension
  // Collezione default: "email"
  if(ISSUE_EMAIL_ENABLED && ISSUE_EMAIL_TO){
    try{
      const subject = `Segnalazione Hub Polveri · Ordine ${entry?.orderNo || ""}`.trim();
      const text = [
        "Nuova segnalazione dal Hub Linea Polveri",
        `Cliente: ${entry?.customer || ""}`,
        `Ordine: ${entry?.orderNo || ""}`,
        `Operatore: ${state.user?.fullName || ""}`,
        `Dettagli: ${entry?.text || entry?.message || ""}`
      ].join("\n");

      await fs.setDoc(fs.doc(db, "email", id), {
        to: ISSUE_EMAIL_TO,
        message: { subject, text }
      });
    }catch(err){
      console.warn("email issue failed", err);
    }
  }
}

// VOICE (Gemini TTS via backend proxy + fallback WebSpeech)
  // ===============================
  /*
    ✅ Obiettivo:
    - Desktop: voce "Gemini TTS" (qualità alta) tramite un backend/proxy (API key MAI nel client).
    - Fallback: Web Speech API (voci Google/Chrome) se il proxy non è configurato o non risponde.

    👉 Config rapida:
    - Imposta QUI sotto la URL del tuo backend:
        const GEMINI_TTS_PROXY_URL = "https://geminitts-zxiqbo2osa-ew.a.run.app";
    - Se la lasci vuota, userà automaticamente la voce WebSpeech come prima.
  */

  const GEMINI_TTS_ENABLED = true;
  const GEMINI_TTS_PROXY_URL = "https://geminitts-zxiqbo2osa-ew.a.run.app"; // <-- INCOLLA QUI la URL della Cloud Function / Cloud Run
  const GEMINI_TTS_VOICE = "Kore"; // voce prebuilt (AI Studio → TTS voices)
  const GEMINI_TTS_LANG  = "it-IT";

  let _googleVoice = null;
  globalThis.__ttsLastMode = 'none';
  globalThis.__ttsLastError = '';

  async function playCue(){ /* no-op */ }

  // Runtime state (Gemini audio)
  let _ttsAudioEl = null;
  let _ttsAbort = null;
  let _ttsRetryTimer = null;

  function stopTTS(){
    try{ if(_ttsAbort) _ttsAbort.abort(); }catch(_){}
    _ttsAbort = null;
    try{
      if(_ttsAudioEl){
        _ttsAudioEl.pause();
        _ttsAudioEl.src = "";
        _ttsAudioEl.load();
      }
    }catch(_){}
  }

  function scheduleTTSRetry(msg){
    if(_ttsRetryTimer) return;
    _ttsRetryTimer = setTimeout(()=>{
      _ttsRetryTimer = null;
      try{ speak(msg); }catch(_){}
    }, 360);
  }

  function _isDesktopVoiceAllowed(){
    try{
      // Heuristics: desktop = hover + pointer fine + viewport abbastanza grande
      const mm = (q) => window.matchMedia && window.matchMedia(q).matches;
      const fine = mm('(pointer: fine)') && mm('(hover: hover)');
      const wide = Math.max(window.innerWidth || 0, document.documentElement.clientWidth || 0) >= 900;

      // Hard-block common mobile/tablet UAs (Android/iOS/iPad)
      const ua = (navigator.userAgent || '').toLowerCase();
      const mobileUA = /android|iphone|ipod|ipad|iemobile|mobile|tablet/.test(ua);

      return fine && wide && !mobileUA;
    }catch(_){
      return false;
    }
  }

  function _pickGoogleVoice(){
    try{
      if(!("speechSynthesis" in window)) return null;
      const voices = window.speechSynthesis.getVoices() || [];
      if(!voices.length) return null;

      const norm = (s)=> String(s||"").toLowerCase();
      const isIt = (v)=> norm(v.lang).startsWith("it");
      const isGoogle = (v)=> norm(v.name).includes("google");

      return voices.find(v => isIt(v) && isGoogle(v))
          || voices.find(v => isIt(v))
          || voices.find(v => isGoogle(v))
          || voices[0];
    }catch(_){
      return null;
    }
  }

  function _ensureGoogleVoice(){
    if(_googleVoice) return;
    _googleVoice = _pickGoogleVoice();
  }

  if("speechSynthesis" in window){
    try{ _googleVoice = _pickGoogleVoice(); }catch(_){}
    try{
      window.speechSynthesis.onvoiceschanged = () => { try{ _googleVoice = _pickGoogleVoice(); }catch(_){ } };
    }catch(_){}
    setTimeout(() => { try{ _googleVoice = _pickGoogleVoice(); }catch(_){ } }, 0);
  }

  function _hasGeminiProxy(){
    return GEMINI_TTS_ENABLED && typeof GEMINI_TTS_PROXY_URL === "string" && GEMINI_TTS_PROXY_URL.trim().length > 0;
  }

  function _b64ToU8(b64){
    const bin = atob(String(b64||""));
    const u8 = new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) u8[i] = bin.charCodeAt(i) & 255;
    return u8;
  }

  async function _playWavArrayBuffer(wavBuf){
    if(!_ttsAudioEl){
      _ttsAudioEl = new Audio();
      _ttsAudioEl.preload = "auto";
    }
    const blob = new Blob([wavBuf], { type: "audio/wav" });
    const objUrl = URL.createObjectURL(blob);
    _ttsAudioEl.src = objUrl;

    return new Promise((resolve, reject)=>{
      const cleanup = ()=>{
        try{ URL.revokeObjectURL(objUrl); }catch(_){}
        try{ _ttsAudioEl.onended = null; _ttsAudioEl.onerror = null; }catch(_){}
      };
      _ttsAudioEl.onended = ()=>{ cleanup(); resolve(); };
      _ttsAudioEl.onerror = ()=>{ cleanup(); reject(new Error("Audio playback error")); };

      try{
        const p = _ttsAudioEl.play();
        if(p && typeof p.then === "function"){
          p.then(()=>{}).catch((err)=>{ cleanup(); reject(err); });
        }
      }catch(err){
        cleanup();
        reject(err);
      }
    });
  }

  async function _speakViaGeminiProxy(exactText){
    // NB: NON mettere la API key nel client. Il proxy la tiene server-side.
    const ctrl = new AbortController();
    _ttsAbort = ctrl;

    const payload = {
      text: String(exactText||""),
      lang: GEMINI_TTS_LANG,
      voice: GEMINI_TTS_VOICE,
      style: "chiaro, professionale, tono aziendale",
    };

    const res = await fetch(GEMINI_TTS_PROXY_URL.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
      mode: "cors",
      cache: "no-store",
      credentials: "omit",
    });

    if(!res.ok){
      const t = await res.text().catch(()=> "");
      throw new Error(`Proxy TTS HTTP ${res.status}${t?` · ${t.slice(0,180)}`:""}`);
    }

    const ct = (res.headers.get("content-type")||"").toLowerCase();
    let wavBuf = null;

    if(ct.includes("application/json")){
      const j = await res.json();
      const b64 = j.audioB64 || j.audio || j.data || "";
      if(!b64) throw new Error("Proxy TTS: audio mancante (JSON).");
      wavBuf = _b64ToU8(b64).buffer;
    }else{
      // consigliato: backend risponde direttamente audio/wav
      wavBuf = await res.arrayBuffer();
    }

    await _playWavArrayBuffer(wavBuf);
  }

  async function speak(text){
    if(!_isDesktopVoiceAllowed()){
      globalThis.__ttsLastMode = 'disabled';
      globalThis.__ttsLastError = '';
      return;
    }

    const msg = String(text || "").trim();
    if(!msg){
      globalThis.__ttsLastMode = 'none';
      globalThis.__ttsLastError = '';
      return;
    }

    const safeMsg = (msg.length > 520) ? (msg.slice(0, 520).trim() + "…") : msg;
    globalThis.__ttsLastError = '';

    try{ await playCue("start"); }catch(_){}

    // Stop eventuale audio precedente e/o fetch in corso
    try{ stopTTS(); }catch(_){}
    try{ if("speechSynthesis" in window) window.speechSynthesis.cancel(); }catch(_){}

    // 1) Gemini TTS (proxy) se configurato
    if(_hasGeminiProxy()){
      globalThis.__ttsLastMode = 'gemini';
      try{
        // istruzione per recitare esattamente (senza cambiare parole)
        const prompt = `Leggi ESATTAMENTE (senza cambiare parole) in italiano (${GEMINI_TTS_LANG}), tono chiaro e professionale, il seguente testo:\n${safeMsg}`;
        await _speakViaGeminiProxy(prompt);
        try{ await playCue("end"); }catch(_){}
        return;
      }catch(e){
        globalThis.__ttsLastError = (e && e.message) ? String(e.message) : String(e || "");
        console.log("TTS (Gemini proxy) error:", e);

        // Se autoplay bloccato, prova un retry
        const em = globalThis.__ttsLastError || "";
        if(/notallowed|not-allowed|gesture|autoplay/i.test(em)){
          scheduleTTSRetry(safeMsg);
          return;
        }
        // fallback sotto (WebSpeech)
      }
    }

    // 2) Fallback Web Speech (come prima)
    try{
      if(!("speechSynthesis" in window)){
        globalThis.__ttsLastMode = 'none';
        return;
      }

      _ensureGoogleVoice();
      globalThis.__ttsLastMode = 'webspeech';

      const u = new SpeechSynthesisUtterance(safeMsg);
      u.lang = GEMINI_TTS_LANG;
      u.rate = 0.92;
      u.pitch = 0.90;

      if(_googleVoice) u.voice = _googleVoice;

      u.onend = () => { try{ playCue("end"); }catch(_){ } };
      u.onerror = (ev) => {
        try{ playCue("end"); }catch(_){ }
        const err = (ev && ev.error) ? String(ev.error) : "";
        const autoplayBlocked = /not-allowed|gesture|autoplay/i.test(err);
        if(autoplayBlocked){
          scheduleTTSRetry(safeMsg);
        }
      };

      window.speechSynthesis.speak(u);
    }catch(e){
      globalThis.__ttsLastMode = globalThis.__ttsLastMode || 'webspeech';
      globalThis.__ttsLastError = (e && e.message) ? String(e.message) : String(e || "");
      console.log("TTS (WebSpeech) error:", e);
      try{ playCue("end"); }catch(_){ }
    }
  }

  globalThis.speak = speak;
  globalThis._pickGoogleVoice = _pickGoogleVoice;
  globalThis.__geminiTts = {
    enabled: GEMINI_TTS_ENABLED,
    proxyUrl: GEMINI_TTS_PROXY_URL,
    voice: GEMINI_TTS_VOICE,
    lang: GEMINI_TTS_LANG
  };
