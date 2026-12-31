// Замена WebSocket для статического хостинга.
// Один игрок запускает сервер дуэли (host.js) у себя в Web Worker, второй подключается к нему по WebRTC.
// Публичный брокер PeerJS нужен только для знакомства игроков.
(() => {
  const room = new URLSearchParams(location.search).get("room") || "";
  const roomId = room ? [...room.slice(0, 24)].map((c) => c.codePointAt(0).toString(36)).join("") : "open";
  const PING = '{"t":"p2p-ping"}', PONG = '{"t":"p2p-pong"}', BYE = '{"t":"p2p-bye"}';

  window.RecoilP2P = class {
    readyState = 0;
    onmessage = null;
    onclose = null;
    #base;
    #online = false;
    #s = null; // текущая попытка: { found, conn, peer, worker, timers }

    constructor() {
      this.#base = new Peer();
      this.#base.on("open", () => {
        this.#online = true;
        this.readyState = 1;
        this.#deliver('{"t":"hello"}');
      });
      this.#base.on("error", (e) => {
        if (e.type === "peer-unavailable") this.#s?.lost?.();
      });
      // Начатый матч не зависит от брокера, поэтому обрыв показываем только вне матча.
      const down = () => {
        this.#online = false;
        if (!this.#s?.found) this.#shut();
      };
      this.#base.on("disconnected", down);
      this.#base.on("close", down);
      addEventListener("pagehide", this.#leavePage);
    }

    send(text) {
      const msg = JSON.parse(text);
      if (msg.t === "queue") return this.#search(text, msg.map);
      if (msg.t === "leave") return this.#reset();
      const s = this.#s;
      if (s?.worker) s.worker.postMessage({ id: "me", type: "message", data: text });
      else if (s?.conn?.open) s.conn.send(text);
    }

    close() {
      this.onclose = this.onmessage = null;
      this.#shut();
    }

    #leavePage = () => this.#reset();

    #shut() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      removeEventListener("pagehide", this.#leavePage);
      this.#reset();
      this.#base.destroy();
      this.onclose?.();
    }

    #deliver(data) {
      this.onmessage?.({ data });
    }

    #reset() {
      const s = this.#s;
      if (!s) return;
      this.#s = null;
      s.timers.forEach(clearTimeout);
      s.worker?.terminate();
      if (s.conn?.open) s.conn.send(BYE);
      setTimeout(() => {
        s.conn?.close();
        s.peer?.destroy();
      }, 200);
      if (!this.#online && this.readyState === 1) this.#shut();
    }

    #after(s, ms, fn) {
      const id = setTimeout(() => this.#s === s && fn(), ms);
      s.timers.push(id);
      return id;
    }

    // Сообщение сервера дуэли для этого игрока.
    #receive(s, text) {
      if (this.#s !== s) return;
      if (text.startsWith('{"t":"found"')) s.found = true;
      this.#deliver(text);
      if (/^\{"t":"(left|expired|state","phase":"done)"/.test(text)) this.#after(s, 1000, () => this.#reset());
    }

    // Кто первым занял имя лобби, тот хост. Остальные подключаются к нему.
    #search(queue, map) {
      this.#reset();
      if (this.readyState !== 1) return;
      const s = this.#s = { found: false, timers: [] };
      const lobby = `recoil-duel-7c41-${roomId}-${Number(map === 1)}`;
      const retry = () => {
        if (this.#s !== s || s.found) return;
        this.#reset();
        const wait = this.#s = { found: false, timers: [] };
        this.#after(wait, 400 + Math.random() * 1200, () => this.#search(queue, map));
      };
      const peer = s.peer = new Peer(lobby);
      peer.on("open", () => this.#s === s && this.#host(s, queue, retry));
      peer.on("error", (e) => {
        if (this.#s !== s || s.conn) return;
        if (e.type === "unavailable-id") this.#join(s, lobby, queue, retry);
        else if (e.type !== "webrtc") retry();
      });
      peer.on("disconnected", () => {
        if (this.#s === s && s.worker && !s.conn) retry();
      });
    }

    #host(s, queue, retry) {
      const worker = s.worker = new Worker("host.js");
      const post = (id, type, data) => worker.postMessage({ id, type, data });
      worker.onerror = retry;
      worker.onmessage = ({ data: { id, data, ping, close } }) => {
        if (this.#s !== s) return;
        if (id === "me") {
          if (ping) post("me", "pong");
          else if (data) this.#receive(s, data);
        } else if (close) s.conn.close();
        else if (s.conn.open && s.conn.dataChannel.bufferedAmount < 65536) s.conn.send(ping ? PING : data);
      };
      post("me", "open");
      post("me", "message", queue);

      s.peer.on("connection", (conn) => {
        conn.on("open", () => {
          if (this.#s !== s || s.conn) return conn.close();
          s.conn = conn;
          s.peer.disconnect(); // освобождаем имя лобби для следующей пары
          post("guest", "open");
          this.#after(s, 10000, retry);
        });
        conn.on("data", (text) => {
          if (this.#s !== s || s.conn !== conn || typeof text !== "string" || text.length > 2048) return;
          if (text === PONG) post("guest", "pong");
          else if (text === BYE) gone();
          else post("guest", "message", text);
        });
        const gone = () => {
          if (this.#s !== s || s.conn !== conn) return;
          if (s.found) post("guest", "close");
          else retry();
        };
        conn.on("close", gone);
        conn.on("error", gone);
      });
    }

    #join(s, lobby, queue, retry) {
      s.peer.destroy();
      const conn = s.conn = this.#base.connect(lobby, { serialization: "raw", reliable: true });
      if (!conn) return retry();
      let silent = 0;
      s.lost = () => {
        if (this.#s !== s) return;
        if (s.found) this.#receive(s, '{"t":"left"}');
        else retry();
      };
      this.#after(s, 15000, retry);
      conn.on("open", () => {
        if (this.#s !== s) return conn.close();
        conn.send(queue);
        const watch = () => ++silent > 6 ? s.lost() : this.#after(s, 2000, watch);
        watch();
      });
      conn.on("data", (text) => {
        // Хост — чужой браузер. В честных сообщениях разметки не бывает, остальное не пропускаем в интерфейс.
        if (this.#s !== s || typeof text !== "string" || text.includes("<")) return;
        silent = 0;
        if (text === PING) conn.send(PONG);
        else if (text === BYE) s.lost();
        else this.#receive(s, text);
      });
      conn.on("close", s.lost);
      conn.on("error", s.lost);
    }
  };
})();
