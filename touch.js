// Сенсорное управление. Кнопки вызывают те же обработчики мыши и клавиатуры, что и на компьютере.
(() => {
  const $ = (id) => document.getElementById(id);
  const LOOK = 3.2; // во сколько раз свайп быстрее такого же движения мыши
  const root = document.documentElement;
  const svg = (path) => `<svg viewBox="0 0 24 24">${path}</svg>`;

  const touch = window.RecoilTouch = {
    on: false,
    help: [
      ["Движение", "Джойстик слева"],
      ["Тихий шаг", "Слегка отклонить джойстик"],
      ["Обзор", "Свайп справа"],
      ["Огонь", "Кнопка с прицелом, её можно вести"],
      ["Прыжок / присесть", "Стрелки вверх / вниз"],
      ["Перезарядка", "Круговая стрелка"],
      ["Сменить оружие", "Нажать на оружие внизу"],
      ["Граната", "Выбрать внизу, затем огонь"],
      ["Короткий бросок", "Кнопка с дугой"],
      ["Установить или обезвредить", "Удерживать ладонь"]
    ]
  };

  $("fog").insertAdjacentHTML("afterend", '<div id="tzone"></div>');
  $("game").insertAdjacentHTML("beforeend", `<div id="touch">
<div id="tstick"><i></i></div>
<button id="tmenu" aria-label="Меню">${svg('<path d="M4 7h16M4 12h16M4 17h16"/>')}</button>
<button id="tfire" aria-label="Огонь">${svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>')}</button>
<button id="tjump" aria-label="Прыжок">${svg('<path d="M12 20V5M5 12l7-7 7 7"/>')}</button>
<button id="tduck" aria-label="Присесть">${svg('<path d="M12 4v15M5 12l7 7 7-7"/>')}</button>
<button id="tload" aria-label="Перезарядка">${svg('<path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5"/>')}</button>
<button id="tsoft" aria-label="Короткий бросок">${svg('<path d="M4 18C6 8 14 7 18 15M18 9v6h-6"/>')}</button>
<button id="tuse" aria-label="Действие">${svg('<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V12V8.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.7-2.3L4 14.5a1.5 1.5 0 0 1 2.300-1.900z"/>')}</button>
</div><div id="tturn">${svg('<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M17 12h.01"/>')}<b>Поверните телефон горизонтально</b></div>`);

  const field = $("field"), zone = $("tzone"), stick = $("tstick"), knob = stick.firstElementChild;
  const playing = () => touch.on && !$("game").hidden && $("shade").hidden;

  const held = new Set();
  function key(code, down) {
    if (down === held.has(code)) return;
    held[down ? "add" : "delete"](code);
    document.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, cancelable: true }));
  }
  const tap = (code) => { key(code, true); key(code, false); };
  const mouse = (button, down) => down ? field.onmousedown({ button }) : document.onmouseup({ button });

  // --- джойстик и обзор ---
  let move = null;
  const looks = new Map();

  function steer(e) {
    const size = stick.offsetWidth / 2;
    let x = e.clientX - move.x, y = e.clientY - move.y;
    const dist = Math.hypot(x, y), ax = x / (dist || 1), ay = y / (dist || 1);
    if (dist > size) {
      // основание тянется за пальцем, чтобы разворот не требовал возвращать его к центру
      move.x += x * (1 - size / dist);
      move.y += y * (1 - size / dist);
      x *= size / dist;
      y *= size / dist;
    }
    stick.style.left = move.x + "px";
    stick.style.top = move.y + "px";
    knob.style.transform = `translate(${x}px,${y}px)`;
    const tilt = Math.min(1, dist / size);
    const active = tilt > .18, sector = Math.sin(Math.PI / 8);
    key("KeyW", active && ay < -sector);
    key("KeyS", active && ay > sector);
    key("KeyA", active && ax < -sector);
    key("KeyD", active && ax > sector);
    key("ShiftLeft", active && tilt < .55);
  }
  function stop() {
    move = null;
    stick.classList.remove("on");
    stick.style.left = stick.style.top = knob.style.transform = "";
    for (const code of ["KeyW", "KeyS", "KeyA", "KeyD", "ShiftLeft"]) key(code, false);
  }
  function look(e) {
    const last = looks.get(e.pointerId);
    if (!last) return;
    document.onmousemove({ movementX: (e.clientX - last.x) * LOOK, movementY: (e.clientY - last.y) * LOOK });
    looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  zone.onpointerdown = (e) => {
    if (!playing()) return;
    zone.setPointerCapture(e.pointerId);
    if (e.clientX < innerWidth * .42) {
      if (move) return;
      move = { id: e.pointerId, x: e.clientX, y: e.clientY };
      stick.classList.add("on");
      steer(e);
    } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  zone.onpointermove = (e) => move?.id === e.pointerId ? steer(e) : look(e);
  zone.onpointerup = zone.onpointercancel = (e) => {
    if (move?.id === e.pointerId) stop();
    looks.delete(e.pointerId);
  };

  // --- кнопки ---
  function button(id, down, up) {
    const el = $(id);
    el.onpointerdown = (e) => {
      if (!playing()) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add("on");
      looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
      down();
    };
    el.onpointermove = look; // палец на кнопке продолжает вести прицел
    el.onpointerup = el.onpointercancel = (e) => {
      if (!looks.delete(e.pointerId)) return;
      el.classList.remove("on");
      up?.();
    };
  }
  button("tfire", () => mouse(0, true), () => mouse(0, false));
  button("tsoft", () => mouse(2, true));
  button("tjump", () => key("Space", true), () => key("Space", false));
  button("tload", () => tap("KeyR"));
  button("tuse", () => key("KeyE", true), () => key("KeyE", false));
  button("tduck", () => {
    key("KeyC", !held.has("KeyC"));
    $("tduck").classList.toggle("held", held.has("KeyC"));
  });
  $("tmenu").onclick = () => tap("Escape");
  $("vitals").lastElementChild.onpointerdown = () => playing() && tap("KeyQ");
  $("pack").onpointerdown = (e) => {
    const i = [...$("pack").children].indexOf(e.target.closest("#pack > div"));
    if (playing() && i >= 0) tap("Digit" + (i + 3));
  };

  // --- состояние интерфейса ---
  function release() {
    stop();
    looks.clear();
    for (const code of [...held]) key(code, false);
    if (touch.on) mouse(0, false);
    document.querySelectorAll("#touch .on, #touch .held").forEach((el) => el.classList.remove("on", "held"));
  }
  const pause = new MutationObserver(() => playing() || release());
  for (const id of ["game", "shade"]) pause.observe($(id), { attributeFilter: ["hidden"] });
  addEventListener("blur", release);

  const tools = () => {
    $("touch").classList.toggle("nade", !!$("pack").querySelector(".selected"));
    $("touch").classList.toggle("use", !$("task").hidden);
  };
  new MutationObserver(tools).observe($("pack"), { childList: true });
  new MutationObserver(tools).observe($("task"), { attributeFilter: ["hidden"] });

  function enable(on) {
    if (touch.on === on) return;
    if (!on) release();
    touch.on = on;
    root.classList.toggle("touch", on);
  }
  enable(matchMedia("(pointer:coarse)").matches);
  // Ноутбук с сенсорным экраном: управление следует за тем, чем пользуются.
  addEventListener("pointerdown", (e) => enable(e.pointerType !== "mouse"), true);

  // Альбомный полный экран там, где браузер разрешает. На iPhone остаётся подсказка повернуть телефон.
  document.addEventListener("click", async (e) => {
    if (!touch.on || !e.target.closest?.("#practice,#accept,#resume,#again")) return;
    try {
      if (!document.fullscreenElement) await root.requestFullscreen({ navigationUI: "hide" });
      await screen.orientation.lock("landscape");
    } catch {}
  });
  for (const name of ["contextmenu", "gesturestart", "dblclick"])
    document.addEventListener(name, (e) => touch.on && !$("game").hidden && e.preventDefault(), { passive: false });
})();
