(() => {
  "use strict";

  // ===== UI Helpers =====
  const $ = (sel) => document.querySelector(sel);
  const boardEl = $("#board");
  const statusEl = $("#status");
  const toastEl = $("#toast");

  const btnSolve = $("#btnSolve");
  const btnValidate = $("#btnValidate");
  const btnClear = $("#btnClear");
  const btnExample = $("#btnExample");
  const btnCopyKey = $("#btnCopyKey");
  const btnLoadKey = $("#btnLoadKey");
  const btnLockGivens = $("#btnLockGivens");
  const lockStateEl = $("#lockState");
  const keyInput = $("#keyInput");

  let lockGivens = true;

  function setStatus(text) {
    statusEl.textContent = text;
  }

  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  // ===== Build board =====
  const cells = []; // inputs
  const given = new Array(81).fill(false);

  function indexRC(r, c) { return r * 9 + c; }
  function rcFromIndex(i) { return [Math.floor(i / 9), i % 9]; }

  function buildBoard() {
    boardEl.innerHTML = "";
    cells.length = 0;

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const i = indexRC(r, c);
        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = "numeric";
        input.maxLength = 1;
        input.className = "cell";
        input.setAttribute("aria-label", `r${r+1} c${c+1}`);
        input.dataset.index = String(i);

        // Thick borders for 3x3 boxes
        if (c % 3 === 0) input.classList.add("thick-left");
        if (r % 3 === 0) input.classList.add("thick-top");
        if (c === 8) input.classList.add("thick-right");
        if (r === 8) input.classList.add("thick-bottom");

        input.addEventListener("beforeinput", (ev) => {
          // allow only digits 1-9, deletion
          if (ev.inputType && ev.inputType.startsWith("delete")) return;
          const data = ev.data ?? "";
          if (!/^[1-9]$/.test(data)) ev.preventDefault();
        });

        input.addEventListener("input", () => {
          // keep only a single digit 1-9
          const v = input.value.replace(/[^\d]/g, "");
          if (v === "0") input.value = "";
          else if (v.length > 0) input.value = v[v.length - 1].replace(/[^1-9]/g, "");
          clearClasses(input, ["solved", "conflict"]);
          if (!given[i] && input.value) input.classList.remove("given");
          if (!input.value && given[i]) input.classList.add("given");
        });

        input.addEventListener("focus", () => {
          highlightFocus(i);
        });
        input.addEventListener("blur", () => {
          clearFocusHighlight();
        });

        input.addEventListener("keydown", (ev) => {
          const k = ev.key;
          if (k === "Backspace" || k === "Delete") {
            if (input.readOnly) return; // prevent clearing fixed givens
            input.value = "";
            input.dispatchEvent(new Event("input", { bubbles: true }));
            return;
          }
          // Arrow navigation
          const [rr, cc] = rcFromIndex(i);
          let ni = null;
          if (k === "ArrowLeft") ni = rr * 9 + Math.max(0, cc - 1);
          else if (k === "ArrowRight") ni = rr * 9 + Math.min(8, cc + 1);
          else if (k === "ArrowUp") ni = Math.max(0, rr - 1) * 9 + cc;
          else if (k === "ArrowDown") ni = Math.min(8, rr + 1) * 9 + cc;

          if (ni !== null) {
            ev.preventDefault();
            cells[ni].focus();
          }
        });

        cells.push(input);
        boardEl.appendChild(input);
      }
    }
  }

  function clearClasses(el, clsList) {
    for (const c of clsList) el.classList.remove(c);
  }

  function clearAllClasses() {
    for (const cell of cells) {
      clearClasses(cell, ["given", "solved", "conflict", "focus"]);
    }
  }

  function clearFocusHighlight() {
    for (const cell of cells) cell.classList.remove("focus");
  }

  function highlightFocus(i) {
    clearFocusHighlight();
    const [r, c] = rcFromIndex(i);
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;

    for (let rr = 0; rr < 9; rr++) cells[indexRC(rr, c)].classList.add("focus");
    for (let cc = 0; cc < 9; cc++) cells[indexRC(r, cc)].classList.add("focus");
    for (let rr = br; rr < br + 3; rr++) {
      for (let cc = bc; cc < bc + 3; cc++) {
        cells[indexRC(rr, cc)].classList.add("focus");
      }
    }
  }

  // ===== Key parsing/serialization =====
  function parseKey(raw) {
    const cleaned = (raw || "")
      .replace(/[^0-9.\-_\n\r\s]/g, "") // keep mostly safe chars
      .replace(/[\s\r\n_-]/g, "");
    // Accept digits and dots, ignore everything else left
    const chars = cleaned.replace(/[^0-9.]/g, "");
    if (chars.length !== 81) return { ok: false, error: `Ожидается 81 символ, получено ${chars.length}` };

    const grid = new Array(81).fill(0);
    for (let i = 0; i < 81; i++) {
      const ch = chars[i];
      if (ch === "." || ch === "0") grid[i] = 0;
      else grid[i] = Number(ch);
    }
    return { ok: true, grid };
  }

  function gridToKey(grid) {
    return grid.map(v => (v === 0 ? "." : String(v))).join("");
  }

  function loadGridIntoUI(grid, asGivens = true) {
    clearAllClasses();
    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      cells[i].value = v ? String(v) : "";
      cells[i].readOnly = false;
      given[i] = false;
      if (asGivens && v) {
        given[i] = true;
        cells[i].classList.add("given");
        if (lockGivens) cells[i].readOnly = true;
      }
    }
  }

  function currentGridFromUI() {
    const g = new Array(81).fill(0);
    for (let i = 0; i < 81; i++) {
      const v = cells[i].value.trim();
      g[i] = v ? Number(v) : 0;
    }
    return g;
  }

  function markGivensFromCurrent() {
    for (let i = 0; i < 81; i++) {
      const v = cells[i].value.trim();
      given[i] = !!v;
      cells[i].classList.toggle("given", given[i]);
      if (lockGivens) cells[i].readOnly = given[i];
    }
  }

  // ===== Sudoku solver (bitmask backtracking) =====
  // Bits 0..8 -> digits 1..9
  const ALL = 0x1FF;

  function bit(d) { return 1 << (d - 1); }
  function boxIndex(r, c) { return Math.floor(r / 3) * 3 + Math.floor(c / 3); }

  function initMasks(grid) {
    const row = new Array(9).fill(0);
    const col = new Array(9).fill(0);
    const box = new Array(9).fill(0);

    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      if (!v) continue;
      const [r, c] = rcFromIndex(i);
      const b = boxIndex(r, c);
      const m = bit(v);
      if ((row[r] & m) || (col[c] & m) || (box[b] & m)) {
        return { ok: false, errorIndex: i };
      }
      row[r] |= m;
      col[c] |= m;
      box[b] |= m;
    }
    return { ok: true, row, col, box };
  }

  function candidatesMask(r, c, row, col, box) {
    return ALL & ~(row[r] | col[c] | box[boxIndex(r, c)]);
  }

  function popcount(x) {
    // Brian Kernighan
    let c = 0;
    while (x) { x &= (x - 1); c++; }
    return c;
  }

  function lowestBit(x) { return x & -x; }

  function solveSudoku(grid) {
    const masks = initMasks(grid);
    if (!masks.ok) return { ok: false, error: "Конфликт во входных данных", errorIndex: masks.errorIndex };

    const row = masks.row, col = masks.col, box = masks.box;

    function selectCell() {
      let bestI = -1;
      let bestMask = 0;
      let bestCount = 10;

      for (let i = 0; i < 81; i++) {
        if (grid[i]) continue;
        const [r, c] = rcFromIndex(i);
        const m = candidatesMask(r, c, row, col, box);
        const cnt = popcount(m);
        if (cnt === 0) return { i: -1, mask: 0, dead: true };
        if (cnt < bestCount) {
          bestCount = cnt;
          bestI = i;
          bestMask = m;
          if (cnt === 1) break;
        }
      }
      return { i: bestI, mask: bestMask, dead: false };
    }

    function place(i, v) {
      const [r, c] = rcFromIndex(i);
      const b = boxIndex(r, c);
      const m = bit(v);
      grid[i] = v;
      row[r] |= m; col[c] |= m; box[b] |= m;
    }

    function unplace(i, v) {
      const [r, c] = rcFromIndex(i);
      const b = boxIndex(r, c);
      const m = bit(v);
      grid[i] = 0;
      row[r] &= ~m; col[c] &= ~m; box[b] &= ~m;
    }

    function backtrack() {
      const sel = selectCell();
      if (sel.dead) return false;
      if (sel.i === -1) return true; // solved

      const i = sel.i;
      let m = sel.mask;
      while (m) {
        const lb = lowestBit(m);
        const d = Math.log2(lb) + 1; // 1..9
        place(i, d);
        if (backtrack()) return true;
        unplace(i, d);
        m ^= lb;
      }
      return false;
    }

    const ok = backtrack();
    if (!ok) return { ok: false, error: "Решение не найдено (возможно, задача некорректна или имеет противоречия)" };
    return { ok: true, grid };
  }

  // ===== Validation / conflicts =====
  function clearConflicts() {
    for (const cell of cells) cell.classList.remove("conflict");
  }

  function validateGrid(grid) {
    clearConflicts();
    const seenRow = Array.from({ length: 9 }, () => new Map());
    const seenCol = Array.from({ length: 9 }, () => new Map());
    const seenBox = Array.from({ length: 9 }, () => new Map());
    let conflicts = 0;

    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      if (!v) continue;
      const [r, c] = rcFromIndex(i);
      const b = boxIndex(r, c);

      const mr = seenRow[r];
      const mc = seenCol[c];
      const mb = seenBox[b];

      if (mr.has(v)) { cells[i].classList.add("conflict"); cells[mr.get(v)].classList.add("conflict"); conflicts++; }
      else mr.set(v, i);

      if (mc.has(v)) { cells[i].classList.add("conflict"); cells[mc.get(v)].classList.add("conflict"); conflicts++; }
      else mc.set(v, i);

      if (mb.has(v)) { cells[i].classList.add("conflict"); cells[mb.get(v)].classList.add("conflict"); conflicts++; }
      else mb.set(v, i);
    }
    return conflicts === 0;
  }

  // ===== Actions =====
  function doSolve() {
    setStatus("Решаем…");
    clearConflicts();

    // Treat current filled numbers as givens (optional lock)
    markGivensFromCurrent();

    const grid = currentGridFromUI();
    if (!validateGrid(grid)) {
      setStatus("Есть конфликты");
      toast("Исправьте конфликтующие клетки");
      return;
    }

    const t0 = performance.now();
    const res = solveSudoku(grid.slice());
    const t1 = performance.now();

    if (!res.ok) {
      setStatus("Не решено");
      if (typeof res.errorIndex === "number") {
        cells[res.errorIndex].classList.add("conflict");
      }
      toast(res.error);
      return;
    }

    // Fill UI and color solved cells (not given)
    for (let i = 0; i < 81; i++) {
      const v = res.grid[i];
      const wasGiven = given[i];
      if (!wasGiven) {
        cells[i].value = String(v);
        cells[i].classList.add("solved");
      } else {
        cells[i].value = String(v);
        cells[i].classList.remove("solved");
      }
    }

    setStatus(`Решено за ${(t1 - t0).toFixed(1)} мс`);
    toast("Готово ✨");
  }

  function doValidate() {
    const g = currentGridFromUI();
    const ok = validateGrid(g);
    if (ok) {
      setStatus("Конфликтов нет");
      toast("Конфликтов нет");
    } else {
      setStatus("Есть конфликты");
      toast("Есть конфликты");
    }
  }

  function doClear() {
    loadGridIntoUI(new Array(81).fill(0), false);
    for (let i = 0; i < 81; i++) given[i] = false;
    setStatus("Готово");
    toast("Очищено");
  }

  function doExample() {
    const sample =
      "53..7...." +
      "6..195..." +
      ".98....6." +
      "8...6...3" +
      "4..8.3..1" +
      "7...2...6" +
      ".6....28." +
      "...419..5" +
      "....8..79";
    keyInput.value = sample;
    const parsed = parseKey(sample);
    if (parsed.ok) {
      loadGridIntoUI(parsed.grid, true);
      setStatus("Пример загружен");
      toast("Пример загружен");
    }
  }

  async function doCopyKey() {
    const g = currentGridFromUI();
    const key = gridToKey(g);
    try {
      await navigator.clipboard.writeText(key);
      toast("Ключ скопирован в буфер обмена");
    } catch {
      // fallback
      keyInput.value = key;
      keyInput.focus();
      keyInput.select();
      toast("Ключ выделен в поле «Ключ» — скопируйте вручную");
    }
  }

  function doLoadKey() {
    const parsed = parseKey(keyInput.value);
    if (!parsed.ok) {
      setStatus("Ошибка ключа");
      toast(parsed.error);
      return;
    }
    loadGridIntoUI(parsed.grid, true);
    setStatus("Ключ загружен");
    toast("Ключ загружен");
  }

  function toggleLock() {
    lockGivens = !lockGivens;
    btnLockGivens.setAttribute("aria-pressed", lockGivens ? "true" : "false");
    lockStateEl.textContent = lockGivens ? "вкл" : "выкл";

    // Apply to current givens
    for (let i = 0; i < 81; i++) {
      if (given[i]) cells[i].readOnly = lockGivens;
    }
    toast(lockGivens ? "Фиксация «дано» включена" : "Фиксация «дано» выключена");
  }

  // ===== Init =====
  buildBoard();
  doExample();

  btnSolve.addEventListener("click", doSolve);
  btnValidate.addEventListener("click", doValidate);
  btnClear.addEventListener("click", doClear);
  btnExample.addEventListener("click", doExample);
  btnCopyKey.addEventListener("click", doCopyKey);
  btnLoadKey.addEventListener("click", doLoadKey);
  btnLockGivens.addEventListener("click", toggleLock);

  // Ctrl+Enter = solve
  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      ev.preventDefault();
      doSolve();
    }
  });
})();
