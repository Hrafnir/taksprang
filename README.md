# Taksprang

Et parkourspill i 3D. Finn raskeste vei over takene i **Taklinja** og mellom lasteplattformene i **Containerhavna**. Fartsboost og superhopp hjelper deg over åpningene. Etter et fall starter du ved siste sjekkpunkt mens tiden fortsetter å gå. Personlige rekorder lagres per bane i nettleseren.

[Spill Taksprang på GitHub Pages](https://hrafnir.github.io/taksprang/)

## Kontroller

| Handling | Tast eller bevegelse |
| --- | --- |
| Løp og gå sidelengs | W, A, S, D |
| Se rundt | Mus, dra med musen eller bruk venstre og høyre piltast |
| Hopp | Mellomrom |
| Pause | Esc eller P |
| Start løpet på nytt | R |

På mobil styrer du med styrespaken til venstre, sveiper for å se rundt og trykker på hoppknappen til høyre.

## Kjør lokalt

Fra prosjektmappen kjøres `python3 -m http.server 8000`. Åpne [localhost:8000](http://localhost:8000/) i nettleseren. Prosjektet er statisk, og alle spillressurser følger med.

Kjør spilletestene med `node --test tests/game.test.mjs` (Node.js 22.7 eller nyere).

3D-visningen bruker Three.js under MIT-lisensen. Barlow Condensed og DM Sans er lisensiert under SIL Open Font License. Lisensfilene ligger i `vendor/` og `assets/`.
