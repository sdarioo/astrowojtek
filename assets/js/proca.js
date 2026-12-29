/* ==================================================
   GRAWITACYJNA PROCA (Canvas 2D)
   Naciągnij procę, puść i traf sondą do celu.
   Planety zakrzywiają tor lotu swoją grawitacją.

   Sterowanie:
   - mysz / palec: przeciągnij w tył (jak procę) i puść
   - ← → – kąt, ↑ ↓ – siła (z Shiftem dokładniej), Spacja – start
   - R – przerwij lot, Enter – następny etap, 1–5 – wybór etapu

   Jak dodać etap: dopisz go do listy LEVELS poniżej.
   Jednostki: piksele logiczne (ekran 1152 x 648) i sekundy.
   Rozmiary i odległości NIE są w skali.

   Pola etapu:
     start  – skąd leci sonda; kat, moc – początkowe ustawienie procy
     vmax   – prędkość startowa przy sile 100%
     ciala  – ciała z grawitacją (gm = siła przyciągania, vx/vy = ruch,
              cel: true = w to ciało trzeba trafić)
     cel    – zamiast ciała: okrąg, do którego trzeba wlecieć
     skaly  – planetoidy [x, y, promień], zderzenie kończy lot
     gwiazdki – dwie dodatkowe gwiazdki [x, y] (trzecia jest za cel)
   ================================================== */
(function () {
  'use strict';

  var W = 1152;
  var H = 648;

  var LEVELS = [
    {
      nazwa: 'Księżyc',
      zadanie: 'Traf sondą w Księżyc!',
      start: { x: 245, y: 430 }, kat: 0, moc: 60, vmax: 420,
      ciala: [
        { typ: 'ziemia', nazwa: 'Ziemię', x: 150, y: 490, r: 62, gm: 1.6e6 },
        { typ: 'ksiezyc', nazwa: 'Księżyc', x: 930, y: 250, r: 44, gm: 0.9e6, cel: true }
      ],
      gwiazdki: [[480, 340], [680, 260]],
      ciekawostka: 'Na Księżycu grawitacja jest 6 razy słabsza niż na Ziemi. Dlatego Ziemia mocniej zakrzywia lot sondy.'
    },
    {
      nazwa: 'Mars',
      zadanie: 'Satelita jest za Marsem. Omiń planetę łukiem!',
      start: { x: 110, y: 340 }, kat: 0, moc: 60, vmax: 420,
      ciala: [
        { typ: 'mars', nazwa: 'Marsa', x: 570, y: 340, r: 78, gm: 5e6 }
      ],
      skaly: [[420, 150, 24], [800, 520, 26]],
      cel: { typ: 'satelita', x: 990, y: 340, r: 34 },
      gwiazdki: [[480, 480], [820, 380]],
      ciekawostka: 'Mars przyciąga ponad 2,5 raza słabiej niż Ziemia, ale i tak potrafi mocno skręcić tor lotu sondy. Im bliżej planety, tym silniej.'
    },
    {
      nazwa: 'Saturn',
      zadanie: 'Leć na Tytana i nie uderz w pierścienie!',
      start: { x: 110, y: 474 }, kat: 0, moc: 70, vmax: 440,
      ciala: [
        { typ: 'saturn', nazwa: 'Saturna', x: 590, y: 355, r: 58, gm: 3.3e6,
          pierscien: { kat: -71, od: 122, do: 185 } },
        { typ: 'tytan', nazwa: 'Tytana', x: 1010, y: 244, r: 28, gm: 0.4e6, cel: true }
      ],
      gwiazdki: [[580, 280], [840, 240]],
      ciekawostka: 'W 2017 roku sonda Cassini 22 razy przeleciała między Saturnem a jego pierścieniami. Ten etap misji nazwano Wielkim Finałem.'
    },
    {
      nazwa: 'Jowisz',
      zadanie: 'Słońce hamuje sondę. Rozpędź się przy Jowiszu!',
      start: { x: 250, y: 400 }, kat: 0, moc: 90, vmax: 393,
      ciala: [
        { typ: 'slonce', nazwa: 'Słońce', x: 120, y: 330, r: 80, gm: 14e6 },
        { typ: 'jowisz', nazwa: 'Jowisza', x: 700, y: 497, r: 54, gm: 10e6, vx: 0, vy: -121 }
      ],
      cel: { typ: 'brama', x: 971, y: 265, r: 54 },
      gwiazdki: [[440, 480], [840, 360]],
      ciekawostka: 'To asysta grawitacyjna. W 1979 roku Voyager 1 przeleciał obok Jowisza i mocno przyspieszył. Planeta oddała mu odrobinę swojej prędkości.'
    },
    {
      nazwa: 'Czarna dziura',
      zadanie: 'Zawróć wokół czarnej dziury. Nie za blisko!',
      start: { x: 110, y: 492 }, kat: 0, moc: 70, vmax: 440,
      ciala: [
        { typ: 'dziura', nazwa: 'czarną dziurę', x: 762, y: 330, r: 42, gm: 26e6 }
      ],
      skaly: [[40, 335, 24], [105, 322, 30], [175, 340, 25], [240, 325, 31], [310, 338, 24], [372, 322, 27], [436, 336, 30], [500, 326, 22]],
      cel: { typ: 'satelita', x: 110, y: 138, r: 40 },
      gwiazdki: [[800, 420], [860, 260]],
      ciekawostka: 'Czarna dziura nie wsysa wszystkiego jak odkurzacz! Z daleka przyciąga tak samo jak gwiazda o tej samej masie. Dopiero zza horyzontu zdarzeń nic nie wraca, nawet światło.'
    }
  ];

  // ==================================================
  // FIZYKA (bez rysowania – ten sam kod liczy lot i linię celowania)
  // ==================================================

  var DT = 1 / 240;        // krok obliczeń w sekundach
  var R_SONDY = 6;
  var R_GWIAZDKI = 28;     // jak blisko trzeba przelecieć, żeby zebrać gwiazdkę
  var MARGINES = 220;      // tyle sonda może wylecieć poza ekran i jeszcze wrócić
  var MAX_CZAS = 25;
  var MIN_MOC = 25;

  function nowyLot(L, kat, moc) {
    var v = L.vmax * moc / 100;
    var a = kat * Math.PI / 180;
    return {
      x: L.start.x, y: L.start.y, vx: Math.cos(a) * v, vy: -Math.sin(a) * v,
      v0: v, t: 0, zebrane: [false, false], koniec: null
    };
  }

  function pozycja(b, t) {
    return { x: b.x + (b.vx || 0) * t, y: b.y + (b.vy || 0) * t };
  }

  function odlOdcinka(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }

  // Jeden krok lotu. Gdy lot się kończy, ustawia l.koniec = { ok, co, cialo }.
  function krok(L, l) {
    var i, b, p, dx, dy, d, ax = 0, ay = 0;
    for (i = 0; i < L.ciala.length; i++) {
      b = L.ciala[i];
      p = pozycja(b, l.t);
      dx = p.x - l.x;
      dy = p.y - l.y;
      d = Math.hypot(dx, dy);
      if (d < b.r + R_SONDY) {
        l.koniec = { ok: !!b.cel, co: b.typ, cialo: b };
        return;
      }
      ax += b.gm * dx / (d * d * d);
      ay += b.gm * dy / (d * d * d);
      if (b.pierscien) {
        var c = Math.cos(b.pierscien.kat * Math.PI / 180), s = -Math.sin(b.pierscien.kat * Math.PI / 180);
        for (var z = -1; z <= 1; z += 2) {
          var o = b.pierscien.od * z, k = b.pierscien['do'] * z;
          if (odlOdcinka(l.x, l.y, p.x + c * o, p.y + s * o, p.x + c * k, p.y + s * k) < R_SONDY + 2) {
            l.koniec = { ok: false, co: 'pierscien', cialo: b };
            return;
          }
        }
      }
    }
    var skaly = L.skaly || [];
    for (i = 0; i < skaly.length; i++) {
      if (Math.hypot(skaly[i][0] - l.x, skaly[i][1] - l.y) < skaly[i][2] + R_SONDY) {
        l.koniec = { ok: false, co: 'skala' };
        return;
      }
    }
    if (L.cel && Math.hypot(L.cel.x - l.x, L.cel.y - l.y) < L.cel.r) {
      l.koniec = { ok: true, co: 'cel' };
      return;
    }
    for (i = 0; i < 2; i++) {
      if (!l.zebrane[i] && Math.hypot(L.gwiazdki[i][0] - l.x, L.gwiazdki[i][1] - l.y) < R_GWIAZDKI) l.zebrane[i] = true;
    }
    l.vx += ax * DT;
    l.vy += ay * DT;
    l.x += l.vx * DT;
    l.y += l.vy * DT;
    l.t += DT;
    if (l.x < -MARGINES || l.x > W + MARGINES || l.y < -MARGINES || l.y > H + MARGINES || l.t > MAX_CZAS) {
      l.koniec = { ok: false, co: 'kosmos' };
    }
  }

  // Do sprawdzania etapów w Node.js (w przeglądarce nic nie robi).
  if (typeof module === 'object' && module.exports) {
    module.exports = { LEVELS: LEVELS, nowyLot: nowyLot, krok: krok, MIN_MOC: MIN_MOC, DT: DT };
    return;
  }

  // ==================================================
  // STAN GRY
  // ==================================================

  var canvas = document.getElementById('pr-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');

  var FONT = '"Exo 2", "Segoe UI", system-ui, sans-serif';
  var TAU = Math.PI * 2;
  var PROGRESS_KEY = 'grawitacyjna-proca-postep';
  var LINIA = 0.8;             // ile sekund lotu pokazuje linia celowania
  var LINIA_POMOC = 2.4;       // po kilku pudłach linia jest dłuższa
  var PUDLA_DO_POMOCY = 4;

  var S = 1;                   // piksele canvasa / jednostki logiczne
  var U = 1;                   // powiększenie napisów na małym ekranie
  var CSSW = W;                // szerokość gry na stronie (px)

  var wyniki = [0, 0, 0, 0, 0]; // najlepsza liczba gwiazdek w każdym etapie
  var nr = 0;
  var L = LEVELS[0];
  var faza = 'cel';            // 'cel' (celowanie), 'lot', 'pudlo', 'wygrana'
  var kat = 0, moc = 60;
  var lot = null;
  var slad = [];
  var slady = [];              // ślady poprzednich prób
  var czastki = [];
  var proby = 0, pudla = 0;
  var tFaza = 0, czas = 0, reszta = 0;
  var komunikat = '';
  var naciag = null;           // { id, x, y, kat, moc, ok } – trwające przeciąganie
  var przyciski = [];
  var ruszone = false;         // czy gracz już kiedyś strzelił (chowa podpowiedź z dłonią)

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function odblokowany(i) { return i === 0 || wyniki[i - 1] > 0; }

  function wczytaj() {
    try {
      var d = JSON.parse(window.localStorage.getItem(PROGRESS_KEY));
      if (Array.isArray(d)) {
        for (var i = 0; i < LEVELS.length; i++) wyniki[i] = clamp(parseInt(d[i], 10) || 0, 0, 3);
      }
    } catch (e) { /* brak zapisu – zaczynamy od nowa */ }
  }
  function zapisz() {
    try { window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(wyniki)); } catch (e) { /* nic */ }
  }

  function ustawEtap(i) {
    nr = i;
    L = LEVELS[i];
    kat = L.kat;
    moc = L.moc;
    slady = [];
    proby = 0;
    pudla = 0;
    celuj();
  }
  function celuj() {
    faza = 'cel';
    tFaza = 0;
    lot = null;
    slad = [];
    naciag = null;
  }
  function strzel() {
    lot = nowyLot(L, kat, moc);
    slad = [[lot.x, lot.y]];
    faza = 'lot';
    tFaza = 0;
    reszta = 0;
    proby++;
    ruszone = true;
  }
  function zakonczLot() {
    var k = lot.koniec;
    tFaza = 0;
    slad.push([lot.x, lot.y]);
    slady.push(slad);
    if (slady.length > 3) slady.shift();
    if (k.ok) {
      faza = 'wygrana';
      lot.gwiazdki = 1 + (lot.zebrane[0] ? 1 : 0) + (lot.zebrane[1] ? 1 : 0);
      if (lot.gwiazdki > wyniki[nr]) {
        wyniki[nr] = lot.gwiazdki;
        zapisz();
      }
      wybuch(lot.x, lot.y, ['#ffe28a', '#7ee08a', '#9fd0ff'], 46);
    } else {
      faza = 'pudlo';
      pudla++;
      if (k.co === 'kosmos') komunikat = 'Sonda odleciała w kosmos!';
      else if (k.co === 'skala') komunikat = 'Zderzenie z planetoidą!';
      else if (k.co === 'pierscien') komunikat = 'Zderzenie z pierścieniami Saturna!';
      else if (k.co === 'dziura') komunikat = 'Za blisko! Sonda wpadła do czarnej dziury.';
      else if (k.co === 'slonce') komunikat = 'Sonda spadła na Słońce!';
      else komunikat = 'Sonda uderzyła w ' + k.cialo.nazwa + '!';
      if (pudla === PUDLA_DO_POMOCY) komunikat += ' Pomoc: dłuższa linia.';
      if (k.co !== 'kosmos' && k.co !== 'dziura') wybuch(lot.x, lot.y, ['#ffd27a', '#ff8a3a', '#ff5a3a'], 34);
    }
  }
  function wybuch(x, y, kolory, ile) {
    for (var i = 0; i < ile; i++) {
      var a = Math.random() * TAU, v = 30 + Math.random() * 170;
      czastki.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, max: 0.4 + Math.random() * 0.7, k: kolory[i % kolory.length] });
    }
  }

  function aktualizuj(dt) {
    var i;
    czas += dt;
    tFaza += dt;
    for (i = czastki.length - 1; i >= 0; i--) {
      var c = czastki[i];
      c.t += dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.t > c.max) czastki.splice(i, 1);
    }
    if (faza === 'lot') {
      reszta += dt;
      while (reszta >= DT && !lot.koniec) {
        var byly = [lot.zebrane[0], lot.zebrane[1]];
        krok(L, lot);
        reszta -= DT;
        for (i = 0; i < 2; i++) {
          if (lot.zebrane[i] && !byly[i]) wybuch(L.gwiazdki[i][0], L.gwiazdki[i][1], ['#ffe28a', '#f6c544'], 18);
        }
      }
      var ost = slad[slad.length - 1];
      if (Math.hypot(ost[0] - lot.x, ost[1] - lot.y) > 5) slad.push([lot.x, lot.y]);
      if (lot.koniec) zakonczLot();
    } else if (faza === 'pudlo' && tFaza > 1.8) {
      celuj();
    }
  }

  // ==================================================
  // STEROWANIE
  // ==================================================

  function wykonaj(akcja) {
    if (akcja === 'dalej') ustawEtap(nr + 1);
    else if (akcja === 'powtorz') { celuj(); }
    else if (akcja === 'poczatek') ustawEtap(0);
    else if (typeof akcja === 'number' && odblokowany(akcja)) ustawEtap(akcja);
  }

  function punkt(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  function przyciskW(p) {
    for (var i = 0; i < przyciski.length; i++) {
      var b = przyciski[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b;
    }
    return null;
  }
  // pełny naciąg procy w pikselach strony – na telefonie procentowo dłuższy, żeby dało się celować
  function pelnyNaciag() { return clamp(CSSW * 0.17, 110, 190); }

  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    if (naciag) return;
    var b = przyciskW(punkt(e));
    if (b) { wykonaj(b.akcja); return; }
    if (faza === 'pudlo') celuj();
    if (faza !== 'cel') return;
    naciag = { id: e.pointerId, x: e.clientX, y: e.clientY, kat: kat, moc: moc, ok: false };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* nic */ }
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!naciag) {
      canvas.style.cursor = przyciskW(punkt(e)) ? 'pointer' : faza === 'cel' ? 'grab' : 'default';
      return;
    }
    if (e.pointerId !== naciag.id) return;
    canvas.style.cursor = 'grabbing';
    var dx = naciag.x - e.clientX, dy = naciag.y - e.clientY;
    var d = Math.hypot(dx, dy) / pelnyNaciag();
    naciag.ok = d > 0.12;
    if (naciag.ok) {
      kat = Math.atan2(-dy, dx) * 180 / Math.PI;
      moc = clamp(d * 100, MIN_MOC, 100);
    } else {
      kat = naciag.kat;
      moc = naciag.moc;
    }
  });
  canvas.addEventListener('pointerup', function (e) {
    if (!naciag || e.pointerId !== naciag.id) return;
    var ok = naciag.ok;
    naciag = null;
    if (ok) strzel();
  });
  function anuluj() {
    if (!naciag) return;
    kat = naciag.kat;
    moc = naciag.moc;
    naciag = null;
  }
  canvas.addEventListener('pointercancel', function (e) {
    if (naciag && e.pointerId === naciag.id) anuluj();
  });
  window.addEventListener('blur', anuluj);

  canvas.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    var k = e.key, ile = e.shiftKey ? 0.2 : 1, uzyty = true;
    if (/^[1-9]$/.test(k)) {
      if (+k <= LEVELS.length) wykonaj(+k - 1);
    } else if (k === 'r' || k === 'R') {
      if (faza !== 'cel') celuj();
    } else if (k === 'Escape' && naciag) {
      anuluj();
    } else if (k === 'Enter' || k === ' ') {
      if (!e.repeat) {
        if (faza === 'wygrana') {
          if (tFaza > 0.9) wykonaj(k === ' ' ? 'powtorz' : nr < LEVELS.length - 1 ? 'dalej' : 'poczatek');
        } else if (faza === 'pudlo') celuj();
        else if (faza === 'cel' && !naciag) strzel();
      }
    } else if (/^Arrow/.test(k)) {
      if (faza === 'pudlo') celuj();
      if (faza === 'cel' && !naciag) {
        if (k === 'ArrowLeft') kat += ile;
        if (k === 'ArrowRight') kat -= ile;
        if (k === 'ArrowUp') moc = clamp(moc + ile, MIN_MOC, 100);
        if (k === 'ArrowDown') moc = clamp(moc - ile, MIN_MOC, 100);
        if (kat > 180) kat -= 360;
        if (kat <= -180) kat += 360;
      }
    } else uzyty = false;
    if (uzyty) e.preventDefault();
  });

  // ==================================================
  // RYSOWANIE
  // ==================================================

  var obrazy = {};
  var baza = canvas.getAttribute('data-obrazy');
  ['ziemia', 'ksiezyc', 'mars', 'jowisz', 'slonce'].forEach(function (n) {
    var o = new Image();
    o.src = baza + n + '.png';
    obrazy[n] = o;
  });

  var gwiazdyTla = [];
  for (var g = 0; g < 190; g++) {
    gwiazdyTla.push({ x: Math.random() * W, y: Math.random() * H, r: 0.4 + Math.pow(Math.random(), 3) * 1.6, f: Math.random() * TAU });
  }

  function kolo(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function txt(x, y, s, rozmiar, kolor, wyr, waga) {
    ctx.font = (waga || '600') + ' ' + rozmiar * U + 'px ' + FONT;
    ctx.textAlign = wyr || 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4 * U;
    ctx.strokeStyle = 'rgba(3,4,15,0.75)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = kolor;
    ctx.fillText(s, x, y);
  }
  function lamTekst(s, rozmiar, szer) {
    ctx.font = '500 ' + rozmiar * U + 'px ' + FONT;
    var linie = [], akt = '';
    s.split(' ').forEach(function (w) {
      var n = akt ? akt + ' ' + w : w;
      if (akt && ctx.measureText(n).width > szer) { linie.push(akt); akt = w; } else akt = n;
    });
    linie.push(akt);
    return linie;
  }
  function ramka(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function gwiazdka(cx, cy, r, pelna) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = pelna ? '#f6c544' : 'rgba(255,255,255,0.16)';
    ctx.fill();
  }
  function poswiata(x, y, r0, r1, kolor) {
    var gr = ctx.createRadialGradient(x, y, r0, x, y, r1);
    gr.addColorStop(0, kolor);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    kolo(x, y, r1);
    ctx.fill();
  }
  function strzalka(x1, y1, x2, y2, kolor, gr) {
    var a = Math.atan2(y2 - y1, x2 - x1), z = gr * 3;
    ctx.strokeStyle = ctx.fillStyle = kolor;
    ctx.lineWidth = gr;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(a) * z, y2 - Math.sin(a) * z);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(a - 0.45) * z * 1.4, y2 - Math.sin(a - 0.45) * z * 1.4);
    ctx.lineTo(x2 - Math.cos(a + 0.45) * z * 1.4, y2 - Math.sin(a + 0.45) * z * 1.4);
    ctx.closePath();
    ctx.fill();
  }

  function rysujTlo() {
    var gr = ctx.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#070a20');
    gr.addColorStop(0.5, '#0b0f2c');
    gr.addColorStop(1, '#140c2c');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (var i = 0; i < gwiazdyTla.length; i++) {
      var s = gwiazdyTla[i];
      ctx.globalAlpha = 0.45 + 0.3 * Math.sin(czas * 1.3 + s.f);
      kolo(s.x, s.y, s.r);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Delikatne kręgi pokazują, jak silna jest grawitacja ciała.
  function rysujPole(b, p) {
    var zasieg = Math.sqrt(b.gm) / 11;
    for (var i = 1; i <= 3; i++) {
      kolo(p.x, p.y, b.r + zasieg * i / 3);
      ctx.strokeStyle = 'rgba(150,180,255,' + (0.17 - i * 0.04) + ')';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // Pierścienie widziane z boku: dwa wąskie pasy. Szczelina przy planecie jest naprawdę pusta.
  function pierscien(b, p) {
    var q = b.pierscien, sz = q['do'] - q.od;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-q.kat * Math.PI / 180);
    for (var z = -1; z <= 1; z += 2) {
      for (var i = 0; i < 6; i++) {
        ctx.fillStyle = ['#a8987a', '#e2d1a6', '#c9b68c', '#6f6450', '#d6c49a', '#a08f6e'][i];
        ctx.fillRect(z * (q.od + sz * i / 6) - (z < 0 ? sz / 6 : 0), -4, sz / 6 + 0.5, 8);
      }
    }
    ctx.restore();
  }

  function kulka(x, y, r, stopnie, a) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    var gr = ctx.createLinearGradient(0, -r, 0, r);
    for (var i = 0; i < stopnie.length; i++) gr.addColorStop(i / (stopnie.length - 1), stopnie[i]);
    kolo(0, 0, r);
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.restore();
    gr = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.2, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.18)');
    gr.addColorStop(0.6, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.5)');
    kolo(x, y, r);
    ctx.fillStyle = gr;
    ctx.fill();
  }

  function rysujDziure(x, y, r) {
    poswiata(x, y, r, r * 3.2, 'rgba(255,140,50,0.4)');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.25);
    for (var i = 0; i < 9; i++) {
      var rr = r * (1.45 + i * 0.13);
      ctx.beginPath();
      ctx.ellipse(0, 0, rr, rr * 0.28, 0, 0, TAU);
      ctx.strokeStyle = 'rgba(255,' + (225 - i * 17) + ',' + (170 - i * 17) + ',' + (0.75 - i * 0.07) + ')';
      ctx.lineWidth = r * 0.12;
      ctx.stroke();
    }
    kolo(0, 0, r);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.strokeStyle = '#ffdca0';
    ctx.lineWidth = 3;
    ctx.stroke();
    // przednia część dysku przechodzi przed czarną dziurą
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.5, r * 0.36, 0, 0.05, Math.PI - 0.05);
    ctx.strokeStyle = 'rgba(255,220,160,0.9)';
    ctx.lineWidth = r * 0.13;
    ctx.stroke();
    ctx.restore();
  }

  function rysujCialo(b, t) {
    var p = pozycja(b, t);
    rysujPole(b, p);
    if (b.vx || b.vy) {
      var v = Math.hypot(b.vx || 0, b.vy || 0), ux = (b.vx || 0) / v, uy = (b.vy || 0) / v;
      strzalka(p.x + ux * (b.r + 8), p.y + uy * (b.r + 8), p.x + ux * (b.r + 60), p.y + uy * (b.r + 60), 'rgba(255,226,138,0.8)', 4);
    }
    if (b.typ === 'dziura') { rysujDziure(p.x, p.y, b.r); return; }
    if (b.typ === 'slonce') poswiata(p.x, p.y, b.r * 0.8, b.r * 2, 'rgba(255,150,40,0.55)');
    if (b.typ === 'ziemia') poswiata(p.x, p.y, b.r * 0.9, b.r * 1.25, 'rgba(90,160,255,0.5)');
    if (b.typ === 'saturn') {
      kulka(p.x, p.y, b.r, ['#b39a6b', '#e3cf9c', '#c9ae78', '#f0dfb2', '#d2b984', '#e6d3a2', '#a98f62'], -b.pierscien.kat * Math.PI / 180);
    } else if (b.typ === 'tytan') {
      kulka(p.x, p.y, b.r, ['#c98a35', '#e6ac52', '#cf923c'], 0);
    } else if (obrazy[b.typ].complete && obrazy[b.typ].naturalWidth) {
      ctx.drawImage(obrazy[b.typ], p.x - b.r, p.y - b.r, b.r * 2, b.r * 2);
    } else {
      kulka(p.x, p.y, b.r, ['#8890a8', '#606880'], 0);
    }
    if (b.pierscien) pierscien(b, p);
    if (b.cel) znacznikCelu(p.x, p.y, b.r + 14);
  }

  function znacznikCelu(x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(czas * 0.5);
    ctx.setLineDash([r * 0.45, r * 0.335]);
    ctx.strokeStyle = '#7ee08a';
    ctx.lineWidth = 3.5;
    kolo(0, 0, r + Math.sin(czas * 3) * 2);
    ctx.stroke();
    ctx.restore();
    txt(x, y - r - 16 * U, 'CEL', 16, '#7ee08a', 'center', '800');
  }

  function rysujSatelite(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.4);
    ctx.fillStyle = '#3b6fd1';
    ctx.fillRect(-26, -6, 16, 12);
    ctx.fillRect(10, -6, 16, 12);
    ctx.fillStyle = '#d8dde8';
    ctx.fillRect(-10, -1.5, 20, 3);
    ctx.fillRect(-7, -9, 14, 18);
    ctx.fillStyle = '#e0b050';
    ctx.fillRect(-7, -3, 14, 6);
    ctx.restore();
  }

  function rysujSkale(q, i) {
    ctx.beginPath();
    for (var k = 0; k < 11; k++) {
      var a = k / 11 * TAU + i, r = q[2] * (0.9 + 0.12 * Math.sin(k * 2.7 + i * 1.9));
      ctx.lineTo(q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r);
    }
    ctx.closePath();
    var gr = ctx.createRadialGradient(q[0] - q[2] * 0.4, q[1] - q[2] * 0.4, 2, q[0], q[1], q[2] * 1.1);
    gr.addColorStop(0, '#a79c90');
    gr.addColorStop(1, '#423b39');
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    kolo(q[0] + q[2] * 0.25, q[1] + q[2] * 0.1, q[2] * 0.22);
    ctx.fill();
    kolo(q[0] - q[2] * 0.3, q[1] + q[2] * 0.4, q[2] * 0.14);
    ctx.fill();
  }

  function rysujSonde(x, y, a, ogien) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(1.25, 1.25);
    if (ogien) {
      ctx.fillStyle = 'rgba(120,200,255,0.8)';
      ctx.beginPath();
      ctx.moveTo(-9, -3);
      ctx.lineTo(-18 - Math.random() * 6, 0);
      ctx.lineTo(-9, 3);
      ctx.fill();
    }
    ctx.fillStyle = '#4b7fe0';
    ctx.fillRect(-5, -17, 8, 11);
    ctx.fillRect(-5, 6, 8, 11);
    ctx.fillStyle = '#e0b050';
    ctx.fillRect(-9, -6, 14, 12);
    ctx.fillStyle = '#f2f5fa';
    ctx.beginPath();
    ctx.ellipse(7, 0, 3.5, 8, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function rysujSlad(s, kolor, gr) {
    if (s.length < 2) return;
    ctx.beginPath();
    for (var i = 0; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]);
    ctx.strokeStyle = kolor;
    ctx.lineWidth = gr;
    ctx.stroke();
  }

  function rysujCelowanie() {
    var s = L.start, a = -kat * Math.PI / 180;
    var d = 30 + moc * 0.75;
    // naciągnięta „guma” procy
    var tx = s.x - Math.cos(a) * d * 0.7, ty = s.y - Math.sin(a) * d * 0.7;
    ctx.strokeStyle = naciag && naciag.ok ? 'rgba(255,226,138,0.9)' : 'rgba(255,226,138,0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.x + Math.sin(a) * 18, s.y - Math.cos(a) * 18);
    ctx.lineTo(tx, ty);
    ctx.lineTo(s.x - Math.sin(a) * 18, s.y + Math.cos(a) * 18);
    ctx.stroke();
    kolo(tx, ty, 6);
    ctx.fillStyle = '#ffe28a';
    ctx.fill();
    // przewidywany początek lotu
    var l = nowyLot(L, kat, moc), ile = pudla >= PUDLA_DO_POMOCY ? LINIA_POMOC : LINIA, n = 0, co = 0.05;
    var nast = co;
    while (l.t < ile && !l.koniec) {
      krok(L, l);
      if (l.t >= nast) {
        nast += co;
        n++;
        ctx.globalAlpha = 1 - 0.75 * l.t / ile;
        ctx.fillStyle = '#fff';
        kolo(l.x, l.y, 3);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    rysujSonde(s.x, s.y, a, false);

    // podpowiedź przy pierwszym strzale: dłoń pokazuje, jak naciągnąć procę
    if (!ruszone && !naciag) {
      var f = (czas % 2.4) / 2.4, e = clamp(f * 1.7, 0, 1);
      var hx = W / 2 + 70 - e * 150, hy = H - 165 + e * 26;
      ctx.globalAlpha = f > 0.8 ? (1 - f) * 5 : 1;
      strzalka(W / 2 + 70, H - 165, hx, hy + 0.01, 'rgba(255,255,255,0.35)', 4);
      kolo(hx, hy, 15);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = 1;
      txt(W / 2, H - 92, 'Przeciągnij w tył jak procę i puść!', 24, '#fff', 'center', '700');
    }
  }

  function rysujSwiat() {
    var i, t = lot ? lot.t : 0;
    for (i = 0; i < slady.length; i++) {
      if ((faza === 'pudlo' || faza === 'wygrana') && i === slady.length - 1) continue;
      rysujSlad(slady[i], 'rgba(170,190,255,' + (0.14 + 0.16 * (i + 1) / slady.length) + ')', 2);
    }
    for (i = 0; i < L.ciala.length; i++) rysujCialo(L.ciala[i], t);
    (L.skaly || []).forEach(rysujSkale);
    if (L.cel) {
      if (L.cel.typ === 'satelita') rysujSatelite(L.cel.x, L.cel.y);
      else poswiata(L.cel.x, L.cel.y, 2, L.cel.r, 'rgba(126,224,138,0.45)');
      znacznikCelu(L.cel.x, L.cel.y, L.cel.r);
    }
    for (i = 0; i < 2; i++) {
      if (lot && lot.zebrane[i]) continue;
      var q = L.gwiazdki[i];
      poswiata(q[0], q[1], 2, R_GWIAZDKI, 'rgba(246,197,68,0.4)');
      gwiazdka(q[0], q[1], 14 + Math.sin(czas * 3 + i) * 1.5, true);
    }

    if (faza === 'cel') rysujCelowanie();
    else {
      rysujSlad(slad, 'rgba(140,215,255,0.8)', 3);
      if (faza === 'lot') {
        rysujSonde(lot.x, lot.y, Math.atan2(lot.vy, lot.vx), lot.t < 0.5);
        // sonda poza ekranem – strzałka na krawędzi pokazuje, gdzie jest
        if (lot.x < 0 || lot.x > W || lot.y < 0 || lot.y > H) {
          var ex = clamp(lot.x, 40, W - 40), ey = clamp(lot.y, 40, H - 40);
          var ea = Math.atan2(lot.y - ey, lot.x - ex);
          strzalka(ex, ey, ex + Math.cos(ea) * 32, ey + Math.sin(ea) * 32, '#8cd7ff', 5);
        }
      }
    }
    for (i = 0; i < czastki.length; i++) {
      var c = czastki[i];
      ctx.globalAlpha = 1 - c.t / c.max;
      ctx.fillStyle = c.k;
      kolo(c.x, c.y, 3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function rysujPasek() {
    txt(20, 28 * U, 'Etap ' + (nr + 1) + ': ' + L.nazwa, 24, '#fff', 'left', '800');
    if (faza !== 'pudlo') txt(20, 58 * U, L.zadanie, 17, '#c9d3f5', 'left', '600');

    // wybór etapu
    var b = 42 * U, odst = 8 * U, x = W - 16 - LEVELS.length * b - (LEVELS.length - 1) * odst;
    for (var i = 0; i < LEVELS.length; i++) {
      var wolny = odblokowany(i);
      ramka(x, 12, b, b + 6 * U, 9);
      ctx.fillStyle = i === nr ? 'rgba(90,130,255,0.75)' : 'rgba(20,26,60,0.8)';
      ctx.fill();
      ctx.strokeStyle = i === nr ? '#fff' : 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = wolny ? 1 : 0.35;
      txt(x + b / 2, 12 + 18 * U, String(i + 1), 20, '#fff', 'center', '800');
      for (var s = 0; s < 3; s++) gwiazdka(x + b / 2 + (s - 1) * 11 * U, 12 + 37 * U, 5 * U, s < wyniki[i]);
      ctx.globalAlpha = 1;
      if (wolny) przyciski.push({ x: x, y: 12, w: b, h: b + 6 * U, akcja: i });
      x += b + odst;
    }

    if (faza === 'cel') {
      txt(20, H - 24 * U, 'Kąt ' + Math.round(kat) + '°  ·  Siła ' + Math.round(moc) + '%', 18, '#ffe28a', 'left', '700');
    } else if (faza === 'lot') {
      var v = Math.round(Math.hypot(lot.vx, lot.vy) / lot.v0 * 100);
      txt(20, H - 24 * U, 'Prędkość: ' + v + '% startowej', 18, v > 105 ? '#7ee08a' : v < 95 ? '#ffb27a' : '#fff', 'left', '700');
    }
    if (proby) txt(W - 20, H - 24 * U, 'Próby: ' + proby, 18, '#c9d3f5', 'right', '700');
    if (faza === 'pudlo') txt(W / 2, H - 70 * U, komunikat, 24, '#ffb27a', 'center', '800');
  }

  function rysujWynik() {
    if (faza !== 'wygrana' || tFaza < 0.9) return;
    ctx.fillStyle = 'rgba(3,4,15,0.45)';
    ctx.fillRect(0, 0, W, H);
    var ostatni = nr === LEVELS.length - 1;
    var w = Math.min(640 * U, W - 40);
    var linie = lamTekst(L.ciekawostka, 18, w - 60 * U);
    var h = (212 + linie.length * 25) * U;
    var x = (W - w) / 2, y = Math.max(8, (H - h) / 2);
    ramka(x, y, w, h, 16);
    ctx.fillStyle = 'rgba(8,12,34,0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(126,224,138,0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    var suma = wyniki.reduce(function (a, c) { return a + c; }, 0);
    var tytul = lot.gwiazdki === 3 ? 'Doskonały lot!' : 'Cel osiągnięty!';
    txt(W / 2, y + 34 * U, tytul, 32, '#7ee08a', 'center', '800');
    for (var i = 0; i < 3; i++) gwiazdka(W / 2 + (i - 1) * 48 * U, y + 80 * U, 20 * U, i < lot.gwiazdki);
    txt(W / 2, y + 118 * U, ostatni ? 'Koniec trasy! Masz ' + suma + ' z ' + LEVELS.length * 3 + ' gwiazdek.'
      : lot.gwiazdki < 3 ? 'Zbierz gwiazdki po drodze, żeby mieć komplet.' : 'Masz komplet gwiazdek!', 16, '#f6d28f', 'center', '600');
    for (i = 0; i < linie.length; i++) txt(W / 2, y + (148 + i * 25) * U, linie[i], 18, '#dfe4f5', 'center', '500');
    var defs = [
      { s: 'Jeszcze raz', akcja: 'powtorz' },
      ostatni ? { s: 'Od początku', akcja: 'poczatek', gl: true } : { s: 'Dalej: ' + LEVELS[nr + 1].nazwa, akcja: 'dalej', gl: true }
    ];
    var bw = 230 * U, bh = 44 * U, bx = W / 2 - bw - 8 * U, by = y + h - 58 * U;
    przyciski = [];
    defs.forEach(function (d) {
      ramka(bx, by, bw, bh, 10);
      ctx.fillStyle = d.gl ? '#2f7d4a' : '#2a3260';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.stroke();
      txt(bx + bw / 2, by + bh / 2 + 1, d.s, 18, '#fff', 'center', '700');
      przyciski.push({ x: bx, y: by, w: bw, h: bh, akcja: d.akcja });
      bx += bw + 16 * U;
    });
  }

  function rysuj() {
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.globalAlpha = 1;
    przyciski = [];
    rysujTlo();
    rysujSwiat();
    rysujPasek();
    rysujWynik();
  }

  // ==================================================
  // ROZMIAR CANVASA I PĘTLA ANIMACJI
  // ==================================================

  function rozmiar() {
    var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    CSSW = r.width || W;
    S = canvas.width / W;
    U = clamp(720 / CSSW, 1, 1.7);
  }

  var ostatnio = performance.now();
  function klatka(teraz) {
    var dt = clamp((teraz - ostatnio) / 1000, 0, 0.05);
    ostatnio = teraz;
    aktualizuj(dt);
    rysuj();
    window.requestAnimationFrame(klatka);
  }

  var fs = document.getElementById('pr-pelny-ekran');
  var ekran = document.getElementById('pr-ekran');
  if (fs && ekran && ekran.requestFullscreen) {
    fs.hidden = false;
    fs.addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else ekran.requestFullscreen().then(function () { canvas.focus(); }).catch(function () { /* nic */ });
    });
  }

  if (window.ResizeObserver) new ResizeObserver(rozmiar).observe(canvas);
  window.addEventListener('resize', rozmiar);

  wczytaj();
  // zaczynamy od pierwszego nieukończonego etapu
  var pierwszy = wyniki.indexOf(0);
  ruszone = wyniki[0] > 0;
  ustawEtap(pierwszy < 0 ? 0 : pierwszy);
  rozmiar();
  window.requestAnimationFrame(klatka);
})();
