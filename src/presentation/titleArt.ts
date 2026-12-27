/** Original poster illustration behind the menu when the 3D showroom is not available. No outside assets. */

const bulbs = (x: number, y: number, n: number, gap: number) =>
  Array.from({ length: n }, (_, i) => `<circle class="bulb b${i % 3}" cx="${x + i * gap}" cy="${y}" r="3.2"/>`).join("");

const windows = (list: readonly (readonly [number, number])[]) =>
  list.map(([x, y]) => `<rect x="${x}" y="${y}" width="8" height="12"/>`).join("");

export const TITLE_ART = `
<div class="art-rays"></div>
<svg class="art-city" viewBox="0 0 800 300" preserveAspectRatio="xMidYMax slice">
  <path class="art-far" d="M0 300V190h46v-28h30v28h44v-60h52v36h28v-18h36v52h50v-84h20v-22h14v22h24v84h38v-40h58v30h34v-72h46v50h30v-28h52v60h36v-90h16v-18h10v18h18v90h44v-44h54V300Z"/>
  <path class="art-near" d="M0 300V228h70v-34h66v34h38v-18h58v40h80v50h176v-64h54v-42h80v30h42v-20h70v46h66V300Z"/>
  <g fill="#ffcf6b" opacity=".7">${windows([[16, 244], [40, 262], [84, 208], [110, 232], [188, 224], [212, 246], [552, 214], [622, 188], [650, 214], [700, 232], [756, 252], [130, 160], [556, 160], [300, 262]])}</g>
</svg>
<svg class="art-marquee" viewBox="0 0 156 100">
  <path d="M30 70v30M126 70v30" stroke="#0c0e2c" stroke-width="8"/>
  <rect x="3" y="3" width="150" height="68" rx="4"/>
  <text x="81" y="42" text-anchor="middle">NAAZ</text>
  <text class="hi" x="78" y="60" text-anchor="middle" lang="hi">नाज़ सिनेमा</text>
  ${bulbs(11, 10, 10, 15)}${bulbs(11, 64, 10, 15)}
</svg>
<div class="art-road"><i></i></div>
<svg class="art-chaser" viewBox="0 0 220 150">
  <ellipse class="beacon red" cx="70" cy="40" rx="58" ry="40"/>
  <ellipse class="beacon blue" cx="150" cy="40" rx="58" ry="40"/>
  <path fill="#070a1f" d="M46 62l18-24h92l18 24 14 8v50h-20v20h-30v-20H82v20H52v-20H32V70Z"/>
  <rect class="lamp red" x="74" y="28" width="32" height="10" rx="3"/>
  <rect class="lamp blue" x="114" y="28" width="32" height="10" rx="3"/>
  <circle cx="58" cy="92" r="9" fill="#fff4c4"/><circle cx="162" cy="92" r="9" fill="#fff4c4"/>
</svg>
<svg class="art-jeep" viewBox="0 0 600 500">
  <defs>
    <radialGradient id="artGlow"><stop offset="0" stop-color="#fffbe6"/><stop offset=".25" stop-color="#ffe08a" stop-opacity=".75"/><stop offset="1" stop-color="#ffb52e" stop-opacity="0"/></radialGradient>
    <linearGradient id="artBeam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe7a3" stop-opacity=".5"/><stop offset="1" stop-color="#ffe7a3" stop-opacity="0"/></linearGradient>
    <linearGradient id="artGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b7bd0"/><stop offset=".45" stop-color="#1b2556"/><stop offset="1" stop-color="#0d1236"/></linearGradient>
  </defs>
  <ellipse cx="300" cy="446" rx="250" ry="26" fill="#000" opacity=".55"/>
  <path d="M150 312L40 500h190l-48-188ZM450 312l-32 0-48 188h190Z" fill="url(#artBeam)"/>
  <g class="art-body">
    <g fill="#0b0c12">
      <rect x="76" y="312" width="86" height="132" rx="22"/><rect x="438" y="312" width="86" height="132" rx="22"/>
    </g>
    <g stroke="#2a2d3a" stroke-width="8">
      <path d="M84 346h70M84 372h70M84 398h70M84 424h70M446 346h70M446 372h70M446 398h70M446 424h70"/>
    </g>
    <path fill="none" stroke="#161924" stroke-width="16" stroke-linejoin="round" d="M176 196V74h248v122"/>
    <path fill="#161924" d="M164 90h272l18 122H146Z"/>
    <path fill="url(#artGlass)" d="M182 104h236l14 94H168Z"/>
    <path fill="#0a0d26" d="M222 198v-26c0-13 12-19 24-22-9-5-14-13-14-23 0-15 12-26 26-26s25 11 25 26c0 10-5 18-13 23 13 3 24 9 24 22v26ZM346 198v-20c0-11 10-16 20-19-8-4-12-11-12-19 0-13 10-22 22-22s21 9 21 22c0 8-4 15-11 19 11 3 20 8 20 19v20Z"/>
    <path fill="#fff" opacity=".12" d="M196 104h46l-42 94h-30Z"/>
    <path fill="var(--paint, #c02a20)" d="M146 206h308l34 46H112Z"/>
    <path fill="#fff" opacity=".18" d="M160 210h280l6 9H154Z"/>
    <path fill="#000" opacity=".2" d="M282 210h36l6 40h-48Z"/>
    <path fill="var(--paint, #c02a20)" d="M112 250h376v108H112Z"/>
    <path fill="var(--paint, #c02a20)" d="M62 286l50-22h66v36H62ZM538 286l-50-22h-66v36h116Z"/>
    <path fill="#000" opacity=".28" d="M62 292h116v8H62ZM422 292h116v8H422ZM112 340h376v18H112Z"/>
    <path fill="#d9b46a" d="M222 262h156v84H222Z"/>
    <g fill="#15161f"><path d="M232 270h12v68h-12zM256 270h12v68h-12zM280 270h12v68h-12zM308 270h12v68h-12zM332 270h12v68h-12zM356 270h12v68h-12z"/></g>
    <g fill="#f3efe2" stroke="#1a1c27" stroke-width="7"><circle cx="171" cy="305" r="29"/><circle cx="429" cy="305" r="29"/></g>
    <g fill="#ffa52c"><circle cx="130" cy="262" r="8"/><circle cx="470" cy="262" r="8"/></g>
    <rect x="92" y="356" width="416" height="30" rx="8" fill="#20232f"/>
    <path fill="#8d95ad" d="M100 360h400v6H100z"/>
    <rect x="244" y="362" width="112" height="34" rx="3" fill="#f4f1e4"/>
    <text x="300" y="386" text-anchor="middle" class="art-plate">NB 04 2711</text>
    <g stroke="#161924" stroke-width="8"><path d="M150 176l-48-10M450 176l48-10"/></g>
    <g fill="#161924"><rect x="76" y="146" width="34" height="44" rx="8"/><rect x="490" y="146" width="34" height="44" rx="8"/></g>
  </g>
  <circle class="art-glow" cx="171" cy="305" r="124" fill="url(#artGlow)"/>
  <circle class="art-glow" cx="429" cy="305" r="124" fill="url(#artGlow)"/>
</svg>
<div class="art-rain"></div>`;
