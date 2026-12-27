// Saves the training data in the cloud. Not part of the site design: the AI never edits this file.
// await loadData()      -> the saved object, or null if nothing is saved yet
// await saveData(data)  -> saves the whole object
(() => {
  // Only the passcode is kept in the browser. If it is cleared, he just types it again.
  const PASS_KEY = "training-passcode";
  let passcode = "";
  try { passcode = localStorage.getItem(PASS_KEY) ?? ""; } catch {}

  let rev = null;      // version this page is based on; null until loaded
  let pending = null;  // newest JSON not saved yet
  let running = null;  // save loop in progress
  let stale = false;   // another device saved first
  let refused = false; // the server refused the save because it would wipe data
  let timer = null;    // short wait, so typing doesn't save on every letter
  let waitingSince = 0;
  let waiting = null;  // promise shared by the calls made during that wait

  function banner(text, label, action) {
    document.getElementById("storage-banner")?.remove();
    if (!text) return;
    const box = document.createElement("div");
    box.id = "storage-banner";
    box.dir = "rtl";
    box.setAttribute("role", "alert");
    box.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:99999;padding:12px;background:#9b1c1c;color:#fff;font:16px sans-serif;text-align:center";
    box.append(text + " ");
    const button = document.createElement("button");
    button.textContent = label;
    button.style.cssText = "margin:0 8px;padding:6px 14px;font:inherit";
    button.onclick = action;
    box.append(button);
    document.body.append(box);
  }

  async function api(method, body) {
    let question = "קוד גישה:";
    for (;;) {
      if (!passcode) {
        passcode = (prompt(question) ?? "").trim();
        if (!passcode) throw new Error("No passcode");
      }
      const res = await fetch("/data", {
        method,
        body,
        keepalive: !!body && body.length < 20000, // lets a last save finish while the page closes
        headers: { Authorization: "Bearer " + encodeURIComponent(passcode), "Content-Type": "application/json" },
      });
      if (res.status === 401) {
        passcode = "";
        question = "קוד שגוי. נסה שוב:";
        try { localStorage.removeItem(PASS_KEY); } catch {}
        continue;
      }
      if (res.ok) try { localStorage.setItem(PASS_KEY, passcode); } catch {}
      return res;
    }
  }

  window.loadData = async () => {
    try {
      const res = await api("GET");
      if (!res.ok) throw new Error("Load failed: " + res.status);
      const saved = await res.json();
      rev = saved.rev;
      return saved.data;
    } catch (err) {
      banner("הנתונים לא נטענו.", "נסה שוב", () => location.reload());
      throw err;
    }
  };

  async function flush() {
    while (pending !== null) {
      const json = pending;
      const res = await api("PUT", `{"baseRev":${rev},"data":${json}}`);
      if (res.status === 409) {
        stale = true;
        throw new Error("Changed on another device");
      }
      refused = res.status === 422;
      if (refused) throw new Error("Refused, data would be lost: " + (await res.json()).reason);
      if (!res.ok) throw new Error("Save failed: " + res.status);
      rev = (await res.json()).rev;
      if (pending === json) pending = null;
    }
    banner(null);
  }

  function startSave() {
    running ??= flush()
      .catch((err) => {
        if (stale) banner("הנתונים עודכנו במכשיר אחר. השינוי האחרון לא נשמר.", "טען מחדש", () => { pending = null; location.reload(); });
        else if (refused) banner("השינוי לא נשמר: הדף ניסה למחוק נתונים שמורים. הנתונים בטוחים. כדאי לחזור לגרסה קודמת של הדף.", "לניהול האתר", () => { pending = null; location.href = "/manage/"; });
        else banner("השינוי לא נשמר!", "נסה שוב", () => startSave().catch(() => {}));
        throw err;
      })
      .finally(() => { running = null; });
    return running;
  }

  window.saveData = async (data) => {
    if (rev === null) throw new Error("Call loadData() before saveData()");
    pending = JSON.stringify(data);
    if (!waiting) {
      waiting = {};
      waiting.promise = new Promise((resolve, reject) => Object.assign(waiting, { resolve, reject }));
      waitingSince = Date.now();
    }
    clearTimeout(timer);
    const { promise } = waiting;
    if (Date.now() - waitingSince > 15000) saveNow();
    else timer = setTimeout(saveNow, 1500);
    return promise;
  };

  function saveNow() {
    clearTimeout(timer);
    timer = null;
    const w = waiting;
    waiting = null;
    if (w) startSave().then(w.resolve, w.reject);
  }

  // Link to the page manager. It is added here, not in the page, so that every uploaded version has it.
  // It sits after the page's content, so it never covers anything.
  function addManageLink() {
    const box = document.createElement("div");
    box.dir = "rtl";
    box.style.cssText = "position:relative;z-index:20;width:100%;clear:both;padding:16px 12px 28px;text-align:center";
    const link = document.createElement("a");
    link.id = "manage-link";
    link.href = "/manage/";
    link.textContent = "🛠️ ניהול האתר";
    link.style.cssText = "display:inline-block;padding:11px 20px;border-radius:12px;background:#2d1e12;color:#fff;font:600 16px sans-serif;text-decoration:none";
    link.onclick = async (e) => {
      if (pending === null) return;
      e.preventDefault(); // finish saving first; if that fails, the browser asks before leaving
      saveNow();
      try { await running; } catch {}
      location.href = link.href;
    };
    box.append(link);
    document.body.append(box);
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", addManageLink);
  else addManageLink();

  addEventListener("online", () => { if (pending !== null && !stale) startSave().catch(() => {}); });
  addEventListener("beforeunload", (e) => { if (pending !== null) e.preventDefault(); });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveNow();
  });

  // Coming back to an open tab: reload if another device saved in the meantime.
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible" || rev === null || pending !== null || !passcode) return;
    try {
      const res = await api("GET");
      if (res.ok && (await res.json()).rev > rev && pending === null) location.reload();
    } catch {}
  });
})();
