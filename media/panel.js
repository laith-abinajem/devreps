// @ts-check
(() => {
  const vscode = acquireVsCodeApi();
  const SVG = "http://www.w3.org/2000/svg";
  const COUNTDOWN = 3;
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)");
  /** @param {string} id @returns {any} */
  const $ = (id) => document.getElementById(id);
  /** @param {string} name @param {Record<string, string | number>} attributes */
  const svg = (name, attributes) => {
    const node = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  };
  /** @param {string} type @param {object} [data] */
  const send = (type, data) => vscode.postMessage({ type, ...data });

  /** @type {Record<string, string>} */
  const PROPS = { chair: "M30 40V90M30 68H50V90", desk: "M72 57H96M92 57V90" };
  /** @type {any} */
  let state;
  /** @type {string | undefined} */
  let timedKey;
  let endsAt = 0;

  /** @param {any} from @param {any} to @param {number} t */
  function drawFigure(from, to, t) {
    /** @param {string} joint */
    const at = (joint) => {
      const [a, b] = [from.joints[joint], to.joints[joint]];
      return `${a[0] + (b[0] - a[0]) * t} ${a[1] + (b[1] - a[1]) * t}`;
    };
    /** @param {string[]} joints */
    const path = (...joints) => `M${joints.map(at).join("L")}`;
    $("far").setAttribute("d", path("neck", "elbowR", "handR") + path("hip", "kneeR", "footR"));
    $("near").setAttribute("d", path("head", "neck", "hip", "kneeL", "footL") + path("neck", "elbowL", "handL"));
    const [x, y] = at("head").split(" ");
    $("head").setAttribute("cx", x);
    $("head").setAttribute("cy", y);
    $("prop").setAttribute("d", from.prop ? PROPS[from.prop] : "");
  }

  function frame() {
    requestAnimationFrame(frame);
    const current = state?.current;
    if (!current || document.hidden) return;
    const phase = (performance.now() / 1000 / current.move.tempo) % 2;
    const swing = phase < 1 ? phase : 2 - phase;
    drawFigure(current.poses[0], current.poses[1], REDUCED.matches ? 1 : swing * swing * (3 - 2 * swing));
    if (current.phase === "active") {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      const { seconds } = current.move;
      const text = left > seconds ? `Get ready: ${left - seconds}` : left > 0 ? `${left}s` : "Done!";
      if ($("timer").textContent !== text) $("timer").textContent = text;
    }
  }

  /** @param {any} current */
  function renderMove(current) {
    $("move").hidden = !current;
    $("idle").hidden = !!current;
    if (!current) {
      timedKey = undefined;
      return;
    }
    const active = current.phase === "active";
    $("reason").textContent = current.finished ?? current.reason;
    $("name").textContent = current.move.name;
    $("length").textContent = `${current.move.seconds} seconds`;
    $("length").hidden = active;
    $("timer").hidden = !active;
    $("steps").replaceChildren(
      ...current.move.steps.map((/** @type {string} */ step) => Object.assign(document.createElement("li"), { textContent: step })),
    );
    $("offered").hidden = active;
    $("active").hidden = !active;
    if (active && timedKey !== current.key) {
      timedKey = current.key;
      endsAt = current.startedAt + (COUNTDOWN + current.move.seconds) * 1000;
    }
  }

  /** @param {any} stats */
  function renderStats(stats) {
    const { moves, minutes, favorite } = stats.week;
    $("week").textContent =
      moves === 0
        ? "No moves yet this week."
        : `This week: ${moves} ${moves === 1 ? "move" : "moves"}, ${minutes} min${favorite ? `, mostly ${favorite.toLowerCase()}` : ""}.`;
    $("streak").textContent = stats.streak > 1 ? `${stats.streak}-day streak` : "";

    const first = new Date(`${stats.days[0].day}T12:00:00`).getDay();
    $("graph").setAttribute("viewBox", `0 0 ${Math.ceil((first + stats.days.length) / 7) * 12} 84`);
    $("graph").replaceChildren(
      ...stats.days.map((/** @type {{ day: string, count: number }} */ { day, count }, /** @type {number} */ i) => {
        const cell = first + i;
        const level = count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : 3;
        const rect = svg("rect", { x: Math.floor(cell / 7) * 12, y: (cell % 7) * 12, width: 10, height: 10, rx: 2, "data-level": level });
        const title = svg("title", {});
        title.textContent = `${day}: ${count} ${count === 1 ? "move" : "moves"}`;
        rect.append(title);
        return rect;
      }),
    );
    $("areas").replaceChildren(
      ...state.areas.map((/** @type {string} */ area) => {
        const worked = stats.todayAreas.includes(area);
        const tag = Object.assign(document.createElement("span"), { textContent: worked ? `${area} ✓` : area });
        if (worked) tag.className = "worked";
        return tag;
      }),
    );
  }

  /** @param {string} id @param {string[]} values @param {(value: string) => boolean} pressed @param {string} type */
  function renderToggles(id, values, pressed, type) {
    if ($(id).children.length === 0) {
      for (const value of values) {
        const button = Object.assign(document.createElement("button"), { textContent: value[0]?.toUpperCase() + value.slice(1) });
        button.dataset.value = value;
        button.addEventListener("click", () => send(type, { value }));
        $(id).append(button);
      }
    }
    for (const button of $(id).children) button.setAttribute("aria-pressed", String(pressed(button.dataset.value)));
  }

  window.addEventListener("message", ({ data }) => {
    state = data;
    renderMove(state.current);
    renderStats(state.stats);
    renderToggles("place", ["office", "home"], (value) => value === state.place, "place");
    renderToggles("energy", ["tired", "fresh"], (value) => value === state.energy, "energy");
    renderToggles("sore", state.areas, (value) => state.sore.includes(value), "sore");
    $("paused").hidden = !state.paused;
  });
  for (const button of document.querySelectorAll("button[data-send]")) {
    const { send: type = "", outcome } = /** @type {HTMLElement} */ (button).dataset;
    button.addEventListener("click", () => send(type, { value: outcome }));
  }
  requestAnimationFrame(frame);
  send("ready");
})();
