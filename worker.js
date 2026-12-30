/* Shaxmat dvigateli: 0x88 taxta, to'liq qoidalar, alpha-beta qidiruv. DOM'ga bog'liq emas. */
var Chess = (function () {
  'use strict';
  var P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  var VAL = [0, 100, 320, 330, 500, 900, 0];
  var DN = [-33, -31, -18, -14, 14, 18, 31, 33], DK = [-17, -16, -15, -1, 1, 15, 16, 17];
  var DB = [-17, -15, 15, 17], DR = [-16, -1, 1, 16];
  var MASK = new Uint8Array(128).fill(15);
  MASK[116] = 12; MASK[112] = 13; MASK[119] = 14; MASK[4] = 3; MASK[0] = 7; MASK[7] = 11;
  var MATE = 30000, INF = 32000, LET = ['', '', 'N', 'B', 'R', 'Q', 'K'];
  var FILES = 'abcdefgh';
  var mk = function (f, t, p, fl) { return f | (t << 7) | (p << 14) | (fl << 17); };
  var sqName = function (s) { return FILES[s & 7] + (8 - (s >> 4)); };
  var idx = function (side) { return side > 0 ? 0 : 1; };

  function Game() {
    this.b = new Int8Array(128); this.side = 1; this.cast = 15; this.ep = -1; this.half = 0; this.full = 1;
    this.ksq = [116, 4]; this.stack = [];
  }
  Game.START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  Game.fromFEN = function (fen) {
    var g = new Game(), parts = fen.split(' '), rows = parts[0].split('/'), i, r, f, c;
    var map = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
    for (r = 0; r < 8; r++) {
      f = 0;
      for (i = 0; i < rows[r].length; i++) {
        c = rows[r][i];
        if (c >= '1' && c <= '8') f += +c;
        else {
          var t = map[c.toLowerCase()], s = c === c.toLowerCase() ? -1 : 1;
          g.b[r * 16 + f] = s * t; if (t === K) g.ksq[idx(s)] = r * 16 + f; f++;
        }
      }
    }
    g.side = parts[1] === 'b' ? -1 : 1;
    g.cast = 0; var cs = parts[2] || '-';
    if (cs.indexOf('K') >= 0) g.cast |= 1; if (cs.indexOf('Q') >= 0) g.cast |= 2;
    if (cs.indexOf('k') >= 0) g.cast |= 4; if (cs.indexOf('q') >= 0) g.cast |= 8;
    g.ep = -1;
    if (parts[3] && parts[3] !== '-') g.ep = (8 - +parts[3][1]) * 16 + FILES.indexOf(parts[3][0]);
    g.half = +parts[4] || 0; g.full = +parts[5] || 1;
    return g;
  };
  Game.prototype.toFEN = function () {
    var out = [], r, f, e, c, p, letters = ' pnbrqk';
    for (r = 0; r < 8; r++) {
      var row = ''; e = 0;
      for (f = 0; f < 8; f++) {
        p = this.b[r * 16 + f];
        if (!p) { e++; continue; }
        if (e) { row += e; e = 0; }
        c = letters[Math.abs(p)]; row += p > 0 ? c.toUpperCase() : c;
      }
      if (e) row += e; out.push(row);
    }
    var cs = (this.cast & 1 ? 'K' : '') + (this.cast & 2 ? 'Q' : '') + (this.cast & 4 ? 'k' : '') + (this.cast & 8 ? 'q' : '');
    return out.join('/') + ' ' + (this.side > 0 ? 'w' : 'b') + ' ' + (cs || '-') + ' ' + (this.ep < 0 ? '-' : sqName(this.ep)) + ' ' + this.half + ' ' + this.full;
  };
  /* Takrorlanish uchun: yurish soni olib tashlangan pozitsiya kaliti. */
  Game.prototype.key = function () { return this.toFEN().split(' ').slice(0, 4).join(' '); };

  Game.prototype.attacked = function (sq, by) {
    var b = this.b, i, d, t, p;
    if (by > 0) {
      t = sq + 15; if (!(t & 0x88) && b[t] === P) return true;
      t = sq + 17; if (!(t & 0x88) && b[t] === P) return true;
    } else {
      t = sq - 15; if (!(t & 0x88) && b[t] === -P) return true;
      t = sq - 17; if (!(t & 0x88) && b[t] === -P) return true;
    }
    for (i = 0; i < 8; i++) { t = sq + DN[i]; if (!(t & 0x88) && b[t] === by * N) return true; }
    for (i = 0; i < 8; i++) { t = sq + DK[i]; if (!(t & 0x88) && b[t] === by * K) return true; }
    for (i = 0; i < 4; i++) {
      d = DB[i]; t = sq + d;
      while (!(t & 0x88)) { p = b[t]; if (p) { if (p === by * B || p === by * Q) return true; break; } t += d; }
      d = DR[i]; t = sq + d;
      while (!(t & 0x88)) { p = b[t]; if (p) { if (p === by * R || p === by * Q) return true; break; } t += d; }
    }
    return false;
  };
  Game.prototype.inCheck = function () { return this.attacked(this.ksq[idx(this.side)], -this.side); };

  Game.prototype.gen = function (capOnly) {
    var out = [], b = this.b, s = this.side, sq, p, t, i, d, to, q, dirs, slide, fw, r, promoRow, startRow, pr;
    var PROMOS = [5, 4, 3, 2];
    for (sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      p = b[sq];
      if (!p || (p > 0) !== (s > 0)) continue;
      t = p > 0 ? p : -p;
      if (t === P) {
        fw = s > 0 ? -16 : 16; startRow = s > 0 ? 6 : 1; promoRow = s > 0 ? 0 : 7; r = sq >> 4;
        to = sq + fw;
        if (!(to & 0x88) && b[to] === 0) {
          if ((to >> 4) === promoRow) { for (pr = 0; pr < 4; pr++) out.push(mk(sq, to, PROMOS[pr], 0)); }
          else if (!capOnly) { out.push(mk(sq, to, 0, 0)); if (r === startRow && b[to + fw] === 0) out.push(mk(sq, to + fw, 0, 4)); }
        }
        for (i = -1; i <= 1; i += 2) {
          to = sq + fw + i; if (to & 0x88) continue;
          q = b[to];
          if (q !== 0 && (q > 0) !== (s > 0)) {
            if ((to >> 4) === promoRow) { for (pr = 0; pr < 4; pr++) out.push(mk(sq, to, PROMOS[pr], 0)); }
            else out.push(mk(sq, to, 0, 0));
          } else if (to === this.ep && q === 0) out.push(mk(sq, to, 0, 1));
        }
      } else if (t === N || t === K) {
        dirs = t === N ? DN : DK;
        for (i = 0; i < 8; i++) {
          to = sq + dirs[i]; if (to & 0x88) continue;
          q = b[to];
          if (q === 0) { if (!capOnly) out.push(mk(sq, to, 0, 0)); }
          else if ((q > 0) !== (s > 0)) out.push(mk(sq, to, 0, 0));
        }
        if (t === K && !capOnly) {
          var opp = -s;
          if (s > 0 && sq === 116) {
            if ((this.cast & 1) && !b[117] && !b[118] && b[119] === R && !this.attacked(116, opp) && !this.attacked(117, opp) && !this.attacked(118, opp)) out.push(mk(116, 118, 0, 2));
            if ((this.cast & 2) && !b[115] && !b[114] && !b[113] && b[112] === R && !this.attacked(116, opp) && !this.attacked(115, opp) && !this.attacked(114, opp)) out.push(mk(116, 114, 0, 3));
          } else if (s < 0 && sq === 4) {
            if ((this.cast & 4) && !b[5] && !b[6] && b[7] === -R && !this.attacked(4, opp) && !this.attacked(5, opp) && !this.attacked(6, opp)) out.push(mk(4, 6, 0, 2));
            if ((this.cast & 8) && !b[3] && !b[2] && !b[1] && b[0] === -R && !this.attacked(4, opp) && !this.attacked(3, opp) && !this.attacked(2, opp)) out.push(mk(4, 2, 0, 3));
          }
        }
      } else {
        dirs = t === B ? DB : t === R ? DR : DK;
        var n = t === Q ? 8 : 4;
        for (i = 0; i < n; i++) {
          d = t === Q ? DK[i] : dirs[i]; to = sq + d;
          while (!(to & 0x88)) {
            q = b[to];
            if (q === 0) { if (!capOnly) out.push(mk(sq, to, 0, 0)); }
            else { if ((q > 0) !== (s > 0)) out.push(mk(sq, to, 0, 0)); break; }
            to += d;
          }
        }
      }
    }
    return out;
  };

  Game.prototype.make = function (m) {
    var from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = m >> 17;
    var b = this.b, p = b[from], s = this.side, capSq = to, cap = b[to];
    if (flag === 1) { capSq = to + (s > 0 ? 16 : -16); cap = b[capSq]; b[capSq] = 0; }
    this.stack.push([m, p, cap, capSq, this.cast, this.ep, this.half, this.full]);
    b[to] = promo ? s * promo : p; b[from] = 0;
    if (flag === 2) { b[to - 1] = b[to + 1]; b[to + 1] = 0; }
    else if (flag === 3) { b[to + 1] = b[to - 2]; b[to - 2] = 0; }
    var t = p > 0 ? p : -p;
    if (t === K) this.ksq[idx(s)] = to;
    this.cast &= MASK[from] & MASK[to];
    this.ep = flag === 4 ? (from + to) >> 1 : -1;
    this.half = (t === P || cap) ? 0 : this.half + 1;
    if (s < 0) this.full++;
    this.side = -s;
  };
  Game.prototype.unmake = function () {
    var u = this.stack.pop(), m = u[0], from = m & 127, to = (m >> 7) & 127, flag = m >> 17, b = this.b, p = u[1];
    this.side = -this.side;
    b[from] = p; b[to] = 0;
    if (flag === 1) b[u[3]] = u[2]; else b[to] = u[2];
    if (flag === 2) { b[to + 1] = b[to - 1]; b[to - 1] = 0; }
    else if (flag === 3) { b[to - 2] = b[to + 1]; b[to + 1] = 0; }
    if ((p > 0 ? p : -p) === K) this.ksq[idx(this.side)] = from;
    this.cast = u[4]; this.ep = u[5]; this.half = u[6]; this.full = u[7];
  };
  Game.prototype.legal = function () {
    var ms = this.gen(false), out = [], i, me = this.side;
    for (i = 0; i < ms.length; i++) {
      this.make(ms[i]);
      if (!this.attacked(this.ksq[idx(me)], -me)) out.push(ms[i]);
      this.unmake();
    }
    return out;
  };
  Game.prototype.hasLegal = function () {
    var ms = this.gen(false), i, me = this.side, ok = false;
    for (i = 0; i < ms.length && !ok; i++) {
      this.make(ms[i]);
      ok = !this.attacked(this.ksq[idx(me)], -me);
      this.unmake();
    }
    return ok;
  };
  Game.prototype.perft = function (d) {
    if (d === 0) return 1;
    var ms = this.gen(false), n = 0, i, me = this.side;
    for (i = 0; i < ms.length; i++) {
      this.make(ms[i]);
      if (!this.attacked(this.ksq[idx(me)], -me)) n += d === 1 ? 1 : this.perft(d - 1);
      this.unmake();
    }
    return n;
  };
  Game.prototype.insufficient = function () {
    var b = this.b, sq, minors = 0, bishopsSq = [], knights = 0;
    for (sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var t = Math.abs(b[sq]);
      if (t === P || t === R || t === Q) return false;
      if (t === N) { knights++; minors++; }
      if (t === B) { bishopsSq.push(((sq >> 4) + (sq & 7)) & 1); minors++; }
    }
    if (minors <= 1) return true;
    if (knights === 0) return bishopsSq.every(function (c) { return c === bishopsSq[0]; });
    return false;
  };
  /* Yurishni standart yozuvda (SAN) qaytaradi. Yurishdan oldin chaqiriladi. */
  Game.prototype.san = function (m) {
    var from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = m >> 17;
    var p = Math.abs(this.b[from]), base, cap = this.b[to] !== 0 || flag === 1;
    if (flag === 2) base = 'O-O';
    else if (flag === 3) base = 'O-O-O';
    else if (p === P) { base = (cap ? FILES[from & 7] + 'x' : '') + sqName(to); if (promo) base += '=' + LET[promo]; }
    else {
      base = LET[p];
      var others = this.legal().filter(function (o) { return o !== m && ((o >> 7) & 127) === to && Math.abs(this.b[o & 127]) === p; }, this);
      if (others.length) {
        var sameFile = others.some(function (o) { return (o & 7) === (from & 7); });
        var sameRank = others.some(function (o) { return ((o & 127) >> 4) === (from >> 4); });
        if (!sameFile) base += FILES[from & 7]; else if (!sameRank) base += (8 - (from >> 4)); else base += sqName(from);
      }
      base += (cap ? 'x' : '') + sqName(to);
    }
    this.make(m);
    var chk = this.inCheck(), has = this.hasLegal();
    this.unmake();
    return base + (chk ? (has ? '+' : '#') : '');
  };

  /* ---------- Baholash ---------- */
  Game.prototype.evaluate = function () {
    var b = this.b, sq, p, t, s, r, f, rp, c, score = 0, npm = 0, wb = 0, bb = 0, kmg = [0, 0], keg = [0, 0], dist;
    for (sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      p = b[sq]; if (!p) continue;
      s = p > 0 ? 1 : -1; t = p > 0 ? p : -p; r = sq >> 4; f = sq & 7;
      rp = s > 0 ? 7 - r : r;
      dist = Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5)); c = 3 - (dist - 0.5);
      var v = VAL[t];
      if (t === P) { v += rp * rp * 2 + (f === 3 || f === 4 ? 6 * Math.min(rp, 4) / 4 * 2 : f === 2 || f === 5 ? 3 : 0) - (f === 0 || f === 7 ? 6 : 0); }
      else if (t === N) { v += 12 * c - (rp === 0 ? 10 : 0); npm += VAL[N]; }
      else if (t === B) { v += 6 * c + (rp > 0 ? 6 : 0); npm += VAL[B]; if (s > 0) wb++; else bb++; }
      else if (t === R) { v += (rp === 6 ? 18 : 0) + (f === 3 || f === 4 ? 4 : 0); npm += VAL[R]; }
      else if (t === Q) { v += 2 * c - (rp === 0 ? 0 : 0); npm += VAL[Q]; }
      else { kmg[s > 0 ? 0 : 1] = -rp * 14 - c * 4 - ((f === 0 || f === 7) ? 0 : 0); keg[s > 0 ? 0 : 1] = c * 14 + rp * 2; v = 0; }
      score += s * v;
    }
    if (wb >= 2) score += 30; if (bb >= 2) score -= 30;
    var ph = Math.max(0, Math.min(1, npm / 6400));
    score += (kmg[0] * ph + keg[0] * (1 - ph)) - (kmg[1] * ph + keg[1] * (1 - ph));
    return (this.side > 0 ? score : -score) | 0;
  };

  /* ---------- Qidiruv ---------- */
  var nodes, deadline, stopped, history = new Int32Array(128 * 128);
  function order(g, ms, first) {
    var b = g.b, sc = new Array(ms.length), i, m, to, cap;
    for (i = 0; i < ms.length; i++) {
      m = ms[i]; to = (m >> 7) & 127; cap = b[to];
      if (m === first) sc[i] = 1e7;
      else if (cap !== 0 || (m >> 17) === 1) sc[i] = 1e5 + VAL[Math.abs(cap) || 1] * 10 - VAL[Math.abs(b[m & 127])] / 10 + (((m >> 14) & 7) ? 5000 : 0);
      else if ((m >> 14) & 7) sc[i] = 9e4;
      else sc[i] = history[(m & 127) * 128 + to];
    }
    var ids = ms.map(function (_, k) { return k; });
    ids.sort(function (x, y) { return sc[y] - sc[x]; });
    return ids.map(function (k) { return ms[k]; });
  }
  Game.prototype.quiesce = function (alpha, beta, qd) {
    nodes++; if ((nodes & 2047) === 0 && Date.now() > deadline) stopped = true;
    if (stopped) return 0;
    var stand = this.evaluate();
    if (stand >= beta) return stand;
    if (qd > 8) return stand;
    if (stand > alpha) alpha = stand;
    var ms = order(this, this.gen(true), 0), i, me = this.side, sc;
    for (i = 0; i < ms.length; i++) {
      this.make(ms[i]);
      if (this.attacked(this.ksq[idx(me)], -me)) { this.unmake(); continue; }
      sc = -this.quiesce(-beta, -alpha, qd + 1);
      this.unmake();
      if (stopped) return 0;
      if (sc >= beta) return sc;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  };
  Game.prototype.negamax = function (depth, alpha, beta, ply) {
    nodes++; if ((nodes & 2047) === 0 && Date.now() > deadline) stopped = true;
    if (stopped) return 0;
    if (this.half >= 100) return 0;
    var chk = this.inCheck();
    if (chk && ply < 24) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, 0);
    var ms = order(this, this.gen(false), 0), i, me = this.side, best = -INF, legal = 0, sc, m;
    for (i = 0; i < ms.length; i++) {
      m = ms[i];
      this.make(m);
      if (this.attacked(this.ksq[idx(me)], -me)) { this.unmake(); continue; }
      legal++;
      sc = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      this.unmake();
      if (stopped) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) { if (this.b[(m >> 7) & 127] === 0) history[(m & 127) * 128 + ((m >> 7) & 127)] += depth * depth; break; }
    }
    if (!legal) return chk ? -MATE + ply : 0;
    return best;
  };
  /* opts: {depth, time, noise, keys}. Qaytaradi {move, score, depth}. */
  Game.prototype.search = function (opts) {
    var root = this.legal(), me = this.side, i, m, sc, depth;
    if (!root.length) return null;
    if (root.length === 1) return { move: root[0], score: 0, depth: 0 };
    nodes = 0; stopped = false; deadline = Date.now() + (opts.time || 1000); history.fill(0);
    var keys = opts.keys || [], self = this;
    var repAdjust = function (move, score) {
      self.make(move); var k = self.key(); self.unmake();
      var n = 0, j; for (j = 0; j < keys.length; j++) if (keys[j] === k) n++;
      if (n >= 2) return 0;
      if (n === 1 && score > 40) return score - 40;
      return score;
    };
    if (opts.noise) {
      var bestM = root[0], bestS = -1e9;
      for (i = 0; i < root.length; i++) {
        m = root[i]; this.make(m);
        sc = -this.negamax((opts.depth || 1) - 1, -INF, INF, 1);
        this.unmake();
        if (stopped) break;
        sc = repAdjust(m, sc) + (Math.random() * 2 - 1) * opts.noise;
        if (sc > bestS) { bestS = sc; bestM = m; }
      }
      return { move: bestM, score: bestS | 0, depth: opts.depth || 1 };
    }
    var best = root[0], bestScore = 0, done = 0, prev = 0;
    for (depth = 1; depth <= (opts.depth || 4); depth++) {
      var alpha = -INF, curBest = null, curScore = -INF;
      root = order(this, root, prev);
      for (i = 0; i < root.length; i++) {
        m = root[i]; this.make(m);
        sc = -this.negamax(depth - 1, -INF, -alpha, 1);
        this.unmake();
        if (stopped) break;
        sc = repAdjust(m, sc);
        if (sc > curScore) { curScore = sc; curBest = m; }
        if (sc > alpha) alpha = sc;
      }
      if (stopped) { if (curBest !== null && done > 0 && curScore > bestScore + 150) { best = curBest; bestScore = curScore; } break; }
      best = curBest; bestScore = curScore; prev = best; done = depth;
      if (Math.abs(bestScore) > MATE - 100) break;
    }
    return { move: best, score: bestScore, depth: done };
  };

  var api = { Game: Game, sqName: sqName, FILES: FILES, MATE: MATE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();

/* Lobbi mantig'i: sof (Cloudflare'ga bog'liq emas), shuning uchun Node'da to'liq sinab ko'rish mumkin.
 * Har bir metod { out: [[pid, xabar], ...], save: bool } qaytaradi. pid '*' -> hammaga snapshot. */
var LobbyLogic = (function (Chess) {
  'use strict';
  var IDLE_LOBBY = 30 * 60 * 1000, IDLE_OVER = 20 * 60 * 1000, IDLE_PLAY = 8 * 3600 * 1000;
  var ENVS = ['aquarium', 'wooden', 'royal', 'space', 'nature'];
  var clean = function (s, n, d) { s = String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n); return s || d; };

  function create(code, now) {
    return { code: code, created: now, touched: now, phase: 'lobby', cfg: { color: 'w', env: 'wooden', time: 0 }, host: null, guest: null,
      fen: Chess.Game.START, moves: [], keys: [], turn: 1, clock: null, result: null, drawOffer: null, rematch: { host: false, guest: false }, ver: 1 };
  }
  function seatOf(s, pid) { return s.host && s.host.pid === pid ? 'host' : s.guest && s.guest.pid === pid ? 'guest' : null; }
  function colorOf(s, role) { var p = s[role]; return p && p.color; }
  function remaining(s, now) {
    if (!s.clock) return null;
    var c = { w: s.clock.w, b: s.clock.b };
    if (s.phase === 'play') { var run = s.turn > 0 ? 'w' : 'b'; c[run] = Math.max(0, c[run] - (now - s.clock.ts)); }
    return c;
  }
  function snapshot(s, pid, now, online) {
    var role = seatOf(s, pid), pl = function (p) { return p ? { name: p.name, avatar: p.avatar, ready: !!p.ready, online: !!(online && online[p.pid]), color: p.color || null } : null; };
    return { t: 'state', code: s.code, you: role, phase: s.phase, cfg: s.cfg, players: { host: pl(s.host), guest: pl(s.guest) }, myColor: role ? colorOf(s, role) : null,
      fen: s.fen, moves: s.moves, clock: remaining(s, now), running: s.phase === 'play' && s.clock ? (s.turn > 0 ? 'w' : 'b') : null,
      result: s.result, drawOffer: s.drawOffer, rematch: [!!s.rematch.host, !!s.rematch.guest], ver: s.ver, now: now };
  }
  var R = function (out, save) { return { out: out || [], save: save !== false }; };
  var errMsg = function (pid, code, msg) { return R([[pid, { t: 'err', code: code, msg: msg }]], false); };

  function hello(s, m, now) {
    var pid = clean(m.pid, 40, ''); if (pid.length < 6) return errMsg(pid, 'pid', "Noto'g'ri o'yinchi identifikatori");
    var name = clean(m.name, 18, "O'yinchi"), avatar = clean(m.avatar, 8, '🙂');
    s.touched = now;
    var role = seatOf(s, pid);
    if (role) { s[role].name = name; s[role].avatar = avatar; return R([['*', null]]); }
    if (s.phase === 'closed') return errMsg(pid, 'none', 'Bu lobbi yopilgan');
    if (!s.host) { s.host = { pid: pid, name: name, avatar: avatar, ready: false }; s.ver++; return R([['*', null]]); }
    if (s.guest) return errMsg(pid, 'full', "Lobbi to'la: faqat 2 ta o'yinchi bo'lishi mumkin");
    if (s.phase !== 'lobby') return errMsg(pid, 'full', "O'yin allaqachon boshlangan");
    s.guest = { pid: pid, name: name, avatar: avatar, ready: false }; s.ver++;
    return R([['*', null]]);
  }
  function start(s, now) {
    var hc = s.cfg.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : s.cfg.color;
    s.host.color = hc; s.guest.color = hc === 'w' ? 'b' : 'w';
    s.phase = 'play'; s.fen = Chess.Game.START; s.moves = []; s.keys = [Chess.Game.fromFEN(s.fen).key()]; s.turn = 1; s.result = null; s.drawOffer = null;
    s.host.ready = s.guest.ready = false; s.rematch = { host: false, guest: false };
    var ms = (s.cfg.time || 0) * 60000; s.clock = ms ? { w: ms, b: ms, ts: now } : null;
  }
  function finish(s, winner, reason, now) {
    if (s.phase !== 'play') return;
    if (s.clock) { var c = remaining(s, now); s.clock.w = c.w; s.clock.b = c.b; }
    s.phase = 'over'; s.result = { winner: winner, reason: reason }; s.drawOffer = null; s.touched = now;
  }
  function move(s, role, m, now) {
    var col = colorOf(s, role), me = col === 'w' ? 1 : -1;
    if (s.phase !== 'play') return errMsg(s[role].pid, 'phase', "O'yin hozir faol emas");
    if (s.turn !== me) return errMsg(s[role].pid, 'turn', 'Navbat sizniki emas');
    if (s.clock) { var c = remaining(s, now); if (c[col] <= 0) { s.clock[col] = 0; finish(s, col === 'w' ? 'b' : 'w', 'vaqt', now); s.ver++; return R([['*', null]]); } }
    var g = Chess.Game.fromFEN(s.fen), from = m.f | 0, to = m.to | 0, promo = m.p | 0, found = null, list = g.legal(), i, x;
    for (i = 0; i < list.length; i++) { x = list[i]; if ((x & 127) === from && ((x >> 7) & 127) === to) { var pr = (x >> 14) & 7; if (pr === promo || (pr && !promo && pr === 5)) { found = x; break; } } }
    if (found === null) return errMsg(s[role].pid, 'illegal', 'Bunday yurish mumkin emas');
    var san = g.san(found);
    if (s.clock) { var cc = remaining(s, now); s.clock.w = cc.w; s.clock.b = cc.b; s.clock.ts = now; }
    g.make(found);
    var k = g.key(), reps = 1, j; for (j = 0; j < s.keys.length; j++) if (s.keys[j] === k) reps++;
    s.keys.push(k); s.fen = g.toFEN(); s.turn = g.side;
    var chk = g.inCheck(), has = g.hasLegal();
    s.moves.push({ f: from, t: to, p: (found >> 14) & 7, s: san });
    s.drawOffer = null; s.touched = now; s.ver++;
    if (!has) finish(s, chk ? col : 'd', chk ? 'mat' : 'pat', now);
    else if (g.insufficient()) finish(s, 'd', 'material', now);
    else if (reps >= 3) finish(s, 'd', 'takror', now);
    else if (g.half >= 100) finish(s, 'd', '50', now);
    return R([['*', null]]);
  }
  function handle(s, pid, m, now) {
    var role = seatOf(s, pid); if (!m || typeof m !== 'object') return R([], false);
    if (m.t === 'ping') return R([[pid, { t: 'pong', now: now }]], false);
    if (m.t === 'hello') return hello(s, m, now);
    if (!role) return errMsg(pid, 'seat', "Siz bu lobbida emassiz");
    s.touched = now;
    switch (m.t) {
      case 'cfg':
        if (role !== 'host' || s.phase !== 'lobby') return errMsg(pid, 'cfg', "Sozlamani faqat lobbi egasi o'zgartira oladi");
        if (['w', 'b', 'r'].indexOf(m.color) >= 0) s.cfg.color = m.color;
        if (ENVS.indexOf(m.env) >= 0) s.cfg.env = m.env;
        if ([0, 1, 3, 5, 10, 15].indexOf(m.time | 0) >= 0) s.cfg.time = m.time | 0;
        s.host.ready = false; if (s.guest) s.guest.ready = false; s.ver++; return R([['*', null]]);
      case 'ready':
        if (s.phase !== 'lobby') return R([], false);
        s[role].ready = !!m.v; s.ver++;
        if (s.host && s.guest && s.host.ready && s.guest.ready) start(s, now);
        return R([['*', null]]);
      case 'move': return move(s, role, m, now);
      case 'resign':
        if (s.phase !== 'play') return R([], false);
        finish(s, colorOf(s, role) === 'w' ? 'b' : 'w', 'taslim', now); s.ver++; return R([['*', null]]);
      case 'draw':
        if (s.phase !== 'play') return R([], false);
        s.drawOffer = colorOf(s, role); s.ver++; return R([['*', null]]);
      case 'draw_yes':
        if (s.phase !== 'play' || !s.drawOffer || s.drawOffer === colorOf(s, role)) return R([], false);
        finish(s, 'd', 'kelishuv', now); s.ver++; return R([['*', null]]);
      case 'draw_no':
        if (!s.drawOffer) return R([], false); s.drawOffer = null; s.ver++; return R([['*', null]]);
      case 'rematch':
        if (s.phase !== 'over') return R([], false);
        s.rematch[role] = true; s.ver++;
        if (s.rematch.host && s.rematch.guest) { var a = s.host.color; s.cfg.color = a === 'w' ? 'b' : 'w'; start(s, now); }
        return R([['*', null]]);
      case 'leave':
        if (s.phase === 'play') { finish(s, colorOf(s, role) === 'w' ? 'b' : 'w', 'taslim', now); s.ver++; return R([['*', null], [pid, { t: 'left' }]]); }
        if (role === 'guest' && s.phase === 'lobby') { s.guest = null; s.host.ready = false; s.ver++; return R([['*', null], [pid, { t: 'left' }]]); }
        if (role === 'host' && s.phase === 'lobby') { s.phase = 'closed'; s.ver++; return R([['*', null]]); }
        if (s.phase === 'over') {
          var other = role === 'host' ? 'guest' : 'host';
          s.host = s[other]; s.guest = null; // qolgan o'yinchi lobbi egasi bo'ladi
          s.phase = s.host ? 'lobby' : 'closed'; if (s.host) s.host.ready = false;
          s.result = null; s.fen = Chess.Game.START; s.moves = []; s.keys = []; s.clock = null; s.rematch = { host: false, guest: false }; s.ver++;
          return R([['*', null], [pid, { t: 'left' }]]);
        }
        return R([], false);
    }
    return R([], false);
  }
  /* Keyingi alarm vaqti (ms, absolyut) yoki null. */
  function nextAlarm(s, now) {
    if (s.phase === 'closed') return null;
    var t = s.touched + (s.phase === 'lobby' ? IDLE_LOBBY : s.phase === 'over' ? IDLE_OVER : IDLE_PLAY);
    if (s.phase === 'play' && s.clock) t = Math.min(t, now + remaining(s, now)[s.turn > 0 ? 'w' : 'b'] + 20);
    return t;
  }
  function alarm(s, now) {
    if (s.phase === 'play' && s.clock) { var c = remaining(s, now), run = s.turn > 0 ? 'w' : 'b'; if (c[run] <= 0) { s.clock[run] = 0; finish(s, run === 'w' ? 'b' : 'w', 'vaqt', now); s.ver++; return R([['*', null]]); } }
    var idle = s.touched + (s.phase === 'lobby' ? IDLE_LOBBY : s.phase === 'over' ? IDLE_OVER : IDLE_PLAY);
    if (now >= idle) { s.phase = 'closed'; s.ver++; return R([['*', null]]); }
    return R([], false);
  }
  return { create: create, snapshot: snapshot, handle: handle, alarm: alarm, nextAlarm: nextAlarm, seatOf: seatOf };
})(Chess);

/* Rus shashkasi dvigateli: 0x88 taxta, to'liq qoidalar, alpha-beta qidiruv. DOM'ga bog'liq emas. */
var Shashka = (function () {
  'use strict';
  var DIRS = [-17, -15, 15, 17];
  var MATE = 30000, INF = 32000, FILES = 'abcdefgh';
  var name = function (s) { return FILES[s & 7] + (8 - (s >> 4)); };
  var lastRow = function (side) { return side > 0 ? 0 : 7; };

  function Game() { this.b = new Int8Array(128); this.side = 1; this.half = 0; this.stack = []; this.ksq = [0, 0]; }
  Game.START = '.b.b.b.bb.b.b.b..b.b.b.b................w.w.w.w..w.w.w.ww.w.w.w. w 0';
  Game.fromFEN = function (fen) {
    var g = new Game(), p = fen.split(' '), i, v = { w: 1, W: 2, b: -1, B: -2 };
    for (i = 0; i < 64; i++) g.b[(i >> 3) * 16 + (i & 7)] = v[p[0][i]] || 0;
    g.side = p[1] === 'b' ? -1 : 1; g.half = +p[2] || 0;
    return g;
  };
  var G = Game.prototype;
  G.toFEN = function () {
    var s = '', i, v;
    for (i = 0; i < 64; i++) { v = this.b[(i >> 3) * 16 + (i & 7)]; s += v === 1 ? 'w' : v === 2 ? 'W' : v === -1 ? 'b' : v === -2 ? 'B' : '.'; }
    return s + ' ' + (this.side > 0 ? 'w' : 'b') + ' ' + this.half;
  };
  G.key = function () { var f = this.toFEN(); return f.slice(0, 66); };

  /* Bitta dona uchun barcha urish zanjirlari. Urilgan donalar yurish oxirigacha taxtada qoladi. */
  G.captures = function (from, out) {
    var b = this.b, side = this.side, v = b[from], used = {}, path = [], caps = [];
    b[from] = 0;
    var walk = function (sq, king) {
      var found = false, d, dir, t, l, lands, deeper, i, nk, jump = function (land, vict, k) {
        used[vict] = 1; caps.push(vict); path.push(land);
        if (!walk(land, k)) out.push({ f: from, t: land, path: path.slice(), c: caps.slice(), p: (k && Math.abs(v) === 1) ? 1 : 0 });
        path.pop(); caps.pop(); delete used[vict];
      };
      for (d = 0; d < 4; d++) {
        dir = DIRS[d]; t = sq + dir;
        if (king) while (!(t & 0x88) && !b[t]) t += dir;
        if ((t & 0x88) || b[t] * side >= 0 || used[t]) continue;
        lands = [];
        for (l = t + dir; !(l & 0x88) && !b[l]; l += dir) { lands.push(l); if (!king) break; }
        if (!lands.length) continue;
        found = true;
        if (!king) { nk = (lands[0] >> 4) === lastRow(side); jump(lands[0], t, nk); continue; }
        // damka: davom etib urish mumkin bo'lgan kataklar bo'lsa, faqat o'shalarga tushadi
        used[t] = 1; deeper = [];
        for (i = 0; i < lands.length; i++) if (canHit(lands[i])) deeper.push(lands[i]);
        delete used[t];
        if (deeper.length) lands = deeper;
        for (i = 0; i < lands.length; i++) jump(lands[i], t, true);
      }
      return found;
    };
    var canHit = function (sq) {
      for (var d = 0; d < 4; d++) {
        var t = sq + DIRS[d]; while (!(t & 0x88) && !b[t]) t += DIRS[d];
        if (!(t & 0x88) && b[t] * side < 0 && !used[t] && !((t + DIRS[d]) & 0x88) && !b[t + DIRS[d]]) return true;
      }
      return false;
    };
    walk(from, Math.abs(v) === 2);
    b[from] = v;
  };
  G.legal = function () {
    var b = this.b, side = this.side, out = [], s, d, t, v;
    for (s = 0; s < 120; s++) if (!(s & 0x88) && b[s] * side > 0) this.captures(s, out);
    if (out.length) { // bir xil natija beradigan yo'llar bitta yurish
      var seen = {}; return out.filter(function (m) { var k = m.f + ':' + m.t + ':' + m.p + ':' + Game.capKey(m.c); if (seen[k]) return false; seen[k] = 1; return true; });
    }
    for (s = 0; s < 120; s++) {
      if (s & 0x88) continue; v = b[s]; if (v * side <= 0) continue;
      for (d = 0; d < 4; d++) {
        if (Math.abs(v) === 1 && (side > 0) !== (DIRS[d] < 0)) continue;
        for (t = s + DIRS[d]; !(t & 0x88) && !b[t]; t += DIRS[d]) {
          out.push({ f: s, t: t, path: [t], c: [], p: (Math.abs(v) === 1 && (t >> 4) === lastRow(side)) ? 1 : 0 });
          if (Math.abs(v) === 1) break;
        }
      }
    }
    return out;
  };
  Game.capKey = function (c) { return (c || []).slice().sort(function (x, y) { return x - y; }).join(','); };
  G.find = function (f, t, c) {
    var l = this.legal(), k = Game.capKey(Array.isArray(c) ? c : []), i;
    for (i = 0; i < l.length; i++) if (l[i].f === f && l[i].t === t && Game.capKey(l[i].c) === k) return l[i];
    return null;
  };
  G.make = function (m) {
    var b = this.b, v = b[m.f], u = { m: m, v: v, half: this.half, taken: [] }, i;
    for (i = 0; i < m.c.length; i++) { u.taken.push(b[m.c[i]]); b[m.c[i]] = 0; }
    b[m.f] = 0; b[m.t] = m.p ? 2 * this.side : v;
    this.half = (!m.c.length && Math.abs(v) === 2) ? this.half + 1 : 0;
    this.side = -this.side; this.stack.push(u);
  };
  G.unmake = function () {
    var u = this.stack.pop(), m = u.m, b = this.b, i;
    this.side = -this.side; this.half = u.half; b[m.t] = 0; b[m.f] = u.v;
    for (i = 0; i < m.c.length; i++) b[m.c[i]] = u.taken[i];
  };
  G.san = function (m) { return m.c.length ? [m.f].concat(m.path).map(name).join(':') : name(m.f) + '-' + name(m.t); };
  G.hasLegal = function () { return this.legal().length > 0; };
  G.inCheck = function () { return false; };
  G.insufficient = function () { return false; };

  /* ---------- Bot ---------- */
  G.evaluate = function () {
    var b = this.b, s, v, a, r, f, sc = 0, x;
    for (s = 0; s < 120; s++) {
      if (s & 0x88) continue; v = b[s]; if (!v) continue;
      r = s >> 4; f = s & 7;
      if (v === 1 || v === -1) {
        a = v > 0 ? 7 - r : r; // oldinga siljish
        x = 100 + a * a + (a === 0 ? 8 : 0) + (f >= 2 && f <= 5 ? 4 : 0);
      } else x = 320 + (r === 7 - f ? 30 : 0) + (f >= 1 && f <= 6 && r >= 1 && r <= 6 ? 6 : 0); // katta diagonal
      sc += v > 0 ? x : -x;
    }
    // ustun tomon donalarni almashtirishga intiladi
    var mat = 0, cnt = 0; for (s = 0; s < 120; s++) { if (s & 0x88) continue; v = b[s]; if (v) { cnt++; mat += v; } }
    sc += mat * Math.max(0, 24 - cnt) * 2;
    return sc * this.side;
  };
  /* Transpozitsiya jadvali uchun Zobrist kalitlari */
  var Z = (function () { var x = 2463534242, r = function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x | 0; }, t = [], i; for (i = 0; i < 128 * 5 * 2 + 2; i++) t.push(r()); return t; })();
  G.hash = function () {
    var b = this.b, s, v, h = this.side > 0 ? Z[1280] : 0, l = this.side > 0 ? Z[1281] : 0;
    for (s = 0; s < 120; s++) { if (s & 0x88) continue; v = b[s]; if (v) { h ^= Z[s * 10 + v + 2]; l ^= Z[s * 10 + v + 7]; } }
    return (h >>> 0) * 2097152 + (l >>> 11);
  };
  G.search = function (o) {
    var self = this, t0 = Date.now(), limit = o.time || 800, maxD = o.depth || 5, stop = false, nodes = 0, keys = {};
    (o.keys || []).forEach(function (k) { keys[k] = 1; });
    var tt = new Map(), blunder = o.blunder || 0;
    var root = this.legal(); if (!root.length) return { move: null, score: -MATE, depth: 0 };
    if (root.length === 1) return { move: root[0], score: 0, depth: 0 };
    if (blunder && Math.random() < blunder) return { move: root[Math.floor(Math.random() * root.length)], score: 0, depth: 0 };
    var order = function (ms) { return ms.sort(function (a, b) { return (b.c.length * 10 + b.p) - (a.c.length * 10 + a.p); }); };
    var ab = function (depth, alpha, beta, ply) {
      if ((++nodes & 511) === 0 && Date.now() - t0 > limit) stop = true;
      if (stop) return 0;
      if (self.half >= 30) return 0;
      var h = 0, e = null, a0 = alpha;
      if (depth > 1) {
        h = self.hash(); e = tt.get(h);
        if (e && e.d >= depth) { if (e.fl === 0 || (e.fl === 1 && e.v >= beta) || (e.fl === 2 && e.v <= alpha)) return e.v; }
      }
      var ms = self.legal(); if (!ms.length) return -MATE + ply;
      if (depth <= 0 && (!ms[0].c.length || ply > maxD + 10)) return self.evaluate(); // urishlar oxirigacha hisoblanadi
      order(ms);
      if (e) for (var j = 1; j < ms.length; j++) if (ms[j].f === e.f && ms[j].t === e.t) { ms.unshift(ms.splice(j, 1)[0]); break; }
      var bm = null;
      for (var i = 0; i < ms.length; i++) {
        self.make(ms[i]); var v = -ab(depth - 1, -beta, -alpha, ply + 1); self.unmake();
        if (stop) return 0;
        if (v >= beta) { alpha = beta; bm = ms[i]; break; }
        if (v > alpha) { alpha = v; bm = ms[i]; }
      }
      if (depth > 1 && Math.abs(alpha) < MATE - 1000) {
        if (tt.size > 150000) tt.clear();
        tt.set(h, { d: depth, v: alpha, fl: alpha >= beta ? 1 : alpha > a0 ? 0 : 2, f: bm ? bm.f : -1, t: bm ? bm.t : -1 });
      }
      return alpha;
    };
    order(root);
    var best = root[0], bestScore = 0, depth = 0, d, i, noise = o.noise || 0;
    for (d = 1; d <= maxD; d++) {
      var scored = [], alpha = -INF;
      for (i = 0; i < root.length; i++) {
        this.make(root[i]);
        var v = keys[this.key()] ? 0 : -ab(d - 1, -INF, noise ? INF : -alpha, 1);
        this.unmake();
        if (stop) break;
        scored.push({ m: root[i], v: v }); if (v > alpha) alpha = v;
      }
      if (stop && d > 1) break;
      if (scored.length) {
        scored.forEach(function (x) { x.r = x.v + (noise ? Math.random() * noise : 0); });
        scored.sort(function (a, b) { return b.r - a.r; });
        best = scored[0].m; bestScore = scored[0].v; depth = d;
        root = scored.map(function (x) { return x.m; });
      }
      if (stop || Math.abs(bestScore) > MATE - 100) break;
    }
    return { move: best, score: bestScore, depth: depth };
  };
  return { Game: Game, name: name, STALL_LOSES: true, HALF_LIMIT: 30 };
})();

/* ===================== SHASHKA LOBBISI ===================== */
var ShashkaLobby = (function (E) {
  var IDLE = { lobby: 30 * 60000, over: 20 * 60000, play: 8 * 3600000 };
  var clean = function (s, n, d) { s = String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n); return s || d; };
  var all = function () { return { out: [['*', null]], save: true }; };
  var none = function () { return { out: [], save: false }; };
  var err = function (pid, code, msg) { return { out: [[pid, { t: 'err', code: code, msg: msg }]], save: false }; };
  var seat = function (s, pid) { return s.host && s.host.pid === pid ? 'host' : s.guest && s.guest.pid === pid ? 'guest' : null; };
  function create(code, now) {
    return { game: 'shashka', code: code, touched: now, phase: 'lobby', cfg: { color: 'w' }, host: null, guest: null, fen: E.Game.START, moves: [], keys: [], result: null, drawOffer: null, rematch: { host: false, guest: false }, round: 0 };
  }
  function snapshot(s, pid, now, online) {
    var role = seat(s, pid), pl = function (p) { return p ? { name: p.name, avatar: p.avatar, ready: !!p.ready, online: !!(online && online[p.pid]), color: p.color || null } : null; };
    return { t: 'state', game: 'shashka', code: s.code, you: role, phase: s.phase, cfg: s.cfg, players: { host: pl(s.host), guest: pl(s.guest) }, myColor: role ? s[role].color || null : null,
      moves: s.moves, result: s.result, drawOffer: s.drawOffer, rematch: [s.rematch.host, s.rematch.guest], round: s.round };
  }
  function start(s) {
    var hc = s.cfg.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : s.cfg.color;
    s.host.color = hc; s.guest.color = hc === 'w' ? 'b' : 'w'; s.host.ready = s.guest.ready = false;
    s.phase = 'play'; s.fen = E.Game.START; s.moves = []; s.keys = [E.Game.fromFEN(s.fen).key()]; s.result = null; s.drawOffer = null; s.rematch = { host: false, guest: false }; s.round++;
  }
  function finish(s, winner, reason) { s.phase = 'over'; s.result = { winner: winner, reason: reason }; s.drawOffer = null; }
  function move(s, role, m) {
    var p = s[role];
    if (s.phase !== 'play') return err(p.pid, 'phase', 'O\u02bbyin hozir faol emas');
    var g = E.Game.fromFEN(s.fen);
    if ((g.side > 0 ? 'w' : 'b') !== p.color) return err(p.pid, 'turn', 'Navbat sizniki emas');
    var found = Array.isArray(m.c) && m.c.length <= 12 ? g.find(m.f | 0, m.to | 0, m.c) : null;
    if (!found) return err(p.pid, 'illegal', 'Bunday yurish mumkin emas');
    g.make(found);
    var k = g.key(); s.keys.push(k); s.fen = g.toFEN(); s.moves.push({ f: found.f, t: found.t, c: found.c }); s.drawOffer = null;
    if (!g.hasLegal()) finish(s, p.color, 'tiqildi');
    else if (s.keys.filter(function (x) { return x === k; }).length >= 3) finish(s, 'd', 'takror');
    else if (g.half >= E.HALF_LIMIT) finish(s, 'd', 'damka15');
    return all();
  }
  function handle(s, pid, m, now) {
    var role = seat(s, pid);
    if (!m || typeof m !== 'object') return none();
    if (m.t === 'ping') return { out: [[pid, { t: 'pong' }]], save: false };
    if (m.t === 'hello') {
      pid = clean(m.pid, 40, '');
      if (pid.length < 6) return err(pid, 'pid', 'Noto\u02bbg\u02bbri o\u02bbyinchi');
      var who = { pid: pid, name: clean(m.name, 18, 'O\u02bbyinchi'), avatar: clean(m.avatar, 8, '\ud83d\ude42'), ready: false };
      role = seat(s, pid); s.touched = now;
      if (role) { s[role].name = who.name; s[role].avatar = who.avatar; return all(); }
      if (s.phase === 'closed') return err(pid, 'none', 'Bu xona yopilgan');
      if (!s.host) { s.host = who; return all(); }
      if (s.guest || s.phase !== 'lobby') return err(pid, 'full', 'Xona to\u02bblgan');
      s.guest = who; return all();
    }
    if (!role) return err(pid, 'seat', 'Siz bu xonada emassiz');
    s.touched = now;
    var other = role === 'host' ? 'guest' : 'host', enemy = s[role].color === 'w' ? 'b' : 'w';
    switch (m.t) {
      case 'cfg':
        if (role !== 'host' || s.phase !== 'lobby' || ['w', 'b', 'r'].indexOf(m.color) < 0) return none();
        s.cfg.color = m.color; s.host.ready = false; if (s.guest) s.guest.ready = false; return all();
      case 'ready':
        if (s.phase !== 'lobby') return none();
        s[role].ready = !!m.v; if (s.host && s.guest && s.host.ready && s.guest.ready) start(s); return all();
      case 'move': return move(s, role, m);
      case 'resign': if (s.phase !== 'play') return none(); finish(s, enemy, 'taslim'); return all();
      case 'draw': if (s.phase !== 'play') return none(); s.drawOffer = s[role].color; return all();
      case 'draw_yes': if (s.phase !== 'play' || !s.drawOffer || s.drawOffer === s[role].color) return none(); finish(s, 'd', 'kelishuv'); return all();
      case 'draw_no': if (!s.drawOffer || s.drawOffer === s[role].color) return none(); s.drawOffer = null; return all();
      case 'rematch':
        if (s.phase !== 'over' || !s.guest) return none();
        s.rematch[role] = true;
        if (s.rematch.host && s.rematch.guest) { s.cfg.color = s.host.color === 'w' ? 'b' : 'w'; start(s); }
        return all();
      case 'leave':
        if (s.phase === 'play') { finish(s, enemy, 'taslim'); return all(); }
        if (s.phase === 'lobby' && role === 'guest') { s.guest = null; s.host.ready = false; return all(); }
        if (s.phase === 'lobby') { s.phase = 'closed'; return all(); }
        if (s.phase === 'over') {
          s.host = s[other]; s.guest = null; s.phase = s.host ? 'lobby' : 'closed'; if (s.host) s.host.ready = false;
          s.result = null; s.moves = []; s.rematch = { host: false, guest: false }; return all();
        }
    }
    return none();
  }
  function nextAlarm(s) { return s.phase === 'closed' ? null : s.touched + IDLE[s.phase]; }
  function alarm(s, now) { if (s.phase !== 'closed' && now >= s.touched + IDLE[s.phase]) { s.phase = 'closed'; return all(); } return none(); }
  return { create: create, snapshot: snapshot, handle: handle, nextAlarm: nextAlarm, alarm: alarm };
})(Shashka);
const logicOf = (s) => (s && s.game === 'shashka' ? ShashkaLobby : LobbyLogic);

/* Bannerfall Telegram boti — Cloudflare Worker (webhook).
 *
 * Cloudflare'da kerakli o'zgaruvchilar (Settings > Variables and Secrets):
 *   BOT_TOKEN  (Secret)  BotFather bergan token
 *   SECRET     (Secret)  o'zingiz o'ylab topgan uzun so'z: faqat harf, raqam, _ va -
 *   GAME_URL   (Text)    o'yin joylangan HTTPS manzil
 *
 * Deploy qilgach bir marta oching:  https://<worker-manzili>/setup?key=<SECRET>
 */

// O'yin manzili (GAME_URL o'zgaruvchisi bo'lsa, o'sha ishlatiladi).
const DEFAULT_GAME_URL = 'https://mirsmi609-del.github.io/bannerfall/';
const DEFAULT_CHESS_URL = 'https://mirsmi609-del.github.io/bannerfall/shaxmat.html';
const DEFAULT_SHASHKA_URL = 'https://mirsmi609-del.github.io/bannerfall/shashka.html';
const DEFAULT_BLOCK_URL = 'https://mirsmi609-del.github.io/bannerfall/blockblast.html';
const DEFAULT_JANG_URL = 'https://mirsmi609-del.github.io/bannerfall/jang.html';

// Yangi o'yin qo'shish uchun shu ro'yxatga yana bitta qator yozing.
const games = (env) => [
  {
    id: 'bannerfall',
    name: '🏰 Bannerfall Keep',
    about: "Qal'angizni dushman to'lqinlaridan himoya qiling!\n\n⚔️ 4 xil qo'shin\n👹 Har 10-to'lqinda boss\n🗺 4 ta qirollik\n⬆️ Qal'a, minora va askarlarni kuchaytirish",
    url: env.GAME_URL || DEFAULT_GAME_URL
  },
  {
    id: 'shaxmat',
    name: '♟ Shaxmat 3D',
    about: "3D muhitlarda shaxmat!\n\n🤖 Botga qarshi: cheksiz Level (Oson / Qiyin / Juda qiyin)\n👤 Ikki kishi bitta qurilmada\n🌐 Online: 5 xonali kod bilan do'stingiz bilan o'ynang\n🐠 Akvarium, Yog'och, Qirollik, Kosmos, Tabiat",
    url: env.CHESS_URL || DEFAULT_CHESS_URL
  },
  {
    id: 'blockblast',
    name: '🧱 Block Blast',
    about: "Rangli bloklarni 8×8 taxtaga joylang!\n\n💥 To'la qator va ustunlar yo'qoladi\n🔥 Ketma-ket tozalash KOMBO beradi\n🏆 Rekordingizni yangilang",
    url: env.BLOCK_URL || DEFAULT_BLOCK_URL
  },
  {
    id: 'shashka',
    name: '⛀ Shashka',
    about: "Rus shashkasi!\n\n🤖 Kompyuterga qarshi: cheksiz darajalar (Oson / Qiyin / Juda qiyin)\n👥 Ikki kishi bitta qurilmada\n🌐 Online: 5 xonali kod bilan\n🎨 5 ta mavzu, yutuqlar va kunlik sovg'a",
    url: env.SHASHKA_URL || DEFAULT_SHASHKA_URL
  },
  {
    id: 'jang',
    name: '⚔️ War Battlefield',
    about: "3D jang: qo'shinni o'zingiz tering va boshqaring!\n\n⚔️ Piyoda, 🛡 og'ir piyoda, 🔱 nayzachi, 🏹 kamonchi, 🐎 otliq\n🧝 4 ta irq, 🗺 4 ta maydon\n🤖 Botga qarshi\n🔋 Tejamkor grafika rejimi",
    url: env.JANG_URL || DEFAULT_JANG_URL
  }
];

async function api(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  const j = await r.json();
  if (!j.ok) console.log(method, j.description);
  return j;
}

const listMessage = (env) => ({
  text: "🎮 O'yinlar ro'yxati\n\nO'ynamoqchi bo'lgan o'yin nomini bosing:",
  reply_markup: { inline_keyboard: games(env).map((g) => [{ text: g.name, callback_data: 'game:' + g.id }]) }
});

/* ===================== ADMIN PANEL ===================== */
// Cloudflare'da ADMIN_ID o'zgaruvchisi: sizning Telegram ID raqamingiz (botga /id yozing).
const isAdmin = (env, id) => String(env.ADMIN_ID || '').split(',').map((x) => x.trim()).includes(String(id));

// Foydalanuvchilar lobbilardan alohida, bitta obyektda saqlanadi.
const store = (env) => env.LOBBY.get(env.LOBBY.idFromName('admin-users'));
async function adminCall(env, path, data) {
  const r = await store(env).fetch('https://lobby/admin/' + path, { method: 'POST', body: JSON.stringify(data || {}) });
  return r.json();
}
async function track(env, userId, game) {
  try { await adminCall(env, 'track', { id: userId, game }); } catch (e) { console.log('track', String(e)); }
}

const DAY = 86400000, TZ = 5 * 3600000; // Toshkent vaqti
const dayOf = (t) => Math.floor((t + TZ) / DAY);

const backRow = [{ text: '⬅️ Admin panel', callback_data: 'adm:home' }];
const panel = {
  text: '🛠 Admin panel',
  reply_markup: { inline_keyboard: [
    [{ text: '📊 Statistika', callback_data: 'adm:stats' }],
    [{ text: '📢 Barchaga habar', callback_data: 'adm:ask' }]
  ] }
};

function statsText(env, x) {
  const lines = games(env).map((g) => `${g.name}: ${x.games[g.id] || 0}`);
  return `📊 Statistika\n\n👥 Jami foydalanuvchi: ${x.total}\n🆕 Bugun yangi: ${x.newToday}\n🆕 7 kunda yangi: ${x.newWeek}\n` +
    `🔥 Bugun faol: ${x.activeToday}\n🔥 7 kunda faol: ${x.activeWeek}\n🚫 Botni bloklagan: ${x.blocked}\n\n` +
    `🎮 O'yin sahifasi ochilgan (marta):\n${lines.join('\n')}` +
    (x.job ? `\n\n📤 Habar yuborilmoqda: ${x.job.sent + x.job.failed} / ${x.job.total}` : '');
}

async function adminButton(env, q) {
  const at = { chat_id: q.message.chat.id, message_id: q.message.message_id };
  const show = (text, rows) => api(env, 'editMessageText', { ...at, text, reply_markup: { inline_keyboard: rows } });
  const act = q.data.slice(4);
  if (act === 'home') { await adminCall(env, 'cancel'); return api(env, 'editMessageText', { ...at, ...panel }); }
  if (act === 'stats') {
    const x = await adminCall(env, 'stats');
    const rows = [[{ text: '🔄 Yangilash', callback_data: 'adm:stats' }], backRow];
    if (x.job) rows.unshift([{ text: "⛔ Yuborishni to'xtatish", callback_data: 'adm:stop' }]);
    return show(statsText(env, x), rows);
  }
  if (act === 'ask') {
    await adminCall(env, 'ask');
    return show("📢 Barchaga yuboriladigan habarni shu yerga yozing.\n\nMatn, rasm yoki video bo'lishi mumkin (bitta habar).",
      [[{ text: '❌ Bekor qilish', callback_data: 'adm:home' }]]);
  }
  if (act.startsWith('send:')) {
    const r = await adminCall(env, 'send', { msg: Number(act.slice(5)) });
    return show(r.ok ? `📤 Yuborish boshlandi: ${r.total} kishi.\nTugagach natijasini yozaman.` :
      r.error === 'busy' ? "⏳ Oldingi habar hali yuborilyapti. Tugashini kuting." : "Bu habar eskirgan. Qaytadan urinib ko'ring.", [backRow]);
  }
  if (act === 'stop') {
    const r = await adminCall(env, 'stop');
    return show(r.ok ? `⛔ To'xtatildi.\n✅ Yuborilgan: ${r.sent}\n❌ Yetib bormagan: ${r.failed}` : "Hozir yuborilayotgan habar yo'q.", [backRow]);
  }
}

// Admin "Barchaga habar"ni bosgandan keyingi habari: avval ko'rsatib, tasdiq so'raladi.
async function adminDraft(env, m) {
  if (m.text && m.text.startsWith('/')) { await adminCall(env, 'cancel'); return false; }
  const r = await adminCall(env, 'draft', { chat: m.chat.id, msg: m.message_id });
  if (!r.ok) return false;
  await api(env, 'sendMessage', {
    chat_id: m.chat.id, reply_parameters: { message_id: m.message_id },
    text: `Shu habar ${r.total} kishiga yuborilsinmi?`,
    reply_markup: { inline_keyboard: [[{ text: '✅ Yuborish', callback_data: 'adm:send:' + m.message_id }, { text: '❌ Bekor', callback_data: 'adm:home' }]] }
  });
  return true;
}

const userList = async (db) => [...(await db.list({ prefix: 'u:' })).values()];

async function adminRoute(db, path, d) {
  const now = Date.now();
  if (path === 'track') {
    const key = 'u:' + d.id, u = (await db.get(key)) || { id: d.id, first: now };
    u.last = now; delete u.blocked;
    await db.put(key, u);
    if (d.game) await db.put('g:' + d.game, ((await db.get('g:' + d.game)) || 0) + 1);
    return { ok: true };
  }
  if (path === 'stats') {
    const all = await userList(db), today = dayOf(now), games = {};
    for (const [k, v] of await db.list({ prefix: 'g:' })) games[k.slice(2)] = v;
    return {
      total: all.length,
      newToday: all.filter((u) => dayOf(u.first) === today).length,
      newWeek: all.filter((u) => today - dayOf(u.first) < 7).length,
      activeToday: all.filter((u) => dayOf(u.last) === today).length,
      activeWeek: all.filter((u) => today - dayOf(u.last) < 7).length,
      blocked: all.filter((u) => u.blocked).length,
      games, job: (await db.get('job')) || null
    };
  }
  if (path === 'ask') { await db.put('draft', { waiting: true }); return { ok: true }; }
  if (path === 'cancel') { await db.delete('draft'); return { ok: true }; }
  if (path === 'draft') {
    const x = await db.get('draft');
    if (!x || !x.waiting) return { ok: false };
    await db.put('draft', { chat: d.chat, msg: d.msg });
    return { ok: true, total: (await userList(db)).filter((u) => !u.blocked).length };
  }
  if (path === 'send') {
    if (await db.get('job')) return { ok: false, error: 'busy' };
    const x = await db.get('draft');
    if (!x || x.msg !== d.msg) return { ok: false, error: 'old' };
    const total = (await userList(db)).filter((u) => !u.blocked).length;
    await db.delete('draft');
    await db.put('job', { id: now, chat: x.chat, msg: x.msg, total, sent: 0, failed: 0, after: '' });
    await db.setAlarm(now + 100);
    return { ok: true, total };
  }
  if (path === 'stop') {
    const job = await db.get('job');
    if (!job) return { ok: false };
    await db.delete('job'); await db.deleteAlarm();
    return { ok: true, sent: job.sent, failed: job.failed };
  }
  return { ok: false };
}

// Habar qismlarga bo'lib yuboriladi: Telegram va Cloudflare cheklovlaridan oshmaslik uchun.
async function sendBatch(db, env) {
  let job = await db.get('job');
  if (!job) return;
  const id = job.id, batch = await db.list({ prefix: 'u:', startAfter: job.after || 'u:', limit: 25 });
  for (const [key, u] of batch) {
    let r = null;
    if (!u.blocked) {
      try { r = await api(env, 'copyMessage', { chat_id: u.id, from_chat_id: job.chat, message_id: job.msg }); }
      catch (e) { r = { ok: false }; }
      if (r.error_code === 429) { await db.setAlarm(Date.now() + ((r.parameters && r.parameters.retry_after) || 5) * 1000); return; }
    }
    job = await db.get('job');
    if (!job || job.id !== id) return; // to'xtatilgan
    if (r) {
      if (r.ok) job.sent++; else job.failed++;
      if (r.error_code === 403) await db.put(key, { ...u, blocked: true });
    }
    job.after = key; await db.put('job', job);
  }
  if (batch.size === 25) return db.setAlarm(Date.now() + 1500);
  await db.delete('job');
  await api(env, 'sendMessage', { chat_id: job.chat, text: `✅ Habar yuborildi.\n\nYetib bordi: ${job.sent}\nYetib bormadi: ${job.failed}`, reply_markup: { inline_keyboard: [backRow] } });
}

async function handle(env, update) {
  const q = update.callback_query;
  if (q) {
    await api(env, 'answerCallbackQuery', { callback_query_id: q.id });
    if (!q.message) return;
    if (String(q.data).startsWith('adm:')) return isAdmin(env, q.from.id) ? adminButton(env, q) : undefined;
    const at = { chat_id: q.message.chat.id, message_id: q.message.message_id };
    if (q.data === 'list') return api(env, 'editMessageText', { ...at, ...listMessage(env) });
    const g = games(env).find((x) => 'game:' + x.id === q.data);
    if (!g) return;
    await track(env, q.from.id, g.id);
    return api(env, 'editMessageText', {
      ...at, text: `${g.name}\n\n${g.about}`,
      reply_markup: { inline_keyboard: [[{ text: "▶️ O'ynash", web_app: { url: g.url } }], [{ text: '⬅️ Orqaga', callback_data: 'list' }]] }
    });
  }
  const m = update.message;
  if (!m) return;
  if (m.chat.type === 'private') {
    await track(env, m.from.id);
    if (isAdmin(env, m.from.id)) {
      if (m.text === '/admin') { await adminCall(env, 'cancel'); return api(env, 'sendMessage', { chat_id: m.chat.id, ...panel }); }
      if (await adminDraft(env, m)) return;
    }
    if (m.text === '/id') return api(env, 'sendMessage', { chat_id: m.chat.id, text: 'Sizning ID: ' + m.from.id });
  }
  if (!m.text) return;
  // web_app tugmalari faqat shaxsiy chatda ishlaydi.
  if (m.chat.type !== 'private') {
    if (/^\/(start|games)/.test(m.text)) return api(env, 'sendMessage', { chat_id: m.chat.id, text: "O'ynash uchun botga shaxsiy xabar yozing." });
    return;
  }
  return api(env, 'sendMessage', { chat_id: m.chat.id, ...listMessage(env) });
}

// "bot token", "bot_token", "Bot-Token" kabi yozilgan nomlar ham BOT_TOKEN deb olinadi.
function normalizeEnv(raw) {
  const out = { ...raw };
  for (const k of Object.keys(raw)) {
    const n = k.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    if (!(n in out)) out[n] = raw[k];
  }
  return out;
}


/* ===================== ONLINE LOBBI (Durable Object) ===================== */
import { DurableObject } from 'cloudflare:workers';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...CORS } });
const codeOk = (c) => /^[0-9]{5}$/.test(c || '');
const stub = (env, code) => env.LOBBY.get(env.LOBBY.idFromName('lobby-' + code));

async function lobbyRoute(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!env.LOBBY) return json({ ok: false, error: 'server' }, 500);
  const game = url.searchParams.get('game') === 'shashka' ? 'shashka' : 'shaxmat';
  if (url.pathname === '/api/create' && request.method === 'POST') {
    for (let i = 0; i < 25; i++) {
      const code = String(10000 + Math.floor(Math.random() * 90000));
      const r = await stub(env, code).fetch('https://lobby/init?code=' + code + '&game=' + game);
      if (r.status === 200) return json({ ok: true, code, game });
    }
    return json({ ok: false, error: 'busy' }, 503);
  }
  const m = url.pathname.match(/^\/api\/lobby\/(\d{5})$/);
  if (m) { const r = await stub(env, m[1]).fetch('https://lobby/info?game=' + game + '&pid=' + encodeURIComponent((url.searchParams.get('pid') || '').slice(0, 40))); return json(await r.json(), 200); }
  if (url.pathname === '/ws') {
    const code = url.searchParams.get('code');
    if (!codeOk(code) || request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 400 });
    return stub(env, code).fetch('https://lobby/ws', request);
  }
  return json({ ok: false, error: 'notfound' }, 404);
}

export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.s = null; this.loaded = false;
    ctx.blockConcurrencyWhile(async () => { this.s = (await ctx.storage.get('s')) || null; this.loaded = true; });
  }
  online() { const o = {}; for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a && a.pid) o[a.pid] = true; } return o; }
  async persist() {
    const s = this.s;
    if (!s || s.phase === 'closed') { await this.ctx.storage.deleteAlarm(); if (s) await this.ctx.storage.put('s', s); return; }
    await this.ctx.storage.put('s', s);
    const at = logicOf(s).nextAlarm(s, Date.now()); if (at) await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 50));
  }
  broadcast(pid, out) {
    const now = Date.now(), on = this.online();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment(); if (!a) continue;
      for (const [to, msg] of out) {
        if (to === '*') { try { ws.send(JSON.stringify(logicOf(this.s).snapshot(this.s, a.pid, now, on))); } catch (e) {} }
        else if (to === a.pid) { try { ws.send(JSON.stringify(msg)); } catch (e) {} }
      }
    }
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/admin/')) return Response.json(await adminRoute(this.ctx.storage, url.pathname.slice(7), await request.json()));
    if (url.pathname === '/init') {
      if (this.s && this.s.phase !== 'closed') return new Response('taken', { status: 409 });
      this.s = (url.searchParams.get('game') === 'shashka' ? ShashkaLobby : LobbyLogic).create(url.searchParams.get('code'), Date.now()); await this.persist(); return new Response('ok');
    }
    if (url.pathname === '/info') {
      const s = this.s; if (!s || s.phase === 'closed' || (s.game || 'shaxmat') !== url.searchParams.get('game')) return Response.json({ ok: false, error: 'none' });
      const pid = url.searchParams.get('pid') || '-'; const member = !!((s.host && s.host.pid === pid) || (s.guest && s.guest.pid === pid));
      return Response.json({ ok: true, full: !!(s.host && s.guest), member, phase: s.phase });
    }
    if (url.pathname === '/ws') {
      const pair = new WebSocketPair(), [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server); server.serializeAttachment({ pid: null });
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response('not found', { status: 404 });
  }
  async webSocketMessage(ws, data) {
    let m; try { m = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (!this.s || this.s.phase === 'closed') { ws.send(JSON.stringify({ t: 'err', code: 'none', msg: 'Lobbi topilmadi' })); return; }
    let a = ws.deserializeAttachment() || {};
    if (!a.pid) {
      if (m.t !== 'hello') return;
      const r = logicOf(this.s).handle(this.s, String(m.pid || ''), m, Date.now());
      if (r.out.some(([to, x]) => to !== '*' && x.t === 'err')) { for (const [, x] of r.out) ws.send(JSON.stringify(x)); return; }
      a = { pid: String(m.pid).slice(0, 40) }; ws.serializeAttachment(a);
      // eski ulanishni yopish (qayta ulanish)
      for (const o of this.ctx.getWebSockets()) { if (o !== ws) { const oa = o.deserializeAttachment(); if (oa && oa.pid === a.pid) { try { o.serializeAttachment({ pid: null }); o.close(1000, 'replaced'); } catch (e) {} } } }
      await this.persist(); this.broadcast(a.pid, r.out); return;
    }
    const r = logicOf(this.s).handle(this.s, a.pid, m, Date.now());
    if (r.save) await this.persist();
    this.broadcast(a.pid, r.out);
  }
  async webSocketClose(ws) { try { ws.serializeAttachment({ pid: null }); ws.close(); } catch (e) {} if (this.s && this.s.phase !== 'closed') this.broadcast(null, [['*', null]]); }
  async webSocketError(ws) { await this.webSocketClose(ws); }
  async alarm() {
    if (!this.s) return sendBatch(this.ctx.storage, normalizeEnv(this.env));
    const r = logicOf(this.s).alarm(this.s, Date.now());
    if (r.save) { this.broadcast(null, r.out); }
    if (this.s.phase === 'closed') { for (const ws of this.ctx.getWebSockets()) { try { ws.close(1000, 'closed'); } catch (e) {} } await this.ctx.storage.deleteAll(); this.s = null; return; }
    await this.persist();
  }
}

export default {
  async fetch(request, rawEnv) {
    const env = normalizeEnv(rawEnv);
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/ws') return lobbyRoute(request, rawEnv, url);
    if (!env.BOT_TOKEN || !env.SECRET) return new Response("BOT_TOKEN yoki SECRET sozlanmagan.", { status: 500 });

    if (url.pathname === '/setup') {
      if (url.searchParams.get('key') !== env.SECRET) return new Response("Kalit noto'g'ri.", { status: 403 });
      const results = [
        await api(env, 'setWebhook', { url: url.origin + '/webhook', secret_token: env.SECRET, allowed_updates: ['message', 'callback_query'] }),
        await api(env, 'setMyCommands', { commands: [{ command: 'start', description: "O'yinlar ro'yxati" }, { command: 'games', description: "O'yinlar" }] }),
        await api(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: "O'ynash", web_app: { url: env.GAME_URL || DEFAULT_GAME_URL } } })
      ];
      const bad = results.filter((r) => !r.ok);
      return new Response(bad.length ? 'Xato: ' + bad.map((r) => r.description).join('; ') : "Tayyor! Endi botga /start yozing.", {
        status: bad.length ? 500 : 200, headers: { 'content-type': 'text/plain; charset=utf-8' }
      });
    }

    if (url.pathname === '/webhook' && request.method === 'POST') {
      // Faqat Telegramdan kelgan so'rovlar qabul qilinadi.
      if (request.headers.get('x-telegram-bot-api-secret-token') !== env.SECRET) return new Response('forbidden', { status: 403 });
      try { await handle(env, await request.json()); } catch (e) { console.log(String(e)); }
      return new Response('ok');
    }
    return new Response('Bannerfall bot ishlayapti.', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
};
