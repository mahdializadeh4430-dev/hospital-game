const http = require('http'), fs = require('fs'), { WebSocketServer } = require('ws');
const server = http.createServer((q, r) => {
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(__dirname + '/index.html').pipe(r);
});
const rooms = new Map();
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const send = (c, m) => c.readyState === 1 && c.send(JSON.stringify(m));
const all = (room, m, except) => room.list.forEach(c => c !== except && send(c, m));
const lobby = room => room.list.forEach(c => send(c, {
  t: 'lobby', code: room.code, you: c.id, host: room.list[0].id,
  players: room.list.map(p => ({ id: p.id, name: p.name, ready: p.ready }))
}));
let next = 1;
wss.on('connection', c => {
  c.id = next++;
  c.on('message', raw => {
    let m, room = c.room;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m) return;
    if ((m.t === 'create' || m.t === 'join') && !room) {
      if (m.t === 'create') {
        let code;
        do code = String(1000 + Math.random() * 9000 | 0); while (rooms.has(code));
        rooms.set(code, room = { code, list: [], playing: false });
      } else room = rooms.get(String(m.code));
      if (!room || room.list.length >= 4 || room.playing) return send(c, { t: 'err', m: 'اتاق پیدا نشد، پر است یا بازی شروع شده' });
      c.name = String(m.name).slice(0, 16); c.room = room; c.ready = false;
      room.list.push(c); lobby(room);
    } else if (!room) return;
    else if (m.t === 'ready') { c.ready = true; lobby(room); }
    else if (m.t === 'start' && room.list[0] === c && room.list.length > 1 && room.list.every(p => p.ready)) {
      room.playing = true; all(room, { t: 'start', level: m.level >= 0 && m.level < 100 ? m.level | 0 : 0 });
    } else if (m.t === 'r' && m.d) {
      if (m.d.k === 'over') room.playing = false;
      all(room, { t: 'r', from: c.id, host: room.list[0].id, d: m.d }, c);
    }
  });
  c.on('close', () => {
    const room = c.room;
    if (!room) return;
    const wasHost = room.list[0] === c;
    room.list = room.list.filter(p => p !== c);
    if (wasHost || !room.list.length) { rooms.delete(room.code); room.list.forEach(p => p.close()); }
    else lobby(room);
  });
});
server.listen(process.env.PORT || 3000, () => console.log('ready'));
