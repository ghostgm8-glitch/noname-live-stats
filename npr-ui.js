(function (global) {
  'use strict';

  const n = global.NoNameNPR;
  const choices = [['3', 'Последние 3'], ['5', 'Последние 5'], ['10', 'Последние 10'], ['season', 'Весь сезон'], ['dates', 'По датам']];
  const positions = Object.entries(n.NPR_LABELS);
  const profileTabs = [['overview','Обзор'], ['stats','Статистика'], ['matches','Матчи'], ['awards','Достижения']];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const number = value => n.formatNPR(value ?? null);
  const signed = value => (value > 0 && number(value) !== '0,00' ? '+' : '') + number(value);
  const percent = value => value == null ? '—' : number(value) + '%';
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

  function makeViewer(root, assets) {
    let season;
    let activeSeason;
    let records = [];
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
      node.innerHTML = panel('Избранный футболист', assets.portrait(favorite) +
        button('npr-player',favorite,season.players.get(favorite)) + ratingMetric('Средний рейтинг',mean) +
        ratingMetric('Последнее участие',last) + ratingMetric('Текущая форма',form?.mean));
    }

    function defaultState() {
      const storedScope = assets.readPreference('ratingScope');
      const storedRank = assets.readPreference('ratingType');
      return { scope: positions.some(([id]) => id === storedScope) ? storedScope : 'all',
        rank: ['form','stability'].includes(storedRank) ? storedRank : 'season', period: String(n.NPR_FORM_DEFAULT), from: '', to: '', player: '', other: '', comparisonMode:'total', chart: 'match', length: 'season', chartView: 'fit', point: '', profileTab: 'overview' };
    }

    function load(source, seasonId, seasonPublished) {
      records = seasonPublished ? source.matches.filter(row=>row.match.is_published && row.match.status==='completed') : [];
      if (seasonId !== activeSeason) state = defaultState();
      activeSeason = seasonId;
      season = n.buildNPRSeason(seasonPublished ? source : { players: [], matches: [] }, seasonId, 'published');
      if (!season.byPlayer.has(state.player)) {
        state.player = '';
        state.point = '';
      }
      if (!season.byPlayer.has(state.other)) state.other = '';
      render(); showFavorite();
    }

    function ratingCard(row) {
      if (!row.breakdown) return note('Оценка недоступна');
      const match = row.match;
      const score = row.breakdown;
      const name = season.players.get(row.playerId);
      const [, category, color] = n.nprColor(score.rating);
      const delta = n.calculateMatchDelta(season, row);
      const factors = n.ratingFactors(score);
      const leading = [...factors.filter(row=>row.contributionUnits>0).slice(0,2),...factors.filter(row=>row.contributionUnits<0).slice(0,2)];
      const parts = factors.map(part => metric(part.label, signed(part.contribution),
        'Коэфф. ' + part.weight.toFixed(3).replace('.',',') + ' · Учтено ' + number(part.effective), emphasis(part.contribution))).join('');
      const primary = leading.map(part => metric(part.label, signed(part.contribution), '', emphasis(part.contribution))).join('');
      return '<article class="npr-panel npr-rating-card"><header>' + assets.portrait(row.playerId) + '<div><b>' + escape(name) + '</b>' +
        '<small class="npr-position-' + row.position + '">' + escape(n.NPR_LABELS[row.position]) + '</small></div>' + assets.crest(match) +
        '<strong style="color:' + color + '">Рейтинг ' + number(score.rating) + '</strong></header>' +
        note(match.opponent + ' · ' + category) + metric('К среднему до матча', signed(delta), '', emphasis(delta)) +
        '<details><summary>Как рассчитана оценка</summary>' + primary + '<details><summary>Полный расчёт</summary>' +
        metric('База', number(score.base)) + metric('Положительные действия', signed(score.positive)) +
        metric('Штрафы', signed(-score.penalties)) + metric('Поправка за точность передач', signed(score.adjustment)) +
        metric('До ограничения', number(score.raw)) + ratingMetric('Итоговый рейтинг', score.rating) +
        metric('Точность передач', percent(score.passAccuracy)) + metric('Точность ударов', percent(score.shotAccuracy)) +
        metric('Реализация ударов', percent(score.conversion)) + parts + '</details></details>' +
        button('npr-player', row.playerId, 'Рейтинг игрока') + '</article>';
    }

    function matchHTML(matchId, area = 'both') {
      const roster = season?.byMatch.get(matchId);
      if (!roster?.length) return '';
      const ratings = n.calculateMatchRatingTable(roster.map(row => ({ id: row.playerId, name: season.players.get(row.playerId) })), roster);
      const table = panel('Рейтинг игроков за матч', ratingTable(ratings));
      if (area === 'table') return '<section class="npr-theme npr-match">' + table + '</section>';
      const winners = season.winners.get(matchId) ?? [];
      const award = winners.length ? panel('Игрок матча', winners.map(row =>
        '<div class="npr-match-winner">' + assets.portrait(row.playerId) + '<div>' +
        button('npr-player',row.playerId,season.players.get(row.playerId)) + '<small>' + n.NPR_LABELS[row.position] + '</small></div>' +
        '<strong style="color:' + n.getNPRColor(row.breakdown.rating) + '">' + number(row.breakdown.rating) + '</strong></div>').join('')) : '';
      const top = (ratings.some(row => row.value !== null) ?
        panel('Три лучшие оценки', ratingTable(ratings.filter(row => row.value !== null).slice(0,3))) : '');
      const full = table +
        '<details class="npr-panel"><summary>Расшифровка оценок</summary>' + roster.map(ratingCard).join('') + '</details>';
      return '<section class="npr-theme npr-match">' +
        (area === 'award' ? award : area === 'top' ? top : area === 'players' ? full : award + top + full) + '</section>';
    }

    function ratingTable(rows, seasonRatings = false, stability = false) {
      if (!rows.length) return note('Нет оценок для выбранного периода.');
      const body = rows.map(row => {
        const name = seasonRatings ? button('npr-player', row.id, row.name) : escape(row.name);
        const color = stability ? '' : ' style="color:' + n.getNPRColor(row.value) + '"';
        return '<tr><td>' + (row.place ?? '—') + '</td><th scope="row">' + name +
          (row.detail ? '<small>' + escape(row.detail) + '</small>' : '') + '</th>' +
          (seasonRatings ? '<td>' + row.played + '</td>' : '') +
          '<td><strong' + color + '>' + number(row.value) + '</strong></td></tr>';
      }).join('');
      return '<table class="npr-rating-table"><thead><tr><th scope="col">№</th><th scope="col">Игрок</th>' +
        (seasonRatings ? '<th scope="col">Матчи</th>' : '') + '<th scope="col">' +
        (stability ? 'Отклонение' : 'Рейтинг') + '</th></tr></thead><tbody>' + body + '</tbody></table>';
    }

    function leaderboard(period) {
      const list = n.calculateRanking(season, state.scope, state.rank, period);
      const stability = state.rank === 'stability';
      const main = list.main.map(row => ({...row, place: row.rank}));
      const provisional = list.provisional.map(row => ({ ...row,
        detail: (row.value === null ? 'Без оценки' : 'Предварительно') + ' · Порог ' + n.NPR_MINIMUM[state.scope] +
          (row.missing ? ' · До порога ' + row.missing : ''),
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
      const point = points.find(row => row.match.id === state.point);
      const chartSelector = '<div class="npr-controls">' +
        select('chart', 'Показатель', [['match', 'За матч'], ['mean', 'Среднее'], ['rank', 'Место']], state.chart) +
        select('length', 'Период графика', [['season','Весь сезон'],['3','Последние 3'],['5','Последние 5'],['10','Последние 10']],state.length) +
        select('chartView', 'Вид графика', [['fit','Весь график'],['detail','Подробно']],state.chartView) + '</div>';
      if (!points.length) return panel('Динамика рейтинга', chartSelector + note('Недостаточно оценок или подтверждённого порядка матчей.'));
      const values = points.map(row => state.chart === 'rank' ? row.rank : state.chart === 'mean' ? row.mean : row.breakdown?.rating);
      const rankMax = Math.max(2, ...points.map(row => row.rank ?? 1));
      const detailed = state.chartView === 'detail';
      const svgWidth = detailed ? points.length * 64 + 24 : 320;
      const step = detailed ? 64 : (svgWidth - 45) / points.length;
      const x = i => 28 + (i + 0.5) * step;
      const interval = Math.max(1, Math.ceil(36 / step));
      const y = value => state.chart === 'rank' ? 25 + 100 * (value - 1) / (rankMax - 1) : 125 - 100 * (value - 1) / 9;
      const ticks = state.chart === 'rank' ? [...new Set([1, Math.ceil(rankMax / 2), rankMax])] : [1,4,7,10];
      const lines = ticks.map(tick => '<line x1="24" x2="' + svgWidth + '" y1="' + y(tick) + '" y2="' + y(tick) + '" stroke="#303037"/>' +
        '<text x="17" y="' + (y(tick)+4) + '" text-anchor="end" fill="#A5A5B0" font-size="10">' + tick + '</text>');
      const dots = points.map((row, i) => {
        const value = values[i];
        const text = state.chart === 'rank' ? value : number(value);
        const caption = row.match.source_match_no == null ? i + 1 : '№' + row.match.source_match_no;
        const vx = x(i);
        const label = (detailed || i === points.length - 1 || i % interval === 0 && i + interval < points.length) ? '<text x="' + vx + '" y="145" text-anchor="middle" fill="#A5A5B0" font-size="11">' + caption + '</text>' : '';
        if (value == null) return label;
        const color = state.chart === 'rank' ? '#E0E0E7' : n.getNPRColor(value);
        const vy = y(value);
        const previous = values[i - 1];
        if (previous != null) lines.push('<line x1="' + x(i - 1) + '" x2="' + vx + '" y1="' + y(previous) + '" y2="' + vy + '" stroke="#FF414D" stroke-width="2"/>');
        return label + '<circle cx="' + vx + '" cy="' + vy + '" r="4" fill="' + color + '" stroke="' + color + '" stroke-width="2"/>' +
          (detailed || points.length <= 4 || row === point ? '<text x="' + vx + '" y="' + (vy - 8) + '" text-anchor="middle" fill="' + color +
          '" font-size="12" font-weight="700">' + text + '</text>' : '');
      }).join('');
      const chart = '<div class="npr-chart-scroll"><div class="npr-chart ' + (detailed ? '' : 'npr-chart-fit') + '" style="width:' +
        (detailed ? svgWidth + 'px' : '100%') + '"><svg width="100%" height="155" viewBox="0 0 ' + svgWidth +
        ' 155" preserveAspectRatio="none" aria-hidden="true">' + lines.join('') + dots + '</svg><div class="npr-chart-controls" style="left:' +
        (detailed ? '28px' : (28 / svgWidth * 100) + '%') + ';right:' + (detailed ? '0' : (17 / svgWidth * 100) + '%') + '">' +
        points.map((row, i) => '<button type="button" data-npr-point="' + escape(row.match.id) + '" aria-label="' +
          escape(row.match.opponent + ' · ' + (state.chart === 'rank' ? row.rank ?? 'без официального места' : number(values[i]))) + '"></button>').join('') + '</div></div></div>';
      const details = point ? panel('NoName — ' + point.match.opponent,
        note(dateText(point.match) + (point.match.source_match_no == null ? '' : ' · Матч №' + point.match.source_match_no)) + ratingCard(point) + ratingMetric('Среднее после матча', point.mean) +
        metric('Место после матча', point.rank ?? (point.breakdown ? 'До допуска' : 'Без места')) + metric('К предыдущему выступлению', signed(point.delta), '', emphasis(point.delta)) +
        button('npr-match', point.match.id, 'Открыть матч')) : '';
      const help = state.chart === 'mean' ? note('Среднее за сыгранные матчи с начала сезона.')
        : state.chart === 'rank' ? note('Место появляется после допуска в основной рейтинг.') : '';
      const standing = state.chart === 'mean' && n.nprStandings(season, state.scope).get(state.player);
      const admission = standing?.missing > 0 ? note('Сезонный рейтинг предварительный · сыграно ' + standing.played + ' из ' + n.NPR_MINIMUM[state.scope] + ' матчей для допуска.') : '';
      return panel('Динамика рейтинга', chartSelector + help + admission +
        (state.chart === 'rank' && values.every(value => value == null) ? note('За выбранный период мест в рейтинге нет.') : '') + chart + details);
    }

    function comparisonStats(ids, period) {
      const matchIds=n.nprComparisonMatches(season,period);
      if(!matchIds?.size) return note('Нет данных для сопоставимого периода.');
      const sheets=ids.map(id=>{
        const rows=records.filter(row=>matchIds.has(row.match.id)&&row.lineup.some(player=>player.player_id===id&&(state.scope==='all'||n.inNPRScope(player.position,state.scope))));
        return {rows, stats:rows.map(row=>row.stats.find(stat=>stat.player_id===id))};
      });
      const rows=configuredComparisonMetrics(sheets,ids,state.comparisonMode);
      return '<table class="npr-rating-table npr-compare-table"><thead><tr><th scope="col">Показатель</th>'+
        ids.map(id=>'<th scope="col">'+escape(season.players.get(id))+'</th>').join('')+'</tr></thead><tbody>'+
        rows.map(({label,values,lower})=>'<tr><th scope="row">'+label+'</th>'+values.map((value,index)=>{
          const other=values[1-index];
          const lead=value!=null&&other!=null&&(lower?value<other:value>other);
          const format=value==null?'—':state.comparisonMode==='percent'?percent(value):state.comparisonMode==='average'?number(value):String(value);
          return '<td'+(lead?' class="npr-positive"':'')+'>'+format+'</td>';
        }).join('')+'</tr>').join('')+'</tbody></table>';
    }

    function configuredComparisonMetrics(sheets,ids,mode) {
      const sum=(rows,key)=>rows.reduce((total,row)=>total+(row[key]??0),0);
      const mapStat=(stats,callback)=>stats.length&&stats.every(Boolean)?callback(stats):null;
      if(mode==='percent')return [
        ['Точность передач','accurate_passes','passes'],['Точность ударов','shots_on_target','shots'],['Реализация ударов','goals','shots'],
      ].map(([label,part,total])=>({label,values:sheets.map(sheet=>mapStat(sheet.stats,rows=>sum(rows,total)?100*sum(rows,part)/sum(rows,total):null))}));
      const apply=(value,count)=>mode==='average'?value/count:value;
      return [
        ...[['Голы','goals'],['Голевые передачи','assists'],['Точные передачи','accurate_passes'],['Перехваты','interceptions'],
          ['Отборы','tackles'],['Сейвы','saves'],['Потери','losses',true],['Обыгран','beaten',true],
          ['Голевые ошибки','errors',true],['Нереализованный момент','missed_chances',true],['Сфолил','fouls_committed',true]].map(([label,key,lower])=>
            ({label,lower,values:sheets.map(sheet=>mapStat(sheet.stats,rows=>apply(sum(rows,key),rows.length)))})),
        ...[['ЖК','yellow'],['КК','red']].map(([label,type])=>({label,lower:true,values:sheets.map(({rows},index)=>{
          const cards=rows.flatMap(row=>row.cards).filter(card=>card.team==='noname'&&card.card_type===type);
          return !rows.length||cards.some(card=>!card.player_id)?null:apply(cards.filter(card=>card.player_id===ids[index]).length,rows.length);
        })})),
      ];
    }

    function appearances(rows, title) {
      if (!rows.length) return panel(title, note('В выбранной категории нет участий.'));
      const keeper = rows.some(row => row.position === 'gk');
      const field = rows.some(row => row.position !== 'gk');
      const columns = ['Соперник', keeper ? field ? 'Г / С' : 'С' : 'Г', keeper ? field ? 'ГП / ГО' : 'ГО' : 'ГП', 'Счёт'];
      const heading = '<thead><tr>' + columns.map(label => '<th scope="col">' + label + '</th>').join('') + '</tr></thead>';
      const body = rows.map(row => {
        const gk = row.position === 'gk';
        const stats = records.find(({match}) => match.id === row.match.id)?.stats.find(stat => stat.player_id === state.player);
        const value = row.breakdown?.rating;
        const match = button('npr-match', row.match.id, row.match.opponent);
        return '<tr><th scope="row">' + match + '<small class="npr-position-' + row.position + '">' + escape(n.NPR_LABELS[row.position]) +
          '</small><b style="color:' + n.getNPRColor(value) + '">Рейтинг&nbsp;' + number(value) + '</b></th>' +
          '<td aria-label="' + (gk ? 'Сейвы' : 'Голы') + '">' + (stats ? (gk ? stats.saves : stats.goals) ?? 0 : '—') + '</td>' +
          '<td aria-label="' + (gk ? 'Голевые ошибки' : 'Голевые передачи') + '">' + (stats ? (gk ? stats.errors : stats.assists) ?? 0 : '—') + '</td>' +
          '<td>' + escape(row.match.home_score + ':' + row.match.away_score) + '</td></tr>';
      }).join('');
      return panel(title, '<table class="npr-appearances">' + heading + '<tbody>' + body + '</tbody></table>' +
        note([field && 'Г — голы, ГП — голевые передачи', keeper && 'С — сейвы, ГО — голевые ошибки'].filter(Boolean).join(' · ')));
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
        (state.other ? select('comparisonMode','Показатели',[['total','Суммы'],['average','За матч'],['percent','Проценты']],state.comparisonMode) + comparisonStats([state.player,state.other],period) : '') +
        note('Для обоих игроков используется один период. При выборе последних матчей берутся матчи команды.') +
        (state.other ? [state.player, state.other].map(id => {
          const appearances = season.byPlayer.get(id) ?? [];
          const selected = n.compareNPRPeriod(season, appearances.filter(row => n.inNPRScope(row.position, state.scope)), period);
          const overall = n.compareNPRPeriod(season, appearances, period);
          const stats = n.calculatePlayerRecords(selected ?? [], season.matches.length, n.nprAwardCount(season, id, selected ?? []), season.chronological);
          const overallStats = n.calculateSeasonNPR(overall ?? []);
          const recent = n.calculateRollingForm(selected ?? [], { last: n.NPR_FORM_DEFAULT }, season.chronological);
          return panel(season.players.get(id), ratingMetric('Общий рейтинг', overallStats.mean, overallStats.rated + ' оценок / ' + overallStats.played + ' матч.') +
            (state.scope === 'all' ? '' : metric(n.NPR_LABELS[state.scope], number(stats.mean), stats.rated + ' оценок / ' + stats.played + ' матч.')) +
            ratingMetric('Текущая форма за период', recent?.mean, (recent?.rated ?? 0) + ' / ' + n.NPR_FORM_DEFAULT + ' оценок') +
            metric('Стабильность', number(n.calculateStability(selected ?? [])?.deviation)) +
            metric('Лучший / худший матч', number(stats.best?.breakdown.rating) + ' / ' + number(stats.worst?.breakdown.rating)) +
            metric('Награды игрока матча', stats.awards) +
            metric('Доля от 7,00 / от 9,00', percent(stats.goodShare) + ' / ' + percent(stats.exceptionalShare)));
        }).join('') : ''));
      const tabs = '<nav class="polish-tabs" aria-label="Разделы профиля">' + profileTabs.map(([key,label]) =>
        '<button type="button" data-profile-tab="' + key + '" aria-pressed="' + (state.profileTab === key) + '">' + label + '</button>').join('') + '</nav>';
      const header = panel(season.players.get(state.player), assets.portrait(state.player) +
        button('npr-favorite', state.player, favorite === state.player ? '★ В избранном' : '☆ В избранное') +
        ratingMetric('Средний рейтинг', summary.mean, summary.rated + ' оценок / ' + summary.played + ' матч.') +
        metric('Участие в матчах команды', percent(summary.participation)));
      const newest = season.chronological ? [...rows].reverse() : rows;
      if (state.profileTab === 'matches') return header + tabs + appearances(newest, 'Фактические участия');
      if (state.profileTab === 'awards') return header + tabs + panel('Достижения', metric('Награды «Игрок матча»', summary.awards) + bestAndWorst(summary));
      if (state.profileTab === 'stats') return header + tabs + panel('Позиционные оценки', n.NPR_POSITIONS.map(position => {
          const row = n.nprStandings(season, position).get(state.player);
          const detail = row?.rank != null ? ' · место ' + row.rank : row?.mean != null ? ' · предв.' : '';
          return ratingMetric(n.NPR_LABELS[position], row?.mean, (row?.played ?? 0) + ' матч.' + detail);
        }).join('')) + panel('Стабильность рейтинга', ratingMetric('Средняя оценка', stability?.mean) +
          metric('Стандартное отклонение', number(stability?.deviation)) + ratingMetric('Минимум',stability?.min) + ratingMetric('Максимум',stability?.max)) +
        panel('Оценки за сезон', metric('Матчи от 7,00 / 8,00 / 9,00', [summary.good, summary.great, summary.exceptional].join(' / ')) +
          metric('Доля матчей от 7,00', percent(summary.goodShare)) +
          ratingMetric('Лучшая серия из трёх', summary.peak3) + bestAndWorst(summary)) + comparison;
      return header + tabs + panel('Текущая форма', form?.mean != null ? ratingMetric('Средний рейтинг за период', form.mean, form.rated + ' / ' + form.target + ' оценок') +
          (form.complete ? '' : note('Неполная выборка.')) + metric('Разница со средним за сезон', signed(form.delta), '', emphasis(form.delta)) +
          (windows ? ratingMetric('Предыдущий сопоставимый период', windows.previous.mean, signed(windows.delta)) : '')
          : note('Недостаточно данных для выбранного периода.')) +
        (season.chronological ? appearances(newest.slice(0,3), 'Последние участия') : '') + history();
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
      const scopedPositions=state.player ? positions.filter(([id]) => id==='all'||season.byPlayer.get(state.player)?.some(row=>row.position===id)) : positions;
      const controls = '<div class="npr-controls">' + select('player', 'Профиль', [['', 'Таблица'], ...names], state.player) +
        select('scope', 'Позиция', scopedPositions, state.scope) +
        (!state.player ? select('rank', 'Рейтинг', [['season', 'Сезон'], ['form', 'Форма'], ['stability', 'Стабильность']], state.rank) : '') +
        (state.player || state.rank === 'form' ? select('period', 'Период', choices, state.period) + dateInputs : '') + '</div>';
      const scroll = root.querySelector('.npr-chart-scroll')?.scrollLeft ?? 0;
      root.innerHTML = panel('Рейтинг игроков', note('Опубликованных завершённых матчей · ' + season.matches.length) + controls +
        '<details><summary>Как рассчитывается рейтинг</summary><p>База 6,00 меняется по зарегистрированным действиям и позиции. Итог ограничен шкалой от 1 до 10.</p><p>Игровое время не регистрируется. Оценка относится к матчу и не рассчитывается за минуту или за 90 минут.</p></details>') +
        (state.player ? profile(periodOf(state)) : leaderboard(periodOf(state)));
      const chart = root.querySelector('.npr-chart-scroll');
      if (chart) chart.scrollLeft = scroll;
    }

    function openProfile(id) {
      if (!season?.byPlayer.has(id)) return;
      state.player = id;
      if (!season.byPlayer.get(id).some(row=>row.position===state.scope)) state.scope='all';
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
      if (field === 'rank') assets.writePreference('ratingType', state.rank);
      if (field === 'scope' && !state.player) assets.writePreference('ratingScope', state.scope);
      if (field === 'scope' || field === 'player') state.point = '';
      if (field === 'player' && state.player && !season?.byPlayer.get(state.player)?.some(row=>row.position===state.scope)) state.scope='all';
      if (state.other === state.player) state.other = '';
      render();
      root.querySelector('[data-npr-field="' + field + '"]')?.focus({ preventScroll: true });
    });
    root.addEventListener('click', event => {
      const action = event.target.closest('[data-npr-match],[data-npr-point],[data-npr-favorite],[data-profile-tab]');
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
        state.point = action.dataset.nprPoint;
        render();
        root.querySelector('[data-npr-point="' + CSS.escape(state.point) + '"]')?.focus({preventScroll:true});
      }
    });
    return { load, matchHTML, openProfile, matchScore: (id, player) => season?.byMatch.get(id)?.find(row => row.playerId === player)?.breakdown?.rating ?? null };
  }

  global.createNoNameNPRViewer = makeViewer;
})(globalThis);
