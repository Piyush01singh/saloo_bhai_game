import type { GameApp } from "../app/gameApp";

/**
 * Interactive tactile overlays for inspect / operate / frame tasks across all 4 chapters
 * plus the future Monsoon Postcard arc. Supports both manual interaction and assisted mode.
 */
export function renderMinigameOverlay(app: GameApp, minigameId: string, root: HTMLElement): boolean {
  const finish = () => app.completeCurrentStep();

  if (minigameId === "plate_compare") {
    root.innerHTML = `
      <div class="overlay-backdrop">
        <div class="modal-card">
          <div class="title-kicker">Inspect · Jeep Front</div>
          <div style="font-size:1.2rem; font-weight:700">Number Plate NB 04 2711</div>
          <div class="film-frame-box" style="text-align:center; font-family:monospace; font-size:1.5rem; letter-spacing:0.12em;">
            <span style="border:2px solid #e8e4da; padding:8px 20px; display:inline-block; background:#e8e4da; color:#111; clip-path:polygon(10% 0, 100% 0, 100% 100%, 0 100%, 0 32%);">NB 04 2711</span>
          </div>
          <p style="font-size:0.84rem; color:#c8d3da">Even the chipped left corner matches the frame in Meera's camera.</p>
          <div class="modal-actions">
            <button id="mgDone" class="btn btn-primary">Confirm Match</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector("#mgDone")?.addEventListener("click", finish);
    return true;
  }

  if (minigameId === "six_and_clipping") {
    root.innerHTML = `
      <div class="overlay-backdrop">
        <div class="modal-card">
          <div class="title-kicker">Old Studio · Rewind Bench</div>
          <div style="font-size:1.2rem; font-weight:700">Raat Ki Daak · 6 · Bridge to End</div>
          <div class="film-frame-box">
            <div style="color:#eab44c; font-weight:700; font-size:0.86rem;">NEWSPAPER CLIPPING</div>
            <div style="font-weight:800; font-size:1.05rem; margin-top:4px;">STUNT DRIVER LOSES HIS NERVE</div>
            <p style="font-size:0.8rem; color:#c8d3da; margin-top:6px;">
              A jeep buried in a fruit stall. Someone drew a line around a sliver of white cloth at the edge of the frame.
            </p>
          </div>
          <div class="modal-actions">
            <button id="mgDone" class="btn btn-primary">Pocket Clipping &amp; Take Reel Six</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector("#mgDone")?.addEventListener("click", finish);
    return true;
  }

  if (minigameId === "dash_sequence") {
    let stage = 0; // 0: mirror notch, 1: wink, 2: tap 1, 3: tap 2 -> open!
    const draw = () => {
      const labels = [
        "1. Straighten mirror & press worn centre notch",
        "2. Wink at Meera (shared cue)",
        "3. First tap on steering wheel",
        "4. Second tap — release the spring catch!"
      ];
      root.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card">
            <div class="title-kicker">Chapter 02 · Front-Facing View</div>
            <div style="font-size:1.2rem; font-weight:700">Take Two · Open the Concealed Panel</div>
            <div class="film-frame-box" style="text-align:center;">
              <div style="font-size:0.86rem; color:#eab44c; margin-bottom:8px;">${stage < 4 ? labels[stage] : "Catch released! Panel drops open."}</div>
              <div style="font-size:0.78rem; color:#c8d3da">Step ${Math.min(stage + 1, 4)} / 4</div>
            </div>
            <div class="modal-actions">
              <button id="dashAct" class="btn btn-primary">${stage === 0 ? "Press Mirror Notch" : stage === 1 ? "Wink at Meera" : "Tap Wheel"}</button>
              <button id="dashAssist" class="btn btn-gold">Assisted Full Sequence</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector("#dashAct")?.addEventListener("click", () => {
        if (stage === 0) app.audio.playMirrorDetent();
        else if (stage >= 2) app.audio.playTap();
        stage += 1;
        if (stage >= 4) {
          app.audio.playLatch();
          finish();
        } else {
          draw();
        }
      });
      root.querySelector("#dashAssist")?.addEventListener("click", () => {
        app.audio.playMirrorDetent();
        setTimeout(() => app.audio.playTap(), 120);
        setTimeout(() => app.audio.playLatch(), 260);
        finish();
      });
    };
    draw();
    return true;
  }

  if (minigameId === "trace_align" || minigameId === "balcony_frame" || minigameId === "postcard_align") {
    let x = 22;
    let y = 32;
    let scale = 80;
    const isTrace = minigameId === "trace_align";
    const isBalcony = minigameId === "balcony_frame";
    const title = isTrace
      ? "Tracing Table · Align Clipping & Print"
      : isBalcony
      ? "Survey Balcony · UNIT B · POSITION 2"
      : "Monsoon Postcard · Depot Clock Arch";
    const desc = isTrace
      ? "Line up the broken finial on the 3rd girder and the striped fruit canopy."
      : isBalcony
      ? "Place the peacock weather vane inside the 3rd girder and zoom to the iron bracket."
      : "Align the old clock arch and water tank outline.";

    const render = () => {
      const dist = Math.abs(x - 50) + Math.abs(y - 50) + Math.abs(scale - 100) * 0.6;
      const snapped = dist < 14;
      root.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card">
            <div class="title-kicker">${isTrace ? "Raghu Motors" : isBalcony ? "River Ghat" : "Depot Clock"}</div>
            <div style="font-size:1.15rem; font-weight:700">${title}</div>
            <p style="font-size:0.8rem; color:#c8d3da">${desc}</p>
            <div class="align-stage">
              <div class="align-target">
                <span>${isTrace ? "3rd Girder Finial" : isBalcony ? "Peacock Vane" : "Clock Arch"}</span>
                <span>${isTrace ? "Striped Canopy" : isBalcony ? "Iron Bracket" : "Water Tank"}</span>
              </div>
              <div class="align-overlay" style="left:${x - 26}%; top:${y - 24}%; transform:scale(${scale / 100}); border-color:${snapped ? "#4ad48f" : "#eab44c"}">
                ${snapped ? "ALIGNED ✓" : "OVERLAY"}
              </div>
            </div>
            <div class="range-row"><span>Horizontal</span><input id="rx" type="range" min="15" max="85" value="${x}"></div>
            <div class="range-row"><span>Vertical</span><input id="ry" type="range" min="15" max="85" value="${y}"></div>
            <div class="range-row"><span>Scale / Zoom</span><input id="rs" type="range" min="65" max="135" value="${scale}"></div>
            <div class="modal-actions">
              <button id="guideBtn" class="btn btn-gold">Snap Alignment Guide</button>
              <button id="confirmBtn" class="btn btn-primary" ${snapped ? "" : "disabled"}>${isBalcony ? "Take Picture" : "Lock Alignment"}</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector("#rx")?.addEventListener("input", (e) => { x = Number((e.target as HTMLInputElement).value); render(); });
      root.querySelector("#ry")?.addEventListener("input", (e) => { y = Number((e.target as HTMLInputElement).value); render(); });
      root.querySelector("#rs")?.addEventListener("input", (e) => { scale = Number((e.target as HTMLInputElement).value); render(); });
      root.querySelector("#guideBtn")?.addEventListener("click", () => { x = 50; y = 50; scale = 100; render(); });
      root.querySelector("#confirmBtn")?.addEventListener("click", () => {
        app.audio.playShutter();
        finish();
      });
    };
    render();
    return true;
  }

  if (minigameId === "vault_inspect") {
    root.innerHTML = `
      <div class="overlay-backdrop">
        <div class="modal-card">
          <div class="title-kicker">Old Studio · Print Vault · Key 17</div>
          <div style="font-size:1.18rem; font-weight:700">Locker 17 · Choose the Viewing Print</div>
          <div class="chapter-list">
            <button class="chapter-chip" id="rollA2"><strong>A2</strong><div style="font-size:0.75rem; color:#b0bcc4">Released tight crop</div></button>
            <button class="chapter-chip" id="rollB1"><strong>B1</strong><div style="font-size:0.75rem; color:#b0bcc4">Light test leader</div></button>
            <button class="chapter-chip" id="rollB2" style="border-color:#eab44c"><strong>B2</strong><div style="font-size:0.75rem; color:#eab44c">Peacock sketch · Bridge viewing print</div></button>
          </div>
          <div id="vaultNote" style="font-size:0.8rem; color:#c8d3da">Inspect the leaders to identify the full-width B2 viewing print.</div>
        </div>
      </div>
    `;
    const note = root.querySelector("#vaultNote")!;
    root.querySelector("#rollA2")?.addEventListener("click", () => { note.textContent = "A2 is only the tight released crop."; });
    root.querySelector("#rollB1")?.addEventListener("click", () => { note.textContent = "B1 is just a light test strip."; });
    root.querySelector("#rollB2")?.addEventListener("click", () => { app.audio.playLatch(); finish(); });
    return true;
  }

  if (minigameId === "b2_viewer") {
    let frame = 10;
    let snagMarked = false;
    let turnMarked = false;
    const draw = () => {
      const caption =
        frame < 24
          ? "Establishing shot — empty lane."
          : frame < 44
          ? "Frame 30: Young Raghu on his knees pulling a sound cable!"
          : frame < 68
          ? "Frame 52: Dev looks right at him and turns the front wheels toward the fruit stall!"
          : "Frame 75+: Extra footage saved for the big screen at Naaz.";
      root.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card">
            <div class="title-kicker">Hand Viewer · B2 Print</div>
            <div style="font-size:1.18rem; font-weight:700">Frame-by-Frame Inspection</div>
            <div class="film-frame-box">
              <div style="font-family:monospace; color:#eab44c; font-size:0.8rem;">FRAME ${frame} / 80</div>
              <p style="font-size:0.84rem; margin-top:6px;">${caption}</p>
            </div>
            <div class="range-row"><span>Crank</span><input id="fRange" type="range" min="0" max="80" value="${frame}"></div>
            <div class="modal-actions">
              <button id="markSnag" class="btn" ${snagMarked ? "disabled" : ""}>${snagMarked ? "Cable Snag Marked ✓" : "Mark Cable Snag (F30)"}</button>
              <button id="markTurn" class="btn" ${!snagMarked || turnMarked ? "disabled" : ""}>${turnMarked ? "Wheel Turn Marked ✓" : "Mark Wheel Turn (F52)"}</button>
              <button id="viewerDone" class="btn btn-primary" ${snagMarked && turnMarked ? "" : "disabled"}>Rewind B2</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector("#fRange")?.addEventListener("input", (e) => { frame = Number((e.target as HTMLInputElement).value); draw(); });
      root.querySelector("#markSnag")?.addEventListener("click", () => { frame = 30; snagMarked = true; draw(); });
      root.querySelector("#markTurn")?.addEventListener("click", () => { frame = 52; turnMarked = true; draw(); });
      root.querySelector("#viewerDone")?.addEventListener("click", finish);
    };
    draw();
    return true;
  }

  if (minigameId === "bonnet_repair") {
    let beltChecked = false;
    let strapFixed = false;
    const draw = () => {
      root.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card">
            <div class="title-kicker">Chapter 04 · Under the Studio Roof</div>
            <div style="font-size:1.18rem; font-weight:700">Jeep Bonnet · Dry Starter Click</div>
            <p style="font-size:0.82rem; color:#c8d3da">Inspect the belt and tighten the loose braided earth strap using the ring spanner.</p>
            <div class="modal-actions">
              <button id="chkBelt" class="btn" ${beltChecked ? "disabled" : ""}>${beltChecked ? "Belt Intact ✓" : "Inspect Belt"}</button>
              <button id="fixStrap" class="btn btn-gold" ${strapFixed ? "disabled" : ""}>${strapFixed ? "Earth Strap Tight ✓" : "Ring Spanner: Tighten Strap"}</button>
              <button id="startKey" class="btn btn-primary" ${strapFixed ? "" : "disabled"}>Close Bonnet &amp; Turn Key</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector("#chkBelt")?.addEventListener("click", () => { app.audio.playStarterClick(); beltChecked = true; draw(); });
      root.querySelector("#fixStrap")?.addEventListener("click", () => { app.audio.playSpanner(); strapFixed = true; draw(); });
      root.querySelector("#startKey")?.addEventListener("click", () => { app.audio.playEngineStart(); finish(); });
    };
    draw();
    return true;
  }

  if (minigameId === "projector_mask") {
    let widthPct = 62;
    const draw = () => {
      const fullWidth = widthPct >= 96;
      root.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card">
            <div class="title-kicker">Naaz Booth · Spare Projector</div>
            <div style="font-size:1.18rem; font-weight:700">Leave the Edges In</div>
            <p style="font-size:0.82rem; color:#c8d3da">Widen the aperture mask until both corner marks (and the white sleeve!) show.</p>
            <div class="film-frame-box" style="display:flex; justify-content:center;">
              <div style="width:${widthPct}%; height:84px; border:2px solid ${fullWidth ? "#4ad48f" : "#eab44c"}; display:flex; justify-content:space-between; align-items:center; padding:0 8px; transition:width 0.1s;">
                <span style="font-size:0.7rem">⌜</span>
                <span style="font-size:0.74rem">${fullWidth ? "BOTH CORNERS CLEAR · B2 FULL WIDTH" : "RIGHT EDGE CROPPED"}</span>
                <span style="font-size:0.7rem">⌝</span>
              </div>
            </div>
            <div class="range-row"><span>Mask Width</span><input id="maskW" type="range" min="55" max="100" value="${widthPct}"></div>
            <div class="modal-actions">
              <button id="lockMask" class="btn btn-primary" ${fullWidth ? "" : "disabled"}>Lock Full-Width Mask</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector("#maskW")?.addEventListener("input", (e) => {
        widthPct = Number((e.target as HTMLInputElement).value);
        app.state.projectorMaskWidth = widthPct / 100;
        draw();
      });
      root.querySelector("#lockMask")?.addEventListener("click", finish);
    };
    draw();
    return true;
  }

  if (minigameId === "two_taps_cue") {
    let taps = 0;
    const draw = () => {
      root.innerHTML = `
        <div class="overlay-backdrop">
          <div class="modal-card">
            <div class="title-kicker">Naaz Cinema · Front Row</div>
            <div style="font-size:1.18rem; font-weight:700">Cue the Projectionist</div>
            <p style="font-size:0.84rem; color:#c8d3da">Tap twice on the wooden arm of the front seat.</p>
            <div class="modal-actions">
              <button id="tapBtn" class="btn btn-gold" style="padding:14px 28px; font-size:1rem;">Tap Wood (${taps} / 2)</button>
            </div>
          </div>
        </div>
      `;
      root.querySelector("#tapBtn")?.addEventListener("click", () => {
        app.audio.playTap();
        taps += 1;
        if (taps >= 2) {
          app.audio.playProjectorStart();
          finish();
        } else {
          draw();
        }
      });
    };
    draw();
    return true;
  }

  return false;
}
