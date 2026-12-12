# fontripper

Lekki, przeglądarkowy agregator fontów OFL/open-source do szybkiego przeszukiwania i parowania krojów pisma.

## Cel projektu

fontripper nie jest kolejną galerią fontów "do wszystkiego". Powstał z jednej, konkretnej potrzeby: uproszczenia przeszukiwania fontów i stylów dla osób z **nadmiernym przeciążeniem sensorycznym (overstimulation)** — zamiast przełączać się między dziesiątkami zakładek, filtrów i podglądów w różnych serwisach, cały proces (filtrowanie po kategorii/stylu/źródle, podgląd własnego tekstu, parowanie dwóch fontów, historia, favorites) dzieje się w jednym, spokojnym interfejsie, bez zbędnego szumu wizualnego i bez konieczności ładowania całych bibliotek fontów naraz.

To narzędzie prywatne/portfolio — pokazuje podejście do problemu, nie jest produktem do wdrożenia u innych.

## Licencje i źródła

Baza fontów (`fonts.db.js`) jest budowana programowo z publicznych API dostawców, z zachowaniem ich warunków licencyjnych:

- **Google Fonts** — wyłącznie fonty z licencją OFL/Apache, agregacja i serwowanie przez `fonts.googleapis.com` jest dokładnie tym, do czego ich publiczne API jest przeznaczone (zgodnie z [Google Fonts API ToS](https://developers.google.com/fonts/terms)).
- **Fontshare** — w bazie znajduje się **tylko jeden** font (`Roundo`), bo jest to jedyny font tego dostawcy objęty licencją SIL OFL. Pozostałe fonty Fontshare (Satoshi, Cabinet Grotesk, Clash Grotesk, Supreme i inne) są objęte zamkniętą licencją ITF-FFL, która **wprost zabrania** hostowania, serwowania czy udostępniania tych fontów do wyboru przez strony trzecie za pomocą jakiejkolwiek aplikacji/serwisu — nawet jeśli nie da się ich stamtąd ściągnąć. Zostały więc celowo wyłączone z agregacji. Link do pełnego katalogu Fontshare znajduje się w sidebarze pod "other sources", tak aby każdy mógł pobrać te fonty bezpośrednio u źródła, na własnych, zaakceptowanych warunkach licencji.

Projekt nie kopiuje, nie hostuje i nie redystrybuuje żadnych plików fontów — każdy font jest ładowany na żywo z CDN jego właściciela (Google Fonts / Fontshare), a nie z tego repozytorium.

## Stack

Vanilla JS, zero zależności, działa na `file://` i `http://`. Baza fontów generowana skryptami z publicznych API (Google Fonts Developer API, Fontshare API) — nie jest ręcznie kurowana.

## Status

Repozytorium udostępnione wyłącznie w celach poglądowych/portfolio. Brak licencji oznacza brak zgody na użycie, kopiowanie czy redystrybucję kodu — wszystkie prawa zastrzeżone.
