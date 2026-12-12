# fontripper

Lekki, przeglądarkowy agregator fontów OFL/open-source do szybkiego przeszukiwania i parowania krojów pisma.

## Cel projektu

fontripper nie jest kolejną galerią fontów "do wszystkiego". Powstał z jednej, konkretnej potrzeby: uproszczenia przeszukiwania fontów i stylów dla osób z **nadmiernym przeciążeniem sensorycznym (overstimulation)** — zamiast przełączać się między dziesiątkami zakładek, filtrów i podglądów w różnych serwisach, cały proces (filtrowanie po kategorii/stylu/źródle, podgląd własnego tekstu, parowanie dwóch fontów, historia, favorites) dzieje się w jednym, spokojnym interfejsie, bez zbędnego szumu wizualnego i bez konieczności ładowania całych bibliotek fontów naraz.

To narzędzie prywatne/portfolio — pokazuje podejście do problemu, nie jest produktem do wdrożenia u innych.

## Jak to działa (i czemu jest bezpieczne licencyjnie)

fontripper jest **tylko przeglądarką** — nie jest magazynem fontów i nigdy nie staje się punktem ich dystrybucji. Dwa mechanizmy, które to zapewniają:

1. **Podgląd = live CSS z CDN dostawcy.** Każdy wiersz w gridzie renderuje się dzięki `@font-face` wczytywanemu na żywo z `fonts.googleapis.com` albo `api.fontshare.com` — to jest standardowy, zamierzony sposób osadzania webfontów (dokładnie to, do czego te publiczne API służą), a nie kopiowanie czyjegoś IP. Żaden plik fontu nie trafia na serwer ani do repozytorium fontripper — przegląda się literalnie to, co dostawca sam serwuje każdej stronie w internecie, która go o to prosi.
2. **"Pobierz" nigdy nie pobiera z fontripper.** Przycisk ↗ *visit* przy każdym foncie zawsze odsyła na stronę źródła — `fonts.google.com/specimen/...` albo `fontshare.com/fonts/...` — nigdy nie serwuje pliku z tego projektu. Faktyczne ściągnięcie i akceptacja licencji odbywa się zawsze u dostawcy, na jego warunkach.

Innymi słowy: fontripper skraca czas *szukania*, nie zastępuje źródła. Jeśli coś się komuś spodoba, i tak trafia do Google Fonts / Fontshare po właściwy plik.

## Licencje i źródła

Baza fontów (`fonts.db.js`) jest budowana programowo z publicznych API dostawców, z zachowaniem ich warunków licencyjnych:

- **Google Fonts** — wyłącznie fonty z licencją OFL/Apache, agregacja i serwowanie przez `fonts.googleapis.com` jest dokładnie tym, do czego ich publiczne API jest przeznaczone (zgodnie z [Google Fonts API ToS](https://developers.google.com/fonts/terms)).
- **Fontshare** — w bazie znajduje się **tylko jeden** font (`Roundo`), bo jest to jedyny font tego dostawcy objęty licencją SIL OFL. Pozostałe fonty Fontshare (Satoshi, Cabinet Grotesk, Clash Grotesk, Supreme i inne) są objęte zamkniętą licencją ITF-FFL, która **wprost zabrania** hostowania, serwowania czy udostępniania tych fontów do wyboru przez strony trzecie za pomocą jakiejkolwiek aplikacji/serwisu — nawet jeśli nie da się ich stamtąd ściągnąć. Zostały więc celowo wyłączone z agregacji. Link do pełnego katalogu Fontshare znajduje się w sidebarze pod "other sources", tak aby każdy mógł pobrać te fonty bezpośrednio u źródła, na własnych, zaakceptowanych warunkach licencji.
- **Nippo i Alpino** (interfejs samej aplikacji — nie katalog) są wyjątkiem świadomym: to zamknięte fonty ITF-FFL, ale self-hostowane lokalnie wyłącznie jako typografia UI fontripper, nigdy jako wybieralna pozycja w katalogu i nigdy ładowane z CDN Fontshare. To dozwolone pod sekcją 01 licencji (self-hosting do własnej strony). Same pliki binarne są wyłączone z repozytorium (`.gitignore`), a w ich lokalnym folderze leży pełna licencja (`fonts/Alpino/LICENSE.txt`, `fonts/Nippo/LICENSE.txt`).

Projekt nie kopiuje, nie hostuje i nie redystrybuuje żadnych plików fontów z katalogu agregatora — każdy jest ładowany na żywo z CDN jego właściciela, a "pobranie" zawsze kieruje do źródła, nigdy do tego repozytorium.

## Stack

Vanilla JS, zero zależności, działa na `file://` i `http://`. Baza fontów generowana skryptami z publicznych API (Google Fonts Developer API, Fontshare API) — nie jest ręcznie kurowana.

## Status

Repozytorium udostępnione wyłącznie w celach poglądowych/portfolio. Brak licencji oznacza brak zgody na użycie, kopiowanie czy redystrybucję kodu — wszystkie prawa zastrzeżone.
