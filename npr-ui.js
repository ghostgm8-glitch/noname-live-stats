(function (global) {
  'use strict';

  const n = global.NoNameNPR;
  const choices = [['3', 'Последние 3'], ['5', 'Последние 5'], ['10', 'Последние 10'], ['season', 'Весь сезон'], ['dates', 'По датам']];
  const positions = Object.entries(n.NPR_LABELS);
  const profileTabs = [['overview','Обзор'], ['stats','Статистика'], ['matches','Матчи'], ['awards','Достижения'], ['video','Видео']];
  const statisticViews = [['totals','Полная статистика'],['ratings','Рейтинги'],['traits','Характеристики']];
  const characteristicCategories = positions.filter(([key]) => key !== 'all');
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const number = value => n.formatNPR(value ?? null);
  const signed = value => (value > 0 && number(value) !== '0,00' ? '+' : '') + number(value);
  const percent = value => value == null ? '—' : n.formatPercent(value).replace(/,(\d)0%$/, ',$1%').replace(/,0%$/, '%');
  const emphasis = value => value > 0 ? 'npr-positive' : value < 0 ? 'npr-negative' : '';
  const metric = (label, value, small = '', className = '', valueColor = '') => (
    '<div class="npr-metric"><span>' + escape(label) + '</span><div><b class="' + className + '"' + (valueColor ? ' style="color:' + valueColor + '"' : '') + '>' + escape(value) +
    '</b>' + (small ? '<small>' + escape(small) + '</small>' : '') + '</div></div>');
  const ratingMetric = (label, value, small = '') => metric(label, number(value), small, '', n.getNPRColor(value));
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

  const seasonStatGroups = [
    { key: 'all', label: 'Все' },
    { key: 'passing', label: 'Передачи' },
    { key: 'attack', label: 'Атака' },
    { key: 'defence', label: 'Оборона' },
    { key: 'discipline', label: 'Дисциплина' },
    { key: 'keeper', label: 'Вратари' },
  ];
  const seasonStatColumns = [
    ['all', 'count', 'Матчи', 'summary'],
    ['all', 'rating', 'Рейтинг', 'rating'],
    ['passing', 'passes', 'Передачи'],
    ['passing', 'accurate_passes', 'Точные передачи'],
    ['passing', 'inaccuratePasses', 'Неточные передачи', 'calculated'],
    ['passing', 'passAccuracy', 'Точность передач', 'percent'],
    ['passing', 'assists', 'Голевые передачи'],
    ['attack', 'goals', 'Голы'],
    ['attack', 'shots', 'Удары'],
    ['attack', 'shots_on_target', 'Удары в створ'],
    ['attack', 'shotsWide', 'Удары мимо', 'calculated'],
    ['attack', 'shots_blocked', 'Удары, заблокированные соперником'],
    ['attack', 'shotAccuracy', 'Точность ударов', 'percent'],
    ['attack', 'conversion', 'Реализация ударов', 'percent'],
    ['attack', 'onTargetConversion', 'Реализация ударов в створ', 'percent'],
    ['attack', 'missed_chances', 'Нереализованные моменты'],
    ['attack', 'successful_dribbles', 'Успешные обводки'],
    ['attack', 'goalContributions', 'Голы + голевые передачи', 'calculated'],
    ['defence', 'interceptions', 'Перехваты'],
    ['defence', 'tackles', 'Отборы'],
    ['defence', 'blocked_actions', 'Блоки ударов'],
    ['defence', 'losses', 'Потери мяча'],
    ['defence', 'beaten', 'Обыгран соперником'],
    ['defence', 'errors', 'Голевые ошибки'],
    ['defence', 'defensiveActions', 'Оборонительные действия', 'calculated'],
    ['discipline', 'fouls_committed', 'Совершённые фолы'],
    ['discipline', 'fouls_won', 'Заработанные фолы'],
    ['discipline', 'yellows', 'Жёлтые карточки', 'summary'],
    ['discipline', 'reds', 'Красные карточки', 'summary'],
    ['keeper', 'saves', 'Сейвы'],
  ].map(([group, key, label, source = 'totals']) => ({ group, key, label, source }));
  const wideStatLabels = new Set(['shots_blocked','missed_chances','onTargetConversion','defensiveActions']);

  function statValue(column, summary, rating) {
    const { key, source } = column;
    if (source === 'rating') return rating;
    if (source === 'summary') return summary.count ? summary[key] : null;
    if (!summary.count || summary.reported !== summary.count) return null;
    return source === 'totals' ? summary.totals[key] : summary.calculated[key];
  }

  function statText(column, value) {
    if (!Number.isFinite(value)) return '—';
    if (column.source === 'rating') return number(value);
    if (column.source === 'percent') return percent(value);
    return n.formatNumber(value);
  }

  function seasonStatsHTML(source, season, group, portrait) {
    const players = n.buildPlayerHistories(source).players.sort((a,b) => a.name.localeCompare(b.name, 'ru'));
    if (!players.length) return '<p>Нет данных об участиях в сезоне.</p>';
    const standings = n.nprStandings(season, 'all');
    const columns = seasonStatColumns.filter(column => group === 'all' || column.group === 'all' || column.group === group);
    const wideCount = columns.filter(column=>wideStatLabels.has(column.key)).length;
    const columnWidths = columns.map(column=>'<col'+(wideStatLabels.has(column.key)?' class="season-stat-wide"':'')+'>').join('');
    const rows = players.map(player => {
      const summary = n.summarizePlayer(player);
      const rating = standings.get(player.id);
      const preliminary = rating?.mean != null && rating.rank == null ? ' · предварительный' : '';
      return '<tr data-season-player="' + escape(player.id) + '"><th scope="row"><span class="season-player-identity">' +
        portrait(player.id) + '<span>' + escape(player.name) + '</span><span data-honour="mini" data-person="'+escape(player.id)+'"></span></span></th>' +
        columns.map(column => {
          const value = statValue(column, summary, rating?.mean);
          const label = statText(column, value);
          return '<td data-stat="' + column.key + '"' +
            (Number.isFinite(value) ? ' data-value="' + value + '"' : '') +
            (column.source === 'rating' ? ' style="color:' + n.getNPRColor(value) + '" aria-label="' + escape(label + preliminary) + '"' : '') +
            '>' + label + '</td>';
        }).join('') + '</tr>';
    }).join('');
    return '<table class="season-stats-table" style="--stat-columns:' + (columns.length-wideCount) +
      ';--wide-columns:' + wideCount + '"><colgroup><col class="season-stat-player">' +
      columnWidths + '</colgroup><thead><tr><th scope="col">Футболист</th>' +
      columns.map(column => '<th scope="col" data-stat="' + column.key + '" data-stat-group="' + column.group + '">' + escape(column.label) + '</th>').join('') +
      '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  const comparisonGroupOptions = [['all','Все'], ...n.comparisonGroups.slice(1).map(group=>
    [group,group==='Вратарская статистика'?'Вратари':group])];

  function comparisonHTML(rows, first, second, view, closed = [], selectedGroup = 'all') {
    const longest=Math.max(9,...(first+' '+second).split(/\s+/).map(word=>word.length));
    const minimum=Math.max(24,Math.ceil(2.6*longest));
    const color = (row, side) => row[side] == null ? 'npr-missing' : row.winner === side ? 'npr-positive' : '';
    const deltaColor = row => row.winner === 'a' ? 'npr-positive' : row.winner === 'b' ? 'npr-negative' : '';
    const value = (row,side) => n.formatComparison(row[side], row.mode);
    const delta = row => n.formatComparison(row.delta, row.mode, true).replace(' п.п.',' п. п.').replace(/^-/, '−');
    const groups = selectedGroup === 'all' ? n.comparisonGroups : [selectedGroup];
    if(!rows.some(row=>groups.includes(row.group)))return global.NoNamePresentation.empty('chart','В группе нет показателей');
    return groups.map(group => {
      const list = rows.filter(row=>row.group===group);
      if(!list.length)return '';
      const heading = '<tr><th>Показатель</th><th class="compare-a">'+escape(first)+'</th><th class="compare-b">'+escape(second)+'</th><th>Разница</th></tr>';
      const contents = view === 'table'
        ? '<div class="metrics-table-wrap"><table class="metrics-table" style="--metrics-width:'+minimum+'em"><thead>'+heading+'</thead><tbody>'+list.map(row=>'<tr><th scope="row" aria-label="'+escape(row.label)+'">'+escape(n.compactComparisonLabel(row.label))+'</th>'+
          ['a','b'].map(side=>'<td class="'+color(row,side)+'">'+escape(value(row,side))+'</td>').join('')+
          '<td class="'+deltaColor(row)+'">'+escape(delta(row))+(row.relative==null?'':'<small>'+escape(n.formatComparison(row.relative,'percent',true).replace(' п.п.','%'))+'</small>')+'</td></tr>').join('')+'</tbody></table></div>'
        : list.map(row=>'<div class="dual-chart" data-metric="'+escape(row.label)+'"><b>'+escape(row.label)+'</b>'+
          '<div class="dual-values"><span class="'+color(row,'a')+'" aria-label="'+escape(first+' '+value(row,'a'))+'">'+escape(value(row,'a'))+'</span><span class="'+color(row,'b')+'" aria-label="'+escape(second+' '+value(row,'b'))+'">'+escape(value(row,'b'))+'</span></div>'+
          '<div class="dual-bars" aria-hidden="true"><i class="left"><em style="width:'+row.widthA+'%"></em></i><i><em style="width:'+row.widthB+'%"></em></i></div>'+
          '<small class="'+deltaColor(row)+'">Разница '+escape(delta(row))+
          (row.relative==null?'':' · '+escape(n.formatComparison(row.relative,'percent',true).replace(' п.п.','%')) )+'</small></div>').join('');
      return '<details class="metric-group" data-group="'+escape(group)+'" '+(closed.includes(group)?'':'open')+'><summary>'+escape(group)+'</summary>'+contents+'</details>';
    }).join('');
  }
  function makeViewer(root, assets) {
    let season;
    let activeSeason;
    let records = [];
    let histories = [];
    let savedScroll = 0;
    let mountHistoryChart, selectPoint;
    let chartObserver;
    let comparisonGroupsClosed = [];
    let comparisonScroll = 0;
    let state = defaultState();
    let favorite = assets.readPreference('favorite');
    function showFavorite() {
      const node = assets.favoriteRoot;
      if (!node) return;
      const rows = favorite ? season?.byPlayer.get(favorite) : null;
      node.classList.toggle('hidden', !rows?.length);
      if (!rows?.length) { node.textContent = ''; return; }
      const last = season.chronological ? rows.at(-1).breakdown?.rating : null;
      const mean = n.calculateSeasonNPR(rows).mean;
      const form = n.calculateRollingForm(rows,{last:5},season.chronological);
      const name = season.players.get(favorite);
      const portrait = assets.portrait(favorite) || global.NoNamePresentation.icon('person');
      const count = form?.played ? form.rated + ' из ' + form.played : '';
      node.innerHTML = '<h2>Избранный футболист</h2>' +
        '<button type="button" class="favorite-identity" data-npr-player="' + escape(favorite) + '" aria-label="' + escape('Открыть профиль: '+name) + '">' +
        '<span class="favorite-avatar" aria-hidden="true">' + portrait + '</span>' +
        '<span class="favorite-name">' + escape(name) + '</span>' +
        '<span class="favorite-rating"><b style="color:' + n.getNPRColor(mean) + '">' + number(mean) + '</b><small>Средний рейтинг</small></span></button>' +
        ratingMetric('Последнее участие',last) + ratingMetric('Текущая форма',form?.mean,count);
    }

    function defaultState() {
      const storedScope = assets.readPreference('ratingScope');
      const storedRank = assets.readPreference('ratingType');
      return { scope: positions.some(([id]) => id === storedScope) ? storedScope : 'all',
        rank: ['form','stability'].includes(storedRank) ? storedRank : 'season', period: String(n.NPR_FORM_DEFAULT), from: '', to: '', player: '', other: '', first:'',
        comparisonMode:'average', comparisonPeriod:'season', comparisonGroup:'all', comparisonView:'chart',
        compareFrom:'', compareTo:'', comparing:false, comparisonSection:'stats',
        chart: 'match', length: 'season', chartView: 'fit', point: '', profileTab: 'overview', profileStats:'totals', traitCategory:'field', profileShortcut:false };
    }

    function load(source, seasonId, seasonPublished) {
      records = seasonPublished ? source.matches.filter(row=>row.match.is_published && row.match.status==='completed') : [];
      histories = n.buildPlayerHistories({ players:source.players, matches:records }).players;
      if (seasonId !== activeSeason) { state = defaultState(); comparisonGroupsClosed = []; comparisonScroll = 0; }
      activeSeason = seasonId;
      season = n.buildNPRSeason(seasonPublished ? source : { players: [], matches: [] }, seasonId, 'published');
      if (!season.players.has(state.player)) {
        state.player = '';
        state.point = '';
      }
      if (!season.byPlayer.has(state.other)) state.other = '';
      if (!season.byPlayer.has(state.first)) state.first = '';
      render(); showFavorite();
    }

    function calculation(score) {
      const factors = n.ratingFactors(score);
      const leading = [...factors.filter(row=>row.contributionUnits>0).slice(0,2),...factors.filter(row=>row.contributionUnits<0).slice(0,2)];
      const parts = factors.map(part => metric(part.label, signed(part.contribution),
        'Коэфф. ' + part.weight.toFixed(3).replace('.',',') + ' · Учтено ' + number(part.effective), emphasis(part.contribution))).join('');
      const primary = leading.map(part => metric(part.label, signed(part.contribution), '', emphasis(part.contribution))).join('');
      return '<details><summary>Как рассчитана оценка</summary>' + primary + '<details><summary>Полный расчёт</summary>' +
        metric('База', number(score.base)) + metric('Положительные действия', signed(score.positive)) +
        metric('Штрафы', signed(-score.penalties)) + metric('Поправка за точность передач', signed(score.adjustment)) +
        metric('До ограничения', number(score.raw)) + ratingMetric('Итоговый рейтинг', score.rating) +
        metric('Точность передач', percent(score.passAccuracy)) + metric('Точность ударов', percent(score.shotAccuracy)) +
        metric('Реализация ударов', percent(score.conversion)) + parts + '</details></details>';
    }

    // Use the shared band selection with the profile's below-average accent.
    const historyColor = value => {
      const [band,,color] = n.nprColor(value);
      return band === 500 ? '#F1AE68' : color;
    };

    function selectedMatch(row) {
      const {match, playerId, position, breakdown} = row;
      const rating = breakdown?.rating;
      const [,category] = n.nprColor(rating);
      const delta = n.calculateMatchDelta(season, row);
      const {home_score: home, away_score: away} = match;
      const played = home != null && away != null;
      const tone = !played || home === away ? 'var(--npr-muted)' : home > away ? '#59D99B' : '#FF858D';
      const result = !played ? '—' : home === away ? 'Ничья' : home > away ? 'Победа' : 'Поражение';
      const title = match.source_match_no == null ? '' : ' · №' + escape(match.source_match_no);
      return `<article class="npr-selection" style="--result:${tone}">
        <div class="npr-outcome"><b>Выбранный матч${title}</b><strong>${result}</strong></div>
        <div class="npr-fixture"><b>NoName</b><strong>${played ? escape(home)+':'+escape(away) : '—'}</strong><b>${escape(match.opponent)}</b></div>
        <div class="npr-person">
          <span>${assets.portrait(playerId) || global.NoNamePresentation.icon('person')}</span>
          <div><b>${escape(season.players.get(playerId))}</b><small class="npr-position-${position}">${position==='gk'?'Вратарь':escape(n.NPR_LABELS[position])}</small></div>
          <div style="color:${historyColor(rating)}"><strong>${number(rating)}</strong><small>${escape(category)}</small></div>
        </div>
        <div class="npr-four">
          ${metric('К среднему до матча', signed(delta), '', emphasis(delta))}
          ${metric('К предыдущему матчу', signed(row.delta), '', emphasis(row.delta))}
          ${metric('Среднее после матча', number(row.mean), '', '', historyColor(row.mean))}
          ${metric('Место после матча', row.rank ?? '—')}
        </div>
        ${breakdown ? calculation(breakdown) : ''}
        <div class="npr-links">${button('npr-player',playerId,'Рейтинг игрока ›')}${button('npr-match',match.id,'Открыть матч ›')}</div>
      </article>`;
    }

    function ratingCard(row, compact = false) {
      if (!row.breakdown) return note('Оценка недоступна');
      const match = row.match;
      const score = row.breakdown;
      const name = season.players.get(row.playerId);
      const [, category, color] = n.nprColor(score.rating);
      const delta = n.calculateMatchDelta(season, row);
      return '<article class="npr-panel npr-rating-card"><header>' + assets.portrait(row.playerId) + '<div><b>' + escape(name) + '</b>' +
        '<small class="npr-position-' + row.position + '">' + escape(n.NPR_LABELS[row.position]) + '</small></div>' + assets.crest(match) +
        '<strong style="color:' + color + '">Рейтинг ' + number(score.rating) + '</strong></header>' +
        note(match.opponent + ' · ' + category) + metric('К среднему до матча', signed(delta), '', emphasis(delta)) +
        calculation(score) +
        (compact ? '' : button('npr-player', row.playerId, 'Рейтинг игрока')) + '</article>';
    }

    function matchHTML(matchId, area = 'both', playerId) {
      const roster = season?.byMatch.get(matchId);
      if (!roster?.length) return '';
      if (area === 'breakdown') {
        const player = roster.find(row=>row.playerId===playerId);
        return player ? '<details class="roster-breakdown"><summary>'+global.NoNamePresentation.icon('chart')+'Расшифровка рейтинга NPR</summary>' + ratingCard(player,true) + '</details>' : '';
      }
      const ratings = n.calculateMatchRatingTable(roster.map(row => ({ id: row.playerId, name: season.players.get(row.playerId) })), roster);
      const table = panel('Рейтинг игроков за матч', ratingTable(ratings));
      if (area === 'table') return '<section class="npr-theme npr-match">' + table + '</section>';
      const winners = season.winners.get(matchId) ?? [];
      const award = winners.length ? panel('Игрок матча', winners.map(row =>
        '<div class="npr-match-winner"><span class="roster-photo">' + (assets.portrait(row.playerId) || global.NoNamePresentation.icon('person')) + '</span><div>' +
        button('npr-player',row.playerId,season.players.get(row.playerId)) + '<small>' + n.NPR_LABELS[row.position] + '</small></div>' +
        '<strong style="color:' + n.getNPRColor(row.breakdown.rating) + '">' + number(row.breakdown.rating) + '</strong></div>').join('')) : '';
      const top = (ratings.some(row => row.value !== null) ?
        panel('Три лучшие оценки', ratingTable(ratings.filter(row => row.value !== null).slice(0,3))) : '');
      const full = table +
        '<details class="npr-panel"><summary>Расшифровка оценок</summary>' + roster.map(player=>ratingCard(player)).join('') + '</details>';
      return '<section class="npr-theme npr-match">' +
        (area === 'award' ? award : area === 'top' ? top : area === 'players' ? full : award + top + full) + '</section>';
    }

    function ratingTable(rows, seasonRatings = false, stability = false) {
      if (!rows.length) return note('Нет оценок для выбранного периода.');
      const body = rows.map(row => {
        const name = seasonRatings ? button('npr-player', row.id, row.name) : escape(row.name);
        const color = stability ? '' : ' style="color:' + n.getNPRColor(row.value) + '"';
        return '<tr><td>' + (row.place ?? '—') + '</td><th scope="row"><div class="npr-rank-identity">' + assets.portrait(row.id) + name + '<span data-honour="mini" data-person="'+escape(row.id)+'"></span></div>' +
          (row.detail ? '<small>' + escape(row.detail) + '</small>' : '') + (row.threshold ? '<progress aria-label="Допуск в рейтинг" max="'+row.threshold+'" value="'+row.played+'"></progress>' : '') + '</th>' +
          (seasonRatings ? '<td>' + row.played + (row.threshold ? '/'+row.threshold : '') + '</td>' : '') +
          '<td><strong' + color + '>' + number(row.value) + '</strong></td></tr>';
      }).join('');
      return '<table class="npr-rating-table"><colgroup><col class="rank-place"><col>' +
        (seasonRatings ? '<col class="rank-matches">' : '') + '<col class="rank-value"></colgroup><thead><tr><th scope="col">№</th><th scope="col">Игрок</th>' +
        (seasonRatings ? '<th scope="col">Матчи</th>' : '') + '<th scope="col">' +
        (stability ? 'Отклонение' : 'Рейтинг') + '</th></tr></thead><tbody>' + body + '</tbody></table>';
    }

    function leaderboard(period) {
      const list = n.calculateRanking(season, state.scope, state.rank, period);
      const stability = state.rank === 'stability';
      const main = list.main.map(row => ({...row, place: row.rank}));
      const provisional = list.provisional.map(row => ({ ...row,
        threshold:n.nprSeasonMinimum(season.seasonId,state.scope), detail:row.missing?'До допуска: '+n.gamesLabel(row.missing):'Без оценки',
      }));
      return panel(stability ? 'Рейтинг стабильности' : 'Основной рейтинг',
        (stability ? note('Меньше значение — меньше разброс оценок.') : '') +
        (main.length ? ratingTable(main, true, stability) : note('Недостаточно данных для основного рейтинга.'))) +
        (state.rank === 'season' && provisional.length ? panel('Предварительный рейтинг', ratingTable(provisional, true)) : '');
    }

    function bestAndWorst(record) {
      return [['Лучший матч', record.best], ['Худший матч', record.worst]].filter(([, row]) => row)
        .map(([label, row]) => '<button type="button" class="npr-list-row" data-npr-match="' + escape(row.match.id) + '">' +
          ratingMetric(label + ' · ' + row.match.opponent, row.breakdown.rating) + '</button>').join('');
    }

    function history() {
      const points = n.ratingChartHistory(season, state.player, state.scope, state.length);
      const minimum = n.nprSeasonMinimum(season.seasonId, state.scope);
      const point = points.find(row => row.match.id === state.point) ?? points.at(-1);
      state.point = point?.match.id ?? '';
      const chartSelector = '<div class="npr-controls npr-filters">' +
        select('chart', 'Показатель', [['match', 'За матч'], ['mean', 'Среднее'], ['rank', 'Место в рейтинге']], state.chart) +
        select('length', 'Период', [['season','Весь сезон'],['3','Последние 3'],['5','Последние 5'],['10','Последние 10']],state.length) +
        select('chartView', 'Вид графика', [['fit','Весь график'],['detail','Подробно']],state.chartView) + '</div>';
      if (!points.length) return panel('Динамика рейтинга NPR', chartSelector + note('Нет данных NPR за выбранный период или не подтверждён порядок матчей.'));
      const values = points.map(row => state.chart === 'rank' ? row.rank : state.chart === 'mean' ? row.mean : row.breakdown?.rating);
      const rankMax = Math.max(2, ...points.map(row => row.rank ?? 1));
      const detailed = state.chartView === 'detail';
      const y = value => state.chart === 'rank' ? 30 + 106 * (value - 1) / (rankMax - 1) : 136 - 106 * (value - 1) / 9;
      const ticks = state.chart === 'rank' ? [...new Set([1, Math.ceil(rankMax / 2), rankMax])] : [1,4,7,10];
      mountHistoryChart = scroll => {
        const container = scroll.querySelector('.npr-chart');
        const svg = container.querySelector('svg');
        const controls = container.querySelector('.npr-chart-controls');
        const hint = root.querySelector('.npr-chart-hint');
        const fitName = () => {
          const person = root.querySelector('.npr-person');
          person.classList.remove('wide-name');
          const name = person.children[1];
          person.classList.toggle('wide-name', name.scrollWidth > name.clientWidth);
        };
        const draw = viewport => {
          fitName();
          // Leave room for two alternating rows of labels, even at 10,00.
          const layout = n.layoutHistoryChart(values, Math.max(viewport, 45 + values.length * (values.some(v=>v>=9.995) ? 22 : 19)), detailed, y);
          const stagger = layout.step < 42;
          const selected = points.findIndex(row => row.match.id === state.point);
          controls.querySelectorAll('button').forEach((node,i) => node.setAttribute('aria-pressed', String(i === selected)));
          container.style.width = layout.width + 'px';
          svg.setAttribute('width', layout.width);
          svg.setAttribute('height', stagger ? 197 : 180);
          controls.style.left = layout.left + 'px';
          controls.style.right = (layout.width - layout.left - points.length * layout.step) + 'px';
          hint.hidden = detailed || layout.width <= viewport + 1;
          const grid = ticks.map(tick => '<line x1="24" x2="' + (layout.width - 12) + '" y1="' + y(tick) + '" y2="' + y(tick) + '" stroke="#303037"/>' +
            '<text x="18" y="' + (y(tick)+4) + '" text-anchor="end" fill="#A5A5B0" font-size="10">' + tick + '</text>').join('');
          const lines = layout.points.map((current, i) => {
            const previous = layout.points[i - 1];
            if (current.y == null || previous?.y == null) return '';
            return '<line x1="' + previous.x + '" x2="' + current.x + '" y1="' + previous.y + '" y2="' + current.y + '" stroke="#FF414D" stroke-width="2"/>';
          }).join('');
          const marks = layout.points.map(({ x, y: dotY }, i) => {
            const active = i === selected;
            const matchY = stagger && i % 2 ? 192 : 175;
            // Alternate above/below the local line, leaving the selection ring clear.
            const nearby = stagger ? layout.points.slice(Math.max(0,i-1),i+2).map(p=>p.y).filter(v=>v!=null) : [dotY];
            const labelY = stagger && i % 2 ? Math.max(...nearby) + 22 : Math.min(...nearby) - 13;
            const caption = '№' + (points[i].match.source_match_no ?? '—');
            const label = '<text class="npr-chart-match" x="' + x + '" y="' + matchY + '" text-anchor="middle" fill="' + (active ? '#fff' : '#A5A5B0') + '" font-weight="' + (active ? 800 : 400) + '" font-size="12">' + escape(caption) + '</text>';
            if (dotY == null) return label;
            const value = values[i];
            const color = state.chart === 'rank' ? '#E0E0E7' : historyColor(value);
            const ring = active ? '<ellipse cx="'+x+'" cy="'+dotY+'" rx="9" ry="9" fill="#19191D" stroke="'+color+'" stroke-width="2"/>' : '';
            return label + ring + '<circle cx="' + x + '" cy="' + dotY + '" r="' + (active ? 5 : 4) + '" fill="' + color + '" stroke="' + color + '" stroke-width="2"/>' +
              '<text class="npr-chart-value" x="' + x + '" y="' + labelY + '" text-anchor="middle" fill="' + color +
              '" font-size="12" font-weight="700">' + (state.chart === 'rank' ? value : number(value)) + '</text>';
          }).join('');
          svg.innerHTML = grid + lines + marks;
        };
        selectPoint = id => {
          const next = points.find(row => row.match.id === id);
          if (!next || state.point === id) return;
          state.point = id;
          root.querySelector('.npr-selected').innerHTML = selectedMatch(next);
          draw(scroll.clientWidth);
        };
        draw(scroll.clientWidth || 280);
        const active = controls.querySelector('[aria-pressed=true]');
        if (active && scroll.scrollWidth > scroll.clientWidth) scroll.scrollLeft = active.offsetLeft - scroll.clientWidth/2;
        if (global.ResizeObserver) {
          chartObserver = new global.ResizeObserver(([entry]) => {
            if (entry.contentRect.width > 0) draw(entry.contentRect.width);
          });
          chartObserver.observe(scroll);
        }
      };
      const chart = '<p class="npr-note npr-chart-hint" hidden>Сдвиньте график, чтобы увидеть оставшиеся матчи.</p>' +
        '<div class="npr-chart-scroll"><div class="npr-chart"><svg aria-hidden="true"></svg><div class="npr-chart-controls">' +
        points.map((row, i) => '<button type="button" data-npr-point="' + escape(row.match.id) + '" aria-label="' +
          escape(row.match.opponent + ' · ' + (state.chart === 'rank' ? row.rank ?? 'без официального места' : number(values[i]))) + '"></button>').join('') + '</div></div></div>';
      const details = '<div class="npr-selected" aria-live="polite">' + selectedMatch(point) + '</div>';
      const help = state.chart === 'mean' ? note('Среднее за сыгранные матчи с начала сезона.')
        : state.chart === 'rank' && minimum > 0 ? note('Место появляется после допуска в основной рейтинг.') : '';
      const standing = state.chart === 'mean' && n.nprStandings(season, state.scope).get(state.player);
      const admission = standing?.missing > 0 ? note('Сезонный рейтинг предварительный · сыграно ' + standing.played + ' из ' + minimum + ' матчей для допуска.') : '';
      return panel('Динамика рейтинга NPR', chartSelector + help + admission +
        (state.chart === 'rank' && values.every(value => value == null) ? note('За выбранный период мест в рейтинге нет.') : '') + chart + '<div class="npr-three">' + n.historySummary(state.chart,values,state.chart==='rank'&&state.length==='season'?n.nprStandings(season,state.scope).get(state.player)?.rank??null:undefined).map(([label,value])=>state.chart==='rank'?metric(label,value??'—'):metric(label.replace(' оценка',''),number(value),'','',historyColor(value))).join('') + '</div>' + details);
    }

    function characteristicsHTML(selected, matchIds) {
      const category = state.traitCategory;
      const categories = select('traitCategory','Категория характеристик',characteristicCategories,category);
      if (selected.some(player => !n.summarizePlayer(player,category,matchIds).count)) {
        return categories + note('Для расчёта нужны матчи каждого выбранного игрока в этой категории.');
      }
      const series = n.proposedCharacteristics(histories, selected.map(player=>player.id), category, matchIds);
      const dimensions = category === 'gk' ? 4 : 6;
      const axes = series[0].metrics.slice(0, dimensions);
      const point = (index,value) => {
        const angle = -Math.PI / 2 + index * 2 * Math.PI / dimensions;
        return [135 + Math.cos(angle) * value * .8, 109 + Math.sin(angle) * value * .8].map(x=>x.toFixed(2)).join(',');
      };
      const grid = [25,50,75,100].map(level=>'<polygon points="'+axes.map((_,i)=>point(i,level)).join(' ')+'" fill="none" stroke="#52525d"/>').join('');
      const axesHTML = axes.map((_,i)=>{
        const [x,y]=point(i,105).split(',');
        return '<polyline points="135,109 '+point(i,100)+'" fill="none" stroke="#52525d"/><text x="'+x+'" y="'+y+'" dy=".35em" text-anchor="middle">'+(i+1)+'</text>';
      }).join('');
      const traces = series.map(({metrics},index)=>{
        const tone = index ? '#72afff' : '#ff414d';
        const values = metrics.slice(0,dimensions).map(metric=>metric.score);
        const dots = values.map((value,i)=>{
          if(value==null)return '';
          const [x,y]=point(i,value).split(',');
          return '<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+tone+'"/>';
        }).join('');
        const polygon=values.every(value=>value!=null)?'<polygon points="'+values.map((value,i)=>point(i,value)).join(' ')+
          '" fill="'+tone+'" fill-opacity=".12" stroke="'+tone+'" stroke-width="2"/>':'';
        return polygon+dots;
      }).join('');
      const legend = '<div class="characteristics-legend">'+selected.map((player,index)=>
        '<span class="compare-'+(index?'b':'a')+'">'+escape(player.name)+'</span>').join('')+'</div>';
      const rows = series[0].metrics.map((row,index)=>metric(
        (index<dimensions?(index+1)+'. ':'')+row.label,
        series.map(entry=>entry.metrics[index].score==null?'—':n.formatNumber(entry.metrics[index].score,1)).join(' / '),
      )).join('');
      const info = 'Размер группы · ' + series[0].cohort + (series[0].preliminary ? ' · предварительный расчёт' : '');
      return categories + panel('Характеристики 0–100',note(info) + legend +
        (traces?'<svg class="characteristics-chart" viewBox="0 0 270 218" role="img" aria-label="Радиальная диаграмма характеристик">'+grid+axesHTML+traces+'</svg>':'') + rows);
    }

    function playerComparison() {
      const ids = state.comparisonPeriod === 'dates' ? {from:state.compareFrom,to:state.compareTo} :
        state.comparisonPeriod === 'season' ? 'season' : {last:Number(state.comparisonPeriod)};
      const matchIds = n.nprComparisonMatches(season,ids);
      const first = state.first || state.player;
      const candidates = histories.map(row=>[row.id,row.name]).sort((a,b)=>a[1].localeCompare(b[1],'ru'));
      const selected = [first,state.other === first ? '' : state.other].map(id=>histories.find(row=>row.id===id)).filter(Boolean);
      const data = matchIds ? selected.map(player=>n.summarizePlayer(player,state.scope,matchIds)) : [];
      const comparisonCards = data.map((summary,index)=>{
        const player=selected[index], side=index?'b':'a', all=season.byPlayer.get(player.id)??[];
        const periodRows=all.filter(row=>matchIds.has(row.match.id));
        const rows=periodRows.filter(row=>n.inNPRScope(row.position,state.scope));
        const record=n.calculatePlayerRecords(rows,matchIds.size,n.nprAwardCount(season,player.id,rows),season.chronological);
        const place=n.nprStandings(season,state.scope).get(player.id);
        const form=n.calculateRollingForm(rows,{last:5},season.chronological);
        const titles=[...new Set(rows.map(row=>n.NPR_LABELS[row.position]))].join(' · ');
        const ratingDetails = ratingMetric('Форма',form?.mean)+metric('Стабильность',number(n.calculateStability(rows)?.deviation))+
          ratingMetric('Лучшая оценка',record.best?.breakdown.rating)+ratingMetric('Худшая оценка',record.worst?.breakdown.rating)+
          metric('Игрок матча',record.awards)+metric('Доля от 7,00 / 9,00',percent(record.goodShare)+' / '+percent(record.exceptionalShare));
        return '<section class="npr-panel compare-card compare-'+side+'"><div class="player-compare-head">'+assets.portrait(player.id)+
          '<div><h3>'+escape(player.name)+'</h3>'+note(titles||'Нет участий')+'</div></div>'+
          ratingMetric('Рейтинг за период',record.mean,summary.count+' матч.')+
          (place?.mean!=null?note(place.rank==null?'Предварительный рейтинг':'Допущен в сезонный рейтинг'):'')+
          (state.comparisonSection==='rating'
            ? ratingMetric('Общий рейтинг',n.calculateSeasonNPR(periodRows).mean)+ratingDetails
            : '<details><summary>Оценки и форма</summary>'+ratingDetails+'</details>')+'</section>';
      }).join('');
      const dates=state.comparisonPeriod==='dates'?
        '<label>С<input type="date" data-npr-field="compareFrom" value="'+escape(state.compareFrom)+'"></label>'+
        '<label>По<input type="date" data-npr-field="compareTo" value="'+escape(state.compareTo)+'"></label>':'';
      const showStats=state.comparisonSection==='stats';
      const rows=showStats&&data.length===2&&matchIds?.size?n.comparePlayerStats(data[0],data[1],state.comparisonMode,matchIds.size):[];
      const modes = '<div class="npr-controls">'+
        select('comparisonSection','Раздел сравнения',[['stats','Статистика'],['rating','Рейтинги'],['traits','Характеристики']],state.comparisonSection)+
        (showStats&&data.length===2?select('comparisonMode','Способ расчёта',n.comparisonModes,state.comparisonMode)+
          select('comparisonGroup','Группа показателей',comparisonGroupOptions,state.comparisonGroup)+
          select('comparisonView','Представление',n.comparisonViews,state.comparisonView):'')+'</div>';
      return '<section class="npr-panel comparison-player-panel"><h3>Сравнение игроков</h3>'+button('compare-close','yes','Назад в профиль')+
        '<div class="npr-controls">'+select('first','Первый игрок',candidates.filter(([id])=>id!==state.other),first)+
        select('other','Второй игрок',[['','Выбрать игрока'], ...candidates.filter(([id])=>id!==first)],state.other)+
        select('comparisonPeriod','Период',[['season','Весь сезон'],['3','Последние 3 матча'],['5','Последние 5 матчей'],['10','Последние 10 матчей'],['dates','По датам']],state.comparisonPeriod)+
        select('scope','Категория',positions,state.scope)+dates+'</div>'+note(matchIds?'Общий период · '+n.gamesLabel(matchIds.size)+' команды':'Нужны корректные даты и подтверждённый порядок матчей.')+
        modes+'<div class="compare-cards player-compare-cards">'+comparisonCards+'</div>'+
        (showStats&&data.length===2?note(n.comparisonDescriptions[state.comparisonMode])+note(n.comparisonLegend):'')+
        (rows.length?comparisonHTML(rows,n.surname(selected[0].name),n.surname(selected[1].name),state.comparisonView,comparisonGroupsClosed,state.comparisonGroup):
          showStats&&data.length===2?global.NoNamePresentation.empty('chart','Нет статистики за выбранный период'):'')+
        (state.comparisonSection==='traits'&&data.length===2&&matchIds.size?characteristicsHTML(selected,matchIds):'')+'</section>';
    }

    function appearances(rows, title) {
      if (!rows.length) return panel(title, note('В выбранной категории нет участий.'));
      const keeper = rows.some(row => row.position === 'gk');
      const field = rows.some(row => row.position !== 'gk');
      const columns = ['Соперник', keeper ? field ? 'Г / С' : 'С' : 'Г', keeper ? field ? 'ГП / ГО' : 'ГО' : 'ГП', 'Счёт','NPR'];
      const heading = '<thead><tr>' + columns.map(label => '<th scope="col">' + label + '</th>').join('') + '</tr></thead>';
      const body = rows.map(row => {
        const gk = row.position === 'gk';
        const stats = records.find(({match}) => match.id === row.match.id)?.stats.find(stat => stat.player_id === state.player);
        const value = row.breakdown?.rating;
        const match = button('npr-match', row.match.id, row.match.opponent);
        const m=row.match,tone=m.home_score>m.away_score?'win':m.home_score<m.away_score?'loss':'draw';
        return '<tr><th scope="row"><div class="history-team">'+(assets.crest(m)||NoNamePresentation.icon('ball'))+'<div>'+match+
          '<small class="npr-position-'+row.position+'">'+escape(n.NPR_LABELS[row.position])+' · '+escape(m.match_date?.slice(0,10).split('-').reverse().join('.'))+'</small></div></div></th>'+
          (gk?[['Сейвы',stats?.saves],['Голевые ошибки',stats?.errors]]:[['Голы',stats?.goals],['Голевые передачи',stats?.assists]])
           .map(([label,count])=>'<td aria-label="'+label+'"><span>'+label+' </span>'+(count??'—')+'</td>').join('')+
          '<td class="'+tone+'">'+escape(m.home_score+':'+m.away_score)+'</td><td><b style="color:'+n.getNPRColor(value)+'">'+number(value)+'</b></td></tr>';
      }).join('');
      return panel(title, '<table class="npr-appearances">' + heading + '<tbody>' + body + '</tbody></table>' +
        note([field && 'Г — голы, ГП — голевые передачи', keeper && 'С — сейвы, ГО — голевые ошибки'].filter(Boolean).join(' · ')));
    }

    function profile(period) {
      const all = season.byPlayer.get(state.player) ?? [];
      const rows = all.filter(row => n.inNPRScope(row.position, state.scope));
      const summary = n.calculatePlayerRecords(rows, season.matches.length, n.nprAwardCount(season, state.player, rows), season.chronological);
      const form = n.calculateRollingForm(rows, period, season.chronological);
      const stability = n.calculateStability(rows);
      const windows = n.compareNPRFormWindows(rows, period, season.chronological);
      const tabs = '<nav class="polish-tabs" aria-label="Разделы профиля">' + profileTabs.map(([key,label]) =>
        '<button type="button" data-profile-tab="' + key + '" aria-pressed="' + (state.profileTab === key) + '">' + label + '</button>').join('') + '</nav>';
      const header = panel(season.players.get(state.player), assets.portrait(state.player) + '<button type="button" data-honour="header" hidden data-person="'+escape(state.player)+'"></button>'+
        '<div data-club-private="' + escape(state.player) + '"></div>' +
        button('npr-favorite', state.player, favorite === state.player ? '★ В избранном' : '☆ В избранное') +
        ratingMetric('Средний рейтинг', summary.mean, summary.rated + ' оценок / ' + summary.played + ' матч.') +
        metric('Участие в матчах команды', percent(summary.participation)) + button('compare-open','yes','Сравнить игроков'));
      const section = (content = '') => header + '<details class="npr-panel" data-career="'+escape(state.player)+'"><summary>Карьера и сезоны</summary><div></div></details>' + (state.profileShortcut
        ? '<div class="npr-profile-section">' + tabs + content + '</div>'
        : tabs + content);
      if (!all.length) return section(NoNamePresentation.empty('chart','В выбранном сезоне нет выступлений'));
      const newest = season.chronological ? [...rows].reverse() : rows;
      if (state.profileTab === 'video') return section('<section class="panel" data-profile-highlights></section>');
      if (state.profileTab === 'matches') return section(appearances(newest, 'Матчи игрока'));
      if (state.profileTab === 'awards') {
        const player = histories.find(row=>row.id===state.player);
        const records = player ? n.personalRecords(n.summarizePlayer(player,state.scope)) : [];
        return section('<div data-honour="collection" data-person="'+escape(state.player)+'"></div>'+panel('Достижения', metric('Награды «Игрок матча»', summary.awards) + '<div class="extremes">'+bestAndWorst(summary)+'</div>')+
          (records.length?panel('Персональные рекорды',records.map(record=>'<details class="personal-record"><summary>'+
            '<span>'+escape(({'ГП':'Голевые передачи','Блок удара':'Блоки ударов'})[record.label]||record.label)+'</span><b>'+(record.percentage?percent(record.value):n.formatNumber(record.value))+'</b>'+
            '</summary>'+record.matches.map(match=>button('npr-match',match.id,match.opponent)).join('')+'</details>').join('')):''));
      }
      const profileStatsSelect = select('profileStats','Показатели',statisticViews,state.profileStats);
      if (state.profileTab === 'stats' && state.profileStats !== 'ratings') {
        const player = histories.find(row=>row.id===state.player);
        if (!player) return section();
        const summary = n.summarizePlayer(player,state.scope);
        const totals = seasonStatGroups.slice(1).filter(group=>group.key!=='keeper'||rows.some(row=>row.position==='gk')||summary.totals.saves>0)
          .map(group=>NoNamePresentation.fold(group.key==='keeper'?'Вратарская статистика':group.label,seasonStatColumns
          .filter(column=>column.group===group.key).map(column=>metric(column.label,statText(column,statValue(column,summary)))).join(''))).join('');
        return section(panel('Статистика игрока',profileStatsSelect)+
          (state.profileStats==='traits'?characteristicsHTML([player]):totals));
      }
      if (state.profileTab === 'stats') return section(panel('Статистика игрока',profileStatsSelect) + panel('Позиционные оценки', n.NPR_POSITIONS.map(position => {
          const row = n.nprStandings(season, position).get(state.player);
          const detail = row?.rank != null ? ' · место ' + row.rank : row?.mean != null ? ' · предв.' : '';
          return ratingMetric(n.NPR_LABELS[position], row?.mean, (row?.played ?? 0) + ' матч.' + detail);
        }).join('')) + panel('Стабильность рейтинга', ratingMetric('Средняя оценка', stability?.mean) +
          metric('Стандартное отклонение', number(stability?.deviation)) + ratingMetric('Минимум',stability?.min) + ratingMetric('Максимум',stability?.max)) +
        panel('Оценки за сезон', metric('Матчи от 7,00 / 8,00 / 9,00', [summary.good, summary.great, summary.exceptional].join(' / ')) +
          metric('Доля матчей от 7,00', percent(summary.goodShare)) +
          ratingMetric('Лучшая серия из трёх', summary.peak3) + bestAndWorst(summary)));
      return section(panel('Текущая форма', form?.mean != null ? ratingMetric('Средний рейтинг за период', form.mean, form.rated + ' / ' + form.target + ' оценок') +
          (form.complete ? '' : note('Неполная выборка.')) + metric('Разница со средним за сезон', signed(form.delta), '', emphasis(form.delta)) +
          (windows ? ratingMetric('Предыдущий сопоставимый период', windows.previous.mean, signed(windows.delta)) : '')
          : note('Недостаточно данных для выбранного периода.')) +
        (season.chronological ? appearances(newest.slice(0,3), 'Последние участия') : '') + history());
    }

    function render() {
      chartObserver?.disconnect();
      mountHistoryChart = selectPoint = undefined;
      if (!season || (!season.matches.length && !state.player && !season.players.size)) {
        root.innerHTML = panel('Рейтинг игроков', global.NoNamePresentation.empty('chart','Рейтинг пока недоступен','В сезоне ещё нет завершённых матчей.'));
        return;
      }
      if(state.comparing&&state.player){
        const groups=root.querySelectorAll('.metric-group');
        for(const group of groups){
          const previous=comparisonGroupsClosed.indexOf(group.dataset.group);
          if(!group.open&&previous<0)comparisonGroupsClosed.push(group.dataset.group);
          else if(group.open&&previous>=0)comparisonGroupsClosed.splice(previous,1);
        }
        root.innerHTML=playerComparison();
        return;
      }
      const names = [...season.players].sort((a, b) => a[1].localeCompare(b[1], 'ru'));
      const dateInputs = state.period !== 'dates' ? '' : season.matches.every(match => match.match_date) ?
        '<label>С<input type="date" value="' + escape(state.from) + '" data-npr-field="from"></label>' +
        '<label>По<input type="date" value="' + escape(state.to) + '" data-npr-field="to"></label>' : note('У матчей сезона отсутствуют даты.');
      const scopedPositions=state.player ? positions.filter(([id]) => id==='all'||season.byPlayer.get(state.player)?.some(row=>row.position===id)) : positions;
      const controls = '<div class="npr-controls npr-rank-filters">' + select('player', 'Профиль', [['', 'Таблица'], ...names], state.player) +
        select('scope', 'Позиция', scopedPositions, state.scope) +
        (!state.player ? select('rank', 'Рейтинг', [['season', 'Сезон'], ['form', 'Форма'], ['stability', 'Стабильность']], state.rank) : '') +
        (state.player || state.rank === 'form' ? select('period', 'Период', choices, state.period) + dateInputs : '') + '</div>';
      const scroll = root.querySelector('.npr-chart-scroll')?.scrollLeft ?? 0;
      root.innerHTML = panel('Рейтинг игроков', note('Опубликованных завершённых матчей · ' + season.matches.length) + controls +
        '<details><summary>Как рассчитывается рейтинг</summary><p>База 6,00 меняется по зарегистрированным действиям и позиции. Итог ограничен шкалой от 1 до 10.</p><p>Игровое время не регистрируется. Оценка относится к матчу и не рассчитывается за минуту или за 90 минут.</p></details>') +
        (state.player ? profile(periodOf(state)) : leaderboard(periodOf(state)));
      const activeTab=root.querySelector('[data-profile-tab][aria-pressed=true]');
      if(activeTab){
        const strip=activeTab.parentElement;
        const minimum=activeTab.offsetLeft+activeTab.offsetWidth-strip.clientWidth+6;
        strip.scrollLeft=[...strip.children].find(tab=>tab.offsetLeft>=minimum)?.offsetLeft??minimum;
      }
      const videos = root.querySelector('[data-profile-highlights]');
      if (videos) document.dispatchEvent(new CustomEvent('noname-player-videos', { detail: { root: videos, player: state.player } }));
      const privateProfile = root.querySelector('[data-club-private]');
      if (privateProfile) document.dispatchEvent(new CustomEvent('noname-public-profile', { detail: { root: privateProfile, player: state.player } }));
      const chart = root.querySelector('.npr-chart-scroll');
      if (chart) {
        mountHistoryChart?.(chart);
        if (scroll) chart.scrollLeft = scroll;
      }
    }

    function openProfile(id,tab) {
      if (!season?.players.has(id)) return;
      if(state.player!==id){state.point='';state.chart='match';state.length='season';state.chartView='fit';state.profileTab='overview';state.comparing=false;state.profileStats='totals';
        state.traitCategory=season.byPlayer.get(id)?.every(row=>row.position==='gk')?'gk':'field';}
      state.player = id;
      if (!season.byPlayer.get(id)?.some(row=>row.position===state.scope)) state.scope='all';
      const hasTab = profileTabs.some(([key]) => key === tab);
      if (hasTab) {
        state.profileTab = tab;
        state.comparing = false;
      }
      state.profileShortcut = ['stats','matches','awards'].includes(tab);
      if (state.other === id) state.other = '';
      render();
      assets.showRatings();
      const section = root.querySelector('.npr-profile-section');
      (section ?? root).scrollIntoView({ block: 'start' });
      if (hasTab) {
        const active = root.querySelector('.polish-tabs [aria-pressed="true"]');
        active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        active?.focus({ preventScroll: true });
      }
    }

    root.addEventListener('change', event => {
      const field = event.target.dataset.nprField;
      if (!field || !Object.hasOwn(state, field)) return;
      if(field==='player'&&state.player!==event.target.value){state.chart='match';state.length='season';state.chartView='fit';state.profileTab='overview';state.comparing=false;state.profileStats='totals';
        state.profileShortcut=false;
        state.traitCategory=season?.byPlayer.get(event.target.value)?.every(row=>row.position==='gk')?'gk':'field';}
      state[field] = event.target.value;
      if (field === 'rank') assets.writePreference('ratingType', state.rank);
      if (field === 'scope' && !state.player) assets.writePreference('ratingScope', state.scope);
      if (field === 'scope' || field === 'player') state.point = '';
      if (field === 'player' && state.player && !season?.byPlayer.get(state.player)?.some(row=>row.position===state.scope)) state.scope='all';
      if (state.other === (state.first || state.player)) state.other = '';
      render();
      root.querySelector('[data-npr-field="' + field + '"]')?.focus({ preventScroll: true });
    });
    root.addEventListener('click', event => {
      const action = event.target.closest('[data-npr-match],[data-npr-point],[data-npr-favorite],[data-profile-tab],[data-compare-open],[data-compare-close]');
      if(action?.dataset.compareOpen){savedScroll=scrollY;state.comparing=true;render();if(comparisonScroll) scrollTo({top:comparisonScroll});else root.scrollIntoView({block:'start'});return;}
      if(action?.dataset.compareClose){comparisonScroll=scrollY;comparisonGroupsClosed=[...root.querySelectorAll('.metric-group:not([open])')].map(group=>group.dataset.group);state.comparing=false;render();scrollTo({top:savedScroll});return;}
      if (action?.dataset.profileTab) {
        state.profileTab = action.dataset.profileTab;
        render();
        const active = root.querySelector('[data-profile-tab="' + state.profileTab + '"]');
        active?.scrollIntoView({block:'nearest',inline:'nearest'});
        active?.focus({preventScroll:true});
        return;
      }
      if (action?.dataset.nprFavorite) {
        favorite = favorite === action.dataset.nprFavorite ? null : action.dataset.nprFavorite;
        assets.writePreference('favorite', favorite);
        render(); showFavorite();
      } else if (action?.dataset.nprMatch) assets.openMatch(action.dataset.nprMatch);
      else if (action?.dataset.nprPoint) {
        selectPoint?.(action.dataset.nprPoint);
      }
    });
    function setFavorite(value) {
      if (favorite === value) return;
      favorite = value;
      showFavorite();
      if(state.player)render();
    }
    return { load, matchHTML, openProfile, openDirectory:()=>{state.player='';state.comparing=false;render();}, setFavorite, getSeason: () => season,
      matchScore: (id, player) => season?.byMatch.get(id)?.find(row => row.playerId === player)?.breakdown?.rating ?? null };
  }

  global.noNameComparisonHTML = comparisonHTML;
  global.noNameComparisonGroups = comparisonGroupOptions;
  global.createNoNameNPRViewer = makeViewer;
  global.NoNamePlayerStats = { seasonStatGroups, seasonStatColumns, seasonStatsHTML, statText, statValue };
})(globalThis);
