---
name: dodaj-artykul
description: Dodaje nowy artykuł na bloga AstroWojtek z przekazanych materiałów (tekst, folder, paczka .zip, notatki). Gotowy tekst tylko formatuje, a przerabia go dopiero wtedy, gdy jest za długi lub za trudny dla dzieci w wieku 10–12 lat; dołącza albo generuje ilustrację, dopisuje jedno pytanie do quizu i robi commit + push. Użyj, gdy użytkownik prosi o dodanie lub napisanie artykułu na bloga, przekazuje materiały do artykułu albo wywołuje /dodaj-artykul.
---

# Dodawanie artykułu na blog AstroWojtek

Blog to strona Jekyll na GitHub Pages (`main` → publikacja po 1–2 min). Czytelnicy mają **10–12 lat**.

## 1. Przeczytaj materiały

- Przeczytaj wszystkie pliki z przekazanych materiałów (tekst, `.md`, `.txt`, notatki, pliki `INFORMACJA`). Obejrzyj każdy obrazek (narzędziem Read).
- Ustal: temat, kluczowe fakty, jakie obrazki są dostępne i czy użytkownik prosi o **nowy lub poprawiony** obrazek.
- Dla porównania stylu przeczytaj 1–2 ostatnie pliki z `_posts/`.

## 2. Tekst dla 10–12-latków

Najpierw zdecyduj, czy tekst w ogóle trzeba przerabiać:

- **Materiały zawierają gotowy artykuł, który ma odpowiednią długość (do ok. 600 słów) i jest zrozumiały dla 10–12-latków** (np. tekst napisany przez Wojtka) → **nie zmieniaj treści ani stylu autora.** Najwyżej sformatuj go do bloga: nagłówek, śródtytuły `##`, listy, akapity, obrazki, oczywiste literówki i błędy interpunkcyjne. Nie dopisuj, nie skracaj i nie przeredagowuj zdań. Jeśli zauważysz błąd merytoryczny, nie poprawiaj go po cichu – zgłoś go w raporcie.
- **Tekst jest za długi albo za trudny** (dużo trudnych pojęć, długie, zawiłe zdania, styl podręcznika lub encyklopedii) → przerób go według zasad poniżej. W raporcie napisz, dlaczego i co zmieniłeś.
- **Materiały to tylko notatki, fakty albo źródła, bez gotowego artykułu** → napisz artykuł według zasad poniżej.

Zasady pisania i przerabiania:

- **Długość:** zwykle 350–600 słów. Długi materiał skróć mniej więcej o połowę; zostaw najważniejsze fakty i najciekawsze ciekawostki, wytnij powtórzenia i wstęp „naukowy”.
- **Język:** krótkie zdania, proste słowa. Trudne pojęcia wyjaśnij od razu albo zamień na porównania (np. zamiast „30–50 j.a.” → „30–50 razy dalej od Słońca niż Ziemia”). Jeden–dwa obrazowe przykłady z życia dziecka są mile widziane. Zwracaj się bezpośrednio do czytelnika tylko z umiarem.
- **Fakty:** zachowaj poprawność. Hipotezy (np. Planeta X) i rzeczy nieobserwowane (np. Obłok Oorta) opisuj jako hipotezy. Nie dopisuj liczb, których nie ma w materiałach, chyba że jesteś ich pewien.
- **Budowa:** pierwszy akapit = zapowiedź (pokazuje się na stronie głównej), potem sekcje `## Śródtytuł`, listy `- …`, w razie potrzeby tabelka porównawcza (tabele są ostylowane), na końcu `## Podsumowanie` (2–3 zdania).
- Pisz po polsku, z poprawnymi polskimi znakami, w UTF-8. Cudzysłowy typograficzne: „…”.

## 3. Pliki artykułu

- Slug: `RRRR-MM-DD-kilka-slow-bez-polskich-liter` (data = dzisiejsza, chyba że użytkownik poda inną; data w przyszłości ukrywa artykuł).
- Artykuł: `_posts/<slug>.md`
- Obrazki: `assets/images/posts/<slug>/` (nazwy bez spacji i polskich liter). W artykule podaje się tylko nazwę pliku – folder dobiera się automatycznie.

Nagłówek:

```markdown
---
title: "Tytuł artykułu"
okladka: okladka.svg
okladka_podpis: "Podpis pod okładką, autor/licencja jeśli to zdjęcie z internetu"
---
```

Dodawaj też zawsze `description: "…"`: 1–2 zdania (do ok. 155 znaków) zachęcające do przeczytania, z najważniejszymi słowami, które ktoś wpisałby w Google (np. „supernowa”, „czarna dziura”). Pokazuje się w wynikach Google i jako zapowiedź na stronie głównej. Stare artykuły mogą mieć zamiast tego pole `opis:` – działa tak samo na stronie głównej, ale Google go nie widzi.

Opcjonalnie: `okladka_w_artykule: false` (okładka tylko na karcie na stronie głównej – gdy ten sam obrazek jest też w tekście).

Obrazek w środku tekstu:

```liquid
{% include zdjecie.html plik="nazwa.jpg" podpis="Podpis pod zdjęciem" %}
```

## 4. Obrazki

**Są obrazki w materiałach i użytkownik nie prosi o nowe** → dołącz je: skopiuj do folderu artykułu z czytelną nazwą (np. `pas-kuipera.png`), najlepszy ustaw jako `okladka`, pozostałe wstaw przy pasujących sekcjach z podpisami. Nie wstawiaj obrazka dwa razy (okładka + w tekście) – wtedy użyj `okladka_w_artykule: false`.

**Nie ma obrazka, albo użytkownik prosi o nowy/poprawiony** → wygeneruj jedną ilustrację najlepiej pasującą do treści (schemat, mapa nieba, porównanie rozmiarów, oś czasu…):

- Format SVG (`okladka.svg`), `viewBox` ok. 1200×800–900, ciemne kosmiczne tło (`#0b1026`), czcionka `Segoe UI, Arial, sans-serif`, czytelne podpisy po polsku (tytuł ≥ 32 px, etykiety ≥ 15 px; tekst na tle gwiazd z obrysem `stroke="#0b1026" paint-order="stroke"`).
- Kiedy rysunek nie jest w skali, napisz to na nim („Schemat – nie w skali”).
- Złożone rysunki (dużo punktów, gwiazd, pasów) generuj skryptem Python w katalogu scratchpad (`python -I skrypt.py wyjscie.svg`, `random.seed(...)` dla powtarzalności), a gotowy plik skopiuj do folderu artykułu.
- **Zawsze sprawdź wygląd**: wyrenderuj PNG i obejrzyj go narzędziem Read, popraw nachodzące napisy i błędy merytoryczne:

  ```bash
  "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless --disable-gpu --hide-scrollbars \
    --window-size=1200,900 --screenshot="<scratchpad>/podglad.png" "file:///<scratchpad>/okladka.svg"
  ```

- Ilustracja zwykle jest okładką (`okladka: okladka.svg`), dzięki czemu widać ją też na stronie głównej.
- **Okładka SVG wymaga kopii JPG** o tej samej nazwie (`okladka.svg` → `okladka.jpg`) w tym samym folderze. Facebook, Messenger i WhatsApp nie pokazują SVG; szablon sam bierze kopię JPG jako obrazek przy udostępnianiu linku (bez niej pokaże ogólny obrazek bloga). Zrób ją z podglądu PNG wyrenderowanego w pełnym rozmiarze `viewBox` (Pillow jest w Pythonie użytkownika, więc uruchom bez `-I`):

  ```bash
  python -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], 'JPEG', quality=85, optimize=True, progressive=True)" "<scratchpad>/podglad.png" "assets/images/posts/<slug>/okladka.jpg"
  ```

## 4a. Linki do powiązanych artykułów

Na samym końcu nowego artykułu (po `## Podsumowanie`, ciekawostce i źródłach) dodaj sekcję z 1–3 linkami do już opublikowanych artykułów na podobny temat. Pomaga to czytelnikom i Google.

- Przejrzyj tytuły i śródtytuły w `_posts/` (np. `grep -E "^title:" _posts/*.md`) i wybierz tylko naprawdę powiązane tematy (te same obiekty, to samo zjawisko, ta sama misja lub teleskop, obserwacje tym samym sprzętem). Jeśli nic nie pasuje, pomiń sekcję.
- Format (tytuł linku = tytuł artykułu, gwiazdkę zapisuj jako `\*`; `post_url` przyjmuje nazwę pliku bez `.md`, a Jekyll przerwie budowanie, jeśli takiego artykułu nie ma – sprawdź nazwę):

  ```markdown
  ## Przeczytaj też

  - [Jak powstają czarne dziury?]({% post_url 2026-12-13-jak-powstaja-czarne-dziury %})
  ```

- **Dopisz też link powrotny** do nowego artykułu w sekcji `## Przeczytaj też` każdego wybranego starszego artykułu (jeśli nie ma tej sekcji, utwórz ją na końcu pliku). W jednym artykule trzymaj najwyżej 4 linki; gdy już są 4, nie dopisuj. To jedyna dozwolona zmiana w starszych artykułach.

## 5. Pytanie do quizu

Jeśli artykuł zawiera ciekawostki astronomiczne (prawie zawsze), dopisz **dokładnie jedno pytanie** na końcu `_data/quiz.yml`, w nowej sekcji z komentarzem:

```yaml
# ---------- Temat artykułu ----------

- pytanie: "Treść pytania?"
  odpowiedzi: ["Poprawna odpowiedź", "Błędna 1", "Błędna 2"]
  wyjasnienie: "Krótka ciekawostka pokazywana po odpowiedzi."
  link: /RRRR/MM/kilka-slow-bez-polskich-liter/
```

- **Pierwsza odpowiedź jest zawsze poprawna** (kolejność losuje strona). Dokładnie 3 odpowiedzi.
- `link` = `/RRRR/MM/<część sluga po dacie>/` (permalink `/:year/:month/:title/`).
- Najpierw przeczytaj cały `quiz.yml` i nie powtarzaj pytań, które już są (także z innych sekcji).
- Pytanie ma wynikać z treści artykułu (najlepiej z jego najciekawszej ciekawostki); błędne odpowiedzi mają być wiarygodne, ale jednoznacznie błędne.
- Cudzysłowy wewnątrz tekstu pisz jako „…”, żeby nie psuć YAML.

## 6. Sprawdzenie, commit i push

- Lokalnie nie ma Jekylla ani PyYAML – nie da się zbudować strony. Sprawdź ręcznie: nagłówek `---`, czy każdy plik z `okladka`/`plik=` istnieje w folderze obrazków, wcięcia w `quiz.yml` takie jak w istniejących pytaniach.
- Sprawdź też, czy każdy `post_url` wskazuje istniejący plik w `_posts/`.
- Dodawaj do gita **tylko** swoje pliki (artykuł, folder obrazków, `_data/quiz.yml`, starsze artykuły, do których dopisano link powrotny). Nie dodawaj materiałów źródłowych (paczek `.zip`, folderów z materiałami) ani innych nieśledzonych plików.
- Commit i push automatycznie, bez pytania:

  ```bash
  git add _posts/<slug>.md assets/images/posts/<slug> _data/quiz.yml <starsze artykuły z linkiem powrotnym>
  git commit -m "Nowy artykuł: <slug>"
  git push
  ```

  (Na końcu wiadomości commita dodaj linię atrybucji, jeśli obowiązuje w sesji.)

## 7. Raport dla użytkownika

Krótko po polsku: tytuł i ścieżki plików, czy tekst przerobiono (a jeśli tak, to dlaczego i co skrócono/uproszczono), ewentualne zauważone błędy merytoryczne, jaki obrazek użyto lub wygenerowano, treść nowego pytania quizu (z poprawną odpowiedzią), do których artykułów dodano linki (w obie strony), hash commita i informacja, że strona odświeży się za 1–2 minuty. Wspomnij, czego nie dało się sprawdzić.
