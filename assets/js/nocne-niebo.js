// Mapa nocnego nieba nad Polską (zakładka „Nocne Niebo”).
// Gwiazdy, linie gwiazdozbiorów i Droga Mleczna: d3-celestial (BSD-3), plik assets/data/niebo.json,
// pozycje na epokę J2000. Przeliczenie na wybraną chwilę i miejsce (precesja, nutacja,
// czas gwiazdowy, refrakcja) i położenia planet liczy biblioteka Astronomy Engine.
(function () {
  var svg = document.getElementById("nn-svg");
  var plotno = document.getElementById("nn-tlo");
  var panel = document.getElementById("nn-panel");
  if (!svg || !plotno || !panel || !window.Astronomy) return;

  var A = window.Astronomy;
  var NS = "http://www.w3.org/2000/svg";
  var ST = Math.PI / 180;
  var R0 = 470;          // promień horyzontu na mapie (jednostki SVG)
  var MAKS_MAG = 5.5;    // najsłabsze rysowane gwiazdy
  var KM_NA_JA = 149597870.7;
  var skrypt = document.currentScript;
  var URL_DANYCH = skrypt ? skrypt.getAttribute("data-niebo") : "/assets/data/niebo.json";

  function json(id) {
    var e = document.getElementById(id);
    return e ? JSON.parse(e.textContent) : null;
  }
  var opisyGwiazd = json("nn-gwiazdy") || {};
  var gwiazdozbiory = json("nn-gwiazdozbiory") || {};
  var planetyDane = {};
  (json("nn-planety") || []).forEach(function (p) { planetyDane[p.id] = p; });

  var MIASTA = [
    ["srodek", "Środek Polski", 52.0, 19.4],
    ["bialystok", "Białystok", 53.13, 23.16],
    ["gdansk", "Gdańsk", 54.35, 18.65],
    ["katowice", "Katowice", 50.26, 19.02],
    ["krakow", "Kraków", 50.06, 19.94],
    ["lublin", "Lublin", 51.25, 22.57],
    ["lodz", "Łódź", 51.76, 19.46],
    ["olsztyn", "Olsztyn", 53.78, 20.49],
    ["poznan", "Poznań", 52.41, 16.93],
    ["rzeszow", "Rzeszów", 50.04, 22.0],
    ["suwalki", "Suwałki", 54.1, 22.93],
    ["szczecin", "Szczecin", 53.43, 14.55],
    ["warszawa", "Warszawa", 52.23, 21.01],
    ["wroclaw", "Wrocław", 51.11, 17.03],
    ["zakopane", "Zakopane", 49.3, 19.95]
  ];

  var PLANETY = [
    { id: "Mercury", kolor: "#c9c2b8" },
    { id: "Venus", kolor: "#fff4cf" },
    { id: "Mars", kolor: "#ff8a5c" },
    { id: "Jupiter", kolor: "#ffe7b8" },
    { id: "Saturn", kolor: "#f2d38a" },
    { id: "Uranus", kolor: "#a8e6ef" },
    { id: "Neptune", kolor: "#8fb0ff" }
  ];

  // --- Stan ---
  var stan = {
    miejsce: { id: "srodek", nazwa: "Środek Polski", lat: 52.0, lon: 19.4 },
    czas: new Date(),
    naZywo: true,
    wybrane: null // {typ: "gwiazda"|"cialo"|"gwiazdozbior", ...}
  };
  var dane = null;           // niebo.json
  var gwiazdy = [];          // {ra, dec, mag, bv, hip, kod, oznaczenie, v:[x,y,z], el, x, y, alt, az}
  var linie = {};            // kod -> [[v, v, ...], ...] (wektory J2000)
  var etykiety = {};         // kod -> [v, ...]
  var drogaMleczna = null;   // Uint8Array 360x180
  var warstwy = {};
  var ciala = [];            // policzone planety, Księżyc, Słońce: {id, nazwa, x, y, alt, az, mag, ...}
  var odcinki = {};          // kod -> [[x1,y1,x2,y2], ...] po rzutowaniu (do klikania)
  var obrotNaHoryzont = null;
  var czasAstro = null;
  var obserwator = null;

  // --- Pomocniki ---
  function el(nazwa, atrybuty, rodzic) {
    var e = document.createElementNS(NS, nazwa);
    for (var k in atrybuty) e.setAttribute(k, atrybuty[k]);
    if (rodzic) rodzic.appendChild(e);
    return e;
  }
  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (z) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[z]; });
  }
  function liczba(x, miejsca) {
    return x.toLocaleString("pl-PL", { minimumFractionDigits: miejsca, maximumFractionDigits: miejsca });
  }
  function wektor(raSt, decSt) {
    var ra = raSt * ST, dec = decSt * ST;
    return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  }
  // Obrót wektora macierzą z Astronomy Engine (tak samo jak A.RotateVector, ale bez tworzenia obiektów)
  function obroc(m, v) {
    var r = m.rot;
    return [
      r[0][0] * v[0] + r[1][0] * v[1] + r[2][0] * v[2],
      r[0][1] * v[0] + r[1][1] * v[1] + r[2][1] * v[2],
      r[0][2] * v[0] + r[1][2] * v[1] + r[2][2] * v[2]
    ];
  }
  function obrocWstecz(m, v) {
    var r = m.rot;
    return [
      r[0][0] * v[0] + r[0][1] * v[1] + r[0][2] * v[2],
      r[1][0] * v[0] + r[1][1] * v[1] + r[1][2] * v[2],
      r[2][0] * v[0] + r[2][1] * v[1] + r[2][2] * v[2]
    ];
  }

  // Wektor w układzie horyzontu: [północ, zachód, zenit].
  // Dodajemy refrakcję atmosfery – przy horyzoncie podnosi ona gwiazdy o ok. pół stopnia.
  function zRefrakcja(h) {
    var alt = Math.asin(Math.max(-1, Math.min(1, h[2]))) / ST;
    if (alt < -2) return h;
    var nowa = (alt + A.Refraction("normal", alt)) * ST;
    var poziom = Math.sqrt(h[0] * h[0] + h[1] * h[1]) || 1e-9;
    var c = Math.cos(nowa) / poziom;
    return [h[0] * c, h[1] * c, Math.sin(nowa)];
  }
  function naHoryzont(vJ2000) {
    return zRefrakcja(obroc(obrotNaHoryzont, vJ2000));
  }
  // Rzut stereograficzny z zenitu: N u góry, E po lewej (patrzymy w górę).
  function rzut(h) {
    var k = R0 / (1 + h[2]);
    return { x: h[1] * k, y: -h[0] * k };
  }
  function wysokosc(h) { return Math.asin(Math.max(-1, Math.min(1, h[2]))) / ST; }
  function azymut(h) {
    var az = Math.atan2(-h[1], h[0]) / ST;
    return az < 0 ? az + 360 : az;
  }
  function zAltAz(alt, az) {
    var a = alt * ST, z = az * ST;
    return [Math.cos(a) * Math.cos(z), -Math.cos(a) * Math.sin(z), Math.sin(a)];
  }
  function kierunekSlownie(az) {
    var nazwy = ["północ", "północny wschód", "wschód", "południowy wschód", "południe", "południowy zachód", "zachód", "północny zachód"];
    return nazwy[Math.round(az / 45) % 8];
  }
  function nazwaGwiazdozbioru(kod) {
    return gwiazdozbiory[kod] ? gwiazdozbiory[kod].nazwa : (dane && dane.lacina[kod] ? dane.lacina[kod][0] : kod);
  }

  // --- Przygotowanie danych ---
  function przygotuj(d) {
    dane = d;
    d.gwiazdy.forEach(function (g) {
      if (g[2] > MAKS_MAG) return;
      gwiazdy.push({ ra: g[0], dec: g[1], mag: g[2], bv: g[3], hip: g[4], kod: g[5], oznaczenie: g[6], v: wektor(g[0], g[1]) });
    });
    Object.keys(d.linie).forEach(function (kod) {
      linie[kod] = d.linie[kod].map(function (lam) {
        return lam.map(function (p) { return wektor(p[0], p[1]); });
      });
    });
    Object.keys(d.etykiety).forEach(function (kod) {
      etykiety[kod] = d.etykiety[kod].map(function (p) { return wektor(p[0], p[1]); });
    });
    // Droga Mleczna: rozpakowanie siatki 1° x 1° (wiersze od Dec +89,5° w dół, kolumny od RA 0,5°)
    drogaMleczna = new Uint8Array(360 * 180);
    var poz = 0;
    d.drogaMleczna.forEach(function (w) {
      var poziom = Math.floor(w / 61), n = w % 61;
      for (var i = 0; i < n; i++) drogaMleczna[poz++] = poziom;
    });
  }

  // --- Rysowanie stałych elementów SVG ---
  function kolorGwiazdy(bv) {
    if (bv < 0) return "#b5c8ff";
    if (bv < 0.3) return "#d4deff";
    if (bv < 0.6) return "#f8f7ff";
    if (bv < 1.0) return "#fff1dc";
    if (bv < 1.4) return "#ffd5a8";
    return "#ffb889";
  }
  function promienGwiazdy(mag) {
    return Math.max(0.9, 6.2 - 1.05 * (mag + 1.4) + 0.06 * (mag + 1.4) * (mag + 1.4)) * 0.95;
  }

  function zbudujSvg() {
    var defs = el("defs", {}, svg);
    var clip = el("clipPath", { id: "nn-przytnij" }, defs);
    el("circle", { r: R0 }, clip);

    warstwy.siatka = el("g", { "class": "nn-siatka" }, svg);
    [30, 60].forEach(function (alt) {
      var r = R0 * Math.tan((90 - alt) * ST / 2);
      el("circle", { r: r.toFixed(1) }, warstwy.siatka);
    });

    warstwy.niebo = el("g", { "clip-path": "url(#nn-przytnij)" }, svg);
    warstwy.linie = el("g", { "class": "nn-linie" }, warstwy.niebo);
    warstwy.wybraneLinie = el("g", { "class": "nn-linie nn-linie--wybrane" }, warstwy.niebo);
    warstwy.nazwyGw = el("g", { "class": "nn-nazwy-gwiazdozbiorow" }, warstwy.niebo);
    warstwy.gwiazdy = el("g", { "class": "nn-gwiazdy" }, warstwy.niebo);
    warstwy.nazwy = el("g", { "class": "nn-nazwy" }, warstwy.niebo);
    warstwy.ciala = el("g", { "class": "nn-ciala" }, warstwy.niebo);
    warstwy.znacznik = el("circle", { "class": "nn-znacznik", r: 12, visibility: "hidden" }, warstwy.niebo);

    el("circle", { r: R0, "class": "nn-horyzont" }, svg);
    var kier = el("g", { "class": "nn-kierunki" }, svg);
    [["N", 0, -R0 - 26, "północ"], ["S", 0, R0 + 26, "południe"], ["E", -R0 - 26, 0, "wschód"], ["W", R0 + 26, 0, "zachód"]].forEach(function (k) {
      var t = el("text", { x: k[1], y: k[2], "text-anchor": "middle", "dominant-baseline": "central" }, kier);
      t.textContent = k[0];
      el("title", {}, t).textContent = k[3];
    });

    // Gwiazdy tworzymy raz, potem tylko przesuwamy
    gwiazdy.forEach(function (g) {
      g.el = el("circle", { r: promienGwiazdy(g.mag).toFixed(2), fill: kolorGwiazdy(g.bv) }, warstwy.gwiazdy);
      if (g.mag > 4.5) g.el.setAttribute("opacity", "0.7");
    });

    svg.addEventListener("click", klikniecie);
  }

  // --- Tło: kolor nieba (zmierzch) i Droga Mleczna na <canvas> ---
  function rysujTlo(wysSlonca) {
    var ctx = plotno.getContext("2d");
    var N = plotno.width;
    var obraz = ctx.createImageData(N, N);
    var px = obraz.data;
    // kolor nieba: noc -> zmierzch -> dzień
    var noc = [10, 17, 44], dzien = [62, 104, 170];
    var f = Math.max(0, Math.min(1, (wysSlonca + 18) / 24));
    f = f * f;
    var tlo = [0, 1, 2].map(function (i) { return noc[i] + (dzien[i] - noc[i]) * f; });
    var jasnoscDM = 1 - Math.min(1, f * 3); // Drogi Mlecznej nie widać o zmierzchu
    var odwrotnie = obrotNaHoryzont;
    var skala = 1040 / N;
    for (var j = 0; j < N; j++) {
      var y = (j + 0.5) * skala - 520;
      for (var i = 0; i < N; i++) {
        var x = (i + 0.5) * skala - 520;
        var a = x / R0, b = -y / R0, p2 = a * a + b * b;
        if (p2 > 1) continue;
        var o = (j * N + i) * 4;
        var r = tlo[0], g = tlo[1], bb = tlo[2];
        // lekka poświata przy horyzoncie
        var brzeg = p2 * p2 * 10;
        r += brzeg; g += brzeg * 1.3; bb += brzeg * 1.8;
        if (jasnoscDM > 0) {
          var d = 1 + p2;
          var h = [2 * b / d, 2 * a / d, (1 - p2) / d]; // [północ, zachód, zenit]
          var v = obrocWstecz(odwrotnie, h);
          var ra = Math.atan2(v[1], v[0]) / ST;
          if (ra < 0) ra += 360;
          var dec = Math.asin(Math.max(-1, Math.min(1, v[2]))) / ST;
          var kol = Math.min(359, Math.floor(ra));
          var wiersz = Math.min(179, Math.max(0, Math.floor(89.5 - dec + 0.5)));
          var poziom = drogaMleczna[wiersz * 360 + kol];
          if (poziom) {
            var s = poziom * 12 * jasnoscDM * (0.35 + 0.65 * Math.min(1, (1 - p2) * 2.5));
            r += s; g += s * 1.05; bb += s * 1.25;
          }
        }
        px[o] = r; px[o + 1] = g; px[o + 2] = bb; px[o + 3] = 255;
      }
    }
    ctx.putImageData(obraz, 0, 0);
  }

  // --- Linie gwiazdozbiorów z przycinaniem do horyzontu ---
  function sciezkaGwiazdozbioru(kod) {
    var d = "", seg = [];
    linie[kod].forEach(function (lam) {
      var poprz = null;
      lam.forEach(function (v) {
        var h = naHoryzont(v);
        if (poprz) {
          var a = poprz, b = h;
          if (a[2] >= 0 || b[2] >= 0) {
            if (a[2] < 0 || b[2] < 0) {
              // punkt przecięcia z horyzontem
              var t = a[2] / (a[2] - b[2]);
              var c = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
              var dl = Math.sqrt(c[0] * c[0] + c[1] * c[1]) || 1;
              c = [c[0] / dl, c[1] / dl, 0];
              if (a[2] < 0) a = c; else b = c;
            }
            var p = rzut(a), q = rzut(b);
            d += "M" + p.x.toFixed(1) + " " + p.y.toFixed(1) + "L" + q.x.toFixed(1) + " " + q.y.toFixed(1);
            seg.push([p.x, p.y, q.x, q.y]);
          }
        }
        poprz = h;
      });
    });
    odcinki[kod] = seg;
    return d;
  }

  // --- Główne obliczenie i rysowanie ---
  function rysuj() {
    if (!dane) return;
    obserwator = new A.Observer(stan.miejsce.lat, stan.miejsce.lon, 0);
    czasAstro = A.MakeTime(stan.czas);
    obrotNaHoryzont = A.CombineRotation(A.Rotation_EQJ_EQD(czasAstro), A.Rotation_EQD_HOR(czasAstro, obserwator));

    // Słońce (do koloru nieba i oświetlenia Księżyca)
    var slonce = policzCialo("Sun");
    rysujTlo(slonce.alt);

    // Linie gwiazdozbiorów
    warstwy.linie.textContent = "";
    odcinki = {};
    Object.keys(linie).forEach(function (kod) {
      var d = sciezkaGwiazdozbioru(kod);
      if (d) el("path", { d: d, "data-kod": kod }, warstwy.linie);
    });

    // Gwiazdy
    gwiazdy.forEach(function (g) {
      var h = naHoryzont(g.v);
      g.alt = wysokosc(h);
      g.az = azymut(h);
      if (g.alt < 0) { g.el.setAttribute("visibility", "hidden"); g.x = g.y = null; return; }
      var p = rzut(h);
      g.x = p.x; g.y = p.y;
      g.el.setAttribute("cx", p.x.toFixed(1));
      g.el.setAttribute("cy", p.y.toFixed(1));
      g.el.setAttribute("visibility", "visible");
    });

    // Planety, Księżyc, Słońce
    ciala = [slonce];
    PLANETY.forEach(function (p) { ciala.push(policzCialo(p.id, p.kolor)); });
    ciala.push(policzCialo("Moon"));
    rysujCiala(slonce);

    rysujNapisy();

    podswietl();
    opiszChwile(slonce.alt);
    if (stan.wybrane) pokazPanel(stan.wybrane, true);
  }

  function policzCialo(id, kolor) {
    var cialo = A.Body[id];
    var eq = A.Equator(cialo, czasAstro, obserwator, true, true);
    var hor = A.Horizon(czasAstro, obserwator, eq.ra, eq.dec, "normal");
    var c = {
      id: id,
      nazwa: planetyDane[id] ? planetyDane[id].nazwa : id,
      kolor: kolor,
      alt: hor.altitude,
      az: hor.azimuth,
      ra: eq.ra,
      dec: eq.dec,
      odl: eq.dist
    };
    c.h = zAltAz(c.alt, c.az);
    var p = rzut(c.h);
    c.x = p.x; c.y = p.y;
    if (id !== "Sun") c.mag = A.Illumination(cialo, czasAstro).mag;
    return c;
  }

  function rysujCiala(slonce) {
    warstwy.ciala.textContent = "";
    ciala.forEach(function (c) {
      if (c.alt < -0.5) return;
      var g = el("g", { transform: "translate(" + c.x.toFixed(1) + " " + c.y.toFixed(1) + ")", "class": "nn-cialo" }, warstwy.ciala);
      if (c.id === "Sun") {
        el("circle", { r: 13, "class": "nn-slonce" }, g);
        c.r = 13;
      } else if (c.id === "Moon") {
        rysujKsiezyc(g, c, slonce);
        c.r = 11;
      } else {
        var r = Math.max(2.4, Math.min(7, 5 - 0.6 * c.mag));
        if (c.mag < 5) el("circle", { r: r + 3, "class": "nn-planeta-blask", fill: c.kolor }, g);
        el("circle", { r: r, fill: c.kolor, "class": "nn-planeta" }, g);
        c.r = r;
      }
    });
  }

  // --- Napisy bez nachodzenia na siebie ---
  // Każdy napis próbuje kilku miejsc wokół swojego punktu i bierze pierwsze wolne.
  function rysujNapisy() {
    warstwy.nazwy.textContent = "";
    warstwy.nazwyGw.textContent = "";
    var zajete = [];
    function koliduje(b) {
      for (var i = 0; i < zajete.length; i++) {
        var z = zajete[i];
        if (b.x < z.x + z.w && b.x + b.w > z.x && b.y < z.y + z.h && b.y + b.h > z.y) return true;
      }
      return false;
    }
    function nakladanie(b) {
      var suma = 0;
      zajete.forEach(function (z) {
        var w = Math.min(b.x + b.w, z.x + z.w) - Math.max(b.x, z.x);
        var h = Math.min(b.y + b.h, z.y + z.h) - Math.max(b.y, z.y);
        if (w > 0 && h > 0) suma += w * h;
      });
      return suma;
    }
    function wKole(b) {
      var m = R0 - 4;
      return [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].every(function (p) {
        return p[0] * p[0] + p[1] * p[1] < m * m;
      });
    }
    // miejsca: [przesunięcie x, przesunięcie y, wyrównanie] względem punktu, r = promień kropki
    function miejscaWokol(r) {
      var o = r + 5;
      return [[o, 5, "start"], [-o, 5, "end"], [0, -o - 3, "middle"], [0, o + 13, "middle"],
        [o, -o, "start"], [-o, -o, "end"], [o, o + 8, "start"], [-o, o + 8, "end"]];
    }
    function postaw(rodzic, tekst, klasa, x, y, miejsca, obowiazkowy, atrybuty) {
      var t = el("text", atrybuty || {}, rodzic);
      t.setAttribute("class", klasa);
      t.textContent = tekst;
      var najlepsze = null, najmniej = Infinity;
      for (var i = 0; i < miejsca.length; i++) {
        var m = miejsca[i];
        t.setAttribute("x", (x + m[0]).toFixed(1));
        t.setAttribute("y", (y + m[1]).toFixed(1));
        t.setAttribute("text-anchor", m[2]);
        var bb = t.getBBox();
        var b = { x: bb.x - 2, y: bb.y - 1, w: bb.width + 4, h: bb.height + 2 };
        if (!wKole(b)) continue;
        if (!koliduje(b)) { zajete.push(b); return t; }
        var pole = nakladanie(b);
        if (pole < najmniej) { najmniej = pole; najlepsze = [m, b]; }
      }
      if (obowiazkowy && najlepsze) {
        // brak wolnego miejsca: wybieramy to, gdzie napis najmniej zasłania inne
        t.setAttribute("x", (x + najlepsze[0][0]).toFixed(1));
        t.setAttribute("y", (y + najlepsze[0][1]).toFixed(1));
        t.setAttribute("text-anchor", najlepsze[0][2]);
        zajete.push(najlepsze[1]);
        return t;
      }
      if (obowiazkowy) {
        // tuż przy horyzoncie: napis po stronie środka mapy
        var wDol = y < 0;
        t.setAttribute("x", x.toFixed(1));
        t.setAttribute("y", (y + (wDol ? 24 : -14)).toFixed(1));
        t.setAttribute("text-anchor", x > 0 ? "end" : "start");
        return t;
      }
      rodzic.removeChild(t);
      return null;
    }

    // kropki planet i Księżyca też zajmują miejsce
    ciala.forEach(function (c) {
      if (c.alt >= -0.5) zajete.push({ x: c.x - c.r, y: c.y - c.r, w: 2 * c.r, h: 2 * c.r });
    });
    // 1. planety, Księżyc, Słońce (bez Urana i Neptuna – gołym okiem ich nie widać)
    ciala.forEach(function (c) {
      if (c.alt < -0.5 || (c.mag !== undefined && c.mag > 5.5)) return;
      postaw(warstwy.nazwy, c.nazwa, "nn-nazwa-ciala", c.x, c.y, miejscaWokol(c.r).slice(2, 4).concat(miejscaWokol(c.r)), true);
    });
    // 2. jasne gwiazdy
    gwiazdy.forEach(function (g) {
      var o = opisyGwiazd[g.hip];
      if (!o || !o.napis || g.x === null || g.alt < 2) return;
      postaw(warstwy.nazwy, o.nazwa, "nn-nazwa-gwiazdy", g.x, g.y, miejscaWokol(promienGwiazdy(g.mag)), true);
    });
    // 3. gwiazdozbiory (gdy brak miejsca, napis lekko się przesuwa albo znika)
    Object.keys(etykiety).forEach(function (kod) {
      etykiety[kod].forEach(function (v) {
        var h = naHoryzont(v);
        if (wysokosc(h) < 4) return;
        var p = rzut(h);
        postaw(warstwy.nazwyGw, nazwaGwiazdozbioru(kod).toLocaleUpperCase("pl-PL"), "nn-nazwa-gwiazdozbioru", p.x, p.y,
          [[0, 0, "middle"], [0, -16, "middle"], [0, 16, "middle"], [24, 0, "middle"], [-24, 0, "middle"], [0, -30, "middle"], [0, 30, "middle"]],
          false, { "data-kod": kod });
      });
    });
  }

  // Księżyc z prawdziwą fazą; jasna strona zwrócona w stronę Słońca.
  function rysujKsiezyc(g, c, slonce) {
    var R = 11;
    var oswietlenie = A.Illumination(A.Body.Moon, czasAstro).phase_fraction;
    c.faza = oswietlenie;
    c.wiek = A.MoonPhase(czasAstro);
    // kierunek do Słońca na mapie: mały krok od Księżyca po wielkim kole w stronę Słońca
    var m = c.h, s = slonce.h;
    var il = m[0] * s[0] + m[1] * s[1] + m[2] * s[2];
    var t = [s[0] - il * m[0], s[1] - il * m[1], s[2] - il * m[2]];
    var dl = Math.sqrt(t[0] * t[0] + t[1] * t[1] + t[2] * t[2]) || 1;
    var krok = [m[0] + 0.01 * t[0] / dl, m[1] + 0.01 * t[1] / dl, m[2] + 0.01 * t[2] / dl];
    var p = rzut(krok);
    var kat = Math.atan2(p.y - c.y, p.x - c.x) / ST;

    el("circle", { r: R, "class": "nn-ksiezyc-ciemny" }, g);
    var rx = R * Math.abs(1 - 2 * oswietlenie);
    var wypukly = oswietlenie > 0.5 ? 1 : 0;
    // jasna połowa po prawej stronie (+x), terminator jako półelipsa
    var d = "M0 " + (-R) + " A" + R + " " + R + " 0 0 1 0 " + R +
      " A" + rx.toFixed(2) + " " + R + " 0 0 " + wypukly + " 0 " + (-R) + " Z";
    el("path", { d: d, "class": "nn-ksiezyc-jasny", transform: "rotate(" + kat.toFixed(1) + ")" }, g);
  }

  function opiszChwile(wysSlonca) {
    var data = stan.czas.toLocaleString("pl-PL", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    document.getElementById("nn-tytul").textContent = "Niebo nad: " + stan.miejsce.nazwa;
    var pora = "";
    if (wysSlonca > 0) pora = " · Teraz jest dzień – gwiazd nie widać, ale są właśnie w tych miejscach.";
    else if (wysSlonca > -6) pora = " · Zmierzch – widać tylko najjaśniejsze gwiazdy i planety.";
    else if (wysSlonca > -12) pora = " · Zapada zmrok.";
    document.getElementById("nn-podtytul").textContent =
      data + (stan.naZywo ? " (na żywo)" : "") + " · " +
      liczba(stan.miejsce.lat, 1) + "° N, " + liczba(stan.miejsce.lon, 1) + "° E" + pora;
  }

  // --- Klikanie ---
  function punktKlikniecia(e) {
    var pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    var m = svg.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : null;
  }
  function odlOdOdcinka(x, y, s) {
    var dx = s[2] - s[0], dy = s[3] - s[1];
    var t = ((x - s[0]) * dx + (y - s[1]) * dy) / (dx * dx + dy * dy || 1);
    t = Math.max(0, Math.min(1, t));
    var ex = s[0] + t * dx - x, ey = s[1] + t * dy - y;
    return Math.sqrt(ex * ex + ey * ey);
  }

  function klikniecie(e) {
    var p = punktKlikniecia(e);
    if (!p || p.x * p.x + p.y * p.y > (R0 + 10) * (R0 + 10)) return;
    // tolerancja w jednostkach mapy – większa na małym ekranie (palec)
    var skala = 1040 / (svg.getBoundingClientRect().width || 1040);
    var tol = Math.max(14, 16 * skala);

    // 1. planety, Księżyc, Słońce
    var najlepsze = null, najm = tol * 1.3;
    ciala.forEach(function (c) {
      if (c.alt < -0.5) return;
      var d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < najm) { najm = d; najlepsze = { typ: "cialo", id: c.id }; }
    });
    // kliknięty napis gwiazdozbioru
    var kodNapisu = e.target && e.target.getAttribute ? e.target.getAttribute("data-kod") : null;
    if (!najlepsze && kodNapisu) najlepsze = { typ: "gwiazdozbior", kod: kodNapisu };
    // 2. gwiazdy (jaśniejsze mają pierwszeństwo, słabe trzeba trafić dokładniej)
    if (!najlepsze) {
      var wynik = Infinity;
      gwiazdy.forEach(function (g) {
        if (g.x === null) return;
        var d = Math.hypot(g.x - p.x, g.y - p.y);
        if (d > tol * (g.mag < 3 ? 1 : g.mag < 4.5 ? 0.7 : 0.45)) return;
        var w = d + g.mag * 2.2;
        if (w < wynik) { wynik = w; najlepsze = { typ: "gwiazda", hip: g.hip }; }
      });
    }
    // 3. gwiazdozbiór: najbliższa linia albo napis
    if (!najlepsze) {
      var min = tol;
      Object.keys(odcinki).forEach(function (kod) {
        odcinki[kod].forEach(function (s) {
          var d = odlOdOdcinka(p.x, p.y, s);
          if (d < min) { min = d; najlepsze = { typ: "gwiazdozbior", kod: kod }; }
        });
      });
    }
    if (!najlepsze) {
      // klik w puste miejsce: pokaż gwiazdozbiór, w którym leży ten punkt nieba
      var a = p.x / R0, b = -p.y / R0, p2 = a * a + b * b, dd = 1 + p2;
      var v = obrocWstecz(obrotNaHoryzont, [2 * b / dd, 2 * a / dd, (1 - p2) / dd]);
      var ra = Math.atan2(v[1], v[0]) / ST;
      if (ra < 0) ra += 360;
      var kon = A.Constellation(ra / 15, Math.asin(v[2]) / ST);
      najlepsze = { typ: "gwiazdozbior", kod: kon.symbol };
    }
    stan.wybrane = najlepsze;
    podswietl();
    pokazPanel(najlepsze);
  }

  function kodGwiazdozbioruDla(raGodz, dec) {
    return A.Constellation(raGodz, dec).symbol;
  }

  function podswietl() {
    warstwy.wybraneLinie.textContent = "";
    warstwy.znacznik.setAttribute("visibility", "hidden");
    var w = stan.wybrane;
    if (!w) return;
    var kod = null, x = null, y = null;
    if (w.typ === "gwiazdozbior") kod = w.kod;
    if (w.typ === "gwiazda") {
      var g = gwiazdy.filter(function (s) { return s.hip === w.hip; })[0];
      if (g) { kod = kodGwiazdozbioruDla(g.ra / 15, g.dec); x = g.x; y = g.y; }
    }
    if (w.typ === "cialo") {
      var c = ciala.filter(function (s) { return s.id === w.id; })[0];
      if (c && c.alt >= -0.5) { x = c.x; y = c.y; }
    }
    if (kod && linie[kod]) {
      var d = sciezkaGwiazdozbioru(kod);
      if (d) el("path", { d: d }, warstwy.wybraneLinie);
    }
    if (x !== null && x !== undefined) {
      warstwy.znacznik.setAttribute("cx", x.toFixed(1));
      warstwy.znacznik.setAttribute("cy", y.toFixed(1));
      warstwy.znacznik.setAttribute("visibility", "visible");
    }
  }

  // --- Okienko z informacjami ---
  function wiersz(opis, wartosc) {
    return "<div><dt>" + esc(opis) + "</dt><dd>" + esc(wartosc) + "</dd></div>";
  }
  function polozenieSlownie(alt, az) {
    if (alt < 0) return "pod horyzontem (teraz go nie widać)";
    if (alt < 1) return "tuż nad horyzontem, kierunek: " + kierunekSlownie(az);
    if (alt > 80) return "prawie dokładnie nad głową (" + liczba(alt, 0) + "°)";
    return liczba(alt, 0) + "° nad horyzontem, kierunek: " + kierunekSlownie(az);
  }
  function opisJasnosci(mag) {
    if (mag < 0.5) return "bardzo jasna – widać ją nawet w środku miasta";
    if (mag < 2) return "jasna – łatwo ją zobaczyć w mieście";
    if (mag < 3.5) return "średnio jasna – widać ją z osiedla, gdy nie ma Księżyca";
    if (mag < 4.5) return "słaba – potrzebne ciemne niebo";
    return "bardzo słaba – tylko z dala od świateł miasta";
  }
  function nazwaFazy(wiek, faza) {
    if (faza < 0.03) return "nów";
    if (faza > 0.97) return "pełnia";
    var rosnie = wiek < 180;
    if (Math.abs(faza - 0.5) < 0.06) return rosnie ? "pierwsza kwadra" : "ostatnia kwadra";
    if (faza < 0.5) return rosnie ? "rosnący sierp" : "malejący sierp";
    return rosnie ? "Księżyc rosnący (prawie pełnia)" : "Księżyc malejący (po pełni)";
  }

  function pokazPanel(w, odswiezenie) {
    var html = "";
    if (w.typ === "gwiazda") {
      var g = gwiazdy.filter(function (s) { return s.hip === w.hip; })[0];
      if (!g) return;
      var o = opisyGwiazd[g.hip] || {};
      var kod = kodGwiazdozbioruDla(g.ra / 15, g.dec);
      var lac = dane.lacina[kod];
      var oznaczenie = g.oznaczenie && lac ? g.oznaczenie + " " + lac[1] : "";
      var tytul = o.nazwa || oznaczenie || ("Gwiazda HIP " + g.hip);
      html = '<div class="nn-panel-naglowek"><span class="nn-panel-kropka" style="background:' + kolorGwiazdy(g.bv) + '"></span>' +
        "<div><h2>" + esc(tytul) + "</h2><p>gwiazda" + (o.nazwa && oznaczenie ? " · " + esc(oznaczenie) : "") + "</p></div></div><dl>" +
        wiersz("Gwiazdozbiór", nazwaGwiazdozbioru(kod)) +
        wiersz("Jasność", liczba(g.mag, 1) + " mag – " + opisJasnosci(g.mag)) +
        (o.ly ? wiersz("Odległość", "ok. " + liczba(o.ly, o.ly < 20 ? 1 : 0) + " lat świetlnych") : "") +
        '<div class="nn-zywo">' + "<dt>Gdzie jest</dt><dd>" + esc(polozenieSlownie(g.alt, g.az)) + "</dd></div>" +
        wiersz("Katalog", "HIP " + g.hip) +
        "</dl>" + (o.opis ? '<p class="nn-ciekawostka">' + esc(o.opis) + "</p>" : "") +
        (o.ly ? '<p class="nn-uwaga">Światło, które teraz widzisz, wyleciało z tej gwiazdy ' + esc(liczba(o.ly, o.ly < 20 ? 1 : 0)) + " lat temu.</p>" : "");
    } else if (w.typ === "gwiazdozbior") {
      var kod2 = w.kod;
      var gz = gwiazdozbiory[kod2] || {};
      var lac2 = dane.lacina[kod2] || [kod2];
      // najjaśniejsza gwiazda gwiazdozbioru i czy jest nad horyzontem
      var najj = null;
      gwiazdy.forEach(function (s) {
        if (s.kod === kod2 && (!najj || s.mag < najj.mag)) najj = s;
      });
      var widac = odcinki[kod2] && odcinki[kod2].length;
      var gl = null;
      if (najj) gl = opisyGwiazd[najj.hip] ? opisyGwiazd[najj.hip].nazwa : (najj.oznaczenie ? najj.oznaczenie + " " + lac2[1] : null);
      html = '<div class="nn-panel-naglowek"><div><h2>' + esc(gz.nazwa || lac2[0]) + "</h2><p>gwiazdozbiór · łac. " + esc(lac2[0]) + "</p></div></div><dl>" +
        (gl ? wiersz("Najjaśniejsza gwiazda", gl + " (" + liczba(najj.mag, 1) + " mag)") : "") +
        '<div class="nn-zywo"><dt>Gdzie jest</dt><dd>' + esc(najj ? polozenieSlownie(najj.alt, najj.az).replace(/^pod horyzontem.*/, widac ? "częściowo pod horyzontem" : "pod horyzontem (teraz go nie widać)") : "") + "</dd></div>" +
        "</dl>" + (gz.opis ? '<p class="nn-ciekawostka">' + esc(gz.opis) + "</p>" : "");
    } else if (w.typ === "cialo") {
      var c = ciala.filter(function (s) { return s.id === w.id; })[0];
      if (!c) return;
      var pd = planetyDane[c.id] || {};
      var kon = A.Constellation(c.ra, c.dec).symbol;
      var wiersze = "";
      if (c.id === "Moon") {
        wiersze += wiersz("Faza", nazwaFazy(c.wiek, c.faza) + " – oświetlone " + liczba(c.faza * 100, 0) + "%");
        wiersze += wiersz("Odległość od Ziemi", liczba(Math.round(c.odl * KM_NA_JA), 0) + " km");
      } else if (c.id !== "Sun") {
        var odlKm = c.odl * KM_NA_JA;
        wiersze += wiersz("Odległość od Ziemi", odlKm < 1e9 ? liczba(odlKm / 1e6, 1) + " mln km" : liczba(odlKm / 1e9, 2) + " mld km");
        wiersze += wiersz("Światło leci do nas", liczba(odlKm / 299792.458 / 60, 0) + " minut");
      }
      if (c.mag !== undefined) wiersze += wiersz("Jasność", liczba(c.mag, 1) + " mag");
      wiersze += wiersz("Na tle gwiazdozbioru", nazwaGwiazdozbioru(kon));
      var ciek = c.id === "Moon"
        ? "Księżyc przesuwa się na tle gwiazd o swoją szerokość w ciągu godziny. Przesuń suwak czasu o kilka dni, a zobaczysz, jak zmienia fazę i wędruje przez gwiazdozbiory zodiaku."
        : (c.id === "Sun" ? "Nigdy nie patrz na Słońce bez specjalnego filtra – to może trwale uszkodzić wzrok!" : pd.ciekawostka);
      html = '<div class="nn-panel-naglowek"><div><h2>' + esc(c.nazwa) + "</h2><p>" + esc(pd.rodzaj || "") + "</p></div></div><dl>" +
        '<div class="nn-zywo"><dt>Gdzie jest</dt><dd>' + esc(polozenieSlownie(c.alt, c.az)) + "</dd></div>" +
        wiersze + "</dl>" + (ciek ? '<p class="nn-ciekawostka">' + esc(ciek) + "</p>" : "");
    }
    if (html) panel.innerHTML = html;
    if (!odswiezenie && window.matchMedia("(max-width: 960px)").matches) {
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  // --- Sterowanie: miejsce i czas ---
  var wybMiasto = document.getElementById("nn-miasto");
  var poleData = document.getElementById("nn-data");
  var poleGodzina = document.getElementById("nn-godzina");
  var suwak = document.getElementById("nn-suwak");

  function dwie(n) { return (n < 10 ? "0" : "") + n; }
  function ustawPola() {
    var d = stan.czas;
    poleData.value = d.getFullYear() + "-" + dwie(d.getMonth() + 1) + "-" + dwie(d.getDate());
    poleGodzina.value = dwie(d.getHours()) + ":" + dwie(d.getMinutes());
    suwak.value = d.getHours() * 60 + d.getMinutes();
  }
  function czasZPol(minuty) {
    var cz = (poleData.value || "").split("-");
    if (cz.length !== 3) return null;
    var g = (poleGodzina.value || "00:00").split(":");
    var min = minuty !== undefined ? minuty : (+g[0] * 60 + (+g[1] || 0));
    var d = new Date(+cz[0], +cz[1] - 1, +cz[2], Math.floor(min / 60), min % 60, 0);
    return isNaN(d.getTime()) ? null : d;
  }

  var zaplanowane = false;
  function rysujPozniej() {
    if (zaplanowane) return;
    zaplanowane = true;
    requestAnimationFrame(function () { zaplanowane = false; rysuj(); });
  }

  function ustawCzas(d, naZywo) {
    stan.czas = d;
    stan.naZywo = naZywo;
    ustawPola();
    rysujPozniej();
  }

  function zapiszMiejsce() {
    try { localStorage.setItem("nn-miejsce", JSON.stringify(stan.miejsce)); } catch (e) { /* brak dostępu */ }
  }
  function ustawMiejsce(m) {
    stan.miejsce = m;
    var opcja = wybMiasto.querySelector('option[value="wlasne"]');
    if (m.id === "wlasne") {
      if (!opcja) {
        opcja = document.createElement("option");
        opcja.value = "wlasne";
        wybMiasto.insertBefore(opcja, wybMiasto.firstChild);
      }
      opcja.textContent = m.nazwa;
    }
    wybMiasto.value = m.id;
    zapiszMiejsce();
    rysujPozniej();
  }

  MIASTA.forEach(function (m) {
    var o = document.createElement("option");
    o.value = m[0];
    o.textContent = m[1];
    wybMiasto.appendChild(o);
  });
  try {
    var zap = JSON.parse(localStorage.getItem("nn-miejsce") || "null");
    if (zap && typeof zap.lat === "number" && typeof zap.lon === "number") stan.miejsce = zap;
  } catch (e) { /* ignorujemy */ }

  wybMiasto.addEventListener("change", function () {
    var m = MIASTA.filter(function (x) { return x[0] === wybMiasto.value; })[0];
    if (m) ustawMiejsce({ id: m[0], nazwa: m[1], lat: m[2], lon: m[3] });
  });

  var gps = document.getElementById("nn-gps");
  if (!navigator.geolocation) gps.hidden = true;
  gps.addEventListener("click", function () {
    gps.disabled = true;
    gps.textContent = "Szukam…";
    navigator.geolocation.getCurrentPosition(function (poz) {
      gps.disabled = false;
      gps.textContent = "📍 Moja lokalizacja";
      ustawMiejsce({
        id: "wlasne",
        nazwa: "Twoje miejsce",
        lat: Math.round(poz.coords.latitude * 100) / 100,
        lon: Math.round(poz.coords.longitude * 100) / 100
      });
    }, function () {
      gps.disabled = false;
      gps.textContent = "📍 Moja lokalizacja";
      alert("Nie udało się ustalić położenia. Wybierz najbliższe miasto z listy.");
    }, { timeout: 15000, maximumAge: 600000 });
  });

  poleData.addEventListener("change", function () { var d = czasZPol(); if (d) ustawCzas(d, false); });
  poleGodzina.addEventListener("change", function () { var d = czasZPol(); if (d) ustawCzas(d, false); });
  suwak.addEventListener("input", function () {
    var d = czasZPol(+suwak.value);
    if (!d) return;
    stan.czas = d;
    stan.naZywo = false;
    poleGodzina.value = dwie(d.getHours()) + ":" + dwie(d.getMinutes());
    rysujPozniej();
  });
  document.getElementById("nn-teraz").addEventListener("click", function () { ustawCzas(new Date(), true); });
  document.getElementById("nn-wieczor").addEventListener("click", function () {
    var d = new Date();
    d.setHours(22, 0, 0, 0);
    ustawCzas(d, false);
  });

  // Na żywo: odświeżanie co minutę
  setInterval(function () {
    if (stan.naZywo && !document.hidden) ustawCzas(new Date(), true);
  }, 60000);

  // --- Start ---
  // Adres może wskazać chwilę, np. /nocne-niebo/?czas=2026-12-15T22:00
  var parametry = new URLSearchParams(location.search);
  var czasZAdresu = parametry.get("czas") ? new Date(parametry.get("czas")) : null;
  if (czasZAdresu && !isNaN(czasZAdresu.getTime())) { stan.czas = czasZAdresu; stan.naZywo = false; }
  wybMiasto.value = stan.miejsce.id;
  if (stan.miejsce.id === "wlasne") ustawMiejsce(stan.miejsce);
  ustawPola();
  fetch(URL_DANYCH)
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      przygotuj(d);
      zbudujSvg();
      rysuj();
    })
    .catch(function () {
      document.getElementById("nn-podtytul").textContent = "Nie udało się wczytać mapy gwiazd. Odśwież stronę.";
    });
})();
