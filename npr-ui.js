(function (global) {
  'use strict';

  const n = global.NoNameNPR;
  const choices = [['3', 'Последние 3'], ['5', 'Последние 5'], ['10', 'Последние 10'], ['season', 'Весь сезон'], ['dates', 'По датам']];
  const positions = Object.entries(n.NPR_LABELS);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const number = value => n.formatNPR(value ?? null);
  const signed = value => (value > 0 && number(value) !== '0,00' ? '+' : '') + number(value);
  const percent = value => value == null ? '—' : number(value) + '%';
  const emphasis = value => value > 0 ? 'npr-positive' : value < 0 ? 'npr-negative' : '';
  const metric = (label, value, small = '', className = '') => (
    '<div class="npr-metric"><span>' + escape(label) + '</span><div><b class="' + className + '">' + escape(value) +
    '</b>' + (small ? '<small>' + escape(small) + '</small>' : '') + '</div></div>');
  const note = value => '<p class="npr-note">' + escape(value) + '</p>';
  const panel = (title, content) => '<section class="npr-panel"><h3>' + escape(title) + '</h3>' + content + '</section>';
  const button = (name, id, label) => '<button type="button" data-' + name + '="' + escape(id) + '">' + escape(label) + '</button>';
  const options = (items, value) => items.map(([key, label]) =>
    '<option value="' + escape(key) + '"' + (key === value ? ' selected' : '') + '>' + escape(label) + '</option>').join('');
  const select = (key, label, items, value) =>
    '<label>' + escape(label) + '<select data-npr-field="' + key + '">' + options(items, value) + '</select></label>';
  const periodOf = state => state.period === 'season' ? 'season' : state.period === 'dates'
    ? { from: state.from, to: state.to } : { last: Number(state.period) };
  const matchDay = match => match.match_date ? match.match_date.slice(0, 10).split('-').reverse().join('.')
    : match.source_match_no != null ? 'Матч № ' + match.source_match_no : 'Дата не указана';
  const dateText = match => matchDay(match) + ' · ' + match.home_score + ':' + match.away_score;

  function makeViewer(root, assets) {
    let season;
    let activeSeason;
    let state = defaultState();

    function defaultState() {
      return { scope: 'all', rank: 'season', period: String(n.NPR_FORM_DEFAULT), from: '', to: '', player: '', other: '', chart: 'match', point: '' };
    }

    function load(source, seasonId, seasonPublished) {
      if (seasonId !== activeSeason) state = defaultState();
      activeSeason = seasonId;
      season = n.buildNPRSeason(seasonPublished ? source : { players: [], matches: [] }, seasonId, 'published');
      if (!season.byPlayer.has(state.player)) {
        state.player = '';
        state.point = '';
      }
      if (!season.byPlayer.has(state.other)) state.other = '';
      render();
    }

    function ratingCard(row) {
      if (!row.breakdown) return note('Оценка недоступна');
      const match = row.match;
      const score = row.breakdown;
      const name = season.players.get(row.playerId);
      const [, category, color] = n.nprColor(score.rating);
      const delta = n.calculateMatchDelta(season, row);
      const parts = score.parts.filter(part => part.count > 0 && part.weight !== 0)
        .map(part => metric(part.label + ' · ' + part.count + (part.count === part.effective ? '' : ' → ' + number(part.effective)), signed(part.contribution))).join('');
      return '<article class="npr-panel npr-rating-card"><header>' + assets.portrait(row.playerId) + '<div><b>' + escape(name) + '</b>' +
        '<small class="npr-position-' + row.position + '">' + escape(n.NPR_LABELS[row.position]) + '</small></div>' + assets.crest(match) +
        '<strong style="color:' + color + '">Рейтинг ' + number(score.rating) + '</strong></header>' +
        note(match.opponent + ' · ' + category) + metric('К среднему до матча', signed(delta), '', emphasis(delta)) +
        '<details><summary>Как рассчитана оценка</summary>' +
        metric('База', number(score.base)) + metric('Положительные действия', signed(score.positive)) +
        metric('Штрафы', signed(-score.penalties)) + metric('Поправка за точность передач', signed(score.adjustment)) +
        metric('До ограничения', number(score.raw)) + metric('Итоговый рейтинг', number(score.rating)) +
        metric('Точность передач', percent(score.passAccuracy)) + metric('Точность ударов', percent(score.shotAccuracy)) +
        metric('Реализация ударов', percent(score.conversion)) + parts + '</details>' +
        button('npr-player', row.playerId, 'Рейтинг игрока') + '</article>';
    }

    function matchHTML(matchId) {
      const roster = season?.byMatch.get(matchId);
      if (!roster?.length) return '';
      const winners = season.winners.get(matchId) ?? [];
      const award = winners.length ? panel('Игрок матча', winners.map(row =>
        metric(season.players.get(row.playerId), number(row.breakdown.rating))).join('')) : '';
      const ratings = n.calculateMatchRatingTable(roster.map(row => ({ id: row.playerId, name: season.players.get(row.playerId) })), roster);
      return '<section class="npr-theme npr-match">' + award + panel('Рейтинг игроков за матч', ratingTable(ratings)) +
        roster.map(ratingCard).join('') + '</section>';
    }

    function ratingTable(rows, seasonRatings = false) {
      if (!rows.length) return note('Нет оценок для выбранного периода.');
      const body = rows.map((row, index) => {
        const place = seasonRatings ? (row.value === null ? '—' : index + 1) : (row.place ?? '—');
        const status = seasonRatings && !row.eligible ? (row.value === null ? 'Без оценки' : 'Предварительно')
          : seasonRatings && row.rank !== place ? 'Место с допуском · ' + row.rank : '';
        const name = seasonRatings ? button('npr-player', row.id, row.name) : escape(row.name);
        return '<tr><td>' + place + '</td><th scope="row">' + name + (status ? '<small>' + status + '</small>' : '') +
          '</th>' + (seasonRatings ? '<td>' + row.played + '</td>' : '') + '<td><strong>' + number(row.value) + '</strong></td></tr>';
      }).join('');
      return '<table class="npr-rating-table"><thead><tr><th scope="col">№</th><th scope="col">Игрок</th>' +
        (seasonRatings ? '<th scope="col">Матчи</th>' : '') + '<th scope="col">Рейтинг</th></tr></thead><tbody>' + body + '</tbody></table>';
    }

    function leaderboard(period) {
      if (state.scope === 'all' && state.rank === 'season') return panel('Общая таблица', ratingTable(n.calculateOverallRating(season), true));
      const list = n.calculateRanking(season, state.scope, state.rank, period);
      const listRow = entry => '<button type="button" class="npr-list-row" data-npr-player="' + escape(entry.id) + '">' +
        metric((entry.rank ? entry.rank + '. ' : '') + entry.name, number(entry.value), entry.played + ' матч.' +
          (entry.rated < entry.played ? ' · оценок ' + entry.rated : '') + (entry.missing ? ' · до допуска ' + entry.missing : '')) + '</button>';
      return panel(state.rank === 'stability' ? 'Рейтинг стабильности' : 'Основной рейтинг',
        (state.rank === 'stability' ? note('Меньше значение — меньше разброс оценок.') : '') +
        (list.main.length ? list.main.map(listRow).join('') : note('Недостаточно данных для основного рейтинга.'))) +
        (state.rank === 'season' && list.provisional.length ? panel('Предварительный рейтинг', list.provisional.map(listRow).join('')) : '');
    }

    function bestAndWorst(record) {
      return [['Лучший матч', record.best], ['Худший матч', record.worst]].filter(([, row]) => row)
        .map(([label, row]) => '<button type="button" class="npr-list-row" data-npr-match="' + escape(row.match.id) + '">' +
          metric(label + ' · ' + row.match.opponent, number(row.breakdown.rating)) + '</button>').join('');
    }

    function history() {
      const points = n.calculateRatingHistory(season, state.player, state.scope);
      const point = points.find(row => row.match.id === state.point);
      const chartSelector = select('chart', 'Показатель графика', [['match', 'За матч'], ['mean', 'Накопительный'], ['rank', 'Место']], state.chart);
      if (!points.length) return panel('Динамика рейтинга', chartSelector + note('Недостаточно оценок или подтверждённого порядка матчей.'));
      const values = points.map(row => state.chart === 'rank' ? row.rank : state.chart === 'mean' ? row.mean : row.breakdown.rating);
      const rankMax = Math.max(2, ...points.map(row => row.rank ?? 1));
      const x = i => 32 + i * 64;
      const y = value => state.chart === 'rank' ? 25 + 100 * (value - 1) / (rankMax - 1) : 125 - 100 * (value - 1) / 9;
      const svgWidth = points.length * 64;
      const lines = [25, 75, 125].map(height => '<line x1="0" x2="' + svgWidth + '" y1="' + height + '" y2="' + height + '" stroke="#303037"/>');
      const dots = points.map((row, i) => {
        const value = values[i];
        const text = state.chart === 'rank' ? value : number(value);
        const caption = row.match.source_match_no == null ? i + 1 : '№' + row.match.source_match_no;
        const vx = x(i);
        const label = '<text x="' + vx + '" y="145" text-anchor="middle" fill="#A5A5B0" font-size="11">' + caption + '</text>';
        if (value == null) return label;
        const color = row.provisional ? '#A5A5B0' : '#FF414D';
        const vy = y(value);
        const previous = values[i - 1];
        if (previous != null) lines.push('<line x1="' + x(i - 1) + '" x2="' + vx + '" y1="' + y(previous) + '" y2="' + vy + '" stroke="' + color + '" stroke-width="2"/>');
        return label + '<circle cx="' + vx + '" cy="' + vy + '" r="4" fill="' + color + '"/>' +
          '<text x="' + vx + '" y="' + (vy - 8) + '" text-anchor="middle" fill="' + (row.provisional ? '#A5A5B0' : '#FFFFFF') +
          '" font-size="12" font-weight="700">' + text + '</text>';
      }).join('');
      const chart = '<div class="npr-chart-scroll"><div class="npr-chart" style="width:' + svgWidth + 'px">' +
        '<svg width="' + svgWidth + '" height="155" aria-hidden="true">' + lines.join('') + dots + '</svg><div class="npr-chart-controls">' +
        points.map((row, i) => '<button type="button" data-npr-point="' + escape(row.match.id) + '" aria-label="' +
          escape(row.match.opponent + ' · ' + (state.chart === 'rank' ? row.rank ?? 'без места' : number(values[i]))) + '"></button>').join('') + '</div></div></div>';
      const details = point ? panel('NoName — ' + point.match.opponent,
        note(dateText(point.match)) + ratingCard(point) + metric('Накопительный рейтинг', number(point.mean)) +
        metric('Место', point.rank ?? 'Предварительно') + metric('К предыдущему выступлению', signed(point.delta), '', emphasis(point.delta)) +
        button('npr-match', point.match.id, 'Открыть матч')) : '';
      return panel('Динамика рейтинга', chartSelector + note('Нажми на точку. Серые подписи обозначают предварительные оценки.') +
        (state.chart === 'rank' && values.every(value => value == null) ? note('Порог допуска ещё не достигнут.') : '') + chart + details);
    }

    function profile(period) {
      const all = season.byPlayer.get(state.player);
      if (!all) return '';
      const rows = all.filter(row => n.inNPRScope(row.position, state.scope));
      const summary = n.calculatePlayerRecords(rows, season.matches.length, n.nprAwardCount(season, state.player, rows), season.chronological);
      const form = n.calculateRollingForm(rows, period, season.chronological);
      const stability = n.calculateStability(rows);
      const windows = n.compareNPRFormWindows(rows, period, season.chronological);
      const rivals = [...season.byPlayer.keys()].filter(id => id !== state.player).map(id => [id, season.players.get(id)])
        .sort((a, b) => a[1].localeCompare(b[1], 'ru'));
      const comparison = panel('Сравнение игроков по рейтингу',
        select('other', 'Второй игрок', [['', 'Выбрать игрока'], ...rivals], state.other) +
        note('Для обоих игроков используется один период. При выборе последних матчей берутся матчи команды.') +
        (state.other ? [state.player, state.other].map(id => {
          const appearances = season.byPlayer.get(id) ?? [];
          const selected = n.compareNPRPeriod(season, appearances.filter(row => n.inNPRScope(row.position, state.scope)), period);
          const overall = n.compareNPRPeriod(season, appearances, period);
          const stats = n.calculatePlayerRecords(selected ?? [], season.matches.length, n.nprAwardCount(season, id, selected ?? []), season.chronological);
          const overallStats = n.calculateSeasonNPR(overall ?? []);
          const recent = n.calculateRollingForm(selected ?? [], { last: n.NPR_FORM_DEFAULT }, season.chronological);
          return panel(season.players.get(id), metric('Общий рейтинг', number(overallStats.mean), overallStats.rated + ' оценок / ' + overallStats.played + ' матч.') +
            (state.scope === 'all' ? '' : metric(n.NPR_LABELS[state.scope], number(stats.mean), stats.rated + ' оценок / ' + stats.played + ' матч.')) +
            metric('Текущая форма за период', number(recent?.mean), (recent?.rated ?? 0) + ' / ' + n.NPR_FORM_DEFAULT + ' оценок') +
            metric('Стабильность', number(n.calculateStability(selected ?? [])?.deviation)) +
            metric('Лучший / худший матч', number(stats.best?.breakdown.rating) + ' / ' + number(stats.worst?.breakdown.rating)) +
            metric('Награды игрока матча', stats.awards) +
            metric('Доля от 7,00 / от 9,00', percent(stats.goodShare) + ' / ' + percent(stats.exceptionalShare)));
        }).join('') : ''));
      return panel(season.players.get(state.player), assets.portrait(state.player) +
        metric('Средний рейтинг', number(summary.mean), summary.rated + ' оценок / ' + summary.played + ' матч.') +
        metric('Участие в матчах команды', percent(summary.participation)) + metric('Награды «Игрок матча»', summary.awards) +
        metric('Матчи от 7,00 / 8,00 / 9,00', [summary.good, summary.great, summary.exceptional].join(' / ')) +
        metric('Доля матчей от 7,00', percent(summary.goodShare)) +
        metric('Лучшая серия из трёх', summary.peak3 == null ? 'Недостаточно данных' : number(summary.peak3)) + bestAndWorst(summary)) +
        panel('Позиционные оценки', n.NPR_POSITIONS.map(position => {
          const row = n.nprStandings(season, position).get(state.player);
          const detail = row?.rank != null ? ' · место ' + row.rank : row?.mean != null ? ' · предв.' : '';
          return metric(n.NPR_LABELS[position], number(row?.mean), (row?.played ?? 0) + ' матч.' + detail);
        }).join('')) +
        panel('Стабильность рейтинга', metric('Средняя оценка', number(stability?.mean)) + metric('Стандартное отклонение', number(stability?.deviation)) +
          metric('Минимум / максимум', number(stability?.min) + ' / ' + number(stability?.max))) +
        panel('Текущая форма', form?.mean != null ? metric('Средний рейтинг за период', number(form.mean), form.rated + ' / ' + form.target + ' оценок') +
          (form.complete ? '' : note('Неполная выборка.')) + metric('Разница со средним за сезон', signed(form.delta), '', emphasis(form.delta)) +
          (windows ? metric('Предыдущий сопоставимый период', number(windows.previous.mean), signed(windows.delta)) : '')
          : note('Недостаточно данных для выбранного периода.')) + history() + comparison;
    }

    function render() {
      if (!season?.matches.length) {
        root.innerHTML = panel('Рейтинг игроков', note('Нет опубликованных завершённых матчей.'));
        return;
      }
      const names = [...season.byPlayer.keys()].map(id => [id, season.players.get(id)]).sort((a, b) => a[1].localeCompare(b[1], 'ru'));
      const dateInputs = state.period !== 'dates' ? '' : season.matches.every(match => match.match_date) ?
        '<label>С<input type="date" value="' + escape(state.from) + '" data-npr-field="from"></label>' +
        '<label>По<input type="date" value="' + escape(state.to) + '" data-npr-field="to"></label>' : note('У матчей сезона отсутствуют даты.');
      const controls = '<div class="npr-controls">' + select('player', 'Профиль', [['', 'Таблица рейтинга'], ...names], state.player) +
        select('scope', 'Позиция', positions, state.scope) +
        (!state.player ? select('rank', 'Рейтинг', [['season', 'Сезон'], ['form', 'Форма'], ['stability', 'Стабильность']], state.rank) : '') +
        (state.player || state.rank === 'form' ? select('period', 'Период', choices, state.period) + dateInputs : '') + '</div>';
      const scroll = root.querySelector('.npr-chart-scroll')?.scrollLeft ?? 0;
      root.innerHTML = panel('Рейтинг игроков', note('Опубликованных завершённых матчей · ' + season.matches.length) + controls) +
        (state.player ? profile(periodOf(state)) : leaderboard(periodOf(state)));
      const chart = root.querySelector('.npr-chart-scroll');
      if (chart) chart.scrollLeft = scroll;
    }

    function openProfile(id) {
      if (!season?.byPlayer.has(id)) return;
      state.player = id;
      state.point = '';
      if (state.other === id) state.other = '';
      render();
      assets.showRatings();
      root.scrollIntoView({ block: 'start' });
    }

    root.addEventListener('change', event => {
      const field = event.target.dataset.nprField;
      if (!field || !Object.hasOwn(state, field)) return;
      state[field] = event.target.value;
      if (field === 'scope' || field === 'player') state.point = '';
      if (state.other === state.player) state.other = '';
      render();
      root.querySelector('[data-npr-field="' + field + '"]')?.focus({ preventScroll: true });
    });
    root.addEventListener('click', event => {
      const action = event.target.closest('[data-npr-match],[data-npr-point]');
      if (action?.dataset.nprMatch) assets.openMatch(action.dataset.nprMatch);
      else if (action?.dataset.nprPoint) {
        state.point = action.dataset.nprPoint;
        render();
      }
    });
    return { load, matchHTML, openProfile };
  }

  global.createNoNameNPRViewer = makeViewer;
})(globalThis);
