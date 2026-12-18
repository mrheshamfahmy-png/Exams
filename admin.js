/* لوحة تحكم منصة إفهم كود */
(function () {
  "use strict";

  var API = (window.API_URL || "").trim();
  var TOKEN_KEY = "efhamcode_admin_token";
  var token = "";
  try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { token = ""; }

  var S = { questions: [], exams: [], state: null, editing: null, editingExam: null, results: [] };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function alertBox(id, msg, ok) {
    var el = $(id);
    if (!el) return;
    el.className = "alert " + (ok ? "ok" : "err");
    el.textContent = msg || "";
    if (!msg) el.className = "alert";
    if (msg) setTimeout(function () { if (el.textContent === msg) el.className = "alert"; }, 6000);
  }

  /* ---------------- SHA-256 (يعمل بدون إنترنت وفي أي متصفح) ---------------- */
  function sha256(input) {
    var ascii = unescape(encodeURIComponent(String(input)));
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var mp = Math.pow, maxWord = mp(2, 32), result = "", words = [], asciiBitLength = ascii.length * 8;
    var hash = sha256.h = sha256.h || [], k = sha256.k = sha256.k || [], primeCounter = k.length;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (var i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mp(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mp(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += "\x80";
    while (ascii.length % 64 - 56) ascii += "\x00";
    for (i = 0; i < ascii.length; i++) {
      var j = ascii.charCodeAt(i);
      if (j >> 8) return "";
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, (j += 16)), oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] +
            (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += ((b < 16) ? 0 : "") + b.toString(16);
      }
    }
    return result;
  }

  /* ---------------- الاتصال بالخادم ---------------- */
  function api(action, params) {
    return new Promise(function (resolve, reject) {
      if (!API) { reject(new Error("رابط الخادم ناقص في config.js. اتبع خطوات التركيب.")); return; }
      var cb = "cb_" + Math.random().toString(36).slice(2);
      var q = new URLSearchParams();
      q.set("action", action);
      q.set("callback", cb);
      q.set("_t", String(Date.now()));
      Object.keys(params || {}).forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null) q.set(k, params[k]);
      });
      var sc = document.createElement("script"), done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true; clean();
        reject(new Error("الخادم مش بيرد. جرّب تحديث الصفحة."));
      }, 30000);
      function clean() {
        clearTimeout(timer);
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (sc.parentNode) sc.parentNode.removeChild(sc);
      }
      window[cb] = function (d) {
        if (done) return; done = true; clean();
        if (d && d.ok === false) reject(new Error(d.error || "حصل خطأ."));
        else resolve(d);
      };
      sc.onerror = function () {
        if (done) return; done = true; clean();
        reject(new Error("مش قادر أوصل للخادم. اتأكد من الإنترنت."));
      };
      sc.src = API + (API.indexOf("?") >= 0 ? "&" : "?") + q.toString();
      document.body.appendChild(sc);
    });
  }

  function saveToken(t) {
    token = t || "";
    try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }

  /* ---------------- الدخول ---------------- */
  var setupMode = false;

  function boot() {
    api("admin_setup_needed", {}).then(function (d) {
      setupMode = !!d.setupNeeded;
      if (setupMode) {
        $("authTitle").textContent = "إعداد أول مرة";
        $("authHint").textContent = "اختار كلمة سر للوحة التحكم. متشاركهاش مع حد.";
        $("setupFields").classList.remove("hidden");
        $("pass2Wrap").classList.remove("hidden");
        $("authBtn").textContent = "حفظ وبدء";
        showAuth();
      } else if (token) {
        enterApp();
      } else {
        showAuth();
      }
      showForm();
      document.documentElement.setAttribute("data-ready", "1");
    }).catch(function (e) {
      showOffline(e.message);
      document.documentElement.setAttribute("data-ready", "1");
    });
  }

  function showForm() {
    $("offlineBox").classList.add("hidden");
    $("authSubmitWrap").classList.remove("hidden");
    $("authFootNote").classList.remove("hidden");
    $("passInput").parentNode.classList.remove("hidden");
    $("setupFields").classList.toggle("hidden", !setupMode);
    $("pass2Wrap").classList.toggle("hidden", !setupMode);
    $("authBtn").disabled = false;
  }

  function showOffline(why) {
    showAuth();
    $("authTitle").textContent = "مش قادر أوصل للخادم";
    $("authHint").textContent = "اللوحة محتاجة تتصل بخادم الشيت الأول، وبعدها تظهر خانات الدخول.";
    $("offlineWhy").textContent = why || "";
    $("offlineBox").classList.remove("hidden");
    $("authSubmitWrap").classList.add("hidden");
    $("authFootNote").classList.add("hidden");
    if ($("passInput").parentNode) $("passInput").parentNode.classList.add("hidden");
    if ($("setupFields")) $("setupFields").classList.add("hidden");
    if ($("pass2Wrap")) $("pass2Wrap").classList.add("hidden");
  }

  function showAuth() {
    $("authView").classList.remove("hidden");
    $("appView").classList.add("hidden");
    $("headActions").classList.add("hidden");
  }

  function enterApp() {
    $("authView").classList.add("hidden");
    $("appView").classList.remove("hidden");
    $("headActions").classList.remove("hidden");
    refreshAll();
  }

  $("authBtn").addEventListener("click", function () {
    var pass = $("passInput").value || "";
    if (pass.length < 4) { alertBox("authAlert", "كلمة السر قصيرة. ٤ حروف على الأقل."); return; }
    var hash = sha256(pass);
    if (!hash) { alertBox("authAlert", "كلمة السر فيها حروف مش مدعومة. جرّب كلمة بحروف عادية."); return; }

    var btn = $("authBtn");
    btn.disabled = true;
    var req;
    if (setupMode) {
      if (pass !== ($("pass2Input").value || "")) {
        btn.disabled = false; alertBox("authAlert", "كلمتين السر مش زي بعض."); return;
      }
      var code = ($("setupCode").value || "").trim();
      if (!code) { btn.disabled = false; alertBox("authAlert", "اكتب كود الإعداد من الشيت."); return; }
      req = api("admin_setup", { setup_code: code, hash: hash });
    } else {
      req = api("admin_login", { hash: hash });
    }
    req.then(function (d) {
      saveToken(d.token);
      btn.disabled = false;
      $("passInput").value = "";
      if ($("pass2Input")) $("pass2Input").value = "";
      enterApp();
    }).catch(function (e) {
      btn.disabled = false;
      alertBox("authAlert", e.message);
    });
  });

  $("passInput").addEventListener("keydown", function (e) { if (e.key === "Enter") $("authBtn").click(); });
  $("retryBtn").addEventListener("click", function () {
    $("offlineBox").classList.add("hidden");
    $("authTitle").textContent = "بنتأكد من الخادم...";
    $("authHint").textContent = "لحظة.";
    boot();
  });
  $("logoutBtn").addEventListener("click", function () {
    saveToken("");
    showAuth();
    $("authTitle").textContent = "دخول لوحة التحكم";
    $("authHint").textContent = "اكتب كلمة السر بتاعتك.";
    $("setupFields").classList.add("hidden");
    $("pass2Wrap").classList.add("hidden");
    $("authBtn").textContent = "دخول";
  });

  /* ---------------- التابات ---------------- */
  Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) {
    t.addEventListener("click", function () {
      Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (x) { x.classList.remove("on"); });
      Array.prototype.forEach.call(document.querySelectorAll(".pane"), function (x) { x.classList.remove("on"); });
      t.classList.add("on");
      $("pane-" + t.getAttribute("data-pane")).classList.add("on");
      if (t.getAttribute("data-pane") === "results") loadResults();
    });
  });

  function guard(e) {
    if (/انتهت|تسجيل|سجّل/.test(e.message || "")) {
      saveToken("");
      showAuth();
      alertBox("authAlert", "الجلسة انتهت. سجّل الدخول تاني.");
      return true;
    }
    return false;
  }

  function refreshAll() {
    api("admin_state", { token: token }).then(function (d) {
      S.state = d;
      fillSettings(d.settings || {});
      return api("admin_questions", { token: token });
    }).then(function (d) {
      S.questions = d.questions || [];
      renderQuestions();
      return api("admin_exams", { token: token });
    }).then(function (d) {
      S.exams = d.exams || [];
      renderExams();
      fillExamFilter();
    }).catch(function (e) {
      if (!guard(e)) alertBox("qAlert", e.message);
    });
  }

  /* ---------------- الأسئلة ---------------- */
  function fillSelect(id, values, keepFirst) {
    var el = $(id);
    if (!el) return;
    var cur = el.value;
    el.innerHTML = "";
    if (keepFirst) {
      var o0 = document.createElement("option");
      o0.value = ""; o0.textContent = keepFirst;
      el.appendChild(o0);
    }
    values.forEach(function (v) {
      var o = document.createElement("option");
      o.value = v; o.textContent = v;
      el.appendChild(o);
    });
    if (cur && values.indexOf(cur) >= 0) el.value = cur;
  }

  function uniq(arr) {
    var seen = {}, out = [];
    arr.forEach(function (x) { var s = String(x || "").trim(); if (s && !seen[s]) { seen[s] = 1; out.push(s); } });
    return out.sort();
  }

  function filteredQuestions() {
    var s = ($("qSearch").value || "").trim();
    var g = $("qGrade").value, u = $("qUnit").value, a = $("qActive").value;
    return S.questions.filter(function (q) {
      if (s && q.text.indexOf(s) < 0) return false;
      if (g && q.grade !== g) return false;
      if (u && q.unit !== u) return false;
      if (a === "1" && !q.active) return false;
      if (a === "0" && q.active) return false;
      return true;
    });
  }

  function renderQuestions() {
    fillSelect("qGrade", uniq(S.questions.map(function (q) { return q.grade; })), "كل الصفوف");
    fillSelect("qUnit", uniq(S.questions.map(function (q) { return q.unit; })), "كل الوحدات");
    var list = filteredQuestions();
    $("qCount").textContent = list.length + " سؤال ظاهر من " + S.questions.length +
      " · المفعّل: " + S.questions.filter(function (q) { return q.active; }).length;
    var body = $("qBody");
    body.innerHTML = "";
    list.forEach(function (q) {
      var tr = document.createElement("tr");
      tr.innerHTML =
        "<td>" + esc(q.id) + "</td>" +
        "<td>" + esc(q.grade) + "</td>" +
        "<td>" + esc(q.unit) + "</td>" +
        "<td>" + esc(q.text.length > 90 ? q.text.slice(0, 90) + "…" : q.text) + "</td>" +
        "<td>" + esc(letterOf(q.correct)) + "</td>" +
        "<td>" + (q.active ? '<span class="pill on">مفعّل</span>' : '<span class="pill off">موقوف</span>') + "</td>";
      var td = document.createElement("td");
      td.style.whiteSpace = "nowrap";
      var edit = document.createElement("button");
      edit.className = "btn ghost sm"; edit.textContent = "تعديل";
      edit.addEventListener("click", function () { openQuestion(q); });
      var tog = document.createElement("button");
      tog.className = "btn ghost sm"; tog.textContent = q.active ? "إيقاف" : "تفعيل";
      tog.style.marginInlineStart = "6px";
      tog.addEventListener("click", function () { toggleQuestion(q); });
      td.appendChild(edit); td.appendChild(tog);
      tr.appendChild(td);
      body.appendChild(tr);
    });
  }

  function letterOf(l) {
    var i = "ABCD".indexOf(l);
    return i >= 0 ? ["أ", "ب", "ج", "د"][i] : "—";
  }

  ["qSearch", "qGrade", "qUnit", "qActive"].forEach(function (id) {
    $(id).addEventListener("input", renderQuestions);
    $(id).addEventListener("change", renderQuestions);
  });

  function openQuestion(q) {
    S.editing = q || null;
    $("qModalTitle").textContent = q ? ("تعديل سؤال #" + q.id) : "سؤال جديد";
    $("fGrade").value = q ? q.grade : ($("qGrade").value || "");
    $("fSubject").value = q ? q.subject : "";
    $("fUnit").value = q ? q.unit : ($("qUnit").value || "");
    $("fModel").value = q ? q.model : "";
    $("fText").value = q ? q.text : "";
    $("fA").value = q ? q.options[0] : "";
    $("fB").value = q ? q.options[1] : "";
    $("fC").value = q ? q.options[2] : "";
    $("fD").value = q ? q.options[3] : "";
    $("fCorrect").value = q && q.correct ? q.correct : "A";
    $("fActive").value = q && !q.active ? "0" : "1";
    $("fExplain").value = q ? q.explain : "";
    $("qModalAlert").className = "alert";
    $("qModal").classList.add("on");
  }
  function closeQuestion() { $("qModal").classList.remove("on"); }

  $("qAddBtn").addEventListener("click", function () { openQuestion(null); });
  $("qModalClose").addEventListener("click", closeQuestion);
  $("qCancelBtn").addEventListener("click", closeQuestion);

  $("qSaveBtn").addEventListener("click", function () {
    var d = {
      id: S.editing ? S.editing.id : "",
      grade: $("fGrade").value.trim(), subject: $("fSubject").value.trim(),
      unit: $("fUnit").value.trim(), model: $("fModel").value.trim(),
      text: $("fText").value.trim(),
      a: $("fA").value.trim(), b: $("fB").value.trim(),
      c: $("fC").value.trim(), d: $("fD").value.trim(),
      correct: $("fCorrect").value, explain: $("fExplain").value.trim(),
      active: $("fActive").value === "1"
    };
    if (!d.text) { alertBox("qModalAlert", "نص السؤال مطلوب."); return; }
    if (!d.a || !d.b) { alertBox("qModalAlert", "لازم اختيارين على الأقل (أ و ب)."); return; }
    var btn = $("qSaveBtn"); btn.disabled = true;
    api("admin_save_question", { token: token, question: JSON.stringify(d) }).then(function () {
      btn.disabled = false;
      closeQuestion();
      refreshAll();
      alertBox("qAlert", "اتحفظ.", true);
    }).catch(function (e) {
      btn.disabled = false;
      if (!guard(e)) alertBox("qModalAlert", e.message);
    });
  });

  function toggleQuestion(q) {
    var goingOff = q.active;
    if (goingOff && !confirm("إيقاف السؤال ده؟ مش هيظهر في أي امتحان جديد.")) return;
    api("admin_delete_question", { token: token, id: q.id }).then(function () {
      refreshAll();
      alertBox("qAlert", goingOff ? "السؤال اتوقف." : "السؤال اترجع مفعّل.", true);
    }).catch(function (e) { if (!guard(e)) alertBox("qAlert", e.message); });
  }

  /* ---------------- الاستيراد بالجملة ---------------- */
  $("qImportBtn").addEventListener("click", function () {
    $("impText").value = "";
    $("impInfo").textContent = "";
    $("impModalAlert").className = "alert";
    $("impModal").classList.add("on");
  });
  $("impClose").addEventListener("click", function () { $("impModal").classList.remove("on"); });

  $("impGo").addEventListener("click", function () {
    var raw = ($("impText").value || "").replace(/\r/g, "").split("\n").filter(function (l) { return l.trim(); });
    if (!raw.length) { alertBox("impModalAlert", "مفيش حاجة ملزوقة."); return; }
    var rows = raw.map(function (line) {
      var c = line.split("\t");
      while (c.length < 11) c.push("");
      return {
        grade: (c[0] || "").trim(), subject: (c[1] || "").trim(), unit: (c[2] || "").trim(),
        model: (c[3] || "").trim(), text: (c[4] || "").trim(),
        a: (c[5] || "").trim(), b: (c[6] || "").trim(), c: (c[7] || "").trim(), d: (c[8] || "").trim(),
        correct: (c[9] || "").trim(), explain: (c[10] || "").trim()
      };
    });
    var total = 0, skipped = [], chunks = [];
    var cur = [], curLen = 0;
    rows.forEach(function (r) {
      var len = encodeURIComponent(JSON.stringify(r)).length;
      if (cur.length && (curLen + len > 4000 || cur.length >= 10)) { chunks.push(cur); cur = []; curLen = 0; }
      cur.push(r); curLen += len;
    });
    if (cur.length) chunks.push(cur);
    var btn = $("impGo"); btn.disabled = true;
    $("impInfo").textContent = "بناستورد...";
    (function next() {
      var chunk = chunks.shift();
      if (!chunk) {
        btn.disabled = false;
        $("impInfo").textContent = "تم إضافة " + total + " سؤال" + (skipped.length ? " · اتجاهل " + skipped.length + " صف ناقص" : "");
        alertBox("impModalAlert", "خلص الاستيراد. اتضاف " + total + " سؤال.", true);
        refreshAll();
        return;
      }
      api("admin_import", { token: token, rows: JSON.stringify(chunk) }).then(function (d) {
        total += d.added || 0;
        skipped = skipped.concat(d.skipped || []);
        $("impInfo").textContent = "اتضاف " + total + "...";
        next();
      }).catch(function (e) {
        btn.disabled = false;
        $("impInfo").textContent = "";
        if (!guard(e)) alertBox("impModalAlert", e.message);
      });
    })();
  });

  /* ---------------- الامتحانات ---------------- */
  function studentUrl(code) {
    try { return new URL("./index.html?exam=" + encodeURIComponent(code), location.href).href; }
    catch (e) { return "index.html?exam=" + code; }
  }

  function renderExams() {
    var body = $("eBody");
    body.innerHTML = "";
    S.exams.forEach(function (x) {
      var pool = S.questions.filter(function (q) {
        if (!q.active || !q.correct) return false;
        if (x.grade && q.grade !== x.grade) return false;
        if (x.subject && q.subject !== x.subject) return false;
        if (x.unit && q.unit !== x.unit) return false;
        if (x.model && q.model !== x.model) return false;
        return true;
      }).length;
      var tr = document.createElement("tr");
      tr.innerHTML =
        '<td class="code">' + esc(x.code) + "</td>" +
        "<td>" + esc(x.title) + "</td>" +
        "<td>" + esc(x.grade) + "</td>" +
        "<td>" + esc(x.unit) + "</td>" +
        "<td>" + x.count + (pool < x.count ? ' <span class="pill fail">البنك ' + pool + "</span>" : "") + "</td>" +
        "<td>" + x.minutes + " د</td>" +
        "<td>" + (x.open ? '<span class="pill on">مفتوح</span>' : '<span class="pill off">مغلق</span>') + "</td>";
      var tdLink = document.createElement("td");
      var cp = document.createElement("button");
      cp.className = "btn ghost sm"; cp.textContent = "نسخ اللينك";
      cp.addEventListener("click", function () {
        var url = studentUrl(x.code);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () { alertBox("eAlert", "اللينك اتنسخ.", true); },
            function () { prompt("انسخ اللينك:", url); });
        } else { prompt("انسخ اللينك:", url); }
      });
      tdLink.appendChild(cp);
      tr.appendChild(tdLink);
      var td = document.createElement("td");
      td.style.whiteSpace = "nowrap";
      var ed = document.createElement("button");
      ed.className = "btn ghost sm"; ed.textContent = "تعديل";
      ed.addEventListener("click", function () { openExam(x); });
      var tog = document.createElement("button");
      tog.className = "btn ghost sm"; tog.style.marginInlineStart = "6px";
      tog.textContent = x.open ? "قفل" : "فتح";
      tog.addEventListener("click", function () { toggleExam(x); });
      td.appendChild(ed); td.appendChild(tog);
      tr.appendChild(td);
      body.appendChild(tr);
    });
  }

  function fillExamFilter() {
    var el = $("rExam");
    var cur = el.value;
    el.innerHTML = '<option value="">كل الامتحانات</option>';
    S.exams.forEach(function (x) {
      var o = document.createElement("option");
      o.value = x.code; o.textContent = x.title + " (" + x.code + ")";
      el.appendChild(o);
    });
    if (cur) el.value = cur;
  }

  function openExam(x) {
    S.editingExam = x || null;
    $("eModalTitle").textContent = x ? ("تعديل امتحان " + x.code) : "امتحان جديد";
    $("xCode").value = x ? x.code : "";
    $("xCode").disabled = !!x;
    $("xTitle").value = x ? x.title : "";
    $("xGrade").value = x ? x.grade : "";
    $("xSubject").value = x ? x.subject : "";
    $("xUnit").value = x ? x.unit : "";
    $("xModel").value = x ? x.model : "";
    $("xCount").value = x ? x.count : 20;
    $("xPass").value = x ? x.pass : 12;
    $("xMinutes").value = x ? x.minutes : 30;
    $("xOpen").value = x && !x.open ? "0" : "1";
    $("xShow").value = x && x.showAnswers === false ? "0" : "1";
    $("xShuffle").value = x && x.shuffle === false ? "0" : "1";
    $("eModalAlert").className = "alert";
    $("xPool").textContent = "";
    $("eModal").classList.add("on");
  }
  function closeExam() { $("eModal").classList.remove("on"); }

  $("eAddBtn").addEventListener("click", function () { openExam(null); });
  $("eModalClose").addEventListener("click", closeExam);
  $("xCancelBtn").addEventListener("click", closeExam);

  $("xSaveBtn").addEventListener("click", function () {
    var d = {
      code: $("xCode").value.trim(), title: $("xTitle").value.trim(),
      grade: $("xGrade").value.trim(), subject: $("xSubject").value.trim(),
      unit: $("xUnit").value.trim(), model: $("xModel").value.trim(),
      count: Number($("xCount").value) || 20,
      pass: Number($("xPass").value) || 0,
      minutes: Number($("xMinutes").value) || 30,
      open: $("xOpen").value === "1",
      showAnswers: $("xShow").value === "1",
      shuffle: $("xShuffle").value === "1"
    };
    if (!d.code) { alertBox("eModalAlert", "كود الامتحان مطلوب."); return; }
    if (!d.title) { alertBox("eModalAlert", "عنوان الامتحان مطلوب."); return; }
    var btn = $("xSaveBtn"); btn.disabled = true;
    api("admin_save_exam", { token: token, exam: JSON.stringify(d) }).then(function () {
      btn.disabled = false;
      closeExam();
      refreshAll();
      alertBox("eAlert", "الامتحان اتحفظ. الكود: " + d.code, true);
    }).catch(function (e) {
      btn.disabled = false;
      if (!guard(e)) alertBox("eModalAlert", e.message);
    });
  });

  function toggleExam(x) {
    var d = { code: x.code, title: x.title, grade: x.grade, subject: x.subject, unit: x.unit, model: x.model,
      count: x.count, pass: x.pass, minutes: x.minutes, open: !x.open,
      showAnswers: x.showAnswers, shuffle: x.shuffle };
    api("admin_save_exam", { token: token, exam: JSON.stringify(d) }).then(function () {
      refreshAll();
      alertBox("eAlert", x.open ? "الامتحان اتقفل." : "الامتحان اتفتح.", true);
    }).catch(function (e) { if (!guard(e)) alertBox("eAlert", e.message); });
  }

  /* ---------------- النتائج ---------------- */
  function loadResults() {
    var code = $("rExam").value || "";
    api("admin_results", { token: token, code: code }).then(function (d) {
      S.results = d.results || [];
      var st = d.stats || { attempts: 0, average: 0, passRate: 0 };
      $("rStats").innerHTML =
        '<div class="stat"><b>' + st.attempts + "</b><span>محاولة</span></div>" +
        '<div class="stat"><b>' + st.average + "%</b><span>متوسط النسبة</span></div>" +
        '<div class="stat"><b>' + st.passRate + "%</b><span>نسبة النجاح</span></div>" +
        '<div class="stat"><b>' + S.results.filter(function (r) { return r.passed === "ناجح"; }).length + "</b><span>ناجح</span></div>";
      var body = $("rBody");
      body.innerHTML = "";
      if (!S.results.length) {
        body.innerHTML = '<tr><td colspan="8" class="muted">مفيش نتايج لحد الآن.</td></tr>';
      }
      S.results.forEach(function (r) {
        var tr = document.createElement("tr");
        tr.innerHTML =
          "<td>" + esc(r.when) + "</td>" +
          "<td>" + esc(r.title || r.code) + "</td>" +
          "<td>" + esc(r.student) + "</td>" +
          "<td>" + esc(r.grade) + "</td>" +
          "<td>" + r.score + " / " + r.total + "</td>" +
          "<td>" + r.percent + "%</td>" +
          '<td><span class="pill ' + (r.passed === "ناجح" ? "pass" : "fail") + '">' + esc(r.passed) + "</span></td>" +
          "<td>" + fmtSec(r.seconds) + "</td>";
        body.appendChild(tr);
      });
    }).catch(function (e) { if (!guard(e)) alertBox("eAlert", e.message); });
  }

  function fmtSec(s) {
    s = Number(s) || 0;
    var m = Math.floor(s / 60), r = s % 60;
    return m + " د " + r + " ث";
  }

  $("rRefreshBtn").addEventListener("click", loadResults);
  $("rExam").addEventListener("change", loadResults);

  $("rExportBtn").addEventListener("click", function () {
    if (!S.results.length) { alertBox("eAlert", "مفيش نتايج تتصدر."); return; }
    var lines = [["التاريخ", "الكود", "الامتحان", "الطالب", "الصف", "الدرجة", "من", "النسبة", "الحالة", "الوقت (ثانية)"]];
    S.results.forEach(function (r) {
      lines.push([r.when, r.code, r.title, r.student, r.grade, r.score, r.total, r.percent, r.passed, r.seconds]);
    });
    var csv = "\ufeff" + lines.map(function (row) {
      return row.map(function (c) {
        var s = String(c == null ? "" : c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\r\n");
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "نتائج-إفهم-كود-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  });

  /* ---------------- الإعدادات ---------------- */
  function fillSettings(s) {
    $("sPlatform").value = s.platform_name || "";
    $("sTeacher").value = s.teacher_name || "";
    $("sPhone").value = s.teacher_phone || "";
    $("sTitle").value = s.teacher_title || "";
    $("sWelcome").value = s.welcome || "";
  }

  $("sSaveBtn").addEventListener("click", function () {
    var d = {
      platform_name: $("sPlatform").value.trim(),
      teacher_name: $("sTeacher").value.trim(),
      teacher_phone: $("sPhone").value.trim(),
      teacher_title: $("sTitle").value.trim(),
      welcome: $("sWelcome").value.trim()
    };
    var btn = $("sSaveBtn"); btn.disabled = true;
    api("admin_save_settings", { token: token, settings: JSON.stringify(d) }).then(function () {
      btn.disabled = false;
      alertBox("sAlert", "اتحفظ. هتشوفه في صفحة الطالب.", true);
    }).catch(function (e) {
      btn.disabled = false;
      if (!guard(e)) alertBox("sAlert", e.message);
    });
  });

  $("pSaveBtn").addEventListener("click", function () {
    var a = $("pNew").value || "", b = $("pNew2").value || "";
    if (a.length < 4) { alertBox("pAlert", "كلمة السر قصيرة."); return; }
    if (a !== b) { alertBox("pAlert", "كلمتين السر مش زي بعض."); return; }
    var hash = sha256(a);
    var btn = $("pSaveBtn"); btn.disabled = true;
    api("admin_change_password", { token: token, hash: hash }).then(function (d) {
      btn.disabled = false;
      saveToken(d.token);
      $("pNew").value = ""; $("pNew2").value = "";
      alertBox("pAlert", "كلمة السر اتغيرت.", true);
    }).catch(function (e) {
      btn.disabled = false;
      if (!guard(e)) alertBox("pAlert", e.message);
    });
  });

  /* ---------------- إقلاع ---------------- */
  boot();
})();
