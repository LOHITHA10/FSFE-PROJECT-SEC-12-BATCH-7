/*
  SkyCheck: main script.

  Flow: 1 Find booking -> 2 Trip and passengers -> 3 Details -> 4 Seats and lounge
        -> 5 Review -> 6 Boarding passes

  Data comes from BOOKINGS, CARDS and LOUNGES in bookings.js.
  QR codes come from qrcode.js.
*/
(function () {
  "use strict";

  // ---------- Settings ----------
  const OPEN_HOURS = 48;                                   // check-in opens 48 hours before departure
  const CLOSE_MINUTES = { domestic: 60, international: 120 }; // and closes this many minutes before
  const BOARDING_BEFORE = 45;                              // boarding starts 45 minutes before departure
  const STORE_KEY = "skycheck_v2";
  const SVG_NS = "http://www.w3.org/2000/svg";

  // ---------- Small helpers ----------
  const $ = function (id) { return document.getElementById(id); };

  // Build elements with textContent so passenger text can never inject HTML.
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) { node.className = cls; }
    if (text !== undefined && text !== null) { node.textContent = text; }
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "ico");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(SVG_NS, "use");
    use.setAttribute("href", "#i-" + name);
    svg.appendChild(use);
    return svg;
  }

  function fmtDate(d) {
    return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  function fmtTime(d) {
    return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  }
  function rupees(n) { return "₹" + n.toLocaleString("en-IN"); }
  function terminalName(t) { return t.replace("T", "Terminal "); }

  function initials(name) {
    const parts = name.trim().split(/\s+/);
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  }

  let toastTimer = null;
  function toast(message) {
    const t = $("toast");
    t.textContent = message;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 4500);
  }

  // ---------- Saved check-ins ----------
  // Kept in memory and in localStorage so a page refresh does not undo a check-in.
  // Only the LAST 4 characters of IDs and cards are ever stored.
  let store = loadStore();

  function loadStore() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY));
      if (saved && saved.checkins) { return saved; }
    } catch (e) { /* ignore */ }
    return { checkins: {}, paid: {} };
  }
  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
    catch (e) { /* storage blocked: keep working from memory */ }
  }

  // ---------- State ----------
  let booking = null;     // the booking found in step 1
  let draft = null;       // what the passenger has chosen so far
  let activePax = null;   // passenger currently being seated
  let countdownTimer = null;

  function newDraft(b) {
    const rec = store.checkins[b.pnr];
    const contact = rec && rec.contact ? rec.contact : b.contact;
    return {
      selected: [],
      contact: { phone: contact.phone, email: contact.email },
      pax: {},
      seatsReady: false,
      lounge: { holder: null, cardId: "none", last4: "" },
      services: { board: false, fast: false, assist: false }
    };
  }

  function adults(b) {
    const list = [];
    b.passengers.forEach(function (p, i) { if (p.type !== "Infant") { list.push(i); } });
    return list;
  }
  function record(b) { return store.checkins[b.pnr] || null; }
  function isChecked(b, i) {
    const rec = record(b);
    return !!(rec && rec.passengers && rec.passengers[i]);
  }
  function allChecked(b) { return adults(b).every(function (i) { return isChecked(b, i); }); }

  // ---------- Live countdown ----------
  function tick() {
    if (!booking) { return; }
    const total = Math.floor((booking.departure - Date.now()) / 1000);
    let text = "Departed";
    if (total > 0) {
      const d = Math.floor(total / 86400);
      const h = Math.floor((total % 86400) / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      text = (d > 0 ? d + "d " : "") + h + "h " + m + "m " + s + "s";
    }
    document.querySelectorAll(".js-countdown").forEach(function (node) { node.textContent = text; });
  }
  function startCountdown() {
    stopCountdown();
    tick();
    countdownTimer = setInterval(tick, 1000);
  }
  function stopCountdown() {
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  }

  // ---------- Takeoff animation ----------
  function playTakeoff() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { return; }
    const plane = $("takeoff");
    plane.classList.remove("go");
    void plane.offsetWidth; // restart the animation
    plane.classList.add("go");
  }
  $("takeoff").addEventListener("animationend", function () { this.classList.remove("go"); });

  // ---------- Showing one step at a time ----------
  function goTo(n) {
    for (let i = 1; i <= 6; i++) { $("step" + i).hidden = (i !== n); }

    document.querySelectorAll("#stepper li").forEach(function (li, index) {
      const step = index + 1;
      li.classList.toggle("current", step === n);
      li.classList.toggle("done", step < n);
      if (step === n) { li.setAttribute("aria-current", "step"); }
      else { li.removeAttribute("aria-current"); }
    });

    const showSummary = !!booking && n >= 2 && n <= 5;
    $("summary").hidden = !showSummary;
    $("layout").classList.toggle("has-summary", showSummary);
    if (showSummary) { renderSummary(); }
    if (n === 1) { stopCountdown(); }

    const heading = $("step" + n).querySelector("h2");
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
    $("checkin").scrollIntoView({ block: "start" });
  }

  // ---------- Validation helpers ----------
  function setError(inputId, errorId, message) {
    const input = $(inputId);
    $(errorId).textContent = message;
    if (message) { input.setAttribute("aria-invalid", "true"); }
    else { input.removeAttribute("aria-invalid"); }
    return !message; // true when the field is valid
  }
  function clearErrors(root) {
    root.querySelectorAll(".error").forEach(function (p) { p.textContent = ""; });
    root.querySelectorAll("[aria-invalid]").forEach(function (i) { i.removeAttribute("aria-invalid"); });
  }

  // ---------- Check-in window rules ----------
  // Returns "assist", "payment", "done", "notopen", "closed" or "open"
  function windowStatus(b) {
    if (b.specialAssistance) { return "assist"; }
    if (b.paymentPending && !store.paid[b.pnr]) { return "payment"; }
    if (allChecked(b)) { return "done"; }
    const minutesLeft = (b.departure - Date.now()) / 60000;
    if (minutesLeft > OPEN_HOURS * 60) { return "notopen"; }
    if (minutesLeft < closeMinutes(b)) { return "closed"; }
    return "open";
  }
  function closeMinutes(b) { return b.international ? CLOSE_MINUTES.international : CLOSE_MINUTES.domestic; }

  // =====================================================
  // STEP 1: Find the booking
  // =====================================================
  function mode() { return $("modeTicket").checked ? "ticket" : "pnr"; }

  document.querySelectorAll('input[name="mode"]').forEach(function (radio) {
    radio.addEventListener("change", function () {
      const ticket = mode() === "ticket";
      $("idLabel").textContent = ticket ? "E-ticket number" : "Booking reference (PNR)";
      $("pnr").placeholder = ticket ? "13 digits, e.g. 098-2145678901" : "e.g. ABC123";
      $("pnr").value = "";
      clearErrors($("lookupForm"));
      $("lookupError").textContent = "";
    });
  });

  $("pnr").addEventListener("input", function () {
    if (mode() === "pnr") {
      // Capital letters and numbers only, at most 6 characters (also fixes pasted text)
      this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    } else {
      this.value = this.value.replace(/[^0-9-]/g, "").slice(0, 14);
    }
  });

  $("lookupForm").addEventListener("submit", function (event) {
    event.preventDefault();
    $("lookupError").textContent = "";

    const byTicket = mode() === "ticket";
    const raw = $("pnr").value.trim();
    const key = byTicket ? raw.replace(/\D/g, "") : raw.toUpperCase();
    const lastName = $("lastName").value.trim();

    // 1. Validate the format
    let idMessage = "";
    if (byTicket) {
      idMessage = raw === "" ? "Enter your e-ticket number."
        : key.length !== 13 ? "An e-ticket number has 13 digits." : "";
    } else {
      idMessage = key === "" ? "Enter your PNR."
        : !/^[A-Z0-9]{6}$/.test(key) ? "A PNR has exactly 6 letters or numbers." : "";
    }
    let ok = setError("pnr", "pnrError", idMessage);
    ok = setError("lastName", "lastNameError",
      lastName === "" ? "Enter your last name."
      : !/^[A-Za-z][A-Za-z' -]{1,}$/.test(lastName) ? "Use letters only (at least 2)." : "") && ok;
    if (!ok) { return; }

    // 2. Search the booking data (last name is not case-sensitive)
    const found = BOOKINGS.find(function (b) {
      const idMatch = byTicket ? b.ticket.replace(/\D/g, "") === key : b.pnr === key;
      return idMatch && b.lastName.toLowerCase() === lastName.toLowerCase();
    });

    if (!found) {
      $("lookupError").textContent = "No booking found for these details. Check your " +
        (byTicket ? "e-ticket number" : "PNR") + " and last name.";
      return;
    }
    showTrip(found);
  });

  // Demo table (built from BOOKINGS so it always matches the data)
  (function buildDemoTable() {
    const tbody = $("demoTable").querySelector("tbody");
    BOOKINGS.forEach(function (b) {
      const row = el("tr");
      [b.pnr, b.ticket, b.lastName, b.demo].forEach(function (text) { row.appendChild(el("td", null, text)); });
      tbody.appendChild(row);
    });
  })();

  $("resetDemo").addEventListener("click", function () {
    store = { checkins: {}, paid: {} };
    saveStore();
    toast("Demo check-ins cleared.");
  });

  // =====================================================
  // STEP 2: Trip and passengers
  // =====================================================
  function showTrip(b) {
    booking = b;
    draft = newDraft(b);
    activePax = null;

    (function () {
      const hr = new Date().getHours();
      const part = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
      $("greet").textContent = part + ", " + b.passengers[0].name + ". Your journey to " + b.toCity + " awaits.";
    })();
    $("fFrom").textContent = b.fromCode;
    $("fFromCity").textContent = b.fromCity;
    $("fTo").textContent = b.toCode;
    $("fToCity").textContent = b.toCity;
    $("fFlight").textContent = b.flight;
    $("fDate").textContent = fmtDate(b.departure);
    $("fTime").textContent = fmtTime(b.departure);
    $("fTerminal").textContent = b.terminal;
    $("fPnr").textContent = b.pnr;
    $("fType").textContent = b.international ? "International" : "Domestic";
    $("paxError").textContent = "";

    const status = windowStatus(b);
    const notice = $("windowMsg");
    const cont = $("continueBtn");
    cont.hidden = false;
    cont.textContent = "Continue";
    $("payBtn").hidden = true;

    if (status === "open") {
      const some = adults(b).some(function (i) { return isChecked(b, i); });
      notice.className = "notice open";
      notice.textContent = "Check-in is open. It closes " + closeMinutes(b) + " minutes before departure (" +
        (b.international ? "international" : "domestic") + " flight)." +
        (some ? " Some passengers are already checked in." : "");
    } else if (status === "notopen") {
      const opens = new Date(b.departure.getTime() - OPEN_HOURS * 3600000);
      notice.className = "notice warn";
      notice.textContent = "Check-in is not open yet. It opens " + OPEN_HOURS + " hours before departure, on " +
        fmtDate(opens) + " at " + fmtTime(opens) + ".";
      cont.hidden = true;
    } else if (status === "closed") {
      notice.className = "notice closed";
      notice.textContent = "Online check-in is closed for this flight. Please go to the airport check-in counter.";
      cont.hidden = true;
    } else if (status === "assist") {
      notice.className = "notice info";
      notice.textContent = "This booking has a special assistance request. These passengers must check in at the airline counter at the airport.";
      cont.hidden = true;
    } else if (status === "payment") {
      notice.className = "notice warn";
      notice.textContent = "There is a pending payment on this booking. Please clear it before you check in.";
      cont.hidden = true;
      $("payBtn").hidden = false;
    } else { // done
      notice.className = "notice open";
      notice.textContent = "All passengers on this booking are checked in.";
      cont.textContent = "View boarding passes";
    }

    renderPaxList(b, status);
    goTo(2);
    startCountdown();
  }

  function renderPaxList(b, status) {
    const list = $("paxList");
    list.innerHTML = "";
    $("paxHint").textContent = status === "open" ? "Select the passengers you want to check in now." : "Passengers on this booking.";

    b.passengers.forEach(function (p, i) {
      const li = el("li");

      if (p.type === "Infant") {
        li.className = "off";
        const left = el("div");
        left.appendChild(el("strong", null, p.name));
        left.appendChild(el("span", "meta", "  Infant, travels with " + b.passengers[p.infantOf].name));
        li.appendChild(left);
        li.appendChild(isChecked(b, p.infantOf) ? el("span", "chip ok", "Checked in") : el("span", "chip gold", "Checked in with adult"));
        list.appendChild(li);
        return;
      }

      if (isChecked(b, i)) {
        li.className = "off";
        const left = el("div");
        left.appendChild(el("strong", null, p.name));
        left.appendChild(el("span", "meta", "  " + p.type));
        li.appendChild(left);
        li.appendChild(el("span", "chip ok", "Checked in"));
      } else {
        const label = el("label");
        label.htmlFor = "pax-" + i;
        const box = el("input");
        box.type = "checkbox";
        box.id = "pax-" + i;
        box.value = String(i);
        box.checked = (status === "open");
        box.disabled = (status !== "open");
        label.appendChild(box);
        const text = el("span");
        text.appendChild(el("span", null, p.name));
        text.appendChild(el("span", "meta", "  " + p.type));
        label.appendChild(text);
        li.appendChild(label);
        li.appendChild(el("span", "chip later", "Not checked in"));
      }
      list.appendChild(li);
    });
  }

  $("back2").addEventListener("click", function () { goTo(1); });

  $("payBtn").addEventListener("click", function () {
    store.paid[booking.pnr] = true;
    saveStore();
    toast("Payment received (demo). You can check in now.");
    showTrip(booking);
  });

  $("continueBtn").addEventListener("click", function () {
    if (windowStatus(booking) === "done") { showPasses(false); return; }

    const chosen = [];
    document.querySelectorAll('#paxList input[type="checkbox"]').forEach(function (box) {
      if (box.checked) { chosen.push(Number(box.value)); }
    });
    if (chosen.length === 0) {
      $("paxError").textContent = "Select at least one passenger.";
      return;
    }
    $("paxError").textContent = "";
    draft.selected = chosen;
    chosen.forEach(function (i) {
      if (!draft.pax[i]) {
        draft.pax[i] = {
          idType: "Aadhaar", idNumber: "", passport: "", nation: "India", expiry: "",
          bags: "0", meal: "No preference", seat: booking.passengers[i].seat || ""
        };
      }
    });
    draft.seatsReady = false;
    showDetails();
  });

  // =====================================================
  // STEP 3: Passenger details
  // =====================================================
  function mkSelect(id, options, value) {
    const select = el("select");
    select.id = id;
    options.forEach(function (o) {
      const option = el("option", null, o.label || o);
      option.value = o.value !== undefined ? o.value : (o.label || o);
      select.appendChild(option);
    });
    select.value = value;
    return select;
  }
  function mkField(labelText, control, errorId) {
    const wrap = el("div", "field");
    const label = el("label", null, labelText);
    label.htmlFor = control.id;
    wrap.appendChild(label);
    wrap.appendChild(control);
    if (errorId) {
      const err = el("p", "error");
      err.id = errorId;
      err.setAttribute("role", "alert");
      control.setAttribute("aria-describedby", errorId);
      wrap.appendChild(err);
    }
    return wrap;
  }
  function mkInput(id, type, placeholder, value, maxlength) {
    const input = el("input");
    input.id = id;
    input.type = type;
    input.autocomplete = "off";
    if (placeholder) { input.placeholder = placeholder; }
    if (maxlength) { input.maxLength = maxlength; }
    input.value = value || "";
    return input;
  }

  function buildPaxCard(i) {
    const p = booking.passengers[i];
    const d = draft.pax[i];
    const card = el("fieldset", "paxcard");
    const legend = el("legend", null, p.name);
    legend.appendChild(el("span", null, p.type));
    card.appendChild(legend);

    if (booking.international) {
      const row = el("div", "grid-3");
      row.appendChild(mkField("Passport number", mkInput("passport-" + i, "text", "e.g. N1234567", d.passport, 9), "passportError-" + i));
      row.appendChild(mkField("Nationality", mkSelect("nation-" + i, ["India", "United Arab Emirates", "United States", "United Kingdom", "Other"], d.nation)));
      row.appendChild(mkField("Passport expiry", mkInput("expiry-" + i, "date", "", d.expiry), "expiryError-" + i));
      card.appendChild(row);
    } else {
      const row = el("div", "grid-2");
      row.appendChild(mkField("ID document", mkSelect("idType-" + i, ["Aadhaar", "Passport", "Driving licence", "Voter ID"], d.idType)));
      row.appendChild(mkField("ID number", mkInput("idNumber-" + i, "text", "", d.idNumber, 20), "idError-" + i));
      card.appendChild(row);
    }

    const extras = el("div", "grid-2");
    extras.appendChild(mkField("Checked bags", mkSelect("bags-" + i, [
      { value: "0", label: "No checked bag" }, { value: "1", label: "1 bag" }, { value: "2", label: "2 bags" }
    ], d.bags)));
    extras.appendChild(mkField("Meal preference", mkSelect("meal-" + i, ["No preference", "Vegetarian", "Non-vegetarian", "Jain"], d.meal)));
    card.appendChild(extras);
    return card;
  }

  function showDetails() {
    clearErrors($("detailsForm"));
    $("phone").value = draft.contact.phone;
    $("email").value = draft.contact.email;
    const box = $("paxCards");
    box.innerHTML = "";
    draft.selected.forEach(function (i) { box.appendChild(buildPaxCard(i)); });
    goTo(3);
  }

  $("phone").addEventListener("input", function () { this.value = this.value.replace(/\D/g, ""); });
  $("back3").addEventListener("click", function () { goTo(2); });

  function addMonths(date, months) {
    const d = new Date(date.getTime());
    d.setMonth(d.getMonth() + months);
    return d;
  }

  $("detailsForm").addEventListener("submit", function (event) {
    event.preventDefault();
    const phone = $("phone").value.trim();
    const email = $("email").value.trim();

    let ok = setError("phone", "phoneError",
      phone === "" ? "Enter your mobile number."
      : !/^[6-9]\d{9}$/.test(phone) ? "Enter a valid 10-digit mobile number." : "");
    ok = setError("email", "emailError",
      email === "" ? "Enter your email."
      : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? "Enter a valid email address." : "") && ok;

    draft.selected.forEach(function (i) {
      const d = draft.pax[i];
      d.bags = $("bags-" + i).value;
      d.meal = $("meal-" + i).value;

      if (booking.international) {
        const number = $("passport-" + i).value.trim();
        const expiry = $("expiry-" + i).value;
        d.passport = number;
        d.nation = $("nation-" + i).value;
        d.expiry = expiry;
        ok = setError("passport-" + i, "passportError-" + i,
          number === "" ? "Enter the passport number."
          : !/^[A-Za-z0-9]{6,9}$/.test(number) ? "Passport number has 6 to 9 letters or numbers." : "") && ok;

        let expiryMessage = "";
        if (expiry === "") { expiryMessage = "Enter the passport expiry date."; }
        else if (new Date(expiry + "T00:00:00") < addMonths(booking.departure, 6)) {
          expiryMessage = "The passport must be valid for at least 6 months after your travel date.";
        }
        ok = setError("expiry-" + i, "expiryError-" + i, expiryMessage) && ok;
      } else {
        const number = $("idNumber-" + i).value.trim();
        d.idType = $("idType-" + i).value;
        d.idNumber = number;
        ok = setError("idNumber-" + i, "idError-" + i,
          number === "" ? "Enter the ID number."
          : !/^[A-Za-z0-9]{6,20}$/.test(number) ? "ID number must be 6 to 20 letters or numbers." : "") && ok;
      }
    });

    if (!ok) { return; }
    draft.contact = { phone: phone, email: email };
    showSeats();
  });

  // =====================================================
  // STEP 4: Seats and lounge
  // =====================================================
  function unavailableSeats() {
    const set = new Set(TAKEN_SEATS);
    const rec = record(booking);
    if (rec) { Object.keys(rec.passengers).forEach(function (k) { set.add(rec.passengers[k].seat); }); }
    return set;
  }

  function ownerOf(seat) {
    for (let k = 0; k < draft.selected.length; k++) {
      if (draft.pax[draft.selected[k]].seat === seat) { return draft.selected[k]; }
    }
    return undefined;
  }

  function showSeats() {
    if (!draft.seatsReady) {
      const bad = unavailableSeats();
      const used = new Set();
      draft.selected.forEach(function (i) {
        const d = draft.pax[i];
        if (bad.has(d.seat) || used.has(d.seat)) { d.seat = ""; }
        if (d.seat) { used.add(d.seat); }
      });
      const unseated = draft.selected.filter(function (i) { return !draft.pax[i].seat; });
      activePax = unseated.length ? unseated[0] : draft.selected[0];
      draft.seatsReady = true;
      draft.lounge.holder = draft.selected[0];
    }
    if (draft.selected.indexOf(activePax) === -1) { activePax = draft.selected[0]; }
    initLounge();
    renderSeats();
    goTo(4);
  }

  function firstName(i) { return booking.passengers[i].name.split(" ")[0]; }

  function renderPills() {
    const box = $("seatPills");
    box.innerHTML = "";
    draft.selected.forEach(function (i) {
      const pill = el("button", "pill");
      pill.type = "button";
      pill.setAttribute("aria-pressed", i === activePax ? "true" : "false");
      pill.appendChild(el("span", null, booking.passengers[i].name));
      const seat = draft.pax[i].seat;
      pill.appendChild(el("span", "seatchip" + (seat ? " set" : ""), seat || "No seat"));
      pill.addEventListener("click", function () { activePax = i; renderSeats(); });
      box.appendChild(pill);
    });
  }

  function renderSeats() {
    renderPills();
    buildSeatMap();
    const seat = draft.pax[activePax].seat;
    $("seatNote").textContent = seat
      ? firstName(activePax) + ": seat " + seat
      : "Choose a seat for " + firstName(activePax);
    renderSummary();
  }

  function addCell(parent, className, text) { parent.appendChild(el("span", className, text)); }

  function buildSeatMap() {
    const map = $("seatMap");
    map.innerHTML = "";
    const unavailable = unavailableSeats();

    ["", "A", "B", "C", "", "D", "E", "F"].forEach(function (letter) { addCell(map, "colhead", letter); });

    for (let row = 10; row <= 18; row++) {
      addCell(map, "rowno", String(row));
      ["A", "B", "C", "", "D", "E", "F"].forEach(function (letter) {
        if (letter === "") { addCell(map, "aisle", ""); return; }
        const seat = row + letter;
        const extra = EXTRA_LEGROOM_ROWS.indexOf(row) !== -1;
        const owner = ownerOf(seat);
        const btn = el("button", "seat" + (extra ? " xl" : ""), letter);
        btn.type = "button";
        btn.dataset.seat = seat;

        let state = "available";
        if (owner === activePax) { btn.classList.add("selected"); state = "selected"; }
        else if (owner !== undefined) {
          btn.classList.add("other");
          btn.disabled = true;
          btn.textContent = initials(booking.passengers[owner].name);
          state = "taken by " + firstName(owner);
        } else if (unavailable.has(seat)) { btn.disabled = true; state = "taken"; }

        btn.setAttribute("aria-label", "Seat " + seat + (extra ? ", extra legroom" : "") + ", " + state);
        btn.setAttribute("aria-pressed", owner === activePax ? "true" : "false");
        btn.addEventListener("click", function () { chooseSeat(seat); });
        map.appendChild(btn);
      });
    }
  }

  function chooseSeat(seat) {
    const d = draft.pax[activePax];
    if (d.seat === seat) {
      d.seat = ""; // tapping your own seat again clears it
    } else {
      d.seat = seat;
      // move on to the next passenger who still needs a seat
      const n = draft.selected.length;
      const start = draft.selected.indexOf(activePax);
      for (let k = 1; k < n; k++) {
        const next = draft.selected[(start + k) % n];
        if (!draft.pax[next].seat) { activePax = next; break; }
      }
    }
    renderSeats();
  }

  // Give seats to everyone who has none. Try to keep a group together.
  function autoAssign() {
    const need = draft.selected.filter(function (i) { return !draft.pax[i].seat; });
    if (need.length === 0) { return 0; }
    const bad = unavailableSeats();
    const free = function (seat) { return !bad.has(seat) && ownerOf(seat) === undefined; };
    const rows = [12, 13, 14, 15, 16, 17, 18, 10, 11];
    let picked = null;

    if (need.length > 1) {
      outer:
      for (let r = 0; r < rows.length; r++) {
        const blocks = ["ABC", "DEF"];
        for (let b = 0; b < blocks.length; b++) {
          for (let s = 0; s + need.length <= 3; s++) {
            const seats = [];
            for (let k = 0; k < need.length; k++) { seats.push(rows[r] + blocks[b][s + k]); }
            if (seats.every(free)) { picked = seats; break outer; }
          }
        }
      }
    }
    if (!picked) {
      picked = [];
      rows.forEach(function (row) {
        "ABCDEF".split("").forEach(function (letter) {
          const seat = row + letter;
          if (picked.length < need.length && free(seat)) { picked.push(seat); }
        });
      });
    }
    need.forEach(function (i, k) { draft.pax[i].seat = picked[k] || ""; });
    return need.length;
  }

  $("autoSeat").addEventListener("click", function () {
    const count = autoAssign();
    toast(count ? "Seats assigned for " + count + (count === 1 ? " passenger." : " passengers.") : "Everyone already has a seat.");
    renderSeats();
  });

  $("back4").addEventListener("click", function () { showDetails(); });

  // ---------- Lounge access (demo cards) ----------
  let loungeReady = false;

  function initLounge() {
    if (!loungeReady) {
      CARDS.forEach(function (c) {
        const option = el("option", null, c.name);
        option.value = c.id;
        $("cardType").appendChild(option);
      });
      $("cardType").addEventListener("change", function () { draft.lounge.cardId = this.value; updateLounge(); });
      $("loungeHolder").addEventListener("change", function () { draft.lounge.holder = Number(this.value); updateLounge(); });
      $("cardLast4").addEventListener("input", function () {
        this.value = this.value.replace(/\D/g, "").slice(0, 4);
        draft.lounge.last4 = this.value;
      });
      [["svcBoard", "board"], ["svcFast", "fast"], ["svcAssist", "assist"]].forEach(function (x) {
        $(x[0]).addEventListener("change", function () { draft.services[x[1]] = this.checked; });
      });
      loungeReady = true;
    }
    const holder = $("loungeHolder");
    holder.innerHTML = "";
    draft.selected.forEach(function (i) {
      const option = el("option", null, booking.passengers[i].name);
      option.value = String(i);
      holder.appendChild(option);
    });
    if (draft.selected.indexOf(draft.lounge.holder) === -1) { draft.lounge.holder = draft.selected[0]; }
    holder.value = String(draft.lounge.holder);
    $("holderField").hidden = draft.selected.length < 2;
    $("cardType").value = draft.lounge.cardId;
    $("cardLast4").value = draft.lounge.last4;
    $("svcBoard").checked = draft.services.board; $("svcFast").checked = draft.services.fast; $("svcAssist").checked = draft.services.assist;
    updateLounge();
  }

  function quarterEnd(d) {
    const q = Math.floor(d.getMonth() / 3);
    return new Date(d.getFullYear(), q * 3 + 3, 0, 23, 59, 0);
  }

  // Decide what the chosen card gives at the departure airport.
  // Returns { status: "none" | "notEligible" | "applied", text, ... }
  function servicesList(sv) {
    const out = [];
    if (sv.board) { out.push("Priority boarding"); }
    if (sv.fast) { out.push("Fast-track security"); }
    if (sv.assist) { out.push("Bag and gate assistance"); }
    return out;
  }

  function loungeDecision(cardId, b) {
    const card = CARDS.find(function (c) { return c.id === cardId; });
    if (!card || card.id === "none") { return { status: "none", text: "" }; }
    if (!card.benefit) { return { status: "notEligible", text: "This card has no free lounge benefit." }; }
    if (card.spend < card.minSpend) {
      return { status: "notEligible", text: "Not eligible yet: you have spent " + rupees(card.spend) +
        " on this card this quarter and it needs " + rupees(card.minSpend) + "." };
    }
    if (card.left === 0) {
      return { status: "notEligible", text: "You have used all " + card.perQuarter + " free lounge visits for this quarter." };
    }
    const lounge = LOUNGES[b.fromCode];
    if (!lounge) { return { status: "notEligible", text: "There is no partner lounge at " + b.fromCity + "." }; }
    if (lounge.terminal !== b.terminal) {
      return { status: "notEligible", text: "The partner lounge is in " + terminalName(lounge.terminal) +
        " but your flight leaves from " + terminalName(b.terminal) + ". Lounge access works only in the departure terminal." };
    }
    return {
      status: "applied",
      lounge: lounge,
      card: card,
      validFrom: new Date(b.departure.getTime() - LOUNGE_HOURS_BEFORE * 3600000),
      validUntil: quarterEnd(b.departure),
      text: "Free lounge access: " + lounge.name + ", " + lounge.where + ". Uses 1 of your " + card.left +
        " free visits left this quarter. Entry opens " + LOUNGE_HOURS_BEFORE + " hours before departure; stay up to " +
        LOUNGE_STAY_HOURS + " hours."
    };
  }

  function updateLounge() {
    const box = $("loungeResult");
    $("cardField").hidden = (draft.lounge.cardId === "none");
    $("cardError").textContent = "";
    $("cardLast4").removeAttribute("aria-invalid");

    const d = loungeDecision(draft.lounge.cardId, booking);
    box.hidden = (d.status === "none");
    box.className = "notice " + (d.status === "applied" ? "open" : "warn");
    box.textContent = d.text;
    renderSummary();
  }

  function makeVoucher(seed) {
    let h1 = 2166136261, h2 = 5381;
    for (let k = 0; k < seed.length; k++) {
      const c = seed.charCodeAt(k);
      h1 ^= c; h1 = Math.imul(h1, 16777619) >>> 0;
      h2 = ((h2 << 5) + h2 + c) >>> 0;
    }
    const s = (h1.toString(36) + h2.toString(36) + "00000000000").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    return "SKL-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8, 12);
  }

  $("next4").addEventListener("click", function () {
    // Lounge: if a card is chosen, ask for its last 4 digits (never the full number)
    if (draft.lounge.cardId !== "none" && !/^\d{4}$/.test($("cardLast4").value)) {
      setError("cardLast4", "cardError", "Enter the last 4 digits of your card.");
      $("cardLast4").focus();
      return;
    }
    // Skipped seats are assigned automatically, like most airlines do
    const assigned = autoAssign();
    if (assigned) { toast("Seats assigned automatically for " + assigned + (assigned === 1 ? " passenger." : " passengers.")); }
    showReview();
  });

  // =====================================================
  // STEP 5: Review and declarations
  // =====================================================
  function reviewRow(key, value) {
    const row = el("div", "row");
    row.appendChild(el("span", "k", key));
    row.appendChild(el("span", "v", value));
    return row;
  }
  function reviewHead(title, goBack) {
    const row = el("div", "row head");
    row.appendChild(el("span", null, title));
    const btn = el("button", null, "Edit");
    btn.type = "button";
    btn.addEventListener("click", goBack);
    row.appendChild(btn);
    return row;
  }

  function showReview() {
    const body = $("reviewBody");
    body.innerHTML = "";

    draft.selected.forEach(function (i) {
      const d = draft.pax[i];
      const p = booking.passengers[i];
      const block = el("div", "review");
      block.appendChild(reviewHead(p.name + " (" + p.type + ")", showDetails));
      block.appendChild(reviewRow("Seat", d.seat));
      block.appendChild(reviewRow("Checked bags", d.bags === "0" ? "None" : d.bags));
      block.appendChild(reviewRow("Meal", d.meal));
      block.appendChild(reviewRow("Document", booking.international
        ? "Passport •••• " + d.passport.slice(-4) + ", " + d.nation
        : d.idType + " •••• " + d.idNumber.slice(-4)));
      body.appendChild(block);
    });

    const contact = el("div", "review");
    contact.appendChild(reviewHead("Contact", showDetails));
    contact.appendChild(reviewRow("Mobile", draft.contact.phone));
    contact.appendChild(reviewRow("Email", draft.contact.email));
    body.appendChild(contact);

    const decision = loungeDecision(draft.lounge.cardId, booking);
    const lounge = el("div", "review");
    lounge.appendChild(reviewHead("Lounge access", function () { goTo(4); }));
    if (decision.status === "applied") {
      lounge.appendChild(reviewRow("Lounge", decision.lounge.name + ", " + decision.lounge.where));
      lounge.appendChild(reviewRow("Cardholder", booking.passengers[draft.lounge.holder].name));
      lounge.appendChild(reviewRow("Card", decision.card.name + " •••• " + draft.lounge.last4));
    } else {
      lounge.appendChild(reviewRow("Lounge", decision.status === "none" ? "Not selected" : "Not applied. " + decision.text));
    }
    body.appendChild(lounge);

    const svcs = servicesList(draft.services);
    const svcBox = el("div", "review");
    svcBox.appendChild(reviewHead("Priority services", function () { goTo(4); }));
    svcBox.appendChild(reviewRow("Services", svcs.length ? svcs.join(", ") : "None selected"));
    body.appendChild(svcBox);

    $("dgAck").checked = false;
    $("termsAck").checked = false;
    $("visaAck").checked = false;
    $("visaField").hidden = !booking.international;
    $("ackError").textContent = "";
    goTo(5);
  }

  $("back5").addEventListener("click", function () { goTo(4); });

  $("completeBtn").addEventListener("click", function () {
    const needed = $("dgAck").checked && $("termsAck").checked && (!booking.international || $("visaAck").checked);
    if (!needed) {
      $("ackError").textContent = "Please accept all the declarations to complete check-in.";
      return;
    }
    $("ackError").textContent = "";

    const b = booking;
    const rec = store.checkins[b.pnr] || { passengers: {}, contact: {}, lounge: null, international: b.international };
    const now = new Date().toISOString();

    draft.selected.forEach(function (i) {
      const d = draft.pax[i];
      rec.passengers[i] = {
        seat: d.seat,
        bags: d.bags,
        meal: d.meal,
        doc: b.international ? "Passport •••• " + d.passport.slice(-4) : d.idType + " •••• " + d.idNumber.slice(-4),
        at: now
      };
    });
    rec.contact = draft.contact;
    rec.services = { board: draft.services.board, fast: draft.services.fast, assist: draft.services.assist };
    rec.international = b.international;

    const decision = loungeDecision(draft.lounge.cardId, b);
    if (decision.status === "applied") {
      const holder = draft.lounge.holder;
      rec.lounge = {
        status: "applied",
        holder: holder,
        cardName: decision.card.name,
        cardLast4: draft.lounge.last4,
        loungeName: decision.lounge.name,
        where: decision.lounge.where,
        voucher: makeVoucher(b.pnr + holder + draft.lounge.last4),
        validFrom: decision.validFrom.toISOString(),
        validUntil: decision.validUntil.toISOString()
      };
    } else if (!rec.lounge) {
      rec.lounge = { status: decision.status, cardLast4: draft.lounge.cardId === "none" ? "" : draft.lounge.last4 };
    }

    store.checkins[b.pnr] = rec;
    saveStore();
    showPasses(true);
  });

  // =====================================================
  // STEP 6: Boarding passes
  // =====================================================
  function passDetail(parent, key, value) {
    const wrap = el("div");
    wrap.appendChild(el("dt", null, key));
    wrap.appendChild(el("dd", null, value));
    parent.appendChild(wrap);
  }

  function buildPass(b, idx) {
    const rec = record(b);
    const mine = rec.passengers[idx];
    const p = b.passengers[idx];
    const boarding = new Date(b.departure.getTime() - BOARDING_BEFORE * 60000);
    const lounge = rec.lounge && rec.lounge.status === "applied" && rec.lounge.holder === idx ? rec.lounge : null;

    const pass = el("div", "pass");

    const top = el("div", "pass-top");
    top.appendChild(el("span", "t", b.international ? "SkyCheck Check-in Confirmation" : "SkyCheck Boarding Pass"));
    const chip = el("span", "chip-mark"); chip.setAttribute("aria-hidden", "true");
    top.appendChild(chip);
    top.appendChild(el("span", null, b.flight));
    pass.appendChild(top);

    const body = el("div", "pass-body");
    const main = el("div", "pass-main");
    const name = el("p", "pass-name", p.name);
    name.appendChild(el("span", null, p.type));
    main.appendChild(name);

    const route = el("div", "route");
    [["city", b.fromCode, b.fromCity], null, ["city right", b.toCode, b.toCity]].forEach(function (c) {
      if (c === null) {
        const plane = el("div", "plane");
        plane.setAttribute("aria-hidden", "true");
        plane.appendChild(el("span", "line"));
        const ic = el("span", "icon");
        ic.appendChild(icon("plane"));
        plane.appendChild(ic);
        route.appendChild(plane);
        return;
      }
      const city = el("div", c[0]);
      city.appendChild(el("span", "code", c[1]));
      city.appendChild(el("span", "name", c[2]));
      route.appendChild(city);
    });
    main.appendChild(route);

    const dl = el("dl", "details");
    passDetail(dl, "Date", fmtDate(b.departure));
    passDetail(dl, "Boarding", fmtTime(boarding));
    passDetail(dl, "Departure", fmtTime(b.departure));
    passDetail(dl, "Seat", mine.seat);
    passDetail(dl, "Terminal", b.terminal);
    passDetail(dl, "Checked bags", mine.bags === "0" ? "None" : mine.bags);
    passDetail(dl, "Meal", mine.meal);
    passDetail(dl, "PNR", b.pnr);
    passDetail(dl, "Lounge", lounge ? "Free entry" : "Not applied");
    main.appendChild(dl);

    b.passengers.forEach(function (q) {
      if (q.type === "Infant" && q.infantOf === idx) {
        main.appendChild(el("p", "pass-note", "Infant travelling with you: " + q.name + " (checked in with this pass)."));
      }
    });

    const sl = rec.services ? servicesList(rec.services) : [];
    if (sl.length) {
      main.appendChild(el("p", "pass-note priority", "Priority: " + sl.join(", ") + "."));
    }
    if (lounge) {
      const note = el("p", "pass-note lounge");
      note.appendChild(el("span", null, lounge.loungeName + ", " + lounge.where + ". Valid from " +
        fmtDate(new Date(lounge.validFrom)) + ", " + fmtTime(new Date(lounge.validFrom)) +
        " until departure (stay up to " + LOUNGE_STAY_HOURS + " hours, departure terminal only). Voucher code: "));
      note.appendChild(el("strong", null, lounge.voucher));
      note.appendChild(el("span", null, ". Valid until " + fmtDate(new Date(lounge.validUntil)) + "."));
      main.appendChild(note);
    }
    body.appendChild(main);

    const side = el("div", "pass-qr");
    if (b.international) {
      side.appendChild(icon("shield"));
      side.appendChild(el("p", "counter-note", "Take this confirmation and your passport to the airline counter to collect your boarding pass."));
    } else {
      const qrbox = el("div", "qrbox");
      qrbox.setAttribute("role", "img");
      qrbox.setAttribute("aria-label", "QR code for this boarding pass");
      try {
        const qr = qrcode(0, "M");
        qr.addData(["SKYCHECK", b.pnr, b.flight, b.fromCode + "-" + b.toCode, mine.seat, p.name].join("|"));
        qr.make();
        qrbox.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); // library output only
      } catch (e) {
        qrbox.textContent = "QR unavailable";
      }
      side.appendChild(qrbox);
      side.appendChild(el("span", "note", "Scan at the gate"));
    }
    body.appendChild(side);
    pass.appendChild(body);
    return pass;
  }

  function showPasses(fresh) {
    const b = booking;
    const rec = record(b);
    $("h-step6").textContent = b.international ? "Check-in complete" : "You are checked in";
    $("passHint").textContent = b.international
      ? "International flight: collect your boarding pass at the airline counter after document verification."
      : "Show your boarding pass at security and at the gate. Checked bags go to the bag drop counter.";

    const list = $("passList");
    list.innerHTML = "";
    adults(b).forEach(function (i) { if (isChecked(b, i)) { list.appendChild(buildPass(b, i)); } });

    $("remainingBtn").hidden = allChecked(b);
    $("emailForm").hidden = true;
    $("emailTo").value = rec && rec.contact ? rec.contact.email : "";
    $("emailToError").textContent = "";
    goTo(6);
    if (fresh) { playTakeoff(); }
  }

  $("printBtn").addEventListener("click", function () { window.print(); });

  $("walletBtn").addEventListener("click", function () {
    toast("Added to your wallet (demo). A real airline issues a signed Apple Wallet or Google Wallet pass.");
  });

  $("emailBtn").addEventListener("click", function () {
    $("emailForm").hidden = !$("emailForm").hidden;
    if (!$("emailForm").hidden) { $("emailTo").focus(); }
  });

  $("emailForm").addEventListener("submit", function (event) {
    event.preventDefault();
    const address = $("emailTo").value.trim();
    const ok = setError("emailTo", "emailToError",
      address === "" ? "Enter an email address."
      : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address) ? "Enter a valid email address." : "");
    if (!ok) { return; }
    toast("Boarding pass sent to " + address + " (demo: nothing is actually emailed).");
    $("emailForm").hidden = true;
  });

  $("remainingBtn").addEventListener("click", function () { showTrip(booking); });

  $("anotherBtn").addEventListener("click", function () {
    $("lookupForm").reset();
    $("modePnr").dispatchEvent(new Event("change"));
    $("lookupError").textContent = "";
    clearErrors($("lookupForm"));
    booking = null;
    draft = null;
    goTo(1);
  });

  // =====================================================
  // Trip summary (steps 2 to 5)
  // =====================================================
  function renderSummary() {
    if (!booking || !draft) { return; }
    const b = booking;
    $("sFrom").textContent = b.fromCode;
    $("sTo").textContent = b.toCode;
    $("sFlight").textContent = b.flight + ", " + (b.international ? "international" : "domestic");
    $("sWhen").textContent = fmtDate(b.departure) + ", " + fmtTime(b.departure);

    const list = $("sPax");
    list.innerHTML = "";
    const show = draft.selected.length ? draft.selected : adults(b).filter(function (i) { return !isChecked(b, i); });
    show.forEach(function (i) {
      const li = el("li");
      li.appendChild(el("span", null, b.passengers[i].name));
      const seat = draft.pax[i] ? draft.pax[i].seat : "";
      li.appendChild(el("span", "tag" + (seat ? " gold" : ""), seat || "—"));
      list.appendChild(li);
    });

    const d = loungeDecision(draft.lounge.cardId, b);
    $("sLounge").textContent = d.status === "applied" ? "Free entry, " + d.lounge.name
      : d.status === "notEligible" ? "Not applied" : "Not selected";
  }

  // Step 1 is already visible in index.html, so nothing else to start.
})();
