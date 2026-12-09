# Taksprang

Et parkourspill i 3D. Finn raskeste vei over takene i **Taklinja** og mellom lasteplattformene i **Containerhavna**. Klatre over vegger, hopp over hekker, finn veien rundt sperringer og rull under portene. Fartsboost og superhopp finnes langs rutene.

[Spill Taksprang på GitHub Pages](https://hrafnir.github.io/taksprang/)

## Kontroller

| Handling | Tast eller bevegelse |
| --- | --- |
| Løp og gå sidelengs | W, A, S, D |
| Se rundt | Mus, dra med musen eller bruk venstre og høyre piltast |
| Hopp | Mellomrom |
| Klatre | Gå frem mot en merket vegg og hold mellomrom |
| Rull under en lav port | E på bakken |
| Rull etter et langt fall | Trykk E i lufta like før landing |
| Pause | Esc eller P |
| Start løpet på nytt | R |

På mobil styrer du med styrespaken til venstre og sveiper for å se rundt. Hold hoppknappen for å klatre. Bruk **Rull** under porter og like før en hard landing.

Bommer du på et tak eller lander for hardt, fortsetter du fra siste sjekkpunkt mens klokka går. Hver hinderløype har sin egen personlige rekord som lagres i nettleseren. Tidene fra de opprinnelige banene ligger separat.

## Kjør lokalt

Fra prosjektmappen kjøres `python3 -m http.server 8000`. Åpne [localhost:8000](http://localhost:8000/) i nettleseren. Prosjektet er statisk, og alle spillressurser følger med.

Kjør spilletestene med `node --test tests/game.test.mjs` (Node.js 22.7 eller nyere).

3D-visningen bruker Three.js under MIT-lisensen. Barlow Condensed og DM Sans er lisensiert under SIL Open Font License. Lisensfilene ligger i `vendor/` og `assets/`.
