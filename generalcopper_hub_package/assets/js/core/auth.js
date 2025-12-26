// ===============================
  // AUTH (Google / Email + allowlist email)
  // ===============================
  const USERS_COL = "powderUsers";
  // const ACCESS_COL removed (using USERS_COL allowlist)
function showAuthGate(){
    hideAuthLoader();
    $("authGate").classList.add("show");
    lockBody();
  }
  function hideAuthGate(){
    $("authGate").classList.remove("show");
    unlockBody();
  }
  function recentAuthOkWithinTTL(){
    try{
      const ts = parseInt(localStorage.getItem(LS_AUTH_OK) || "0", 10);
      if(!Number.isFinite(ts) || ts<=0) return false;
      return (Date.now() - ts) < AUTH_TTL_MS;
    }catch(_e){ return false; }
  }
  function markAuthOk(email=""){
    try{
      localStorage.setItem(LS_AUTH_OK, String(Date.now()));
      if(email) localStorage.setItem(LS_AUTH_EMAIL, String(email));
    }catch(_e){}
  }
  function clearAuthOk(){
    try{ localStorage.removeItem(LS_AUTH_OK); }catch(_e){}
    try{ localStorage.removeItem(LS_AUTH_EMAIL); }catch(_e){}
  }
  function setAuthGateState(next){
    authGateState = next;
  }
  function showAppShell(){
    const wrap = document.querySelector(".wrap");
  let _deskHdrHidden = false;
  let _rafTick = false;
    if(wrap){
      wrap.style.visibility = "visible";
      wrap.style.pointerEvents = "auto";
    }
  }
  function showApp(){
    showAppShell();
    hideLogin();
    hideAuthLoader();
  }
  function showAuthLoader(msg="Verifica accesso…"){
    const el = $("authLoader");
    if(!el) return;
    const txt = el.querySelector(".txt");
    if(txt) txt.textContent = msg;
    el.classList.add("show");
  }
  function hideAuthLoader(){
    const el = $("authLoader");
    if(el) el.classList.remove("show");
  }
  function hideLogin(){
    hideAuthGate();
  }
  function showLogin(msg=""){
    setAuthGateState("signed_out");
    hideAuthLoader();
    renderAuthLogin(msg);
  }
  function clearRestoreTimeout(){
    if(globalThis.__RESTORE_TIMER__){
      clearTimeout(globalThis.__RESTORE_TIMER__);
      globalThis.__RESTORE_TIMER__ = null;
    }
    restoreExpireHandler = null;
  }
  function startOrKeepRestoreTimeout(onExpire){
    if(typeof onExpire === "function"){
      restoreExpireHandler = onExpire;
    }
    if(globalThis.__RESTORE_TIMER__) return;
    globalThis.__RESTORE_TIMER__ = setTimeout(()=>{
      globalThis.__RESTORE_TIMER__ = null;
      const auth = state.firebase?.auth;
      if(auth && auth.currentUser){
        setAuthGateState("signed_in");
        hideAuthLoader();
        hideLogin();
        return;
      }
      if(typeof restoreExpireHandler === "function"){
        restoreExpireHandler();
      }
    }, RESTORE_TIMEOUT_MS);
  }
  function enterRestoringMode(message="Ripristino sessione…"){
    setAuthGateState("restoring");
    showAppShell();
    hideLogin();
    showAuthLoader(message);
  }
  function primeAuthGateUi(){
    if(isMobile() && recentAuthOkWithinTTL()){
      enterRestoringMode("Ripristino sessione…");
      return;
    }
    setAuthGateState("unknown");
    showAppShell();
    hideLogin();
    showAuthLoader("Verifica accesso…");
  }
  async function getAccessByEmail(email){
    const e = String(email||"").trim().toLowerCase();
    if(!e) return null;
    if(!state.firebase.ok) return null;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const ref = fs.doc(db, USERS_COL, e);
    const snap = await fs.getDoc(ref);
    return snap.exists() ? (snap.data()||null) : null;
  }

  function renderAuthDenied(email, reason=""){
    setAuthGateState("signed_out");
    hideAuthLoader();
    showAuthGate();
    const b = $("authBody");
    b.innerHTML = `
      <div class="stepTitle">Accesso non abilitato</div>
      <div class="muted">Questa email non risulta autorizzata ad accedere all’hub.</div>
      <div style="height:10px"></div>
      <div class="pill" style="display:inline-block;background:#fff3f2;color:#8a1f1a;border:1px solid #ffd1cd;">${escapeHtml(email||"")}</div>
      ${reason ? `<div style="height:10px"></div><div class="muted">${escapeHtml(reason)}</div>` : ``}
      <div style="height:14px"></div>
      <button id="btnLogout" class="btn bad" type="button">Esci</button>
      <div style="height:8px"></div>
      <div class="muted">Se serve, chiedi all’amministrazione di abilitare la tua email.</div>
    `;
    $("btnLogout").onclick = async () => {
      try{ await state.firebase.authApi.signOut(state.firebase.auth); }catch(e){}
      renderAuthLogin("");
    };
  }



  function renderAuthLogin(msg=""){
    setAuthGateState("signed_out");
    hideAuthLoader();
    showAuthGate();
    const b = $("authBody");
    b.innerHTML = `
      <div class="stepTitle">Accesso richiesto</div>
      <div class="muted">${msg || "Accedi per iniziare. Se la tua email non è autorizzata, contatta un amministratore."}</div>
      <div style="height:12px"></div>

      <button class="btn good" id="btnGoogle" style="width:100%;">Accedi con Google</button>
      <div style="height:10px"></div>

      <div class="divider"></div>
      <div class="stepTitle" style="font-size:16px; margin-top:0;">Oppure con email</div>

      <div class="authRow">
        <div class="field">
          <label>Nome</label>
          <input id="authName" autocomplete="given-name" placeholder="Nome" />
        </div>
        <div class="field">
          <label>Cognome</label>
          <input id="authSurname" autocomplete="family-name" placeholder="Cognome" />
        </div>
      </div>
      <div class="field">
        <label>Email</label>
        <input id="authEmail" type="email" autocomplete="email" placeholder="nome@azienda.it" />
      </div>
      <div class="field">
        <label>Password</label>
        <input id="authPass" type="password" autocomplete="current-password" placeholder="Password" />
      </div>

      <div class="row2">
        <button class="btn" id="btnEmailLogin">Accedi</button>
        <button class="btn ghost" id="btnEmailSignup">Crea account</button>
      </div>

      <div style="height:12px"></div>
      <div class="muted">Nota: la pagina resta sempre in italiano.</div>
    `;

    b.querySelector("#btnGoogle").onclick = async()=>{
      const authApi = state.firebase.authApi;
      const auth = state.firebase.auth;
      const prov = new authApi.GoogleAuthProvider();
      state.lastAuthErrorMsg = "";
      // Provo popup (più veloce). Se bloccato, fallback su redirect (più stabile su mobile).
      try{
        await authApi.signInWithPopup(auth, prov);
      }catch(err){
        console.warn("Google popup error", err);
        const msg = humanAuthErr(err);
        if((err && err.code==="auth/popup-blocked") || (err && err.code==="auth/operation-not-supported-in-this-environment")){
          showToast("Accesso", msg);
          try{
            await authApi.signInWithRedirect(auth, prov);
            return;
          }catch(err2){
            console.warn("Google redirect error", err2);
            state.lastAuthErrorMsg = humanAuthErr(err2);
            renderAuthLogin(state.lastAuthErrorMsg);
            return;
          }
        }
        state.lastAuthErrorMsg = msg;
        showToast("Accesso", msg);
      }
    };

    b.querySelector("#btnEmailLogin").onclick = async()=>{
      const email = b.querySelector("#authEmail").value.trim();
      const pass  = b.querySelector("#authPass").value;
      if(!email || !pass){
        showToast("Accesso", "Inserisci email e password.");
        return;
      }
      try{
        const authApi = state.firebase.authApi;
        await authApi.signInWithEmailAndPassword(state.firebase.auth, email, pass);
      }catch(err){
        console.warn(err);
        showToast("Accesso", "Credenziali non valide o account inesistente.");
      }
    };

    b.querySelector("#btnEmailSignup").onclick = async()=>{
      const name = b.querySelector("#authName").value.trim();
      const sur  = b.querySelector("#authSurname").value.trim();
      const email = b.querySelector("#authEmail").value.trim();
      const pass  = b.querySelector("#authPass").value;
      if(!name || !sur || !email || !pass){
        showToast("Registrazione", "Compila nome, cognome, email e password.");
        return;
      }
      try{
        const authApi = state.firebase.authApi;
        const cred = await authApi.createUserWithEmailAndPassword(state.firebase.auth, email, pass);
        await upsertUserProfile(cred.user, { fullName: `${name} ${sur}`, name, surname: sur, email });
      }catch(err){
        console.warn(err);
        showToast("Registrazione", "Impossibile creare l’account (email già usata o password debole).");
      }
    };
  }

  async function upsertUserProfile(user, fields){
    if(!state.firebase.ok) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const ref = fs.doc(db, USERS_COL, user.uid);
    await fs.setDoc(ref, { uid:user.uid, ...fields, updatedAt: nowIso(), createdAt: nowIso() }, { merge:true });
  }

  async function loadUserProfile(uid){
    if(!state.firebase.ok) return null;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    const ref = fs.doc(db, USERS_COL, uid);
    const snap = await fs.getDoc(ref);
    return snap.exists() ? (snap.data()||{}) : null;
  }

  let __fsUnsub = null;
  let __fsRetryT = null;
  let __fsBackoffMs = 1500;
  const __fsBackoffMax = 60000;
  let __fsLastErrLog = 0;
  let __fsVisT = null;
  let __fsLifecycleBound = false;

  function __fsStopListen(){
    if(__fsUnsub){
      try{ __fsUnsub(); }catch(_e){}
      __fsUnsub = null;
    }
    if(__fsRetryT){
      clearTimeout(__fsRetryT);
      __fsRetryT = null;
    }
  }

  function __fsStartListen(){
    if(__fsUnsub) return;
    if(__fsRetryT){ clearTimeout(__fsRetryT); __fsRetryT = null; }
    if(!state.firebase.ok || !state.user) return;
    const fs = state.firebase.api;
    const db = state.firebase.db;
    if(!fs || !db) return;
    try{
      const col = fs.collection(db, "powderProductions");
      const hcol = fs.collection(db, "powderProdHistory");
      const alertRef = alertDoc(fs, db);
      const unsubs = [];

      const onErr = (err)=>{
        const now = Date.now();
        if(!__fsLastErrLog || (now - __fsLastErrLog) > 10000){
          console.warn("onSnapshot error", err);
          __fsLastErrLog = now;
        }
        __fsStopListen();
        if(navigator.onLine === false) return;
        __fsBackoffMs = Math.min(__fsBackoffMax, __fsBackoffMs * 2);
        const jitter = Math.floor(Math.random() * 251);
        __fsRetryT = setTimeout(()=>{ __fsRetryT = null; __fsStartListen(); }, __fsBackoffMs + jitter);
      };

      const activeNext = (snap)=>{
        const arr = [];
        snap.forEach(doc=>arr.push({ id: doc.id, ...doc.data() }));
        state.activeProductions = arr.filter(x=>x && x.active);
        renderHome();
        __fsBackoffMs = 1500;
      };

      const histNext = (snap)=>{
        const hist = [];
        snap.forEach(doc=>hist.push({ id: doc.id, ...doc.data() }));
        const resetAfter = getStatsClearTs();
        const filtered = resetAfter ? hist.filter(h=> tsFromId(h.id||h.at||0) > resetAfter) : hist;
        state.history = filtered;
        state.historyReady = true;
        renderStats();
        renderHeaderKpis();
        try{ renderCompletedSection(); }catch(_e){}
        try{ renderPartialBanner && renderPartialBanner(); }catch(_e){}
        __fsBackoffMs = 1500;
      };

      unsubs.push(fs.onSnapshot(col, activeNext, onErr));
      try {
        unsubs.push(fs.onSnapshot(hcol, histNext, onErr));
      } catch(_e) {}
      try {
        const alertUnsub = fs.onSnapshot(alertRef, handleAlertSnapshot, onErr);
        unsubs.push(alertUnsub);
        state.alerts.unsub = alertUnsub;
      } catch(_e) {
        state.alerts.unsub = null;
      }

      __fsUnsub = ()=>{
        for(const u of unsubs){
          try{ u && u(); }catch(_e){}
        }
        state.alerts.unsub = null;
        __fsUnsub = null;
      };
    }catch(err){
      const now = Date.now();
      if(!__fsLastErrLog || (now - __fsLastErrLog) > 10000){
        console.warn("snapshot start failed", err);
        __fsLastErrLog = now;
      }
    }
  }

  function __fsBindLifecycle(){
    if(__fsLifecycleBound) return;
    __fsLifecycleBound = true;
    
    // Assenze (mobile operatori): apri/chiudi + invio richiesta (notifica admin)
    function openAbsenceModal(){
      const modal = $("absenceModal");
      if(!modal) return;
      const isAdmin = Boolean(state.user && state.user.isAdmin);
      if(isAdmin) return;
      if(!isMobile()) return;
      modal.style.display = "block";
      modal.classList.add("show");
      lockBody();
      try{
        const today = new Date();
        const pad = (n)=> String(n).padStart(2,"0");
        const iso = `${today.getFullYear()}-${pad(today.getMonth()+1)}-${pad(today.getDate())}`;
        const from = $("absFrom"); const to = $("absTo");
        if(from && !from.value) from.value = iso;
        if(to && !to.value) to.value = iso;
      }catch(_e){}
      const fb = $("absFeedback"); if(fb) fb.textContent = "";
    }
    function closeAbsenceModal(){
      const modal = $("absenceModal");
      if(!modal) return;
      modal.classList.remove("show");
      modal.style.display = "none";
      unlockBody();
    }

    try{
      $("btnAbsenceOpen")?.addEventListener("click", openAbsenceModal);
      $("absenceClose")?.addEventListener("click", closeAbsenceModal);
      $("absenceModal")?.addEventListener("click", (e)=>{
        if(e.target && e.target.id === "absenceModal") closeAbsenceModal();
      });

      $("btnAbsenceSend")?.addEventListener("click", async()=>{
        const fb = $("absFeedback");
        const from = ($("absFrom")?.value || "").trim();
        const to = ($("absTo")?.value || "").trim();
        const reason = ($("absReason")?.value || "").trim();
        if(fb) fb.textContent = "";

        // Match / validazione
        if(!from || !to){
          if(fb) fb.textContent = "Seleziona sia 'Da' che 'A'.";
          return;
        }
        if(from > to){
          if(fb) fb.textContent = "Le date non tornano: 'Da' deve essere prima o uguale ad 'A'.";
          return;
        }
        if(!reason || reason.length < 3){
          if(fb) fb.textContent = "Inserisci una motivazione (minimo 3 caratteri).";
          return;
        }

        try{
          $("btnAbsenceSend").disabled = true;
          if(fb) fb.textContent = "Invio richiesta…";

          const entry = { type:"absence_request", line:"polveri", from, to, reason };

          // registro
          await addAbsenceRequest(entry);

          // notifica admin (Centro notifiche). Se permessi non lo consentono, non blocca.
          try{
            const title = `Richiesta assenza · ${state.user?.fullName || "Operatore"}`;
            const body = `Da: ${from}  A: ${to}\nMotivo: ${reason}`;
            await sendAdminOnlyNotification(title, body);
          }catch(errNotif){
            console.warn("absence notif failed (permissions?)", errNotif);
            // fallback: salva come segnalazione interna (permessi notifiche non disponibili)
            try{
              await addIssue({
                customer: "ASSENZA",
                orderNo: "",
                text: `Richiesta assenza · ${state.user?.fullName || ""}\nDa: ${from}  A: ${to}\nMotivo: ${reason}`
              });
            }catch(_e2){}

          }

          if(fb) fb.textContent = "Richiesta inviata ✅";
          showToast("Richiesta inviata", "Ok — l’amministrazione la vedrà nelle notifiche.");
          try{ $("absReason").value = ""; }catch(_e){}
          setTimeout(()=> closeAbsenceModal(), 450);
        }catch(err){
          console.warn("absence send error", err);
          if(fb) fb.textContent = "Invio non riuscito (connessione o permessi).";
          showToast("Invio non riuscito", "Controlla connessione o permessi Firebase.");
        }finally{
          try{ $("btnAbsenceSend").disabled = false; }catch(_e){}
        }
      });
    }catch(_e){}

    

    // Modal Segnala problema (mobile)
    function openIssueModal(){
      const isAdmin = Boolean(state.user && state.user.isAdmin);
      // consentito anche admin, ma UX pensata per operatori mobile
      const modal = $("issueModal");
      if(!modal) return;
      modal.style.display = "block";
      modal.classList.add("show");
      lockBody();
      try{ $("issueModalFeedback").textContent = ""; }catch(_e){}
      try{ $("issueModalText").focus(); }catch(_e){}
    }
    function closeIssueModal(){
      const modal = $("issueModal");
      if(!modal) return;
      modal.classList.remove("show");
      modal.style.display = "none";
      unlockBody();
    }

    // Modal Magazzino (mobile)
    function openWarehouseModal(){
      const modal = $("warehouseModal");
      const out = $("warehouseModalBody");
      const badge = $("warehouseBadgeModal");
      if(!modal || !out || !badge) return;
      // Render direttamente nel modal (niente clone di innerHTML: così filtri e click restano funzionanti)
      try{ renderMagazzino(true); }catch(_e){}
      modal.style.display = "flex";
      modal.classList.add("show");
      lockBody();
    }
    
    function closeWarehouseModal(){
      const modal = $("warehouseModal");
      if(!modal) return;
      modal.classList.remove("show");
      modal.style.display = "none";
      unlockBody();
    }

    // Wiring
    try{
      $("btnIssueOpen")?.addEventListener("click", openIssueModal);
      $("issueClose")?.addEventListener("click", closeIssueModal);
      $("issueModal")?.addEventListener("click", (e)=>{ if(e.target===$("issueModal")) closeIssueModal(); });
      $("btnIssueSendModal")?.addEventListener("click", async()=>{
        const fb = $("issueModalFeedback");
        const text = ($("issueModalText")?.value || "").trim();
        if(fb) fb.textContent = "";
        if(!text || text.length < 3){
          if(fb) fb.textContent = "Scrivi almeno 3 caratteri.";
          return;
        }
        try{
          $("btnIssueSendModal").disabled = true;
          if(fb) fb.textContent = "Invio…";
          await addIssue({ text, message: text, line: "polveri" });
          showToast("Segnalazione inviata", "Grazie. La segnalazione è stata registrata.");
          try{ $("issueModalText").value = ""; }catch(_e){}
          if(fb) fb.textContent = "Inviata ✅";
          setTimeout(()=> closeIssueModal(), 420);
        }catch(err){
          console.warn("issue send modal error", err);
          if(fb) fb.textContent = "Invio non riuscito (connessione o permessi).";
          showToast("Invio non riuscito", "Controlla connessione o permessi Firebase.");
        }finally{
          try{ $("btnIssueSendModal").disabled = false; }catch(_e){}
        }
      });
    }catch(_e){}

    try{
      $("btnWarehouseOpen")?.addEventListener("click", openWarehouseModal);
      $("warehouseClose")?.addEventListener("click", closeWarehouseModal);
      $("warehouseModal")?.addEventListener("click", (e)=>{ if(e.target===$("warehouseModal")) closeWarehouseModal(); });
    }catch(_e){}

    // Centro notifiche: cancella (solo locale)
    try{
      $("btnClearNotifs")?.addEventListener("click", ()=>{
        clearNotifsForThisDevice();
        showToast("Notifiche cancellate", "Pulite solo su questo dispositivo.");
      });
    }catch(_e){}

    // Avviso operatori: clic sul banner / chip -> apri dettaglio
    try{
      $("alertClose")?.addEventListener("click", closeAlertModal);
      $("alertModal")?.addEventListener("click", (e)=>{ if(e.target===$("alertModal")) closeAlertModal(); });
      $("topAlertBanner")?.addEventListener("click", (e)=>{
        // evita che il click sul tasto "Chiudi" (admin) apra il modal
        if(e && (e.target?.id === "topAlertClose")) return;
        openAlertModal();
      });
      $("topAlertOpen")?.addEventListener("click", (e)=>{ e?.stopPropagation?.(); openAlertModal(); });
    }catch(_e){}


    document.addEventListener("visibilitychange", ()=>{
      if(document.visibilityState === "hidden"){
        __fsStopListen();
      } else {
        if(__fsVisT){ clearTimeout(__fsVisT); }
        __fsVisT = setTimeout(()=>{ __fsVisT = null; __fsStartListen(); }, 300);
      }
    });
    window.addEventListener("online", ()=>{ __fsBackoffMs = 1500; __fsStartListen(); });
    window.addEventListener("offline", ()=>{ __fsStopListen(); });
  }

  function resetAuthDependentState(){
    __fsStopListen();
    state.alerts = { unsub:null, data:null };
    state.alertSaving = false;
    removeOperatorAlertDom();
    renderAlertAdminUI();
    state.historyReady = false;
    state.history = [];
    if(state.notifUnsub){
      try{ state.notifUnsub(); }catch(_e){}
      state.notifUnsub = null;
    }
    state.notifications = { inbox: [], ready:false, unavailable:false, error:"" };
    updateNotificationBadge();
    renderNotifCenter();
    renderHeaderKpis();
    state.user = null;
    state.operator = null;
    applyRoleClasses();
    updateKioskAdminMode();
    $("hdrUser").textContent = "—";
  }
  function enterSignedOut(msg=""){
    clearRestoreTimeout();
    clearAuthOk();
    setAuthGateState("signed_out");
    hideAuthLoader();
    resetAuthDependentState();
    renderAuthLogin(msg);
  }

  async function ensureAuthFlow(){
    // chiamata dopo init firebase
    const authApi = state.firebase.authApi;
    const auth = state.firebase.auth;

    primeAuthGateUi();

    // Gestisci redirect result (mostra errori)
    try{
      await authApi.getRedirectResult(auth);
    }catch(e){
      console.warn("getRedirectResult error", e);
      state.lastAuthErrorMsg = humanAuthErr(e);
    }
    if(globalThis.__AUTH_LISTENER_BOUND__) return;
    globalThis.__AUTH_LISTENER_BOUND__ = true;
    authApi.onAuthStateChanged(auth, async(user)=>{
      clearRestoreTimeout();
      if(!user){
        __fsStopListen();
      }
      if(!user){
        const msg = state.lastAuthErrorMsg || "";
        state.lastAuthErrorMsg = "";
        if(isMobile() && recentAuthOkWithinTTL()){
          enterRestoringMode("Ripristino sessione…");
          startOrKeepRestoreTimeout(()=> enterSignedOut(msg));
          return;
        }
        enterSignedOut(msg);
        return;
      }

      setAuthGateState("signed_in");
      showApp();
      markAuthOk(user.email || "");

      // profilo
      let profile = await loadUserProfile(user.uid);
      if(!profile){
        const dn = (user.displayName||"").trim();
        profile = { fullName: dn || user.email || "" , email: user.email||"" };
        await upsertUserProfile(user, profile);
      } else {
        // assicurati fullName
        if(!profile.fullName){
          const dn = (user.displayName||"").trim();
          profile.fullName = dn || user.email || "";
          await upsertUserProfile(user, { fullName: profile.fullName, email: user.email||"" });
        }
      }
      // allowlist email
      const access = await getAccessByEmail(user.email||"");
      if(!access || access.enabled === false){
        clearAuthOk();
        resetAuthDependentState();
        renderAuthDenied(user.email||"", access && access.enabled===false ? "Accesso disabilitato." : "Email non presente in elenco autorizzati.");
        return;
      }


      // usa displayName da allowlist se presente (coerente per reparto)
      if(access && access.displayName){ profile.fullName = access.displayName; }

      state.user = { uid: user.uid, fullName: profile.fullName, email: (user.email||profile.email||""), isAdmin: Boolean(access && access.isAdmin) };
      state.operator = state.user.fullName;
      $("hdrUser").textContent = state.user.fullName;
      applyRoleClasses();
      guardAdminAccessOnMobile();
      bindAdminHashGuard();
      try{ await loadGlobalStats(); }catch(_e){ applyGlobalStats(getGlobalStatsData(), state.globalStats?.source||"local"); }
      renderHeaderKpis();
      updateKioskAdminMode();
      try{ await initNotificationsInbox(); }catch(_e){ state.notifications.unavailable = true; renderNotifCenter(); }
      renderNotifCenter();
      hideAuthGate();
      hideAuthLoader();
      renderHome();
      ensureAllowlistListener();
      __fsStartListen();
    });
  }
  function handleAuthResume(){
    if(!isMobile()) return;
    if(authGateState === "signed_out") return;
    if(!recentAuthOkWithinTTL()) return;
    if(!state.firebase?.auth) return;
    enterRestoringMode("Ripristino sessione…");
    startOrKeepRestoreTimeout(()=> enterSignedOut(""));
  }
  function wireAuthResumeHandlers(){
    if(globalThis.__AUTH_RESUME_BOUND__) return;
    globalThis.__AUTH_RESUME_BOUND__ = true;
    const resume = ()=> handleAuthResume();
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", ()=>{
      if(document.visibilityState === "visible") resume();
    });
    window.addEventListener("focus", resume);
  }
