# Taksprang

Et parkourspill i 3D. Finn raskeste vei over takene i **Taklinja** og mellom lasteplattformene i **Containerhavna**. Klatre over vegger, hopp over hekker, finn veien rundt sperringer og rull under portene. Fartsboost og superhopp finnes langs rutene.

[Spill Taksprang på GitHub Pages](https://hrafnir.github.io/taksprang/)

Velg **Se løypa** for å studere hindrene tak for tak. Når du velger **Start løp**, kan du se deg rundt før du setter i gang. Klokka starter ved første bevegelse.

## Kontroller

| Handling | Tast eller bevegelse |
| --- | --- |
| Løp og gå sidelengs | W, A, S, D |
| Se rundt | Mus, dra med musen eller bruk venstre og høyre piltast |
| Hopp | Mellomrom |
| Få ekstra fart over en hekk | Hopp rett før hekken |
| Gripe en takkant når hoppet blir litt for kort | Hold mellomrom og fortsett fremover |
| Klatre | Gå frem mot en merket vegg og hold mellomrom |
| Rull under en lav port | E på bakken |
| Rull etter et langt fall | Trykk E i lufta like før landing |
| Pause | Esc eller P |
| Start løpet på nytt | R |

På mobil styrer du med styrespaken til venstre og sveiper for å se rundt. Hold hoppknappen for å klatre. Bruk **Rull** under porter og like før en hard landing.

Bommer du på et tak eller lander for hardt, fortsetter du fra siste sjekkpunkt mens klokka går. Nettleseren lagrer den personlige rekorden din for hver bane. Når du har satt en rekord med mellomtider, viser spillet hvor mye du ligger foran eller bak den på hvert tak.

## Kjør lokalt

Fra prosjektmappen kjøres `python3 -m http.server 8000`. Åpne [localhost:8000](http://localhost:8000/) i nettleseren. Prosjektet er statisk, og alle spillressurser følger med.

Kjør spilletestene med `node --test tests/game.test.mjs` (Node.js 22.7 eller nyere).

3D-visningen bruker Three.js under MIT-lisensen. Barlow Condensed og DM Sans er lisensiert under SIL Open Font License. Lisensfilene ligger i `vendor/` og `assets/`.
