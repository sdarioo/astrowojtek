/* ============================================================
   Symulacja 3D: Starship – podróż do gwiazd
   Mapa 3D z dziewięcioma gwiazdami. Wybierz cel, a Starship
   poleci z Ziemi do gwiazdy. Licznik pokazuje, ile lat minęłoby
   w prawdziwej podróży przy stałej prędkości 27 000 km/h.
   Model statku jest taki sam jak w grze „Starship – Mechazilla”.
   ============================================================ */
(function () {
  'use strict';

  var canvas = document.getElementById('sym-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var TAU = Math.PI * 2;

  // ---------- dane gwiazd (zgodne z artykułem) ----------
  // kolor: barwa gwiazdy wg jej temperatury, r: promień jądra w px,
  // halo: jak daleko sięga poświata (w promieniach jądra), poz: położenie w scenie (poglądowe)
  var STARS = [
    { nazwa: 'Syriusz', ly: 8.16, odl: '8,16 lat świetlnych', czas: 'około 326 tys. lat',
      typ: 'biała gwiazda', opis: 'Najjaśniejsza gwiazda nocnego nieba widziana z Ziemi.',
      kolor: [205, 219, 255], r: 2.6, halo: 7, poz: [-2.8, 0.4, -1.2] },
    { nazwa: 'Alpha Centauri', ly: 4.40, odl: '4,40 lat świetlnych', czas: 'około 176 tys. lat',
      typ: 'żółta gwiazda, jak Słońce', opis: 'Układ gwiazd położony stosunkowo blisko naszego Układu Słonecznego.',
      kolor: [255, 240, 218], r: 2.4, halo: 6, poz: [-1.7, -0.6, 1.3] },
    { nazwa: 'Rigel', ly: 773, odl: '773 lata świetlne', czas: 'około 30,9 mln lat',
      typ: 'błękitny nadolbrzym', opis: 'Jasny, niebieski nadolbrzym w gwiazdozbiorze Oriona.',
      kolor: [168, 192, 255], r: 3.8, halo: 8, poz: [-2.7, 1.2, 1.9] },
    { nazwa: 'Betelgeza', ly: 427, odl: '427 lat świetlnych', czas: 'około 17,1 mln lat',
      typ: 'czerwony nadolbrzym', opis: 'Czerwony nadolbrzym w gwiazdozbiorze Oriona.',
      kolor: [255, 158, 92], r: 4.2, halo: 7, poz: [1.9, 0.7, 1.5] },
    { nazwa: 'Aldebaran', ly: 65, odl: '65 lat świetlnych', czas: 'około 2,6 mln lat',
      typ: 'pomarańczowy olbrzym', opis: 'Pomarańczowy olbrzym w gwiazdozbiorze Byka.',
      kolor: [255, 192, 134], r: 3.2, halo: 6.5, poz: [-0.2, -1.2, -2.3] },
    { nazwa: 'Antares', ly: 550, odl: '550 lat świetlnych', czas: 'około 22 mln lat',
      typ: 'czerwony nadolbrzym', opis: 'Czerwony nadolbrzym w gwiazdozbiorze Skorpiona.',
      kolor: [255, 146, 88], r: 4.0, halo: 7, poz: [2.8, -0.7, 1.1] },
    { nazwa: 'Arktur', ly: 36.7, odl: '36,7 lat świetlnych', czas: 'około 1,47 mln lat',
      typ: 'pomarańczowy olbrzym', opis: 'Jasny olbrzym w gwiazdozbiorze Wolarza.',
      kolor: [255, 208, 158], r: 3.0, halo: 6.5, poz: [-0.8, 1.5, 2.4] },
    { nazwa: 'Wega', ly: 25, odl: '25 lat świetlnych', czas: 'około 1 mln lat',
      typ: 'biało-błękitna gwiazda', opis: 'Jasna gwiazda w gwiazdozbiorze Lutni.',
      kolor: [200, 214, 255], r: 2.6, halo: 7, poz: [0.3, 1.8, -0.2] },
    { nazwa: 'Gwiazda Polarna', ly: 430, odl: '430 lat świetlnych', czas: 'około 17,2 mln lat',
      typ: 'żółtobiały nadolbrzym', opis: 'Leży blisko północnego bieguna nieba – pomaga odnaleźć kierunek północny.',
      kolor: [255, 243, 226], r: 3.4, halo: 7, poz: [3.1, 0.3, -0.3] }
  ];

  var KM_LY = 9.4607e12;   // km w roku świetlnym
  var SPEED = 27000;       // km/h
  var H_YEAR = 8766;       // godzin w roku
  var FLIGHT_MS = 16000;   // tyle trwa animacja całego lotu

  // ---------- Starship (wymiary jak w grze, w metrach) ----------
  var SHIP_H = 50;
  var SHIP_R = 4.5;

  // ---------- elementy strony ----------
  var el = function (id) { return document.getElementById(id); };
  var sel = el('sym-cel'), range = el('sym-postep');
  STARS.forEach(function (s) {
    var o = document.createElement('option');
    o.textContent = s.nazwa;
    sel.appendChild(o);
  });

  // ---------- stan ----------
  var n = 0, p = 0, playing = false, last = 0, time = 0;
  var ry = -0.35, rx = 0.16, zoom = 1;
  var W = 0, H = 0, dirty = true;
  var screen = [];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(c, d, t) { return [Math.round(c[0] + (d[0] - c[0]) * t), Math.round(c[1] + (d[1] - c[1]) * t), Math.round(c[2] + (d[2] - c[2]) * t)]; }

  // ---------- tło: gwiazdy „w nieskończoności” + Droga Mleczna ----------
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var bgStars = [], milky = [];
  (function initBackground() {
    var r = rng(20261212);
    var tints = [[255, 255, 255], [210, 222, 255], [255, 236, 214], [255, 214, 178], [190, 206, 255]];
    function dir() {
      var z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z);
      return [s * Math.cos(a), z, s * Math.sin(a)];
    }
    var i, d;
    for (i = 0; i < 900; i++) {
      d = dir();
      var b = Math.pow(r(), 3);
      bgStars.push({ d: d, s: 0.35 + b * 1.1, a: 0.25 + b * 0.75, c: tints[Math.floor(r() * tints.length)] });
    }
    // pas Drogi Mlecznej: punkty skupione przy pochylonym wielkim kole
    var tilt = 1.05, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (i = 0; i < 1600; i++) {
      var a = r() * TAU, off = (r() + r() + r() - 1.5) * 0.22;
      var x = Math.cos(a), y = off, z = Math.sin(a);
      var len = Math.hypot(x, y, z);
      x /= len; y /= len; z /= len;
      d = [x, y * ct - z * st, y * st + z * ct];
      bgStars.push({ d: d, s: 0.3 + r() * 0.4, a: 0.18 + r() * 0.35, c: tints[Math.floor(r() * 3)] });
      if (i % 16 === 0) milky.push({ d: d, s: 0.1 + r() * 0.12, a: 0.035 + r() * 0.03 });
    }
  })();

  // ---------- kamera i rzut perspektywiczny ----------
  function rotate(v) {
    var cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    var x = v[0] * cy - v[2] * sy, z = v[0] * sy + v[2] * cy;
    var y = v[1] * cx - z * sx, z2 = v[1] * sx + z * cx;
    return [x, y, z2];
  }
  function focal() { return Math.min(W, H) * 0.816; }
  function project(v) {
    var q = rotate(v), k = focal() * zoom / (5.8 + q[2]);
    return { x: W / 2 + q[0] * k, y: H / 2 - q[1] * k, z: q[2], k: k };
  }
  function depthScale(q) { return clamp(q.k / (focal() * zoom / 5.8), 0.6, 1.7) * Math.sqrt(zoom) * clamp(Math.min(W, H) / 560, 0.75, 1.3); }

  // ---------- rysowanie ----------
  function drawBackground() {
    var bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.8);
    bg.addColorStop(0, '#070c1e');
    bg.addColorStop(0.6, '#03060f');
    bg.addColorStop(1, '#010208');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    var F = focal() * 0.9;
    ctx.globalCompositeOperation = 'lighter';
    // mgiełka Drogi Mlecznej
    for (var j = 0; j < milky.length; j++) {
      var m = milky[j], v = rotate(m.d);
      if (v[2] < 0.15) continue;
      var mx = W / 2 + v[0] / v[2] * F, my = H / 2 - v[1] / v[2] * F, mr = m.s * F;
      if (mx < -mr || mx > W + mr || my < -mr || my > H + mr) continue;
      var g = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      g.addColorStop(0, 'rgba(150,165,215,' + m.a + ')');
      g.addColorStop(1, 'rgba(150,165,215,0)');
      ctx.fillStyle = g;
      ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }
    // drobne gwiazdy
    for (var i = 0; i < bgStars.length; i++) {
      var s = bgStars[i], q = rotate(s.d);
      if (q[2] < 0.1) continue;
      var x = W / 2 + q[0] / q[2] * F, y = H / 2 - q[1] / q[2] * F;
      if (x < 0 || x > W || y < 0 || y > H) continue;
      ctx.fillStyle = rgba(s.c, s.a);
      if (s.s < 0.8) ctx.fillRect(x - s.s / 2, y - s.s / 2, s.s, s.s);
      else { ctx.beginPath(); ctx.arc(x, y, s.s * 0.6, 0, TAU); ctx.fill(); }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Gwiazda: małe, bardzo jasne jądro i krótka, szybko gasnąca poświata
  // (tak wygląda gwiazda na zdjęciu z dobrego teleskopu).
  function drawStar(q, s, selected) {
    var sc = depthScale(q);
    var r = s.r * 1.2 * sc * (selected ? 1.12 : 1);
    var c = s.kolor;
    ctx.globalCompositeOperation = 'lighter';

    var hr = r * s.halo;
    var g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, hr);
    g.addColorStop(0, rgba(c, 0.6));
    g.addColorStop(0.1, rgba(c, 0.3));
    g.addColorStop(0.25, rgba(c, 0.09));
    g.addColorStop(0.55, rgba(c, 0.02));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(q.x, q.y, hr, 0, TAU);
    ctx.fill();

    // cienkie promienie dyfrakcyjne – krótkie i delikatne
    var sl = r * 4.2;
    ctx.lineWidth = Math.max(0.6, r * 0.18);
    for (var a = 0; a < 2; a++) {
      var dx = a ? 0 : sl, dy = a ? sl : 0;
      var lg = ctx.createLinearGradient(q.x - dx, q.y - dy, q.x + dx, q.y + dy);
      lg.addColorStop(0, rgba(c, 0));
      lg.addColorStop(0.5, rgba(mix(c, [255, 255, 255], 0.5), 0.45));
      lg.addColorStop(1, rgba(c, 0));
      ctx.strokeStyle = lg;
      ctx.beginPath();
      ctx.moveTo(q.x - dx, q.y - dy);
      ctx.lineTo(q.x + dx, q.y + dy);
      ctx.stroke();
    }

    // jądro: białe w środku, kolor gwiazdy na brzegu
    var cg = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
    cg.addColorStop(0, 'rgba(255,255,255,1)');
    cg.addColorStop(0.35, rgba(mix(c, [255, 255, 255], 0.65), 0.95));
    cg.addColorStop(0.7, rgba(c, 0.55));
    cg.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    if (selected) {
      ctx.strokeStyle = 'rgba(243,181,74,0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(q.x, q.y, r * 2.6 + 6, 0, TAU);
      ctx.stroke();
    }
    ctx.font = (selected ? '600 ' : '500 ') + '12px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = selected ? '#f6d28f' : 'rgba(223,228,245,0.8)';
    ctx.fillText(s.nazwa, q.x, q.y + r * 2.6 + 20);
    return r;
  }

  function drawEarth(q) {
    var r = 6.5 * depthScale(q);
    ctx.globalCompositeOperation = 'lighter';
    var atm = ctx.createRadialGradient(q.x, q.y, r * 0.9, q.x, q.y, r * 2);
    atm.addColorStop(0, 'rgba(90,160,255,0.35)');
    atm.addColorStop(1, 'rgba(90,160,255,0)');
    ctx.fillStyle = atm;
    ctx.beginPath();
    ctx.arc(q.x, q.y, r * 2, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    var g = ctx.createRadialGradient(q.x - r * 0.4, q.y - r * 0.45, r * 0.1, q.x, q.y, r);
    g.addColorStop(0, '#d9f4ff');
    g.addColorStop(0.25, '#4f9be0');
    g.addColorStop(0.65, '#1d4f93');
    g.addColorStop(1, '#06142c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, TAU);
    ctx.fill();
    // ląd i chmury (delikatnie)
    ctx.save();
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, TAU);
    ctx.clip();
    ctx.fillStyle = 'rgba(80,140,80,0.55)';
    ctx.beginPath();
    ctx.ellipse(q.x - r * 0.25, q.y - r * 0.1, r * 0.35, r * 0.5, 0.5, 0, TAU);
    ctx.ellipse(q.x + r * 0.4, q.y + r * 0.35, r * 0.25, r * 0.2, -0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(q.x + r * 0.1, q.y - r * 0.55, r * 0.6, r * 0.12, -0.2, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.font = '600 12px Inter, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fd3ff';
    ctx.fillText('Ziemia', q.x, q.y + r * 2 + 14);
  }

  // ---------- Starship – ten sam model co w grze „Starship – Mechazilla” ----------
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
      g.addColorStop(0, '#7b828c');
      g.addColorStop(1, '#4a5058');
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
    ctx.fillStyle = tiled ? '#1e1f24' : '#666d77';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.1;
    ctx.stroke();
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
    steel.addColorStop(0, '#5c626c');
    steel.addColorStop(0.16, '#9aa1ab');
    steel.addColorStop(0.36, '#eef1f5');
    steel.addColorStop(0.5, '#cdd3da');
    steel.addColorStop(0.78, '#868d97');
    steel.addColorStop(1, '#474d56');
    ctx.fillStyle = steel;
    ctx.fill();

    ctx.save();
    hullPath();
    ctx.clip();

    // chłodne odbicie światła gwiazd
    var cool = ctx.createLinearGradient(-R, 0, 0, 0);
    cool.addColorStop(0, 'rgba(140,170,255,0.25)');
    cool.addColorStop(1, 'rgba(140,170,255,0)');
    ctx.fillStyle = cool;
    ctx.fillRect(-R, 0, R, 51);

    // osłona termiczna z czarnych płytek
    ctx.beginPath();
    ctx.moveTo(-R - 1, 0);
    ctx.lineTo(-0.9, 0);
    for (var y = 0; y < 51; y += 1.2) ctx.lineTo(-0.9 + ((y / 1.2) % 2 ? 0.25 : -0.25), y);
    ctx.lineTo(-R - 1, 51);
    ctx.closePath();
    var tiles = ctx.createLinearGradient(-R, 0, -0.9, 0);
    tiles.addColorStop(0, '#0e0e11');
    tiles.addColorStop(0.6, '#24252b');
    tiles.addColorStop(1, '#1a1b20');
    ctx.fillStyle = tiles;
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,82,92,0.35)';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    for (var ty = 0.8; ty < 50; ty += 0.7) {
      ctx.moveTo(-R, ty);
      ctx.lineTo(-1, ty);
    }
    ctx.stroke();

    // spawy pierścieni stali
    ctx.strokeStyle = 'rgba(55,60,70,0.4)';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    for (var ry2 = 1.9; ry2 < 33; ry2 += 1.85) {
      ctx.moveTo(-0.9, ry2);
      ctx.lineTo(R, ry2);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-0.2, 0, 0.5, 50);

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

    // tylne i przednie klapy
    flap(-1, 1.8, 12.5, 2.9, true);
    flap(1, 1.8, 12.5, 2.9, false);
    forwardFlap(-1, true);
    forwardFlap(1, false);
  }

  // Płomień w próżni: szerszy, bardziej przezroczysty, z niebieskawymi rdzeniami silników.
  function drawFlame() {
    var flick = 0.94 + 0.05 * Math.sin(time * 0.047) + 0.03 * Math.random();
    var L = 30 * flick;
    var y0 = -1.6;

    var g = ctx.createLinearGradient(0, y0, 0, y0 - L * 1.2);
    g.addColorStop(0, 'rgba(255,190,130,0.45)');
    g.addColorStop(0.35, 'rgba(255,140,80,0.16)');
    g.addColorStop(1, 'rgba(255,100,50,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-3.8, y0);
    ctx.quadraticCurveTo(-9, y0 - L * 0.55, -4, y0 - L * 1.2);
    ctx.lineTo(4, y0 - L * 1.2);
    ctx.quadraticCurveTo(9, y0 - L * 0.55, 3.8, y0);
    ctx.closePath();
    ctx.fill();

    var exs = [-2.4, 0, 2.4];
    for (var i = 0; i < 3; i++) {
      var ex = exs[i], cl = L * 0.7;
      var cg = ctx.createLinearGradient(0, y0, 0, y0 - cl);
      cg.addColorStop(0, 'rgba(255,255,255,0.95)');
      cg.addColorStop(0.12, 'rgba(200,220,255,0.8)');
      cg.addColorStop(0.55, 'rgba(140,160,255,0.3)');
      cg.addColorStop(1, 'rgba(100,120,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(ex - 0.85, y0);
      ctx.quadraticCurveTo(ex - 1.2, y0 - cl * 0.4, ex, y0 - cl);
      ctx.quadraticCurveTo(ex + 1.2, y0 - cl * 0.4, ex + 0.85, y0);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawShip(x, y, angle, ppm, burning) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + Math.PI / 2);   // nos w stronę celu
    ctx.translate(0, SHIP_H / 2 * ppm);
    ctx.scale(ppm, -ppm);
    drawShipBody();
    if (burning) {
      ctx.globalCompositeOperation = 'lighter';
      drawFlame();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  function draw() {
    if (!W || !H) return;
    drawBackground();

    var earthPos = [0, 0, 0], target = STARS[n].poz;
    var e = project(earthPos), tq = project(target);
    var t = p / 1000;

    // trasa: przerywana całość + przebyta część
    ctx.setLineDash([5, 7]);
    ctx.strokeStyle = 'rgba(243,181,74,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(tq.x, tq.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // statek startuje tuż przy Ziemi i zatrzymuje się tuż przed gwiazdą
    var ts = 0.04 + 0.85 * t;
    var shipPos = [target[0] * ts, target[1] * ts, target[2] * ts];
    var sq = project(shipPos);
    if (t > 0) {
      var tr = ctx.createLinearGradient(e.x, e.y, sq.x, sq.y);
      tr.addColorStop(0, 'rgba(243,181,74,0.15)');
      tr.addColorStop(1, 'rgba(243,181,74,0.8)');
      ctx.strokeStyle = tr;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(sq.x, sq.y);
      ctx.stroke();
    }

    // Ziemia i gwiazdy od najdalszych do najbliższych
    var items = [{ q: e, earth: true }];
    screen = [];
    STARS.forEach(function (s, i) {
      var q = project(s.poz);
      screen[i] = { x: q.x, y: q.y, r: 0 };
      items.push({ q: q, i: i });
    });
    items.sort(function (a, b) { return b.q.z - a.q.z; });
    items.forEach(function (it) {
      if (it.earth) drawEarth(it.q);
      else screen[it.i].r = drawStar(it.q, STARS[it.i], it.i === n);
    });

    // Starship
    var ahead = project([target[0] * (ts + 0.05), target[1] * (ts + 0.05), target[2] * (ts + 0.05)]);
    var ang = Math.atan2(ahead.y - sq.y, ahead.x - sq.x);
    var ppm = 1.15 * depthScale(sq);
    drawShip(sq.x, sq.y, ang, ppm, playing);
  }

  // ---------- panel ----------
  function plLat(k) {
    var d = k % 10, dd = k % 100;
    if (k === 1) return 'rok';
    if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return 'lata';
    return 'lat';
  }
  function fmtYears(y) {
    if (y >= 995000) {
      return (y / 1e6).toLocaleString('pl-PL', { maximumFractionDigits: y < 1e7 ? 2 : 1 }) + ' mln lat';
    }
    if (y >= 10000) return Math.round(y / 1000).toLocaleString('pl-PL') + ' tys. lat';
    var k = Math.round(y);
    return k.toLocaleString('pl-PL') + ' ' + plLat(k);
  }

  function update() {
    var s = STARS[n], t = p / 1000;
    el('sym-typ').textContent = s.typ;
    el('sym-odleglosc').textContent = s.odl;
    el('sym-czas').textContent = s.czas;
    el('sym-opis').textContent = s.opis;
    sel.selectedIndex = n;
    range.value = Math.round(p);
    el('sym-procent').textContent = (p / 10).toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    el('sym-minelo').textContent = fmtYears(s.ly * KM_LY / SPEED / H_YEAR * t);
    dirty = true;
  }

  function choose(i) {
    n = i;
    p = 0;
    playing = false;
    update();
  }

  sel.addEventListener('change', function () { choose(sel.selectedIndex); });
  range.addEventListener('input', function () { p = +range.value; playing = false; update(); });
  el('sym-start').addEventListener('click', function () {
    if (p >= 1000) p = 0;
    playing = true;
    last = 0;
    update();
  });
  el('sym-pauza').addEventListener('click', function () { playing = false; dirty = true; });
  el('sym-reset').addEventListener('click', function () { playing = false; p = 0; update(); });

  // ---------- obracanie, przybliżanie, wybór gwiazdy ----------
  var pointers = {}, drag = null, pinch = null;
  function pointerCount() { return Object.keys(pointers).length; }
  function pinchDist() {
    var k = Object.keys(pointers), a = pointers[k[0]], b = pointers[k[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  canvas.addEventListener('pointerdown', function (e) {
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    if (pointerCount() === 2) {
      drag = null;
      pinch = { d: pinchDist(), zoom: zoom };
    } else if (pointerCount() === 1) {
      drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
    }
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!pointers[e.pointerId]) return;
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (pinch && pointerCount() === 2) {
      zoom = clamp(pinch.zoom * pinchDist() / pinch.d, 0.55, 2.2);
      dirty = true;
    } else if (drag) {
      ry += (e.clientX - drag.x) * 0.008;
      rx = clamp(rx + (e.clientY - drag.y) * 0.008, -1.3, 1.3);
      drag.x = e.clientX;
      drag.y = e.clientY;
      dirty = true;
    }
  });
  function endPointer(e) {
    delete pointers[e.pointerId];
    if (pinch) { if (pointerCount() < 2) pinch = null; drag = null; return; }
    if (!drag) return;
    var moved = Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy);
    drag = null;
    if (moved >= 6 || e.type === 'pointercancel') return;
    var rect = canvas.getBoundingClientRect();
    var mx = e.clientX - rect.left, my = e.clientY - rect.top, best = -1, bd = Infinity;
    screen.forEach(function (q, i) {
      var d = Math.hypot(q.x - mx, q.y - my);
      if (d < Math.max(24, q.r * 3) && d < bd) { bd = d; best = i; }
    });
    if (best >= 0) choose(best);
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    zoom = clamp(zoom * (e.deltaY < 0 ? 1.08 : 0.92), 0.55, 2.2);
    dirty = true;
  }, { passive: false });
  canvas.addEventListener('keydown', function (e) {
    var step = 0.08;
    if (e.key === 'ArrowLeft') ry -= step;
    else if (e.key === 'ArrowRight') ry += step;
    else if (e.key === 'ArrowUp') rx = clamp(rx - step, -1.3, 1.3);
    else if (e.key === 'ArrowDown') rx = clamp(rx + step, -1.3, 1.3);
    else if (e.key === '+' || e.key === '=') zoom = clamp(zoom * 1.08, 0.55, 2.2);
    else if (e.key === '-') zoom = clamp(zoom * 0.92, 0.55, 2.2);
    else return;
    e.preventDefault();
    dirty = true;
  });

  // ---------- rozmiar i pętla animacji ----------
  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dirty = true;
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);

  function frame(ts) {
    time = ts;
    if (playing) {
      if (!last) last = ts;
      p = Math.min(1000, p + (ts - last) * 1000 / FLIGHT_MS);
      last = ts;
      if (p >= 1000) playing = false;
      update();
    }
    if (dirty) {
      dirty = false;
      draw();
    }
    requestAnimationFrame(frame);
  }

  resize();
  update();
  requestAnimationFrame(frame);
})();
