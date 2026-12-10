/* =====================================================================
 * cb_lesson_core.js ｜生徒が教室に来る日（授業日）の判定・共通の部品
 * 2026-12-10 作成（川上さん 11:12「次とか直近何回か来る日を表示させるのは、テキスト貸出にしろ、
 *   面談カードに出す日にしろ、同じものでいい。今後も使うかもしれない」）
 * 正本はこの1ファイル。Class Board（ClassBoard.html）と会員管理（kurofune-kanri）が読む。
 *   公開URL：https://kf-juku.github.io/class-board/cb_lesson_core.js
 * 🚨 ここにはデータを持たせない。生徒・自習・欠席振替・講習期間・講習割付は呼ぶ側が渡す。
 *    「この行はこの生徒か」も呼ぶ側が渡す（生徒データの持ち方がツールで違うため）。
 * 🚨 中の決まりは Class Board から移したもの。決まりを変えるときはここを直す（Class Board 側に写さない）。
 * ===================================================================== */
(function (root) {
  'use strict';
  var YOUBI = ['日', '月', '火', '水', '木', '金', '土'];

  // 時刻の書き方をそろえる（旧 ClassBoard.html normKomaTime_・2026-07-08 川上さん指示）
  function normKomaTime(t) {
    return String(t == null ? '' : t)
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/：/g, ':')
      .replace(/[〜～~\-−ー]/g, '〜')
      .replace(/\s+/g, '')
      .trim();
  }
  // 🚨 日付は文字列で扱う。toISOString は UTC なので使わない（2026-08-18 の地雷）
  function isoOf(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function youbiOf(iso) { return YOUBI[new Date(iso + 'T00:00:00').getDay()]; }
  function timeKey(t) { return parseInt(String(t || '').replace(/[：:]/, '').substring(0, 4)) || 0; }

  // 自習：毎週の行の週の差（旧 jishuWeekDiff_）
  function weekDiff(a, b) {
    function mon_(x) { var d = new Date(x + 'T00:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
    return Math.round((mon_(b) - mon_(a)) / (7 * 86400000));
  }
  // 自習：毎週の行がその日に当たるか（旧 jishuWeeklyHits_。曜日・開始・期限・隔週 2026-11-08）
  function jishuWeeklyHits(r, iso, youbi) {
    if (!r || r.kind !== 'weekly') return false;
    if (r.youbi !== youbi) return false;
    if (r.validFrom && r.validFrom > iso) return false;   // 開始前
    if (r.validTo   && r.validTo   < iso) return false;   // 期限切れ
    if (String(r.everyWeeks || '') === '2' && r.validFrom) return weekDiff(r.validFrom, iso) % 2 === 0;
    return true;
  }
  // その日が講習期間（テスト対策以外）に入っていれば、その期間を返す（旧 jishuHiddenDate_ の判定）
  function koushuPeriodOn(periods, iso) {
    var list = periods || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p && p.type !== 'test' && p.startDate && p.endDate && p.startDate <= iso && iso <= p.endDate) return p;
    }
    return null;
  }
  // その日がテスト対策期間に入っていれば、その期間を返す
  function testPeriodOn(periods, iso) {
    var list = periods || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p && p.type === 'test' && p.startDate && p.endDate && p.startDate <= iso && iso <= p.endDate) return p;
    }
    return null;
  }
  // いちばん多くコマを持つ教室（旧 getMainClassroom）
  function mainClassroom(s) {
    var counts = {};
    ((s && s.komas) || []).forEach(function (k) {
      if (k.classroom) counts[k.classroom] = (counts[k.classroom] || 0) + 1;
    });
    var best = null, bestN = 0;
    Object.keys(counts).forEach(function (cr) { if (counts[cr] > bestN) { best = cr; bestN = counts[cr]; } });
    return best;
  }
  /* 講習中に通常コマを出すか（旧 isNormalKomaInKoushu_）
   * 【川上さん指示 2026-06-14】来ているコマの種類で決める：
   *   CAの通塾コマ（id が ca_ 始まり）・英検コマ → 出す（学年問わず）／塾の通常コマ → 小学生だけ出す */
  function normalKomaShownInKoushu(s, kt) {
    var grade = (s && s.grade) || '';
    var isElem = grade.indexOf('小') === 0;
    if (kt) {
      var komasAtKt = ((s && s.komas) || []).filter(function (k) { return k.time === kt; });
      var hasCa    = komasAtKt.some(function (k) { return (k.id || '').indexOf('ca_') === 0; });
      var hasEiken = komasAtKt.some(function (k) { return k.satType === 'eiken'; });
      if (hasCa || hasEiken) return true;
      return isElem;
    }
    var hasAnyCa = ((s && s.komas) || []).some(function (k) { return (k.id || '').indexOf('ca_') === 0; });
    return isElem || hasAnyCa;
  }
  // 欠席の行があるか（旧 _tkAbsent_ の判定。isMine は「この欠席振替の行はこの生徒か」）
  function isAbsent(rows, isMine, iso, kt, cr) {
    return (rows || []).some(function (r) {
      return isMine(r) && r.absenceDate === iso && r.status !== 'cancelled' &&
        (!kt || r.komaTime === kt) && (!cr || !r.classroom || r.classroom === cr);
    });
  }
  // 通常コマの種類の名前（Class Board の komaDayIndex_ と同じ名前）
  function komaType(k) {
    return k.online ? 'オンライン'
      : (k.id || '').indexOf('ca_') === 0 ? 'CA'
      : k.satType === 'eiken' ? '英検'
      : k.satType === 'juken' ? '受験特訓'
      : k.satType === 'enshuu' ? '演習回' : '塾';
  }

  /* その日にその生徒が来る授業（教室・時刻ごとに1つ）
   * d = { periods, assigns, jishu, absences, isMineAssign(a), isMineJishu(r), isMineAbs(r) }
   * 戻り値：[{date, time, classroom, type, online}]（時刻順）
   * 見るもの：講習・テスト対策の割付／毎週のコマ（講習の日は中高生の塾コマを外す）／自習（講習の日は出さない）／振替。欠席の日は外す */
  function lessonsOn(s, iso, d) {
    var youbi = youbiOf(iso);
    var kp = koushuPeriodOn(d.periods, iso);
    var tp = kp ? null : testPeriodOn(d.periods, iso);
    var mineAbs = d.isMineAbs || function () { return false; };
    function absent(kt, cr) { return isAbsent(d.absences, mineAbs, iso, kt, cr); }
    var cells = {}, order = [];
    function add(cr, kt, type, online) {
      if (!cr || !kt) return;
      var key = cr + '|' + normKomaTime(kt);
      if (cells[key]) return;          // 先に入ったものを残す（割付 → 通常コマ → 自習 → 振替 の順）
      cells[key] = { date: iso, time: kt, classroom: cr, type: type, online: !!online };
      order.push(key);
    }
    // 1) 講習・テスト対策の割付（その日の期間のもの）
    var per = kp || tp;
    if (per && d.isMineAssign) {
      (d.assigns || []).forEach(function (a) {
        if (!a || a.date !== iso || a.periodId !== per.id) return;
        if (!d.isMineAssign(a)) return;
        if (absent(a.komaTime, a.classroom)) return;
        add(a.classroom, a.komaTime, a.type === 'taisaku' ? 'テスト対策' : a.type === 'jishu' ? '自習' : '講習', false);
      });
    }
    // 2) 毎週のコマ
    ((s && s.komas) || []).forEach(function (k) {
      if (k.youbi !== youbi) return;
      var cr = k.classroom || mainClassroom(s);
      if (kp && !normalKomaShownInKoushu(s, k.time)) return;
      if (absent(k.time, cr)) return;
      add(cr, k.time, komaType(k), k.online);
    });
    // 3) 通常期の自習（講習の日は出さない＝旧 jishuHiddenDate_）
    if (!kp && d.isMineJishu) {
      var hit = {};
      (d.jishu || []).forEach(function (r) {
        if (!r || !r.classroom || !d.isMineJishu(r)) return;
        var key = r.classroom + '|' + normKomaTime(r.komaTime);
        if (r.kind === 'weekly') { if (jishuWeeklyHits(r, iso, youbi) && !hit[key]) hit[key] = r; }
        else if (r.kind === 'single') { if (r.date === iso) hit[key] = r; }
      });
      (d.jishu || []).forEach(function (o) {   // off でその日そのコマだけ打ち消す
        if (!o || o.kind !== 'off' || o.date !== iso || !d.isMineJishu(o)) return;
        var ktN = normKomaTime(o.komaTime);
        Object.keys(hit).forEach(function (key) {
          var h = hit[key];
          if (normKomaTime(h.komaTime) !== ktN) return;
          if (o.classroom && o.classroom !== h.classroom) return;
          if (!o.targetId || String(o.targetId) === String(h.id)) delete hit[key];
        });
      });
      Object.keys(hit).forEach(function (key) {
        var r = hit[key];
        if (absent(r.komaTime, r.classroom)) return;
        add(r.classroom, r.komaTime, '自習', false);
      });
    }
    // 4) 振替で来る日
    (d.absences || []).forEach(function (r) {
      if (!r || r.substituteDate !== iso || r.status === 'cancelled' || !mineAbs(r)) return;
      if (absent(r.substituteKomaTime, r.substituteClassroom)) return;
      add(r.substituteClassroom, r.substituteKomaTime, '振替', false);
    });
    return order.map(function (k) { return cells[k]; })
      .sort(function (a, b) { return timeKey(a.time) - timeKey(b.time); });
  }

  /* この先の授業を並べる
   * opt = { after: true なら fromIso の翌日から（false なら当日から）, online: オンラインも出すか,
   *         count: 何件まで, byDay: true なら count を「日数」で数える, maxDays: 何日先まで見るか（既定60） } */
  function upcoming(s, fromIso, opt, d) {
    opt = opt || {};
    var out = [], days = {}, nDays = 0;
    if (!s || !fromIso) return out;
    var maxDays = opt.maxDays || 60, count = opt.count || 3;
    var dt = new Date(fromIso + 'T00:00:00');
    if (opt.after) dt.setDate(dt.getDate() + 1);
    for (var i = 0; i <= maxDays; i++) {
      var iso = isoOf(dt);
      var list = lessonsOn(s, iso, d || {});
      for (var j = 0; j < list.length; j++) {
        if (!opt.online && list[j].online) continue;
        if (opt.byDay) {
          if (!days[iso]) { if (nDays >= count) return out; days[iso] = 1; nDays++; }
        } else if (out.length >= count) return out;
        out.push(list[j]);
      }
      dt.setDate(dt.getDate() + 1);
    }
    return out;
  }

  root.CbLesson = {
    normKomaTime: normKomaTime, isoOf: isoOf, youbiOf: youbiOf, timeKey: timeKey,
    weekDiff: weekDiff, jishuWeeklyHits: jishuWeeklyHits,
    koushuPeriodOn: koushuPeriodOn, testPeriodOn: testPeriodOn,
    mainClassroom: mainClassroom, normalKomaShownInKoushu: normalKomaShownInKoushu,
    isAbsent: isAbsent, komaType: komaType, lessonsOn: lessonsOn, upcoming: upcoming
  };
})(typeof window !== 'undefined' ? window : this);
