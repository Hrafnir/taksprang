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

## Spill lokalt

Åpne `index.html` direkte i nettleseren. Har du lastet ned spillet som ZIP, pakker du ut hele mappen først. Behold `assets/` og `dist/` ved siden av `index.html`. Du trenger verken internett eller en lokal server for å spille.

## Utvikling

Kjør `npm ci` med Node.js 22.7 eller nyere for å installere byggeverktøyet. Rediger kildefilene i rotmappen. Kjør `npm run build` etter endringer og ta med de oppdaterte filene i `dist/` når du publiserer. Den lokale utgaven og GitHub Pages bruker de samme filene.

`npm test` kjører spilltestene og kontrollerer at filene i `dist/` stemmer med kildekoden.

3D-visningen bruker Three.js under MIT-lisensen. Barlow Condensed og DM Sans er lisensiert under SIL Open Font License. Lisensfilene ligger i `vendor/` og `assets/`.
