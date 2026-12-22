/* ==================================================
   STARSHIP – MECHAZILLA (Canvas 2D)
   Gra w stylu klasycznego "lądownika księżycowego":
   sprowadź Starshipa na ziemię i złap go ramionami
   wieży startowej (tzw. "chopsticks" – pałeczki).

   Sterowanie:
   - ↑ / W  – więcej ciągu silników Raptor
   - ↓ / S  – mniej ciągu
   - ← → / A D – silniczki boczne (RCS), pchają rakietę w bok
   - Enter – nowa próba (po udanym złapaniu: następny etap)
   - R – powtórz etap, 1 / 2 / 3 – wybór odblokowanego etapu

   Etapy: Ziemia -> Księżyc -> Mars. Każdy ma własną
   grawitację, wiatr (albo jego brak) i tło. Kolejny etap
   odblokowuje się po złapaniu rakiety na poprzednim.

   Cała grafika jest rysowana kodem (bez plików).
   Jednostki świata: metry i sekundy. Wysokość rośnie w górę.
   ================================================== */
(function () {
  'use strict';

  var canvas = document.getElementById('ss-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');

  // Rozdzielczość logiczna; obraz skaluje się do strony.
  var W = 1152;
  var H = 648;
  var S = 1; // piksele canvasa / jednostki logiczne

  var FONT = '"Exo 2", "Segoe UI", system-ui, sans-serif';
  var TAU = Math.PI * 2;

  // ---------- świat ----------
  var PPM = 2.0;          // pikseli na metr
  var GROUND_Y = 540;     // gdzie na ekranie jest ziemia (gdy kamera na dole)
  var WORLD_W = W / PPM;  // 576 m szerokości

  // ---------- fizyka (G, DRAG_Y, WIND_PULL i SIDE_DAMP ustawia etap – patrz LEVELS) ----------
  var G = 9.81;
  // Silniki są wszędzie te same, więc ciąg NIE zależy od etapu – zmienia się tylko grawitacja.
  var THRUST_ACC = 17.66;  // przyspieszenie od silników przy 100% ciągu i pełnym paliwie (m/s²), 1,8 x ziemska grawitacja
  var THROTTLE_RATE = 0.45; // jak szybko zmienia się ciąg (na sekundę) – wolniej = łatwiej o precyzję na Księżycu
  var RCS_ACC = 3.0;       // przyspieszenie od silniczków bocznych (m/s²), też wszędzie takie samo
  var DRAG_Y = 0.0012;     // opór powietrza w pionie
  var WIND_PULL = 0.06;    // jak mocno wiatr ciągnie rakietę
  var SIDE_DAMP = 0.15;    // wyhamowanie ruchu w bok (mniejsza bezwładność, łatwiej się zatrzymać)
  var FUEL_MAX = 100;
  var FUEL_BURN = 2.0;     // zużycie przy 100% ciągu (na sekundę) – zbiornik starcza o 50% dłużej
  var RCS_BURN = 0.35;

  // ---------- Starship (wymiary jak prawdziwe) ----------
  var SHIP_H = 50;   // wysokość ~50 m
  var SHIP_R = 4.5;  // średnica 9 m
  var PIN_H = 41;    // wysokość "bolców do łapania" od dołu rakiety

  // ---------- wieża Mechazilla ----------
  var TOWER_X = 400;     // środek wieży
  var TOWER_HALF = 6;
  var TOWER_TOP = 140;
  var ARM_ALT = 96;      // wysokość ramion
  var ARM_LEN = 45;
  var ARM_ROOT = TOWER_X - TOWER_HALF;  // ramiona wychodzą z lewej ściany wieży
  var CATCH_X = ARM_ROOT - 24;          // środek miejsca złapania
  var OLM_X1 = 432, OLM_X2 = 462, OLM_H = 20; // stół startowy

  // ---------- warunki złapania ----------
  var LIM_DX = 3.5; // m od środka
  var LIM_VY = 8;   // m/s w dół
  var LIM_VX = 2.5; // m/s w bok

  var RECORD_KEY = 'astrowojtek-starship-rekord';   // rekord Ziemi (stary klucz – zostaje)
  var PROGRESS_KEY = 'astrowojtek-starship-postep';

  // ==================================================
  // POMOCNICZE
  // ==================================================

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeInOut(t) { return t * t * (3 - 2 * t); }
  function num(v, d) { return v.toFixed(d === undefined ? 1 : d).replace('.', ','); }

  // ==================================================
  // STAN GRY
  // ==================================================

  var ship = { x: 100, alt: 500, vx: 0, vy: -40, throttle: 0, fuel: FUEL_MAX, tilt: 0, rcs: 0 };
  var state = 'lot';  // 'lot' | 'zlapany' | 'wybuch'
  var stateTime = 0;
  var result = null;
  var armOpen = 1;    // 1 = ramiona otwarte, 0 = zamknięte
  var catchFrom = null;
  var flightTime = 0;
  var startAlt = 500;
  var ignitionAt = null; // w którym miejscu osi zdarzeń włączono silniki
  var boomAt = null;

  var wind = 0, windTarget = 0, windTimer = 0;
  var cam = 0;        // wysokość, którą kamera pokazuje przy dolnej krawędzi
  var time = 0;
  var shake = 0, shakeX = 0, shakeY = 0;
  var flash = 0;
  var particles = [];
  var emitAcc = { pyl: 0, gaz: 0, dym: 0 };
  var best = 0;
  var levelIdx = 0;      // bieżący etap: 0 Ziemia, 1 Księżyc, 2 Mars
  var LV = null;         // ustawienia bieżącego etapu (z LEVELS)
  var LOOK = null;       // kolory wieży i rakiety na tym etapie (z LOOKS)
  var unlocked = 0;      // najdalszy odblokowany etap
  var completed = [false, false, false];
  var introT = 0;        // jak długo jeszcze pokazywać opis etapu (s)
  var lockMsg = '', lockMsgT = 0;
  var dustAcc = 0;       // pył niesiony wiatrem (Mars)

  function reset() {
    ship.x = rand(225, 323);   // ~30% bliżej wieży niż dawniej (150–290)
    ship.alt = rand(470, 530);
    ship.vx = rand(-2, 4);
    ship.vy = rand(LV.vy[0], LV.vy[1]);
    ship.throttle = 0;
    ship.fuel = FUEL_MAX;
    ship.tilt = 0;
    ship.rcs = 0;
    startAlt = ship.alt;
    flightTime = 0;
    ignitionAt = null;
    state = 'lot';
    stateTime = 0;
    result = null;
    armOpen = 1;
    catchFrom = null;
    boomAt = null;
    wind = rand(-0.8, 0.8) * LV.windMax;
    windTarget = rand(-1, 1) * LV.windMax;
    windTimer = rand(LV.windT[0], LV.windT[1]);
    particles = [];
    shake = 0;
    flash = 0;
  }

  // ==================================================
  // GRAFIKA: miękkie "duszki" (dym, ogień, poświata)
  // ==================================================

  function makeSoft(r, g, b, hard) {
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var x = c.getContext('2d');
    var gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    var rgb = r + ',' + g + ',' + b;
    gr.addColorStop(0, 'rgba(' + rgb + ',1)');
    gr.addColorStop(hard ? 0.55 : 0.35, 'rgba(' + rgb + ',' + (hard ? 0.8 : 0.55) + ')');
    gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return c;
  }

  var SP = {
    dym: makeSoft(62, 60, 64, true),
    dymJasny: makeSoft(150, 146, 148, true),
    pyl: makeSoft(186, 160, 126, true),
    pylKsiezyc: makeSoft(172, 172, 178, true),
    pylMars: makeSoft(200, 124, 82, true),
    gaz: makeSoft(238, 242, 250, false),
    para: makeSoft(225, 228, 235, true),
    ogien: makeSoft(255, 140, 45, false),
    ogienRdzen: makeSoft(255, 232, 170, false),
    biala: makeSoft(255, 255, 255, false),
    czerwona: makeSoft(255, 50, 35, false),
    ciepla: makeSoft(255, 196, 130, false),
    zimna: makeSoft(190, 215, 255, false)
  };

  function sprite(sp, x, y, r, alpha) {
    if (alpha <= 0 || r <= 0) return;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(sp, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // ---------- chmury (gotowe obrazki) ----------
  function makeCloud(w, h, puffs, colors) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var x = c.getContext('2d');
    for (var i = 0; i < puffs; i++) {
      var px = rand(w * 0.12, w * 0.88);
      var py = rand(h * 0.35, h * 0.7);
      var pr = rand(h * 0.22, h * 0.45) * (1 - Math.abs(px / w - 0.5));
      var gr = x.createRadialGradient(px, py, 0, px, py, pr + 10);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.25)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr;
      x.beginPath();
      x.arc(px, py, pr + 10, 0, TAU);
      x.fill();
    }
    // zabarwienie (Ziemia: góra chłodna, spód oświetlony zachodzącym słońcem)
    x.globalCompositeOperation = 'source-atop';
    var tint = x.createLinearGradient(0, 0, 0, h);
    tint.addColorStop(0, colors[0]);
    tint.addColorStop(0.55, colors[1]);
    tint.addColorStop(1, colors[2]);
    x.fillStyle = tint;
    x.fillRect(0, 0, w, h);
    return c;
  }

  function buildClouds(layers, colors) {
    var list = [];
    for (var l = 0; l < layers.length; l++) {
      var L = layers[l];
      for (var i = 0; i < L.n; i++) {
        var w = Math.round(rand(220, 380) * L.size);
        var h = Math.round(w * rand(0.25, 0.36));
        list.push({
          img: makeCloud(w, h, 14 + Math.round(rand(0, 8)), colors),
          x: rand(-200, W + 200), alt: rand(L.altMin, L.altMax),
          p: L.p, alpha: L.alpha, w: w, h: h
        });
      }
    }
    return list;
  }

  var earthClouds = buildClouds([
    { p: 0.25, n: 4, altMin: 160, altMax: 260, size: 0.7, alpha: 0.55 },
    { p: 0.45, n: 4, altMin: 250, altMax: 420, size: 1.0, alpha: 0.7 },
    { p: 0.75, n: 3, altMin: 330, altMax: 620, size: 1.4, alpha: 0.75 }
  ], ['#aeb3d6', '#c9a7b8', '#f1a172']);
  // na Marsie zamiast chmur – smugi pyłu unoszone wiatrem
  var marsClouds = buildClouds([
    { p: 0.3, n: 4, altMin: 110, altMax: 230, size: 1.3, alpha: 0.3 },
    { p: 0.55, n: 4, altMin: 220, altMax: 420, size: 1.6, alpha: 0.35 },
    { p: 0.8, n: 3, altMin: 360, altMax: 650, size: 1.9, alpha: 0.35 }
  ], ['#f0d6c2', '#e0b094', '#cc8e6c']);
  var clouds = earthClouds;

  // ---------- gwiazdy ----------
  var stars = [];
  for (var si = 0; si < 140; si++) {
    stars.push({ x: rand(0, W), y: rand(0, H * 0.62), r: rand(0.4, 1.3), tw: rand(0, TAU) });
  }

  // ---------- budynki w oddali (stała sylwetka) ----------
  var farBuildings = [];
  (function initFar() {
    // zbiorniki
    for (var i = 0; i < 7; i++) farBuildings.push({ t: 'zbiornik', x: 60 + i * 14 + rand(-3, 3), w: 10, h: rand(26, 40) });
    // hale montażowe
    farBuildings.push({ t: 'hala', x: 190, w: 46, h: 70 });
    farBuildings.push({ t: 'hala', x: 244, w: 30, h: 58 });
    farBuildings.push({ t: 'hala', x: 280, w: 54, h: 46 });
    // druga, daleka wieża
    farBuildings.push({ t: 'wieza', x: 2, w: 8, h: 84 });
    farBuildings.push({ t: 'zbiornik', x: 625, w: 12, h: 30 });
    farBuildings.push({ t: 'zbiornik', x: 641, w: 12, h: 34 });
  })();

  // ---------- Księżyc i Mars: grzbiety gór, kratery, kamienie ----------
  // profil gór (w pikselach nad linią bazową): suma fal + pojedyncze szczyty
  function ridge(parts, peaks) {
    var step = 6, pts = [], ph = [], i;
    for (i = 0; i < parts.length; i++) ph.push(rand(0, TAU));
    for (var x = 0; x <= W + step; x += step) {
      var h = 0;
      for (i = 0; i < parts.length; i++) h += parts[i][0] * (0.5 + 0.5 * Math.sin(x * parts[i][1] + ph[i]));
      for (i = 0; peaks && i < peaks.length; i++) {
        var d = (x - peaks[i].x) / peaks[i].w;
        h += peaks[i].h * Math.exp(-d * d);
      }
      pts.push(h);
    }
    return { step: step, pts: pts };
  }

  var moonFar = ridge([[22, 0.005], [10, 0.017], [4, 0.05]], [{ x: 300, w: 140, h: 22 }]);
  var moonMid = ridge([[12, 0.008], [6, 0.025], [2, 0.08]]);
  var marsFar = ridge([[26, 0.004], [16, 0.011], [6, 0.03]], [{ x: 640, w: 170, h: 100 }, { x: 230, w: 120, h: 40 }]);
  var marsMid = ridge([[14, 0.006], [8, 0.02], [3, 0.06]], [{ x: 980, w: 110, h: 34 }]);

  // kratery i kamyki na dalekiej równinie (d: 0 = przy horyzoncie, 1 = blisko)
  function scatter(n, rMin, rMax) {
    var list = [];
    for (var i = 0; i < n; i++) list.push({ x: rand(-20, W + 20), d: Math.random(), r: rand(rMin, rMax) });
    list.sort(function (a, b) { return a.d - b.d; });
    return list;
  }
  var moonCraters = scatter(26, 10, 38);
  var marsPebbles = scatter(70, 1.2, 3.5);

  // kamienie tuż przy rakiecie (x w metrach), z dala od placu pod wieżą
  function nearRocks(n) {
    var list = [];
    while (list.length < n) {
      var x = rand(4, WORLD_W - 4);
      if (x > TOWER_X - 56 && x < OLM_X2 + 30) continue;   // plac
      if (x > 498 && x < 540) continue;                   // flaga / łazik
      list.push({ x: x, w: rand(2.5, 9), h: rand(2, 6) });
    }
    return list;
  }
  var moonRocks = nearRocks(22);
  var marsRocks = nearRocks(30);

  // Ziemia widziana z Księżyca (gotowy obrazek)
  var earthImg = (function () {
    var c = document.createElement('canvas');
    c.width = c.height = 120;
    var x = c.getContext('2d');
    var R = 56;
    x.save();
    x.beginPath();
    x.arc(60, 60, R, 0, TAU);
    x.clip();
    var oc = x.createRadialGradient(46, 48, 6, 60, 60, R);
    oc.addColorStop(0, '#4f93e6');
    oc.addColorStop(1, '#1a3f8a');
    x.fillStyle = oc;
    x.fillRect(0, 0, 120, 120);
    var i;
    var land = [[40, 44, 14, 9], [52, 70, 10, 16], [78, 40, 16, 10], [84, 74, 9, 12], [30, 80, 8, 6]];
    for (i = 0; i < land.length; i++) {
      x.fillStyle = i % 2 ? '#7c8a4a' : '#4f8a3c';
      x.beginPath();
      x.ellipse(land[i][0], land[i][1], land[i][2], land[i][3], i * 0.7, 0, TAU);
      x.fill();
    }
    x.fillStyle = 'rgba(255,255,255,0.75)';
    for (i = 0; i < 14; i++) {
      x.beginPath();
      x.ellipse(rand(10, 110), rand(10, 110), rand(6, 16), rand(2, 4), rand(-0.4, 0.4), 0, TAU);
      x.fill();
    }
    x.beginPath();
    x.ellipse(60, 10, 30, 7, 0, 0, TAU);
    x.fill();
    // cień nocy – Słońce świeci z lewej, widać "rogalik"
    var sh = x.createLinearGradient(4, 0, 116, 0);
    sh.addColorStop(0, 'rgba(0,0,8,0)');
    sh.addColorStop(0.38, 'rgba(0,0,8,0.1)');
    sh.addColorStop(0.55, 'rgba(0,0,8,0.85)');
    sh.addColorStop(1, 'rgba(0,0,8,0.97)');
    x.fillStyle = sh;
    x.fillRect(0, 0, 120, 120);
    x.restore();
    // atmosfera po oświetlonej stronie
    x.strokeStyle = 'rgba(140,190,255,0.6)';
    x.lineWidth = 2;
    x.beginPath();
    x.arc(60, 60, R - 1, Math.PI * 0.55, Math.PI * 1.45);
    x.stroke();
    return c;
  })();

  // ==================================================
  // ETAPY
  // ==================================================
  // Wygląd wieży i Starshipa na każdym etapie (tylko kolory i ozdoby – fizyka i zderzenia są wszędzie takie same).
  // steel – kadłub od lewej do prawej, tileEdge – dokąd sięgają czarne płytki (null = brak płytek)
  var LOOKS = {
    ziemia: {
      leg: '#3a3e48', brace: '#2c3039', backLeg: '#1c1e25', backBrace: '#1f222a',
      deck: '#434753', mast: '#3c404a',
      carriage: ['#6c6f78', '#4d515b', '#2c2f37'],
      arm: ['#7d808a', '#565a64', '#353841'], armDark: ['#3a3d46', '#22242b'],
      rail: '#b8bcc4', tip: '#44474f', tipMark: '#e8b33a',
      olm: ['#8c8580', '#4a4644', '#a19a93', '#55504c'],
      steel: ['#5c626c', '#9aa1ab', '#eef1f5', '#cdd3da', '#868d97', '#474d56'],
      seam: 'rgba(55,60,70,0.4)', tileEdge: -0.9, flaps: true,
      flap: ['#7b828c', '#4a5058'], foreFlap: '#666d77', lamp: 'ciepla'
    },
    // jak księżycowy Starship HLS: biały, bez klap i płytek (nie ma powietrza), ze złotą folią i panelami słonecznymi
    ksiezyc: {
      leg: '#a9aeb9', brace: '#7b808c', backLeg: '#3b3e47', backBrace: '#33363e',
      deck: '#c3c7d0', mast: '#b4b8c2',
      carriage: ['#ffe39a', '#d9a23a', '#7d5717'],
      arm: ['#e9ecf2', '#b3b8c3', '#747985'], armDark: ['#666a75', '#3d4049'],
      rail: '#ffffff', tip: '#d9a23a', tipMark: '#ffe9ad',
      olm: ['#c9ccd4', '#7e828c', '#dfe2e8', '#8f939d'],
      steel: ['#c9ced8', '#eef1f6', '#ffffff', '#f3f5f9', '#c2c8d3', '#7f8694'],
      seam: 'rgba(90,100,120,0.28)', tileEdge: null, flaps: false, lamp: 'zimna'
    },
    // biało-rdzawe barwy marsjańskiej kolonii
    mars: {
      leg: '#f1ece6', brace: '#b9aba0', backLeg: '#7d5f52', backBrace: '#74574b',
      deck: '#f6f2ed', mast: '#efe9e2', bands: '#c4452a', dusty: true,
      carriage: ['#ffffff', '#e4dcd4', '#a3948a'],
      arm: ['#ffffff', '#ddd5cd', '#a2948a'], armDark: ['#94786b', '#644b41'],
      rail: '#ffffff', tip: '#c4452a', tipMark: '#82f0ff',
      olm: ['#e9e2da', '#a08d82', '#f4efe9', '#b5a398'],
      steel: ['#cfc6be', '#f1ece6', '#ffffff', '#fbf8f4', '#dcd3cb', '#998b82'],
      seam: 'rgba(120,85,70,0.25)', tileEdge: -2.5, flaps: true,
      flap: ['#f3eee8', '#b9aca2'], foreFlap: '#d9cfc6', lamp: 'ciepla'
    }
  };

  // rim – kolor światła słońca na krawędziach wieży i rakiety
  var LEVELS = [
    {
      id: 'ziemia', name: 'ZIEMIA', nazwa: 'Ziemia',
      g: 9.81, drag: 0.0012, sideDamp: 0.15,
      windMax: 5, windT: [3, 7], windPull: 0.06,
      vy: [-38, -30], rim: '255,170,120',
      dust: 'pyl', steam: true, dustDrag: 1.4, dustG: 0,
      clouds: earthClouds, record: RECORD_KEY,
      ground: ['#47443f', '#2b2926'], pad: ['#74716f', '#4a4846'],
      intro: ['Grawitacja 9,8 m/s² i wiatr znad Zatoki Meksykańskiej.',
        'Zwolnij silnikami (↑) i ustaw się nad ramionami wieży.']
    },
    {
      id: 'ksiezyc', name: 'KSIĘŻYC', nazwa: 'Księżyc',
      // te same silniki przy słabej grawitacji: zawis już przy ~9% ciągu; bez powietrza nic nie hamuje ruchu w bok
      g: 1.62, drag: 0, sideDamp: 0,
      windMax: 0, windT: [5, 9], windPull: 0,
      vy: [-24, -18], rim: '225,232,255',
      dust: 'pylKsiezyc', steam: false, dustDrag: 0.15, dustG: 1,
      clouds: [], record: RECORD_KEY + '-ksiezyc',
      ground: ['#a2a3a8', '#76777c'], pad: ['#6d6e74', '#48494e'],
      intro: ['Grawitacja 6 razy słabsza niż na Ziemi. Nie ma powietrza, więc nie ma wiatru,',
        'ale nic nie hamuje ruchu w bok – rakieta długo sunie. Hamuj silniczkami bocznymi!']
    },
    {
      id: 'mars', name: 'MARS', nazwa: 'Mars',
      g: 3.71, drag: 0.0003, sideDamp: 0.08,
      windMax: 8, windT: [1.5, 4], windPull: 0.05,
      vy: [-32, -26], rim: '255,190,145',
      dust: 'pylMars', steam: false, dustDrag: 0.9, dustG: 0, blowingDust: true,
      clouds: marsClouds, record: RECORD_KEY + '-mars',
      ground: ['#9b5636', '#5b2c1a'], pad: ['#7a675d', '#4c3f38'],
      intro: ['Grawitacja ok. 2,6 raza słabsza niż na Ziemi i bardzo rzadkie powietrze,',
        'ale wieją silne, zmienne wiatry pełne pyłu. Uważaj na porywy!']
    }
  ];

  function startLevel(i) {
    levelIdx = clamp(i, 0, LEVELS.length - 1);
    LV = LEVELS[levelIdx];
    LOOK = LOOKS[LV.id];
    G = LV.g;
    DRAG_Y = LV.drag;
    SIDE_DAMP = LV.sideDamp;
    WIND_PULL = LV.windPull;
    clouds = LV.clouds;
    try { best = parseInt(window.localStorage.getItem(LV.record), 10) || 0; } catch (e) { best = 0; }
    introT = 6;
    dustAcc = 0;
    reset();
  }

  function loadProgress() {
    try {
      var d = JSON.parse(window.localStorage.getItem(PROGRESS_KEY));
      if (d) {
        unlocked = clamp(parseInt(d.odblokowane, 10) || 0, 0, LEVELS.length - 1);
        for (var i = 0; i < LEVELS.length; i++) completed[i] = !!(d.ukonczone && d.ukonczone[i]);
      } else if ((parseInt(window.localStorage.getItem(RECORD_KEY), 10) || 0) > 0) {
        // ktoś już kiedyś złapał rakietę na Ziemi – Księżyc od razu otwarty
        unlocked = 1;
        completed[0] = true;
      }
    } catch (e) { /* nic */ }
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ odblokowane: unlocked, ukonczone: completed }));
    } catch (e) { /* nic */ }
  }

  // ==================================================
  // WEJŚCIE: klawiatura i dotyk
  // ==================================================

  var keys = {};
  // akcja do wykonania w najbliższej klatce: 'enter' | 'retry' | 'next' | 'first' | { level: n }
  var action = null;
  var pillRects = [];    // przyciski etapów (u góry po lewej)
  var resultBtns = [];   // przyciski na planszy wyniku
  var started = false;   // gra rusza po pierwszym kliknięciu
  var focused = false;   // klawisze łapiemy tylko, gdy gra ma fokus
  var usingTouch = false;
  var touchBtn = {};     // pointerId -> nazwa przycisku

  var GAME_KEYS = {
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1,
    Enter: 1, NumpadEnter: 1, KeyW: 1, KeyS: 1, KeyA: 1, KeyD: 1
  };

  var BUTTONS = [
    { id: 'lewo', x: 78, y: H - 168, r: 46, label: '◀' },
    { id: 'prawo', x: 192, y: H - 168, r: 46, label: '▶' },
    { id: 'gora', x: W - 78, y: H - 282, r: 46, label: '▲' },
    { id: 'dol', x: W - 78, y: H - 168, r: 46, label: '▼' }
  ];

  function isDown(code) { return keys[code] === true; }
  function btnDown(id) {
    for (var k in touchBtn) if (touchBtn[k] === id) return true;
    return false;
  }

  canvas.addEventListener('keydown', function (e) {
    if (GAME_KEYS[e.code]) e.preventDefault(); // strzałki nie przewijają strony
    keys[e.code] = true;
    usingTouch = false;
    if (e.repeat) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') action = 'enter';
    else if (e.code === 'Space' && result) action = 'enter';
    else if (e.code === 'KeyR') action = 'retry';
    else if (/^(Digit|Numpad)[1-3]$/.test(e.code)) action = { level: parseInt(e.code.slice(-1), 10) - 1 };
  });
  canvas.addEventListener('keyup', function (e) { keys[e.code] = false; });
  canvas.addEventListener('focus', function () { focused = true; started = true; });
  canvas.addEventListener('blur', function () { focused = false; keys = {}; touchBtn = {}; });

  function logical(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * W,
      y: (e.clientY - rect.top) / rect.height * H
    };
  }
  function hitButton(p) {
    for (var i = 0; i < BUTTONS.length; i++) {
      var b = BUTTONS[i];
      var dx = p.x - b.x, dy = p.y - b.y;
      if (dx * dx + dy * dy <= (b.r + 14) * (b.r + 14)) return b.id;
    }
    return null;
  }

  function inRect(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

  // kliknięcie w przycisk etapu albo przycisk na planszy wyniku
  function uiAction(p) {
    var i;
    for (i = 0; i < pillRects.length; i++) if (inRect(p, pillRects[i])) return { level: pillRects[i].level };
    for (i = 0; i < resultBtns.length; i++) if (inRect(p, resultBtns[i])) return resultBtns[i].act;
    return null;
  }

  canvas.addEventListener('pointerdown', function (e) {
    var wasRunning = started && focused;
    canvas.focus();
    var p = logical(e);
    var ui = wasRunning ? uiAction(p) : null;
    // kliknięcie gdziekolwiek = kolejna próba (tylko gdy plansza nie ma własnych przycisków)
    var anyClick = wasRunning && result && !resultBtns.length;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      usingTouch = true;
      var b = ui ? null : hitButton(p);
      if (b) touchBtn[e.pointerId] = b;
      else if (!ui && anyClick) ui = 'enter';
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* nic */ }
      e.preventDefault();
    } else if (!ui && anyClick) {
      ui = 'enter';
    }
    if (ui) action = ui;
  });
  canvas.addEventListener('pointermove', function (e) {
    if (touchBtn[e.pointerId] !== undefined) {
      var b = hitButton(logical(e));
      if (b) touchBtn[e.pointerId] = b;
    }
  });
  function endPointer(e) { delete touchBtn[e.pointerId]; }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // ==================================================
  // CZĄSTECZKI
  // ==================================================

  function addParticle(p) {
    if (particles.length > 900) return;
    p.life = p.max;
    p.g = p.g || 0;
    p.drag = p.drag || 0;
    p.grow = p.grow || 0;
    p.rot = p.rot || 0;
    p.vr = p.vr || 0;
    particles.push(p);
  }

  function updateParticles(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      var d = Math.max(0, 1 - p.drag * dt);
      p.vx = p.vx * d + (p.wind ? (wind - p.vx) * 0.4 * dt : 0);
      p.va = p.va * d + p.g * dt;
      p.x += p.vx * dt;
      p.a += p.va * dt;
      p.r += p.grow * dt;
      p.rot += p.vr * dt;
      if (p.a < 0.3) {
        if (p.t === 'odlamek' || p.t === 'iskra') {
          p.a = 0.3;
          p.va = -p.va * 0.35;
          p.vx *= 0.6;
          p.vr *= 0.6;
        } else if (p.t === 'pyl' || p.t === 'para' || p.t === 'dym') {
          p.a = 0.3;
          if (p.va < 0) p.va = 0;
        }
      }
    }
  }

  function boom(x, a) {
    boomAt = { x: x, a: a };
    shake = 1.0;
    flash = 1.0;
    var i, ang, sp;
    for (i = 0; i < 18; i++) {
      addParticle({ t: 'ogien', x: x + rand(-4, 4), a: a + rand(-8, 8), vx: rand(-16, 16), va: rand(-4, 20),
        r: rand(5, 9), grow: rand(10, 16), max: rand(0.7, 1.3), drag: 2.2 });
    }
    for (i = 0; i < 22; i++) {
      addParticle({ t: 'dym', x: x + rand(-5, 5), a: a + rand(-6, 10), vx: rand(-8, 8), va: rand(2, 10),
        r: rand(4, 7), grow: rand(4, 8), max: rand(2.5, 4.5), drag: 1.2, wind: true });
    }
    for (i = 0; i < 50; i++) {
      ang = rand(0, TAU);
      sp = rand(20, 65);
      addParticle({ t: 'iskra', x: x, a: a, vx: Math.cos(ang) * sp, va: Math.sin(ang) * sp + 10,
        r: 0.25, max: rand(0.5, 1.3), g: -G, drag: 0.6 });
    }
    for (i = 0; i < 18; i++) {
      ang = rand(0.2, Math.PI - 0.2);
      sp = rand(8, 28);
      addParticle({ t: 'odlamek', x: x + rand(-3, 3), a: a + rand(-10, 10), vx: Math.cos(ang) * sp, va: Math.sin(ang) * sp,
        r: rand(0.6, 1.6), max: rand(2.5, 4), g: -G, rot: rand(0, TAU), vr: rand(-8, 8) });
    }
  }

  // ==================================================
  // LOGIKA
  // ==================================================

  function shipOverlaps(x1, x2) { return ship.x + SHIP_R > x1 && ship.x - SHIP_R < x2; }

  function crash(reason, x, a) {
    state = 'wybuch';
    stateTime = 0;
    ship.throttle = 0;
    result = { ok: false, title: 'KATASTROFA', reason: reason, show: false };
    boom(x === undefined ? ship.x : x, a === undefined ? ship.alt + SHIP_H * 0.4 : a);
  }

  function tryCatch() {
    var dx = ship.x - CATCH_X;
    var vy = -ship.vy;
    if (Math.abs(dx) >= LIM_DX) {
      crash('Starship był ' + num(Math.abs(dx)) + ' m od środka ramion (można najwyżej ' + LIM_DX + ' m) i uderzył w ramię.', ship.x, ARM_ALT);
      return;
    }
    if (vy >= LIM_VY) {
      crash('Za szybko w dół: ' + num(vy) + ' m/s. Ramiona wytrzymują najwyżej ' + LIM_VY + ' m/s.', ship.x, ARM_ALT);
      return;
    }
    if (Math.abs(ship.vx) >= LIM_VX) {
      crash('Za szybki dryf w bok: ' + num(Math.abs(ship.vx)) + ' m/s (najwyżej ' + LIM_VX + ' m/s).', ship.x, ARM_ALT);
      return;
    }
    // udało się!
    var pDx = 1 - Math.abs(dx) / LIM_DX;
    var pVy = 1 - Math.max(0, vy) / LIM_VY;
    var pVx = 1 - Math.abs(ship.vx) / LIM_VX;
    var score = Math.round(1000 + ship.fuel * 20 + pDx * 1000 + pVy * 1000 + pVx * 500);
    var quality = (pDx + pVy + pVx) / 3;
    var starsN = quality > 0.7 ? 3 : (quality > 0.4 ? 2 : 1);
    var isRecord = score > best;
    if (isRecord) {
      best = score;
      try { window.localStorage.setItem(LV.record, String(best)); } catch (e) { /* nic */ }
    }
    // postęp: odblokuj następny etap
    var next = levelIdx < LEVELS.length - 1 ? levelIdx + 1 : null;
    var newUnlock = next !== null && unlocked < next;
    completed[levelIdx] = true;
    if (newUnlock) unlocked = next;
    saveProgress();
    result = {
      ok: true, title: 'ZŁAPANY!', show: false, score: score, stars: starsN, record: isRecord,
      next: next, newUnlock: newUnlock,
      stats: [
        'Prędkość w dół: ' + num(Math.max(0, vy)) + ' m/s',
        'Odległość od środka: ' + num(Math.abs(dx)) + ' m',
        'Dryf w bok: ' + num(Math.abs(ship.vx)) + ' m/s',
        'Zostało paliwa: ' + Math.round(ship.fuel) + '%'
      ]
    };
    state = 'zlapany';
    stateTime = 0;
    catchFrom = { x: ship.x, alt: ship.alt };
    ship.throttle = 0;
    shake = 0.25;
    for (var i = 0; i < 16; i++) {
      addParticle({ t: 'para', x: ship.x + rand(-6, 6), a: ARM_ALT + rand(-1, 1), vx: rand(-6, 6), va: rand(-1, 3),
        r: rand(1.5, 3), grow: 3, max: rand(1, 2), drag: 1.5, wind: true });
    }
  }

  function updateWind(dt) {
    windTimer -= dt;
    if (windTimer <= 0) {
      windTarget = rand(-1, 1) * LV.windMax;
      windTimer = rand(LV.windT[0], LV.windT[1]);
    }
    wind += (windTarget - wind) * Math.min(1, dt * 0.4);
  }

  function hoverThrottle() {
    var massFactor = 1 + 0.3 * (1 - ship.fuel / FUEL_MAX);
    return G / (THRUST_ACC * massFactor);
  }

  function updateFlight(dt) {
    var up = isDown('ArrowUp') || isDown('KeyW') || btnDown('gora');
    var down = isDown('ArrowDown') || isDown('KeyS') || btnDown('dol');
    var left = isDown('ArrowLeft') || isDown('KeyA') || btnDown('lewo');
    var right = isDown('ArrowRight') || isDown('KeyD') || btnDown('prawo');

    var rcs = 0;
    if (ship.fuel > 0) {
      if (up) ship.throttle += THROTTLE_RATE * dt;
      if (down) ship.throttle -= THROTTLE_RATE * dt;
      ship.throttle = clamp(ship.throttle, 0, 1);
      if (left) rcs -= 1;
      if (right) rcs += 1;
    } else {
      ship.throttle = 0;
    }
    ship.rcs = rcs;
    flightTime += dt;
    if (ignitionAt === null && ship.throttle > 0.02) {
      ignitionAt = clamp(1 - (ship.alt + PIN_H - ARM_ALT) / (startAlt + PIN_H - ARM_ALT), 0, 1);
    }

    var massFactor = 1 + 0.3 * (1 - ship.fuel / FUEL_MAX);
    var ay = ship.throttle * THRUST_ACC * massFactor - G - DRAG_Y * ship.vy * Math.abs(ship.vy);
    var ax = rcs * RCS_ACC + WIND_PULL * (wind - ship.vx) - SIDE_DAMP * ship.vx;

    ship.fuel -= (ship.throttle * FUEL_BURN + Math.abs(rcs) * RCS_BURN) * dt;
    if (ship.fuel <= 0) { ship.fuel = 0; ship.throttle = 0; }

    var prevPins = ship.alt + PIN_H;
    ship.vx += ax * dt;
    ship.vy += ay * dt;
    ship.x += ship.vx * dt;
    ship.alt += ship.vy * dt;

    // przechył tylko dla wyglądu (w stopniach)
    var tiltTarget = clamp(ship.vx * 0.7 + rcs * 1.5, -8, 8);
    ship.tilt += (tiltTarget - ship.tilt) * Math.min(1, dt * 3);

    // brzegi ekranu
    if (ship.x < SHIP_R + 2) { ship.x = SHIP_R + 2; if (ship.vx < 0) ship.vx = 0; }
    if (ship.x > WORLD_W - SHIP_R - 2) { ship.x = WORLD_W - SHIP_R - 2; if (ship.vx > 0) ship.vx = 0; }
    if (ship.alt > 900) { ship.alt = 900; if (ship.vy > 0) ship.vy = 0; }

    // --- zderzenia ---
    var pins = ship.alt + PIN_H;
    var overArms = shipOverlaps(ARM_ROOT - ARM_LEN, ARM_ROOT);
    if (overArms && prevPins > ARM_ALT && pins <= ARM_ALT) {
      tryCatch();
      return;
    }
    if (overArms && pins < ARM_ALT && ship.alt + SHIP_H > ARM_ALT && ship.alt < ARM_ALT + 1) {
      crash('Starship wleciał bokiem w ramię wieży. Trzeba wejść między ramiona od góry.', ship.x, ARM_ALT);
      return;
    }
    if (shipOverlaps(TOWER_X - TOWER_HALF, TOWER_X + TOWER_HALF) && ship.alt < TOWER_TOP) {
      crash('Uderzenie w wieżę! Ramiona są po lewej stronie wieży.', TOWER_X - TOWER_HALF, Math.min(ship.alt + SHIP_H * 0.5, TOWER_TOP));
      return;
    }
    if (shipOverlaps(OLM_X1, OLM_X2) && ship.alt < OLM_H) {
      crash('Starship spadł na stół startowy.', ship.x, OLM_H);
      return;
    }
    if (ship.alt <= 0) {
      var v = -ship.vy;
      crash(v < 4
        ? 'Delikatnie, ale Starship nie ma nóg do lądowania – przewrócił się. Trzeba go złapać ramionami wieży!'
        : 'Starship uderzył w ziemię z prędkością ' + num(v) + ' m/s.', ship.x, 2);
      return;
    }

    emitExhaust(dt);
  }

  function emitExhaust(dt) {
    var th = ship.throttle;
    // dym/pył spod silników, gdy płomień dotyka ziemi
    if (th > 0.05) {
      var flameLen = 5 + 32 * th;
      var tipAlt = ship.alt - 1.6 - flameLen;
      if (tipAlt < 6) {
        emitAcc.pyl += dt * 60 * th * clamp(1 - ship.alt / (flameLen + 10), 0.2, 1);
        while (emitAcc.pyl > 1) {
          emitAcc.pyl -= 1;
          var dir = Math.random() < 0.5 ? -1 : 1;
          // na Ziemi część to para wodna; na Księżycu pył leci po łuku (brak powietrza)
          addParticle({ t: LV.steam && Math.random() < 0.4 ? 'para' : 'pyl', x: ship.x + rand(-3, 3), a: rand(0.5, 2),
            vx: dir * rand(15, 40), va: LV.dustG ? rand(1, 6) : rand(0, 5), g: -G * LV.dustG,
            r: rand(2, 4), grow: rand(4, 7), max: rand(1.2, 2.4), drag: LV.dustDrag, wind: true });
        }
      }
    }
    // obłoczki gazu z silniczków bocznych (wylatują w przeciwną stronę niż pchają)
    if (ship.rcs !== 0) {
      emitAcc.gaz += dt * 40;
      while (emitAcc.gaz > 1) {
        emitAcc.gaz -= 1;
        var side = -ship.rcs;
        var hAlt = Math.random() < 0.5 ? 46 : 6;
        addParticle({ t: 'gaz', x: ship.x + side * (SHIP_R - (hAlt > 40 ? 1.6 : 0)), a: ship.alt + hAlt + rand(-0.5, 0.5),
          vx: side * rand(18, 30) + ship.vx, va: ship.vy + rand(-2, 2), r: rand(0.5, 0.9), grow: rand(3, 5), max: rand(0.3, 0.5), drag: 4 });
      }
    }
  }

  function updateCaught(dt) {
    var t = clamp(stateTime / 0.9, 0, 1);
    armOpen = 1 - easeInOut(t);
    var restAlt = ARM_ALT - PIN_H;
    ship.x = lerp(catchFrom.x, CATCH_X, easeInOut(t));
    // lekkie ugięcie ramion (amortyzatory)
    var sag = Math.sin(clamp(stateTime / 1.4, 0, 1) * Math.PI) * 0.8 * Math.exp(-stateTime * 1.5);
    ship.alt = lerp(catchFrom.alt, restAlt, easeInOut(t)) - sag;
    ship.vx = 0;
    ship.vy = 0;
    ship.tilt *= Math.max(0, 1 - dt * 4);
    ship.rcs = 0;
    if (stateTime > 1.5) result.show = true;
  }

  function updateBoom(dt) {
    if (stateTime < 2.5) {
      emitAcc.dym += dt * 14;
      while (emitAcc.dym > 1) {
        emitAcc.dym -= 1;
        addParticle({ t: 'dym', x: boomAt.x + rand(-4, 4), a: boomAt.a + rand(-3, 3), vx: rand(-3, 3), va: rand(4, 9),
          r: rand(3, 5), grow: rand(3, 6), max: rand(3, 5), drag: 0.8, wind: true });
        if (Math.random() < 0.5) {
          addParticle({ t: 'ogien', x: boomAt.x + rand(-3, 3), a: boomAt.a + rand(-2, 2), vx: rand(-3, 3), va: rand(3, 8),
            r: rand(1.5, 3), grow: 3, max: rand(0.4, 0.8), drag: 1 });
        }
      }
    }
    if (stateTime > 1.4) result.show = true;
  }

  function handleAction(a) {
    if (typeof a === 'object') {
      if (a.level > unlocked) {
        lockMsg = 'Etap ' + LEVELS[a.level].nazwa + ' jest zablokowany – najpierw złap Starshipa na etapie ' + LEVELS[a.level - 1].nazwa + '.';
        lockMsgT = 3;
      } else {
        startLevel(a.level);
      }
      return;
    }
    if (state === 'lot') {
      if (a === 'enter' || a === 'retry') reset();
      return;
    }
    if (!result || !result.show) return;
    if (a === 'retry') reset();
    else if (a === 'next' && result.next !== null) startLevel(result.next);
    else if (a === 'first') startLevel(0);
    else if (a === 'enter') {
      if (result.ok && result.next !== null) startLevel(result.next);
      else reset();
    }
  }

  function process(dt) {
    var running = started && focused;
    if (started && !running) return; // pauza

    time += dt;
    updateWind(dt);
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      c.x += (1.5 + wind * 0.6) * PPM * c.p * dt;
      if (c.x > W + 260) c.x = -c.w - 200;
      if (c.x < -c.w - 260) c.x = W + 200;
    }
    if (!running) return;

    if (action) {
      handleAction(action);
      action = null;
    }
    if (state === 'lot' && introT > 0) introT -= dt;
    if (lockMsgT > 0) lockMsgT -= dt;

    // Mars: wiatr niesie pył tuż nad gruntem
    if (LV.blowingDust) {
      dustAcc += dt * (3 + Math.abs(wind) * 2.5);
      while (dustAcc > 1) {
        dustAcc -= 1;
        addParticle({ t: 'pyl', x: rand(0, WORLD_W), a: rand(0.3, 8), vx: wind * rand(1, 1.5), va: rand(-0.3, 0.8),
          r: rand(1.5, 4), grow: rand(1, 3), max: rand(2, 3.5), drag: 0.2, wind: true, fadeIn: true });
      }
    }

    stateTime += dt;
    if (state === 'lot') updateFlight(dt);
    else if (state === 'zlapany') updateCaught(dt);
    else updateBoom(dt);

    updateParticles(dt);

    if (shake > 0) {
      shake = Math.max(0, shake - dt);
      shakeX = rand(-1, 1) * shake * 14;
      shakeY = rand(-1, 1) * shake * 14;
    } else {
      shakeX = shakeY = 0;
    }
    flash = Math.max(0, flash - dt * 4);
  }

  function updateCamera() {
    var focusAlt = state === 'wybuch' && boomAt ? boomAt.a : ship.alt + SHIP_H / 2;
    var target = Math.max(0, focusAlt - (GROUND_Y - 260) / PPM);
    cam = target;
  }

  // ==================================================
  // RYSOWANIE: pomocnicze
  // ==================================================

  function sx(x) { return x * PPM; }
  function sy(a) { return GROUND_Y - (a - cam) * PPM; }

  function txt(x, y, s, size, color, align, weight) {
    ctx.font = (weight || '600') + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(s, x + 1.5, y + 1.5);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function wrapText(s, maxW) {
    var words = s.split(' ');
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  // ==================================================
  // RYSOWANIE: tło
  // ==================================================

  function horizonY() { return GROUND_Y - 46 + cam * PPM * 0.22; }

  function drawSky() {
    if (LV.id === 'ksiezyc') drawSkyMoon();
    else if (LV.id === 'mars') drawSkyMars();
    else drawSkyEarth();
  }

  function drawFarLand() {
    if (LV.id === 'ksiezyc') drawFarMoon();
    else if (LV.id === 'mars') drawFarMars();
    else drawFarEarth();
  }

  // ---------- Księżyc: czarne niebo, Słońce, Ziemia, szare góry i kratery ----------
  function drawSkyMoon() {
    var hy = horizonY();
    var g = ctx.createLinearGradient(0, 0, 0, Math.max(hy, 10));
    g.addColorStop(0, '#000000');
    g.addColorStop(1, '#0b0c11');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Math.max(hy, 0) + 2);
    if (hy < H) {
      ctx.fillStyle = '#0b0c11';
      ctx.fillRect(0, hy, W, H - hy);
    }
    // gwiazdy (bez powietrza nie migoczą)
    ctx.fillStyle = '#fff';
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      if (s.y > hy - 6) continue;
      ctx.globalAlpha = 0.45 + 0.4 * (0.5 + 0.5 * Math.sin(s.tw * 7));
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    var drift = cam * PPM * 0.05;
    // Ziemia
    var ex = 930, ey = 118 + drift;
    ctx.globalCompositeOperation = 'lighter';
    sprite(SP.zimna, ex - 6, ey, 72, 0.16);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(earthImg, ex - 42, ey - 42, 84, 84);
    // Słońce (oślepiające, bez atmosfery)
    var sxp = 110, syp = 72 + drift;
    ctx.globalCompositeOperation = 'lighter';
    sprite(SP.biala, sxp, syp, 150, 0.12);
    sprite(SP.biala, sxp, syp, 44, 0.65);
    sprite(SP.biala, sxp, syp, 16, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(sxp - 130, syp - 0.75, 260, 1.5);
    ctx.globalCompositeOperation = 'source-over';
  }

  function fillRidge(r, baseY, fill) {
    ctx.beginPath();
    ctx.moveTo(0, baseY + 4);
    for (var i = 0; i < r.pts.length; i++) ctx.lineTo(i * r.step, baseY - r.pts[i]);
    ctx.lineTo(W, baseY + 4);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function strokeRidge(r, baseY, color) {
    ctx.beginPath();
    for (var i = 0; i < r.pts.length; i++) ctx.lineTo(i * r.step, baseY - r.pts[i]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  function drawCrater(x, y, rx) {
    var ry = rx * 0.28;
    ctx.fillStyle = 'rgba(205,207,214,0.5)';   // oświetlony wał
    ctx.beginPath();
    ctx.ellipse(x, y - ry * 0.12, rx * 1.15, ry * 1.3, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.clip();
    ctx.fillStyle = 'rgba(52,53,60,0.8)';      // cień lewej ściany
    ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
    ctx.fillStyle = 'rgba(148,150,157,0.85)';  // Słońce z lewej oświetla prawą ścianę
    ctx.beginPath();
    ctx.ellipse(x + rx * 0.38, y + ry * 0.18, rx * 0.88, ry * 0.88, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawFarMoon() {
    var hy = horizonY();
    if (hy > H + 10) return;
    var landY = hy + 16;
    var fg = ctx.createLinearGradient(0, hy - 60, 0, hy + 6);
    fg.addColorStop(0, '#74757c');
    fg.addColorStop(1, '#45464c');
    fillRidge(moonFar, hy + 6, fg);
    strokeRidge(moonFar, hy + 6, 'rgba(' + LV.rim + ',0.35)');
    var mg = ctx.createLinearGradient(0, landY - 30, 0, landY + 2);
    mg.addColorStop(0, '#94959b');
    mg.addColorStop(1, '#66676d');
    fillRidge(moonMid, landY + 2, mg);
    strokeRidge(moonMid, landY + 2, 'rgba(' + LV.rim + ',0.3)');
    var pg = ctx.createLinearGradient(0, landY, 0, landY + 160);
    pg.addColorStop(0, '#85868c');
    pg.addColorStop(1, '#a2a3a8');
    ctx.fillStyle = pg;
    ctx.fillRect(0, landY, W, H - landY);
    for (var i = 0; i < moonCraters.length; i++) {
      var c = moonCraters[i];
      var d = c.d * 150;
      var y = landY + 6 + d;
      if (y > H + 20) continue;
      drawCrater(c.x, y, c.r * (0.35 + d / 90));
    }
  }

  // ---------- Mars: zakurzone różowo-pomarańczowe niebo, góry, rdzawy grunt ----------
  function drawSkyMars() {
    var h = clamp(cam / 450, 0, 1);
    var hy = horizonY();
    var g = ctx.createLinearGradient(0, 0, 0, Math.max(hy, 10));
    g.addColorStop(0, h > 0.5 ? '#3c2228' : '#6e4243');
    g.addColorStop(0.4, '#b07863');
    g.addColorStop(0.8, '#dca488');
    g.addColorStop(1, '#eec6a2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Math.max(hy, 0) + 2);
    if (hy < H) {
      ctx.fillStyle = '#eec6a2';
      ctx.fillRect(0, hy, W, H - hy);
    }
    // wysoko, gdzie powietrze jeszcze rzadsze, widać kilka gwiazd
    if (h > 0.05) {
      ctx.fillStyle = '#fff';
      for (var i = 0; i < stars.length; i += 2) {
        var s = stars[i];
        var a = clamp(1 - s.y / (hy * 0.5), 0, 1) * h * 0.35;
        if (a < 0.03) continue;
        ctx.globalAlpha = a;
        ctx.fillRect(s.x, s.y, s.r, s.r);
      }
      ctx.globalAlpha = 1;
    }
    // małe, blade Słońce za pyłem
    var sxp = 850, syp = hy - 300;
    ctx.globalCompositeOperation = 'lighter';
    sprite(SP.ciepla, sxp, syp, 230, 0.22);
    sprite(SP.biala, sxp, syp, 30, 0.45);
    sprite(SP.biala, sxp, syp, 10, 0.9);
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawFarMars() {
    var hy = horizonY();
    if (hy > H + 10) return;
    var landY = hy + 16;
    var fg = ctx.createLinearGradient(0, hy - 140, 0, hy + 6);
    fg.addColorStop(0, '#c08870');
    fg.addColorStop(1, '#a66a52');
    fillRidge(marsFar, hy + 6, fg);
    strokeRidge(marsFar, hy + 6, 'rgba(' + LV.rim + ',0.25)');
    var mg = ctx.createLinearGradient(0, landY - 50, 0, landY + 2);
    mg.addColorStop(0, '#9c5c44');
    mg.addColorStop(1, '#7a412d');
    fillRidge(marsMid, landY + 2, mg);
    var pg = ctx.createLinearGradient(0, landY, 0, landY + 160);
    pg.addColorStop(0, '#8e4f34');
    pg.addColorStop(1, '#9b5636');
    ctx.fillStyle = pg;
    ctx.fillRect(0, landY, W, H - landY);
    // kamyki na równinie
    for (var i = 0; i < marsPebbles.length; i++) {
      var p = marsPebbles[i];
      var d = p.d * 150;
      var y = landY + 4 + d;
      if (y > H + 10) continue;
      var r = p.r * (0.5 + d / 60);
      ctx.fillStyle = 'rgba(60,28,18,0.55)';
      ctx.beginPath();
      ctx.ellipse(p.x, y, r * 1.4, r * 0.6, 0, 0, TAU);
      ctx.fill();
    }
    // pyłowa mgiełka przy horyzoncie
    var haze = ctx.createLinearGradient(0, hy - 140, 0, landY + 40);
    haze.addColorStop(0, 'rgba(238,196,160,0)');
    haze.addColorStop(0.6, 'rgba(238,196,160,0.38)');
    haze.addColorStop(1, 'rgba(238,196,160,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, hy - 140, W, landY - hy + 180);
  }

  // ---------- Ziemia: zachód słońca nad Boca Chica ----------
  function drawSkyEarth() {
    var h = clamp(cam / 450, 0, 1);
    var hy = horizonY();
    var g = ctx.createLinearGradient(0, 0, 0, Math.max(hy, 10));
    g.addColorStop(0, h > 0.5 ? '#050817' : '#0a1230');
    g.addColorStop(0.45, '#232c5c');
    g.addColorStop(0.75, '#7a5878');
    g.addColorStop(0.92, '#e48d5c');
    g.addColorStop(1, '#f7c47e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Math.max(hy, 0) + 2);
    if (hy < H) {
      ctx.fillStyle = '#f7c47e';
      ctx.fillRect(0, hy, W, H - hy);
    }

    // gwiazdy – mocniejsze wyżej i gdy kamera jest wysoko
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var fade = clamp(1 - s.y / (hy * 0.75), 0, 1);
      var a = fade * (0.35 + 0.55 * h) * (0.75 + 0.25 * Math.sin(time * 2 + s.tw));
      if (a < 0.03) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#fff';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    // poświata słońca tuż pod horyzontem
    ctx.globalCompositeOperation = 'lighter';
    var sunX = 170;
    var glow = ctx.createRadialGradient(sunX, hy + 10, 0, sunX, hy + 10, 420);
    glow.addColorStop(0, 'rgba(255,190,120,0.55)');
    glow.addColorStop(0.3, 'rgba(255,120,80,0.18)');
    glow.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, hy - 420, W, 440);
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawClouds() {
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      var y = GROUND_Y - (c.alt - cam * c.p) * PPM * 0.9;
      if (y < -c.h || y > horizonY() - 6) continue;
      ctx.globalAlpha = c.alpha;
      ctx.drawImage(c.img, c.x, y - c.h / 2);
    }
    ctx.globalAlpha = 1;
  }

  function drawFarEarth() {
    var hy = horizonY();
    if (hy > H + 10) return;
    var landY = hy + 16;

    // morze (Zatoka Meksykańska) z odbiciem zachodu
    var sea = ctx.createLinearGradient(0, hy, 0, landY);
    sea.addColorStop(0, '#5d5a7a');
    sea.addColorStop(1, '#2d3350');
    ctx.fillStyle = sea;
    ctx.fillRect(0, hy, W, landY - hy);
    ctx.globalCompositeOperation = 'lighter';
    var refl = ctx.createRadialGradient(170, hy + 2, 0, 170, hy + 2, 200);
    refl.addColorStop(0, 'rgba(255,170,110,0.45)');
    refl.addColorStop(1, 'rgba(255,170,110,0)');
    ctx.fillStyle = refl;
    ctx.fillRect(0, hy, W, landY - hy);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,220,180,0.35)';
    for (var k = 0; k < 6; k++) ctx.fillRect(120 + k * 19 + Math.sin(time + k) * 3, hy + 3 + k * 2, 30 - k * 3, 1);

    // płaski ląd przybrzeżny
    var land = ctx.createLinearGradient(0, landY, 0, landY + 120);
    land.addColorStop(0, '#3a3a45');
    land.addColorStop(1, '#2a2a31');
    ctx.fillStyle = land;
    ctx.fillRect(0, landY, W, H - landY);

    // sylwetki budynków w oddali (zamglone)
    for (var i = 0; i < farBuildings.length; i++) {
      var b = farBuildings[i];
      var bx = b.x * 1.6 + 20;
      var bh = b.h * 0.9;
      ctx.fillStyle = '#34344a';
      if (b.t === 'zbiornik') {
        ctx.fillRect(bx, landY - bh, b.w, bh);
        ctx.beginPath();
        ctx.ellipse(bx + b.w / 2, landY - bh, b.w / 2, 3, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,190,140,0.18)';
        ctx.fillRect(bx, landY - bh, 2, bh);
      } else if (b.t === 'hala') {
        ctx.fillRect(bx, landY - bh, b.w, bh);
        ctx.fillStyle = 'rgba(255,190,140,0.12)';
        ctx.fillRect(bx, landY - bh, 3, bh);
        ctx.fillStyle = 'rgba(255,230,160,0.5)';
        for (var w = 0; w < 3; w++) ctx.fillRect(bx + 6 + w * (b.w / 3), landY - bh * 0.35, 3, 2);
      } else {
        ctx.strokeStyle = '#34344a';
        ctx.lineWidth = 1;
        ctx.fillRect(bx, landY - bh, b.w, bh);
        ctx.fillRect(bx - 10, landY - bh * 0.62, 10, 3);
        ctx.globalCompositeOperation = 'lighter';
        sprite(SP.czerwona, bx + b.w / 2, landY - bh - 2, 5, 0.5 + 0.5 * Math.sin(time * 3));
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    // mgiełka przy horyzoncie
    var haze = ctx.createLinearGradient(0, hy - 30, 0, landY + 40);
    haze.addColorStop(0, 'rgba(240,170,130,0)');
    haze.addColorStop(0.45, 'rgba(240,170,130,0.2)');
    haze.addColorStop(1, 'rgba(240,170,130,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, hy - 30, W, landY - hy + 70);
  }

  function drawGround() {
    var gy = sy(0);
    if (gy > H + 5) return;
    // teren
    var g = ctx.createLinearGradient(0, gy, 0, gy + 50);
    g.addColorStop(0, LV.ground[0]);
    g.addColorStop(1, LV.ground[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, gy, W, H - gy + 10);
    // betonowy plac pod wieżą i stołem startowym
    var px1 = sx(TOWER_X - 48), px2 = sx(OLM_X2 + 22);
    var pg = ctx.createLinearGradient(0, gy, 0, gy + 40);
    pg.addColorStop(0, LV.pad[0]);
    pg.addColorStop(1, LV.pad[1]);
    ctx.fillStyle = pg;
    ctx.fillRect(px1, gy, px2 - px1, H - gy + 10);
    ctx.strokeStyle = 'rgba(30,30,30,0.35)';
    ctx.lineWidth = 1;
    for (var x = px1 + 30; x < px2; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x - 14, H);
      ctx.stroke();
    }
    // linia horyzontu terenu
    ctx.fillStyle = 'rgba(' + LV.rim + ',0.25)';
    ctx.fillRect(0, gy, W, 1.5);
    if (LV.id === 'ksiezyc') {
      drawRocks(moonRocks, gy, '#7c7d83', '#c4c6cc', 'rgba(0,0,0,0.55)');
      drawSolarPanels(sx(486), gy);
      drawFlag(sx(512), gy);
    } else if (LV.id === 'mars') {
      drawRocks(marsRocks, gy, '#5e3020', '#b0694a', 'rgba(40,15,8,0.35)');
      drawDome(sx(488), gy);
      drawRover(sx(522), gy);
    } else {
      // trawa / krzaki na lewo
      ctx.fillStyle = '#2f3328';
      for (var k = 0; k < 40; k++) {
        var bx = (k * 37.3) % sx(TOWER_X - 55);
        ctx.beginPath();
        ctx.ellipse(bx, gy + 1, 6 + (k % 3) * 3, 2.5, 0, Math.PI, 0);
        ctx.fill();
      }
    }
  }

  // kamienie; Słońce świeci z lewej, więc cień pada w prawo
  function drawRocks(list, gy, base, light, shadow) {
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var px = sx(r.x);
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.ellipse(px + r.w * 1.3, gy + 0.6, r.w * 1.5, 1.6, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.ellipse(px, gy + 0.5, r.w, r.h, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.ellipse(px - r.w * 0.35, gy - r.h * 0.5, r.w * 0.45, r.h * 0.3, 0, 0, TAU);
      ctx.fill();
    }
  }

  // flaga na Księżycu (z poziomym prętem – bo nie ma wiatru, który by ją rozwinął)
  function drawFlag(px, gy) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.moveTo(px, gy);
    ctx.lineTo(px + 46, gy + 2);
    ctx.lineTo(px + 46, gy + 3.2);
    ctx.lineTo(px, gy + 1.5);
    ctx.fill();
    ctx.strokeStyle = '#d8dbe2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px, gy);
    ctx.lineTo(px, gy - 30);
    ctx.lineTo(px + 18, gy - 30);
    ctx.stroke();
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(px + 0.7, gy - 29.3, 17, 5.5);
    ctx.fillStyle = '#dc143c';
    ctx.fillRect(px + 0.7, gy - 23.8, 17, 5.5);
  }

  // panele słoneczne księżycowej bazy, zwrócone w lewo – do Słońca
  function drawSolarPanels(px, gy) {
    for (var i = 0; i < 2; i++) {
      var x = px - 13 + i * 23;
      ctx.strokeStyle = '#c3c7d0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x, gy - 13);
      ctx.stroke();
      ctx.save();
      ctx.translate(x, gy - 15);
      ctx.rotate(-0.6);
      ctx.fillStyle = '#e2e5ec';
      ctx.fillRect(-10.5, -2, 21, 4.4);
      ctx.fillStyle = '#26428c';
      ctx.fillRect(-9.7, -1.5, 19.4, 2.8);
      ctx.fillStyle = 'rgba(190,215,255,0.75)';
      for (var k = -1; k <= 1; k++) ctx.fillRect(k * 5 - 0.3, -1.5, 0.6, 2.8);
      ctx.restore();
    }
  }

  // kopuła bazy na Marsie – w środku rosną rośliny
  function drawDome(px, gy) {
    var R = 19;
    var g = ctx.createRadialGradient(px - 5, gy - 9, 2, px, gy, R);
    g.addColorStop(0, 'rgba(235,255,240,0.95)');
    g.addColorStop(1, 'rgba(110,190,190,0.75)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, gy, R, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#3f8f4a';
    for (var i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(px + i * 6, gy - 3, 3.4, 5 + (i & 1) * 2.5, 0, Math.PI, 0);
      ctx.fill();
    }
    ctx.strokeStyle = '#fbf8f4';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(px, gy, R, Math.PI, 0);
    ctx.moveTo(px, gy - R);
    ctx.lineTo(px, gy);
    ctx.ellipse(px, gy, R * 0.55, R, 0, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#efe9e2';
    ctx.fillRect(px - R - 2, gy - 3, 2 * R + 4, 3);
    ctx.fillStyle = '#c4452a';
    ctx.fillRect(px - R - 2, gy - 3, 2 * R + 4, 1);
  }

  // marsjański łazik ciśnieniowy
  function drawRover(px, gy) {
    ctx.fillStyle = 'rgba(40,15,8,0.35)';
    ctx.beginPath();
    ctx.ellipse(px + 8, gy + 1, 26, 2.2, 0, 0, TAU);
    ctx.fill();
    // zbiornik z tyłu
    ctx.fillStyle = '#34507f';
    roundRect(px - 19, gy - 20, 9, 11, 3);
    ctx.fill();
    // kabina
    var bg = ctx.createLinearGradient(0, gy - 23, 0, gy - 8);
    bg.addColorStop(0, '#f6f2ec');
    bg.addColorStop(1, '#b8aea3');
    ctx.fillStyle = bg;
    roundRect(px - 13, gy - 23, 28, 15, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(' + LV.rim + ',0.6)';
    ctx.fillRect(px - 12, gy - 22, 2, 12);
    // okna
    ctx.fillStyle = '#1d2533';
    roundRect(px + 4, gy - 20, 9, 6, 2);
    ctx.fill();
    ctx.fillRect(px - 7, gy - 19, 3, 3);
    ctx.fillRect(px - 2, gy - 19, 3, 3);
    // podwozie i koła
    ctx.fillStyle = '#4a4a4f';
    ctx.fillRect(px - 16, gy - 9, 33, 3);
    ctx.fillStyle = '#1e1e22';
    for (var i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(px + 1 + i * 11, gy - 3.6, 3.8, 0, TAU);
      ctx.fill();
    }
    // reflektor
    ctx.globalCompositeOperation = 'lighter';
    sprite(SP.ciepla, px + 15, gy - 13, 7, 0.7);
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- stół startowy (OLM) ----------
  function drawOLM() {
    var x1 = sx(OLM_X1), x2 = sx(OLM_X2);
    var yb = sy(0), yt = sy(OLM_H);
    if (yt > H + 5) return;
    var legW = 6;
    var legs = [x1, x1 + (x2 - x1) * 0.33, x1 + (x2 - x1) * 0.66 - legW, x2 - legW];
    for (var i = 0; i < legs.length; i++) {
      var lg = ctx.createLinearGradient(legs[i], 0, legs[i] + legW, 0);
      lg.addColorStop(0, LOOK.olm[0]);
      lg.addColorStop(1, LOOK.olm[1]);
      ctx.fillStyle = lg;
      ctx.fillRect(legs[i], yt + 8, legW, yb - yt - 8);
    }
    // stół (pierścień)
    var tg = ctx.createLinearGradient(0, yt, 0, yt + 12);
    tg.addColorStop(0, LOOK.olm[2]);
    tg.addColorStop(1, LOOK.olm[3]);
    ctx.fillStyle = tg;
    ctx.fillRect(x1 - 6, yt, x2 - x1 + 12, 12);
    ctx.fillStyle = '#2c2a29';
    ctx.fillRect(x1 + 10, yt + 4, x2 - x1 - 20, 4);
    // płyta wodna pod spodem
    ctx.fillStyle = '#3d3c3e';
    ctx.fillRect(x1 + 4, yb - 4, x2 - x1 - 8, 4);
  }

  // ---------- wieża Mechazilla ----------
  function lattice(x0, x1, yb, yt, colLeg, colBrace, lit) {
    var legW = 3;
    ctx.fillStyle = colLeg;
    ctx.fillRect(x0, yt, legW, yb - yt);
    ctx.fillRect(x1 - legW, yt, legW, yb - yt);
    var step = 9 * PPM;
    ctx.strokeStyle = colBrace;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (var y = yb; y > yt; y -= step) {
      var y2 = Math.max(yt, y - step);
      ctx.moveTo(x0 + legW, y);
      ctx.lineTo(x1 - legW, y2);
      ctx.moveTo(x1 - legW, y);
      ctx.lineTo(x0 + legW, y2);
    }
    ctx.stroke();
    ctx.fillStyle = colLeg;
    for (var y3 = yb; y3 > yt; y3 -= step) ctx.fillRect(x0, y3 - 2, x1 - x0, 2.5);
    if (lit && LOOK.bands) {
      // kolorowe pasy na przemian z białymi, jak na masztach
      ctx.fillStyle = LOOK.bands;
      for (var y4 = yb - step * 2; y4 > yt; y4 -= step * 4) {
        var top = Math.max(yt, y4 - step * 2);
        ctx.fillRect(x0, top, legW, y4 - top);
        ctx.fillRect(x1 - legW, top, legW, y4 - top);
        for (var y5 = y4; y5 > top; y5 -= step) ctx.fillRect(x0, y5 - 2, x1 - x0, 2.5);
      }
    }
    if (lit && LOOK.dusty) {
      // rdzawy pył osiadł na dole wieży
      var dh = 34 * PPM;
      var dg = ctx.createLinearGradient(0, yb, 0, yb - dh);
      dg.addColorStop(0, 'rgba(150,72,40,0.75)');
      dg.addColorStop(1, 'rgba(150,72,40,0)');
      ctx.fillStyle = dg;
      ctx.fillRect(x0, yb - dh, legW, dh);
      ctx.fillRect(x1 - legW, yb - dh, legW, dh);
    }
    if (lit) {
      // światło słońca na lewych krawędziach
      ctx.fillStyle = 'rgba(' + LV.rim + ',0.45)';
      ctx.fillRect(x0, yt, 1.3, yb - yt);
      ctx.fillRect(x1 - legW, yt, 1.1, yb - yt);
    }
  }

  function drawTowerBack() {
    var x0 = sx(TOWER_X - TOWER_HALF), x1 = sx(TOWER_X + TOWER_HALF);
    var yb = sy(0), yt = sy(TOWER_TOP);
    // tylna ściana kratownicy (ciemniejsza, przesunięta – głębia)
    lattice(x0 + 6, x1 + 6, yb - 4, yt - 4, LOOK.backLeg, LOOK.backBrace, false);
  }

  function drawTowerFront() {
    var x0 = sx(TOWER_X - TOWER_HALF), x1 = sx(TOWER_X + TOWER_HALF);
    var yb = sy(0), yt = sy(TOWER_TOP);
    lattice(x0, x1, yb, yt, LOOK.leg, LOOK.brace, true);

    // szczyt: pokład, maszt odgromowy, wysięgnik
    ctx.fillStyle = LOOK.deck;
    ctx.fillRect(x0 - 6, yt - 6, x1 - x0 + 12, 7);
    ctx.fillStyle = 'rgba(' + LV.rim + ',0.45)';
    ctx.fillRect(x0 - 6, yt - 6, x1 - x0 + 12, 1);
    ctx.strokeStyle = LOOK.mast;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo((x0 + x1) / 2, yt - 6);
    ctx.lineTo((x0 + x1) / 2, yt - 40);
    ctx.stroke();

    if (LV.windMax > 0) drawWindsock(x1 + 4, yt - 6);
    else drawDish(x1 + 1, yt - 6);

    // wózek (carriage), na którym jeżdżą ramiona
    var cy1 = sy(ARM_ALT + 6), cy2 = sy(ARM_ALT - 5);
    var cg = ctx.createLinearGradient(x0 - 5, 0, x1 + 5, 0);
    cg.addColorStop(0, LOOK.carriage[0]);
    cg.addColorStop(0.3, LOOK.carriage[1]);
    cg.addColorStop(1, LOOK.carriage[2]);
    ctx.fillStyle = cg;
    ctx.fillRect(x0 - 5, cy1, x1 - x0 + 10, cy2 - cy1);
    ctx.strokeStyle = 'rgba(20,20,25,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 - 5, cy1, x1 - x0 + 10, cy2 - cy1);
  }

  // antena do łączności z Ziemią (na Księżycu, zamiast rękawa na wiatr)
  function drawDish(px, py) {
    ctx.strokeStyle = LOOK.mast;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py - 10);
    ctx.stroke();
    ctx.save();
    ctx.translate(px, py - 13);
    ctx.rotate(-0.7);
    ctx.fillStyle = '#eef0f5';
    ctx.beginPath();
    ctx.arc(0, -3, 8, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#9096a3';
    ctx.beginPath();
    ctx.ellipse(0, -3, 8, 1.8, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#d9a23a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.restore();
  }

  // rękaw na wiatr (na Księżycu go nie ma – nie ma wiatru)
  function drawWindsock(wx, wy) {
    ctx.strokeStyle = '#555a66';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx, wy - 18);
    ctx.stroke();
    var strength = clamp(Math.abs(wind) / 5, 0.15, 1);
    var dir = wind >= 0 ? 1 : -1;
    var len = 16;
    var droop = (1 - strength) * 12;
    for (var s = 0; s < 4; s++) {
      var t0 = s / 4, t1 = (s + 1) / 4;
      ctx.fillStyle = s % 2 ? '#f2f2f2' : '#ff6b2b';
      ctx.beginPath();
      ctx.moveTo(wx + dir * len * t0 * strength, wy - 18 + droop * t0 - 3 * (1 - t0 * 0.6));
      ctx.lineTo(wx + dir * len * t1 * strength, wy - 18 + droop * t1 - 3 * (1 - t1 * 0.6));
      ctx.lineTo(wx + dir * len * t1 * strength, wy - 18 + droop * t1 + 3 * (1 - t1 * 0.6));
      ctx.lineTo(wx + dir * len * t0 * strength, wy - 18 + droop * t0 + 3 * (1 - t0 * 0.6));
      ctx.closePath();
      ctx.fill();
    }
  }

  // jedno ramię ("pałeczka")
  function drawArm(alt, len, dark) {
    var xr = sx(ARM_ROOT);
    var xt = sx(ARM_ROOT - len);
    var yTop = sy(alt);
    var hh = 2.8 * PPM;
    var g = ctx.createLinearGradient(0, yTop, 0, yTop + hh);
    if (dark) {
      g.addColorStop(0, LOOK.armDark[0]);
      g.addColorStop(1, LOOK.armDark[1]);
    } else {
      g.addColorStop(0, LOOK.arm[0]);
      g.addColorStop(0.5, LOOK.arm[1]);
      g.addColorStop(1, LOOK.arm[2]);
    }
    ctx.fillStyle = g;
    ctx.fillRect(xt, yTop, xr - xt, hh);
    // kratownica
    ctx.strokeStyle = dark ? 'rgba(15,15,20,0.6)' : 'rgba(25,27,32,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = xr; x > xt + 4; x -= 3 * PPM) {
      ctx.moveTo(x, yTop + 1);
      ctx.lineTo(Math.max(xt, x - 3 * PPM), yTop + hh - 1);
    }
    ctx.stroke();
    // szyna, po której jadą bolce Starshipa
    ctx.fillStyle = dark ? '#5a5d66' : LOOK.rail;
    ctx.fillRect(xt, yTop - 1, xr - xt, 1.6);
    // końcówka z amortyzatorem
    ctx.fillStyle = dark ? '#2a2c33' : LOOK.tip;
    ctx.fillRect(xt - 4, yTop - 2, 7, hh + 4);
    if (!dark) {
      ctx.fillStyle = LOOK.tipMark;
      ctx.fillRect(xt - 4, yTop - 2, 7, 2);
    }
  }

  function armLen() { return ARM_LEN * (0.8 + 0.2 * (1 - armOpen)); }

  // znacznik celu – gdzie mają trafić bolce rakiety
  function drawTarget() {
    if (state !== 'lot') return;
    var x1 = sx(CATCH_X - LIM_DX), x2 = sx(CATCH_X + LIM_DX);
    var y = sy(ARM_ALT);
    var pulse = 0.55 + 0.45 * Math.sin(time * 4);
    // na Marsie niebo jest pomarańczowe, więc żółty celownik by się z nim zlewał
    var mars = LV.id === 'mars';
    var col = mars ? '130,240,255' : '243,181,74';
    ctx.strokeStyle = 'rgba(' + col + ',' + (0.5 + 0.4 * pulse) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y - 10); ctx.lineTo(x1, y); ctx.lineTo(x1 + 6, y);
    ctx.moveTo(x2, y - 10); ctx.lineTo(x2, y); ctx.lineTo(x2 - 6, y);
    ctx.stroke();
    // pionowa linia pomocnicza
    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = 'rgba(' + col + ',' + (mars ? 0.95 : 0.18) + ')';
    ctx.lineWidth = mars ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(sx(CATCH_X), y - 14);
    ctx.lineTo(sx(CATCH_X), 0);
    if (mars) {   // ciemna obwódka, żeby linia odcinała się też od jasnego horyzontu
      ctx.save();
      ctx.strokeStyle = 'rgba(20,30,60,0.45)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ==================================================
  // RYSOWANIE: Starship
  // ==================================================

  // obrys kadłuba (w metrach, y w górę, 0 = dół rakiety)
  function hullPath() {
    var R = SHIP_R;
    ctx.beginPath();
    ctx.moveTo(-R, 0.6);
    ctx.lineTo(-R, 33);
    ctx.bezierCurveTo(-R, 42, -2.3, 48.8, 0, 50.3);
    ctx.bezierCurveTo(2.3, 48.8, R, 42, R, 33);
    ctx.lineTo(R, 0.6);
    ctx.closePath();
  }

  function drawShipBody() {
    var R = SHIP_R;

    // silniki Raptor (dzwony dysz)
    var exs = [-2.4, 0, 2.4];
    for (var i = 0; i < 3; i++) {
      var ex = exs[i];
      var bg = ctx.createLinearGradient(ex - 1, 0, ex + 1, 0);
      bg.addColorStop(0, '#2a2a2e');
      bg.addColorStop(0.5, '#6a6560');
      bg.addColorStop(1, '#1e1e22');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(ex - 0.6, 0.6);
      ctx.lineTo(ex + 0.6, 0.6);
      ctx.lineTo(ex + 1.0, -1.6);
      ctx.lineTo(ex - 1.0, -1.6);
      ctx.closePath();
      ctx.fill();
    }

    // kadłub ze stali nierdzewnej
    hullPath();
    var steel = ctx.createLinearGradient(-R, 0, R, 0);
    steel.addColorStop(0, LOOK.steel[0]);
    steel.addColorStop(0.16, LOOK.steel[1]);
    steel.addColorStop(0.36, LOOK.steel[2]);
    steel.addColorStop(0.5, LOOK.steel[3]);
    steel.addColorStop(0.78, LOOK.steel[4]);
    steel.addColorStop(1, LOOK.steel[5]);
    ctx.fillStyle = steel;
    ctx.fill();

    ctx.save();
    hullPath();
    ctx.clip();

    // odbicie słońca po lewej (ciepłe na Ziemi i Marsie, białe na Księżycu)
    var warm = ctx.createLinearGradient(-R, 0, 0, 0);
    warm.addColorStop(0, 'rgba(' + LV.rim + ',0.35)');
    warm.addColorStop(1, 'rgba(' + LV.rim + ',0)');
    ctx.fillStyle = warm;
    ctx.fillRect(-R, 0, R, 51);

    // osłona termiczna z czarnych płytek (strona nawietrzna)
    var edge = LOOK.tileEdge;
    if (edge !== null) {
      ctx.beginPath();
      ctx.moveTo(-R - 1, 0);
      ctx.lineTo(edge, 0);
      for (var y = 0; y < 51; y += 1.2) ctx.lineTo(edge + ((y / 1.2) % 2 ? 0.25 : -0.25), y);
      ctx.lineTo(-R - 1, 51);
      ctx.closePath();
      var tiles = ctx.createLinearGradient(-R, 0, edge, 0);
      tiles.addColorStop(0, '#0e0e11');
      tiles.addColorStop(0.6, '#24252b');
      tiles.addColorStop(1, '#1a1b20');
      ctx.fillStyle = tiles;
      ctx.fill();
      // faktura płytek
      ctx.strokeStyle = 'rgba(80,82,92,0.35)';
      ctx.lineWidth = 0.06;
      ctx.beginPath();
      for (var ty = 0.8; ty < 50; ty += 0.7) {
        ctx.moveTo(-R, ty);
        ctx.lineTo(edge - 0.1, ty);
      }
      ctx.stroke();
    }

    // spawy pierścieni stali
    ctx.strokeStyle = LOOK.seam;
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    for (var ry = 1.9; ry < 33; ry += 1.85) {
      ctx.moveTo(edge === null ? -R : edge, ry);
      ctx.lineTo(R, ry);
    }
    ctx.stroke();
    // pionowy szew i odblask
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-0.2, 0, 0.5, 50);

    if (LV.id === 'ksiezyc') hullMoon();
    else if (LV.id === 'mars') hullMars();

    // osmalenie przy silnikach
    var soot = ctx.createLinearGradient(0, 0, 0, 9);
    soot.addColorStop(0, 'rgba(35,28,22,0.65)');
    soot.addColorStop(1, 'rgba(35,28,22,0)');
    ctx.fillStyle = soot;
    ctx.fillRect(-R, 0, 2 * R, 9);

    // cień po prawej
    var shade = ctx.createLinearGradient(R * 0.4, 0, R, 0);
    shade.addColorStop(0, 'rgba(10,12,20,0)');
    shade.addColorStop(1, 'rgba(10,12,20,0.35)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, R, 51);
    ctx.restore();

    // spódnica silników
    ctx.fillStyle = '#2b2d33';
    ctx.fillRect(-R, 0, 2 * R, 0.8);

    // tylne klapy
    if (LOOK.flaps) {
      flap(-1, 1.8, 12.5, 2.9, true);
      flap(1, 1.8, 12.5, 2.9, false);
      // przednie klapy (na stożku nosa)
      forwardFlap(-1, true);
      forwardFlap(1, false);
    }

    // bolce do łapania (catch pins) – na nich rakieta wisi na ramionach
    ctx.fillStyle = '#c8ccd3';
    ctx.fillRect(R - 0.3, PIN_H - 0.5, 1.1, 1);
    ctx.fillRect(-R - 0.8, PIN_H - 0.5, 1.1, 1);
    if (!LOOK.flaps) {   // bez klap widać mocowanie bolców, więc sięgają aż do kadłuba
      ctx.fillRect(2.8, PIN_H - 0.5, R - 2.8, 1);
      ctx.fillRect(-R, PIN_H - 0.5, R - 2.8, 1);
    }
    if (state === 'lot') {
      ctx.fillStyle = 'rgba(243,181,74,0.9)';
      ctx.beginPath();
      ctx.arc(R + 0.9, PIN_H, 0.5, 0, TAU);
      ctx.arc(-R - 0.9, PIN_H, 0.5, 0, TAU);
      ctx.fill();
    }
  }

  // ozdoby kadłuba na Księżycu: złota folia u dołu i pas paneli słonecznych pod nosem
  function hullMoon() {
    var R = SHIP_R;
    var gold = ctx.createLinearGradient(-R, 0, R, 0);
    gold.addColorStop(0, '#b9822a');
    gold.addColorStop(0.35, '#ffe9a6');
    gold.addColorStop(0.6, '#e0a93c');
    gold.addColorStop(1, '#6e4a12');
    ctx.fillStyle = gold;
    ctx.fillRect(-R, 0, 2 * R, 11);
    ctx.fillRect(-R, 30.6, 2 * R, 1);
    // pognieciona folia
    ctx.strokeStyle = 'rgba(255,248,215,0.55)';
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      ctx.moveTo(-R, 1 + i * 1.8);
      ctx.lineTo(-1.5, 2.2 + i * 1.7);
      ctx.lineTo(1.2, 0.9 + i * 1.8);
      ctx.lineTo(R, 2 + i * 1.7);
    }
    ctx.stroke();
    // panele słoneczne
    ctx.fillStyle = '#1d2f66';
    ctx.fillRect(-R, 32, 2 * R, 4.6);
    ctx.fillStyle = 'rgba(150,190,255,0.7)';
    for (var x = -3; x <= 3; x += 1.5) ctx.fillRect(x - 0.09, 32, 0.18, 4.6);
    ctx.fillRect(-R, 34.2, 2 * R, 0.18);
    hullWindows(40.2, 'rgba(255,226,150,1)');
  }

  // ozdoby kadłuba na Marsie: rdzawe pasy, okna załogi, napis i czerwony pył u dołu
  function hullMars() {
    var R = SHIP_R;
    var x0 = LOOK.tileEdge + 0.3;
    ctx.fillStyle = '#c4452a';
    ctx.fillRect(x0, 34, R - x0, 1.8);
    ctx.fillRect(x0, 32.4, R - x0, 0.7);
    ctx.fillRect(x0, 13.4, R - x0, 1.2);
    ctx.fillRect(-R, 46.4, 2 * R, 5);   // czerwony czubek
    hullWindows(39, 'rgba(60,90,120,1)');
    // napis pionowo wzdłuż kadłuba (oś y jest odwrócona, stąd skala -1)
    ctx.save();
    ctx.translate(1.1, 23.5);
    ctx.scale(1, -1);
    ctx.rotate(-Math.PI / 2);
    ctx.scale(0.1, 0.1);
    ctx.font = '800 48px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#a83a22';
    ctx.fillText('MARS', 0, 0);
    ctx.restore();
    var dust = ctx.createLinearGradient(0, 0, 0, 13);
    dust.addColorStop(0, 'rgba(176,88,50,0.7)');
    dust.addColorStop(1, 'rgba(176,88,50,0)');
    ctx.fillStyle = dust;
    ctx.fillRect(-R, 0, 2 * R, 13);
  }

  function hullWindows(y, color) {
    ctx.fillStyle = color;
    for (var i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(-0.9 + i * 1.7, y, 0.55, 0, TAU);
      ctx.fill();
    }
  }

  function flap(side, y0, y1, out, tiled) {
    var R = SHIP_R;
    ctx.beginPath();
    ctx.moveTo(side * R, y1);
    ctx.lineTo(side * (R + out), y1 - 3);
    ctx.lineTo(side * (R + out), y0 + 0.8);
    ctx.lineTo(side * R, y0);
    ctx.closePath();
    var g = ctx.createLinearGradient(side * R, 0, side * (R + out), 0);
    if (tiled) {
      g.addColorStop(0, '#1c1d22');
      g.addColorStop(1, '#2c2d33');
    } else {
      g.addColorStop(0, LOOK.flap[0]);
      g.addColorStop(1, LOOK.flap[1]);
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.1;
    ctx.stroke();
  }

  function forwardFlap(side, tiled) {
    ctx.beginPath();
    ctx.moveTo(side * 3.6, 45.2);
    ctx.lineTo(side * 5.7, 43.2);
    ctx.lineTo(side * 6.0, 37.2);
    ctx.lineTo(side * 4.5, 36.2);
    ctx.closePath();
    ctx.fillStyle = tiled ? '#1e1f24' : LOOK.foreFlap;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.1;
    ctx.stroke();
  }

  function drawFlame() {
    var th = ship.throttle;
    if (th <= 0.01) return;
    var flick = 0.94 + 0.05 * Math.sin(time * 47) + 0.04 * Math.random();
    var L = (5 + 32 * th) * flick;
    var y0 = -1.6;

    // zewnętrzna smuga (pomarańczowa)
    var g = ctx.createLinearGradient(0, y0, 0, y0 - L * 1.15);
    g.addColorStop(0, 'rgba(255,175,95,' + (0.35 + 0.25 * th) + ')');
    g.addColorStop(0.35, 'rgba(255,120,50,' + (0.18 + 0.15 * th) + ')');
    g.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-3.6, y0);
    ctx.quadraticCurveTo(-5.4, y0 - L * 0.5, -1.0, y0 - L * 1.15);
    ctx.lineTo(1.0, y0 - L * 1.15);
    ctx.quadraticCurveTo(5.4, y0 - L * 0.5, 3.6, y0);
    ctx.closePath();
    ctx.fill();

    // rdzenie trzech silników (niebieskawe) + diamenty uderzeniowe
    var exs = [-2.4, 0, 2.4];
    for (var i = 0; i < 3; i++) {
      var ex = exs[i];
      var cl = L * 0.72;
      var cg = ctx.createLinearGradient(0, y0, 0, y0 - cl);
      cg.addColorStop(0, 'rgba(255,255,255,0.95)');
      cg.addColorStop(0.12, 'rgba(200,220,255,0.8)');
      cg.addColorStop(0.55, 'rgba(140,160,255,0.35)');
      cg.addColorStop(1, 'rgba(100,120,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(ex - 0.85, y0);
      ctx.quadraticCurveTo(ex - 1.0, y0 - cl * 0.4, ex, y0 - cl);
      ctx.quadraticCurveTo(ex + 1.0, y0 - cl * 0.4, ex + 0.85, y0);
      ctx.closePath();
      ctx.fill();
      for (var k = 1; k <= 4; k++) {
        var dy = y0 - k * L * 0.12;
        ctx.fillStyle = 'rgba(255,235,210,' + ((1 - k / 5) * 0.75 * th) + ')';
        ctx.beginPath();
        ctx.ellipse(ex, dy, 0.42, 0.75, 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawShip() {
    if (state === 'wybuch') return;
    var cx = sx(ship.x);
    var cy = sy(ship.alt + SHIP_H / 2);
    if (cy > H + 200 || cy < -200) return;
    ctx.save();
    // nic (także płomień) nie wychodzi pod ziemię
    ctx.beginPath();
    ctx.rect(-50, -1000, W + 100, sy(0) + 1000);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(ship.tilt * Math.PI / 180);
    ctx.translate(0, SHIP_H / 2 * PPM);
    ctx.scale(PPM, -PPM);
    drawShipBody();
    ctx.globalCompositeOperation = 'lighter';
    drawFlame();
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  // poświata płomienia na ziemi i na rakiecie
  function drawFlameLight() {
    var th = ship.throttle;
    if (state !== 'lot' || th < 0.02) return;
    ctx.globalCompositeOperation = 'lighter';
    var nx = sx(ship.x), ny = sy(ship.alt - 2);
    sprite(SP.ciepla, nx, ny, (10 + 20 * th) * PPM * 0.5, 0.35 * th);
    var L = 5 + 32 * th;
    var near = clamp(1 - (ship.alt - L) / 40, 0, 1);
    if (near > 0) {
      var gy = sy(0);
      ctx.save();
      ctx.translate(nx, gy);
      ctx.scale(1, 0.25);
      sprite(SP.ciepla, 0, 0, (25 + 25 * th) * PPM, 0.6 * near * th);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ==================================================
  // RYSOWANIE: cząsteczki i światła
  // ==================================================

  function drawParticles(additive) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var isAdd = p.t === 'ogien' || p.t === 'iskra';
      if (isAdd !== additive) continue;
      var k = p.life / p.max;
      var x = sx(p.x), y = sy(p.a), r = p.r * PPM;
      if (y < -60 || y > H + 60) continue;
      if (p.t === 'ogien') {
        sprite(SP.ogien, x, y, r * 1.4, k * 0.9);
        sprite(SP.ogienRdzen, x, y, r * 0.7, k * k);
      } else if (p.t === 'iskra') {
        ctx.strokeStyle = 'rgba(255,' + Math.round(180 + 60 * k) + ',120,' + k + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - p.vx * 0.03 * PPM, y + p.va * 0.03 * PPM);
        ctx.stroke();
      } else if (p.t === 'dym') {
        sprite(k > 0.75 ? SP.dym : SP.dymJasny, x, y, r, Math.min(1, k * 1.6) * 0.7);
      } else if (p.t === 'pyl') {
        sprite(SP[LV.dust], x, y, r, k * 0.55 * (p.fadeIn ? Math.min(1, (1 - k) * 4) : 1));
      } else if (p.t === 'para') {
        sprite(SP.para, x, y, r, k * 0.5);
      } else if (p.t === 'gaz') {
        sprite(SP.gaz, x, y, r, k * 0.8);
      } else if (p.t === 'odlamek') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.rot);
        ctx.fillStyle = 'rgba(170,175,185,' + Math.min(1, k * 2) + ')';
        ctx.fillRect(-r, -r * 0.4, r * 2, r * 0.8);
        ctx.restore();
      }
    }
  }

  function drawLights() {
    ctx.globalCompositeOperation = 'lighter';
    var blink = Math.sin(time * 3) > 0 ? 1 : 0.25;
    var tx = sx(TOWER_X);
    sprite(SP.czerwona, tx, sy(TOWER_TOP) - 40, 9, 0.9 * blink);
    sprite(SP.czerwona, sx(TOWER_X - TOWER_HALF) - 6, sy(TOWER_TOP) - 4, 6, 0.8 * blink);
    sprite(SP.czerwona, sx(TOWER_X + TOWER_HALF) + 6, sy(TOWER_TOP * 0.55), 6, 0.8 * (1.25 - blink));
    // reflektory na wieży i przy stole startowym
    sprite(SP[LOOK.lamp], sx(TOWER_X - TOWER_HALF) - 2, sy(ARM_ALT - 6), 22, 0.35);
    sprite(SP[LOOK.lamp], sx(OLM_X1 + 14), sy(OLM_H + 1), 30, 0.25);
    sprite(SP.zimna, sx(ARM_ROOT - armLen()), sy(ARM_ALT - 2), 8, 0.5);
    ctx.globalCompositeOperation = 'source-over';
  }

  // ==================================================
  // RYSOWANIE: HUD i nakładki
  // ==================================================

  function speedColor(v, lim) {
    v = Math.abs(v);
    if (v < lim) return '#7ee08a';
    if (v < lim * 2) return '#f3c35a';
    return '#ff7a6b';
  }

  // ---------- dolny pasek w stylu transmisji z lotu ----------
  var BAR_TOP = H - 104;

  // 33 silniki jak w prawdziwym Super Heavy: 3 w środku, 10 w pierścieniu wewnętrznym, 20 w zewnętrznym
  var ENGINES = (function () {
    var list = [];
    var i;
    for (i = 0; i < 3; i++) list.push({ r: 0.19, a: i * TAU / 3 - Math.PI / 2 });
    for (i = 0; i < 10; i++) list.push({ r: 0.47, a: i * TAU / 10 - Math.PI / 2 });
    for (i = 0; i < 20; i++) list.push({ r: 0.82, a: i * TAU / 20 - Math.PI / 2 + TAU / 40 });
    return list;
  })();

  function enginesOn() {
    if (ship.throttle <= 0.005 || state !== 'lot') return 0;
    return clamp(Math.ceil(ship.throttle * ENGINES.length), 3, ENGINES.length);
  }

  function gaugeRing(cx, cy, r, frac, color, marker) {
    ctx.fillStyle = 'rgba(6,8,16,0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, TAU);
    ctx.stroke();
    // łuk: od dołu-lewo (135°) przez górę do dołu-prawo (405°)
    var a0 = Math.PI * 0.75, span = Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, a0, a0 + span);
    ctx.stroke();
    if (frac > 0.002) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, a0, a0 + span * clamp(frac, 0, 1));
      ctx.stroke();
    }
    if (marker !== undefined) {
      var am = a0 + span * clamp(marker, 0, 1);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(am) * (r - 11), cy + Math.sin(am) * (r - 11));
      ctx.lineTo(cx + Math.cos(am) * (r - 1), cy + Math.sin(am) * (r - 1));
      ctx.stroke();
    }
  }

  function gauge(cx, cy, label, value, unit, frac, color, valueColor) {
    var r = 40;
    gaugeRing(cx, cy, r, frac, color);
    txt(cx, cy - 15, label, 10, '#c9d0e6', 'center', '700');
    txt(cx, cy + 3, value, 21, valueColor || '#fff', 'center', '700');
    txt(cx, cy + 21, unit, 10, '#c9d0e6', 'center', '600');
  }

  function drawEngines(cx, cy) {
    var r = 44;
    gaugeRing(cx, cy, r, ship.throttle, '#f3b54a', hoverThrottle());
    var n = enginesOn();
    var R = r - 15;
    for (var i = 0; i < ENGINES.length; i++) {
      var e = ENGINES[i];
      var x = cx + Math.cos(e.a) * e.r * R;
      var y = cy + Math.sin(e.a) * e.r * R;
      var on = i < n;
      ctx.beginPath();
      ctx.arc(x, y, i < 3 ? 3.4 : 3.1, 0, TAU);
      if (on) {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    if (n > 0) {
      ctx.globalCompositeOperation = 'lighter';
      sprite(SP.ciepla, cx, cy, R * 1.1, 0.12 + 0.25 * ship.throttle);
      ctx.globalCompositeOperation = 'source-over';
    }
    txt(cx, cy + r + 9, 'CIĄG ' + Math.round(ship.throttle * 100) + '%', 11, '#dfe4f5', 'center', '700');
  }

  // wskaźnik położenia rakiety (przechył)
  function drawAttitude(cx, cy) {
    var r = 40;
    gaugeRing(cx, cy, r, 0, '#fff');
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 3, 0, TAU);
    ctx.clip();
    // siatka
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, TAU);
    ctx.stroke();
    // mała sylwetka Starshipa
    ctx.translate(cx, cy);
    ctx.rotate(ship.tilt * Math.PI / 180);
    ctx.fillStyle = '#e9edf2';
    ctx.beginPath();
    ctx.moveTo(-3.2, 22);
    ctx.lineTo(-3.2, -10);
    ctx.quadraticCurveTo(-3.2, -20, 0, -25);
    ctx.quadraticCurveTo(3.2, -20, 3.2, -10);
    ctx.lineTo(3.2, 22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a2c33';
    ctx.fillRect(-3.2, -10, 2.2, 32);
    ctx.fillRect(-6, 13, 2.8, 8);
    ctx.fillRect(3.2, 13, 2.8, 8);
    ctx.fillRect(-5, -17, 1.8, 6);
    ctx.fillRect(3.2, -17, 1.8, 6);
    ctx.restore();
    txt(cx, cy - r + 9, 'N', 9, '#c9d0e6', 'center', '700');
  }

  function drawTimeline(cx, y, w) {
    var x0 = cx - w / 2;
    var prog = clamp(1 - (ship.alt + PIN_H - ARM_ALT) / (startAlt + PIN_H - ARM_ALT), 0, 1);
    if (state === 'zlapany') prog = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x0, y - 1, w, 2);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x0, y - 1.5, w * prog, 3);
    var marks = [{ p: 0, t: 'ZEJŚCIE', ly: -12 }];
    if (ignitionAt !== null) marks.push({ p: ignitionAt, t: 'ZAPŁON', ly: 13 }); // podpis pod osią, żeby nie nachodził
    marks.push({ p: 1, t: 'ZŁAPANIE', ly: -12 });
    for (var i = 0; i < marks.length; i++) {
      var m = marks[i];
      var mx = x0 + w * m.p;
      var done = prog >= m.p - 0.001;
      ctx.fillStyle = done ? '#fff' : 'rgba(10,12,20,1)';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mx, y, 4, 0, TAU);
      ctx.fill();
      ctx.stroke();
      txt(clamp(mx, x0 + 22, x0 + w - 22), y + m.ly, m.t, 10, '#dfe4f5', 'center', '700');
    }
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function drawBottomBar() {
    // przyciemnienie dołu ekranu
    var g = ctx.createLinearGradient(0, BAR_TOP - 30, 0, H);
    g.addColorStop(0, 'rgba(4,6,14,0)');
    g.addColorStop(0.45, 'rgba(4,6,14,0.55)');
    g.addColorStop(1, 'rgba(4,6,14,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, BAR_TOP - 30, W, H - BAR_TOP + 30);

    // "ramiona" panelu po bokach (skośne krawędzie jak w transmisji)
    ctx.fillStyle = 'rgba(10,13,26,0.78)';
    ctx.beginPath();
    ctx.moveTo(0, BAR_TOP);
    ctx.lineTo(318, BAR_TOP);
    ctx.lineTo(370, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.moveTo(W, BAR_TOP);
    ctx.lineTo(W - 318, BAR_TOP);
    ctx.lineTo(W - 370, H);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, BAR_TOP + 0.5); ctx.lineTo(318, BAR_TOP + 0.5); ctx.lineTo(370, H);
    ctx.moveTo(W, BAR_TOP + 0.5); ctx.lineTo(W - 318, BAR_TOP + 0.5); ctx.lineTo(W - 370, H);
    ctx.stroke();

    var cy = BAR_TOP + 48;

    // lewa strona: silniki, przechył, paliwo
    drawEngines(62, cy - 4);
    drawAttitude(165, cy);
    var fuelCol = ship.fuel > 30 ? '#7ee08a' : (ship.fuel > 15 ? '#f3c35a' : '#ff7a6b');
    gauge(262, cy, 'PALIWO', String(Math.round(ship.fuel)), '%', ship.fuel / FUEL_MAX, fuelCol, fuelCol);

    // środek: oś zdarzeń, zegar, opis
    drawTimeline(W / 2, BAR_TOP + 30, 360);
    var secs = Math.floor(flightTime);
    var clock = 'T+ ' + pad2(Math.floor(secs / 3600)) + ':' + pad2(Math.floor(secs / 60) % 60) + ':' + pad2(secs % 60);
    txt(W / 2, BAR_TOP + 66, clock, 30, '#fff', 'center', '700');
    var windTxt = LV.windMax === 0 ? 'BRAK WIATRU (PRÓŻNIA)' : 'WIATR ' + (wind < 0 ? '← ' : '→ ') + num(Math.abs(wind)) + ' m/s';
    txt(W / 2, BAR_TOP + 90, 'ETAP ' + (levelIdx + 1) + '/' + LEVELS.length + ': ' + LV.name + '   ·   g = ' + num(G, 2) + ' m/s²   ·   ' + windTxt, 11, '#c9d0e6', 'center', '600');

    // prawa strona: prędkości i wysokość
    var vDown = -ship.vy;
    var vCol = vDown > 0 ? speedColor(vDown, LIM_VY) : '#7ee08a';
    gauge(W - 262, cy, 'PIONOWO', (vDown >= 0 ? '↓' : '↑') + num(Math.abs(vDown)), 'M/S', Math.abs(vDown) / 50, vCol, vCol);
    var hCol = speedColor(ship.vx, LIM_VX);
    gauge(W - 164, cy, 'W BOK', (ship.vx < -0.05 ? '←' : (ship.vx > 0.05 ? '→' : '')) + num(Math.abs(ship.vx)), 'M/S', Math.abs(ship.vx) / 10, hCol, hCol);
    var toArms = state === 'zlapany' ? 0 : Math.round(ship.alt + PIN_H - ARM_ALT);
    gauge(W - 66, cy, 'DO RAMION', String(toArms), 'WYS. ' + Math.max(0, Math.round(ship.alt)) + ' M',
      clamp(toArms / (startAlt + PIN_H - ARM_ALT), 0, 1), '#f3c35a', '#f6d28f');
  }

  // tekst bez cienia (na jasnych przyciskach)
  function plainTxt(x, y, s, size, color, align, weight) {
    ctx.font = (weight || '700') + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  function drawLock(cx, cy, col) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy - 2.5, 3.2, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.fillRect(cx - 5, cy - 2.5, 10, 7.5);
  }

  // przyciski etapów: Ziemia / Księżyc / Mars
  function drawLevelPills() {
    pillRects = [];
    var x = 14, y = 14, w = 116, h = 34;
    for (var i = 0; i < LEVELS.length; i++) {
      var locked = i > unlocked, cur = i === levelIdx;
      ctx.fillStyle = cur ? 'rgba(243,181,74,0.92)' : 'rgba(8,11,26,0.62)';
      roundRect(x, y, w, h, 10);
      ctx.fill();
      if (!cur) {
        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      var col = cur ? '#1c1408' : (locked ? 'rgba(220,226,245,0.4)' : '#dfe4f5');
      plainTxt(x + 12, y + h / 2 + 1, (i + 1) + '. ' + LEVELS[i].name, 13, col, 'left', '800');
      if (locked) drawLock(x + w - 16, y + h / 2, col);
      else if (completed[i]) plainTxt(x + w - 15, y + h / 2 + 1, '✓', 16, cur ? '#1c1408' : '#7ee08a', 'center', '800');
      pillRects.push({ x: x, y: y, w: w, h: h, level: i });
      x += w + 6;
    }
    if (lockMsgT > 0) {
      ctx.globalAlpha = clamp(lockMsgT, 0, 1);
      ctx.font = '600 13px ' + FONT;
      var lines = wrapText(lockMsg, 360);
      for (var j = 0; j < lines.length; j++) txt(16, 64 + j * 18, lines[j], 13, '#ffb08a', 'left', '600');
      ctx.globalAlpha = 1;
    }
  }

  function drawHUD() {
    drawBottomBar();
    drawLevelPills();

    // wskaźnik położenia względem ramion (u góry, na środku)
    if (state === 'lot') {
      var cxm = W / 2, wbar = 340, yb = 34;
      var dx = ship.x - CATCH_X;
      var range = 40;
      ctx.fillStyle = 'rgba(8,11,26,0.62)';
      roundRect(cxm - wbar / 2 - 16, 14, wbar + 32, 58, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(cxm - wbar / 2, yb, wbar, 6);
      ctx.fillStyle = 'rgba(126,224,138,0.7)';
      ctx.fillRect(cxm - wbar / 2 * LIM_DX / range, yb - 2, wbar * LIM_DX / range, 10);
      var mx = cxm + clamp(dx / range, -1, 1) * wbar / 2;
      ctx.fillStyle = Math.abs(dx) < LIM_DX ? '#7ee08a' : '#f3c35a';
      ctx.beginPath();
      ctx.moveTo(mx, yb - 3);
      ctx.lineTo(mx - 7, yb - 13);
      ctx.lineTo(mx + 7, yb - 13);
      ctx.closePath();
      ctx.fill();
      var where = Math.abs(dx) < LIM_DX ? 'nad celem – schodź powoli!' :
        (dx < 0 ? num(-dx) + ' m – leć w prawo →' : num(dx) + ' m – leć w lewo ←');
      txt(cxm, yb + 22, 'DO ŚRODKA RAMION: ' + where, 14, '#dfe4f5', 'center');
    }

    // rekord
    ctx.fillStyle = 'rgba(8,11,26,0.62)';
    roundRect(W - 194, 14, 180, 34, 10);
    ctx.fill();
    txt(W - 104, 31, 'REKORD: ' + best, 15, '#f6d28f', 'center', '700');

    // ostrzeżenia
    if (state === 'lot') {
      var blink = Math.sin(time * 8) > 0;
      if (ship.fuel <= 0) {
        txt(W / 2, 110, 'BRAK PALIWA!', 30, '#ff7a6b', 'center', '800');
      } else if (ship.fuel < 15 && blink) {
        txt(W / 2, 110, 'MAŁO PALIWA', 22, '#ff9b6b', 'center', '700');
      }
      if (introT > 0 && started && focused) {   // nie pod ekranem startowym / pauzą
        ctx.globalAlpha = clamp(introT, 0, 1);
        txt(W / 2, 138, 'ETAP ' + (levelIdx + 1) + '/' + LEVELS.length + ' – ' + LV.name, 28, '#f3b54a', 'center', '800');
        txt(W / 2, 172, LV.intro[0], 17, '#fff', 'center', '600');
        txt(W / 2, 196, LV.intro[1], 17, '#fff', 'center', '600');
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawTouchButtons() {
    if (!usingTouch || state !== 'lot') return;
    for (var i = 0; i < BUTTONS.length; i++) {
      var b = BUTTONS[i];
      var on = btnDown(b.id);
      ctx.fillStyle = on ? 'rgba(243,181,74,0.45)' : 'rgba(10,14,30,0.45)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      txt(b.x, b.y + 1, b.label, 30, '#fff', 'center', '700');
    }
    txt(W - 78, H - 225, 'CIĄG', 13, '#dfe4f5', 'center');
  }

  function drawStar(cx, cy, r, filled) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rr = i % 2 ? r * 0.45 : r;
      var a = -Math.PI / 2 + i * Math.PI / 5;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = filled ? '#f6c544' : 'rgba(255,255,255,0.15)';
    ctx.fill();
    if (filled) {
      ctx.strokeStyle = '#a87512';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawResult() {
    resultBtns = [];
    if (!result || !result.show) return;
    var w = 560, h = result.ok ? 372 : 216;
    var x = (W - w) / 2, y = (H - h) / 2 - 10;
    ctx.fillStyle = 'rgba(6,9,22,0.82)';
    roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = result.ok ? 'rgba(126,224,138,0.6)' : 'rgba(255,122,107,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();

    txt(W / 2, y + 44, result.title, 40, result.ok ? '#7ee08a' : '#ff7a6b', 'center', '800');
    var cy = y + 86;
    if (result.ok) {
      for (var s = 0; s < 3; s++) drawStar(W / 2 - 50 + s * 50, cy + 4, 19, s < result.stars);
      cy += 44;
      txt(W / 2, cy, 'Wynik: ' + result.score + ' pkt' + (result.record ? '  – NOWY REKORD!' : ''), 22, '#f6d28f', 'center', '700');
      cy += 34;
      for (var i = 0; i < result.stats.length; i++) {
        txt(W / 2, cy, result.stats[i], 16, '#dfe4f5', 'center', '500');
        cy += 24;
      }
      var msg = result.next === null ? 'Wszystkie 3 etapy ukończone: Ziemia, Księżyc i Mars!' :
        (result.newUnlock ? 'Odblokowany nowy etap: ' : 'Następny etap: ') + LEVELS[result.next].nazwa + '!';
      txt(W / 2, cy + 6, msg, 17, '#7ee08a', 'center', '700');
      // przyciski
      var defs = result.next !== null
        ? [{ label: 'Powtórz', key: 'R', act: 'retry' },
          { label: 'Dalej: ' + LEVELS[result.next].nazwa + ' →', key: 'Enter', act: 'next', primary: true }]
        : [{ label: 'Powtórz Marsa', key: 'Enter', act: 'retry', primary: true },
          { label: 'Od początku: Ziemia', key: '1', act: 'first' }];
      var bw = 240, bh = 42, gap = 16;
      var bx = W / 2 - bw - gap / 2, by = y + h - 62;
      for (var d = 0; d < defs.length; d++) {
        var b = defs[d];
        ctx.fillStyle = b.primary ? 'rgba(126,224,138,0.92)' : 'rgba(255,255,255,0.12)';
        roundRect(bx, by, bw, bh, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        plainTxt(bx + bw / 2, by + bh / 2 + 1, b.label + (usingTouch ? '' : '  (' + b.key + ')'), 16,
          b.primary ? '#0b1a0e' : '#fff', 'center', '700');
        resultBtns.push({ x: bx, y: by, w: bw, h: bh, act: b.act });
        bx += bw + gap;
      }
      return;
    } else {
      ctx.font = '500 18px ' + FONT;
      var lines = wrapText(result.reason, w - 60);
      for (var j = 0; j < lines.length; j++) {
        txt(W / 2, cy, lines[j], 18, '#dfe4f5', 'center', '500');
        cy += 26;
      }
      cy += 6;
      txt(W / 2, cy, 'Ramiona łapią przy: < ' + LIM_VY + ' m/s w dół, < ' + LIM_VX + ' m/s w bok, < ' + LIM_DX + ' m od środka', 14, '#9aa4c8', 'center', '500');
    }
    var again = usingTouch ? 'Dotknij ekranu – kolejna próba' : 'Enter lub kliknięcie – kolejna próba';
    txt(W / 2, y + h - 28, again, 17, '#fff', 'center', '600');
  }

  function drawStartOverlay() {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, W, H);
    if (!started) {
      // instrukcja jest pod ekranem gry – tu tylko etap, tytuł i zachęta
      txt(W / 2, H / 2 - 110, 'ETAP ' + (levelIdx + 1) + '/' + LEVELS.length + ': ' + LV.name, 22, '#f6d28f', 'center', '700');
      txt(W / 2, H / 2 - 60, 'STARSHIP – MECHAZILLA', 50, '#e8eef8', 'center', '800');
      txt(W / 2, H / 2 - 4, 'KLIKNIJ, ABY ZAGRAĆ', 26, '#f3b54a', 'center', '700');
    } else {
      txt(W / 2, H / 2 - 10, 'PAUZA', 46, '#f3c35a', 'center', '800');
      txt(W / 2, H / 2 + 35, 'KLIKNIJ, ABY GRAĆ DALEJ', 22, '#fff', 'center', '600');
    }
  }

  // ==================================================
  // RENDER
  // ==================================================

  function render() {
    updateCamera();
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;

    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawSky();
    drawClouds();
    drawFarLand();
    drawGround();
    drawOLM();
    drawTowerBack();
    drawArm(ARM_ALT + 1.0, armLen() * 0.97, true);   // tylne ramię (za rakietą)
    drawTowerFront();
    drawTarget();
    drawShip();
    drawArm(ARM_ALT - 0.4, armLen(), false);         // przednie ramię (przed rakietą)
    drawParticles(false);
    drawFlameLight();
    ctx.globalCompositeOperation = 'lighter';
    drawParticles(true);
    ctx.globalCompositeOperation = 'source-over';
    drawLights();
    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = 'rgba(255,230,190,' + (flash * 0.3) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    drawHUD();
    drawTouchButtons();
    drawResult();
    if (!started || !focused) drawStartOverlay();
  }

  // ==================================================
  // ROZMIAR CANVASA I PĘTLA ANIMACJI
  // ==================================================

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var w = Math.max(1, Math.round(rect.width * dpr));
    var h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    S = canvas.width / W;
  }

  var last = performance.now();
  function frame(now) {
    var delta = (now - last) / 1000;
    last = now;
    if (delta > 0.05) delta = 0.05;
    if (delta < 0) delta = 0;

    process(delta);
    render();
    action = null;
    window.requestAnimationFrame(frame);
  }

  // przycisk pełnego ekranu
  var fsButton = document.getElementById('ss-pelny-ekran');
  var screenBox = document.getElementById('ss-ekran');
  if (fsButton && screenBox && screenBox.requestFullscreen) {
    fsButton.hidden = false;
    fsButton.addEventListener('click', function () {
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        screenBox.requestFullscreen().then(function () { canvas.focus(); }).catch(function () { /* nic */ });
      }
    });
  }

  if (window.ResizeObserver) {
    new ResizeObserver(resize).observe(canvas);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('blur', function () { keys = {}; touchBtn = {}; });

  loadProgress();
  startLevel(0);   // zawsze zaczynamy od Ziemi; odblokowane etapy można wybrać przyciskami u góry lub klawiszami 1–3
  resize();
  window.requestAnimationFrame(frame);
})();
