(function (global) {
  'use strict';
  const defaults = ['last','form','season','ratings','leaders','awards'];
  const blocks = [
    ['last','Последний матч'], ['form','Форма команды'], ['season','Итоги сезона'],
    ['ratingLeader','Лидер сезона'], ['leaders','Лидеры сезона'], ['minutes','Минутная аналитика'],
    ['awards','Зал славы'], ['ratings','Общий рейтинг'], ['records','Рекорды результативности за матч'],
    ['favorite','Избранный футболист'], ['latestVideos','Последние видео'],
    ['myProfile','Мой профиль'], ['myLastMatch','Мой последний матч'], ['myRating','Моя динамика'],
  ];
  const date = new Intl.DateTimeFormat('ru-RU', { dateStyle:'medium', timeZone:'UTC' });
  function make(tag, label, style) {
    const node = document.createElement(tag);
    if (label != null) node.textContent = label;
    if (style) node.className = style;
    return node;
  }
  function button(label, action, style) {
    const node = make('button', label, style);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }
  function metric(label, value, color) {
    const number = make('b', value ?? '—');
    if (color) number.style.color = color;
    const row = make('div', null, 'analytical-row');
    row.append(make('span', label), number);
    return row;
  }
  function seasonTiles(analysis){
    const tiles = make('div', null, 'grid kpis home-kpis');
    for (const [label, value] of [
      ['Матчи',analysis.count], ['Процент побед',global.NoNamePresentation.percent(analysis.winRate)],
      ['Забито / пропущено',analysis.scored+':'+analysis.conceded],
      ['Разница голов',(analysis.difference>0?'+':analysis.difference<0?'−':'')+Math.abs(analysis.difference)],
      ['В / Н / П',analysis.wins+' / '+analysis.draws+' / '+analysis.losses],
      ['Передачи',analysis.teamMatches===analysis.count?analysis.totals.passes:'—'],
    ]) {
      const tile = make('div', null, 'kpi');
      if(label==='Разница голов')tile.classList.add(analysis.difference>0?'win':analysis.difference<0?'loss':'draw');
      if(label==='В / Н / П')tile.setAttribute('aria-label','Победы / ничьи / поражения · '+value);
      tile.append(make('b', value), make('span', label));
      tiles.append(tile);
    }
    return tiles;
  }
  function connect(root, {openMatch, openPlayer, openAnalytics, crest, portrait, loadVideos}) {
    const n = global.NoNameNPR;
    const ui = global.NoNamePresentation;
    const favorite = root.querySelector('#favoriteHome');
    const labels = new Map(blocks);
    const note = value => make('p', value, 'muted');
    const actionRow = (label, action) => {
      const row = button(label, action, 'home-action');
      row.insertAdjacentHTML('beforeend', ui.icon('next'));
      return row;
    };
    const counted = (count, words) => count + ' ' + words[new Intl.PluralRules('ru').select(count)];
    const score = match => match.home_score + ':' + match.away_score;
    const profile = (name, value, id, rank) => {
      const link = button(null, () => openPlayer(id), 'home-row');
      if (rank != null) link.append(make('span', rank, 'home-rank'));
      const photo = make('span', null, 'home-portrait');
      photo.innerHTML = portrait(id) || ui.icon('person');
      link.append(photo, metric(name, n.formatNPR(value), n.getNPRColor(value)));
      return link;
    };
    const result = match => match.home_score > match.away_score ? ['В','Победа','win']
      : match.home_score < match.away_score ? ['П','Поражение','loss'] : ['Н','Ничья','draw'];
    function matchButton(match, compact) {
      const [letter, label, tone] = result(match);
      const link = button(null, () => openMatch(match.id), compact ? 'home-form-game' : 'home-row');
      link.dataset.homeMatch = match.id;
      link.setAttribute('aria-label', match.opponent + '. ' + label + ', ' + score(match));
      if (compact) {
        link.append(make('b', letter, tone), make('small', score(match), 'muted'));
      } else {
        link.innerHTML = crest(match);
        const detail = make('span', null, 'home-match-detail');
        const day = Date.parse(match.match_date ?? '');
        detail.append(make('b', 'NoName — '+match.opponent),
          make('small', [Number.isFinite(day) && date.format(day), label].filter(Boolean).join(' · '), 'muted'));
        link.append(detail, make('strong', score(match), tone));
      }
      return link;
    }
    function lastMatch(match) {
      const [,label,tone]=result(match);
      const day=Date.parse(match.match_date??'');
      const info=make('div',null,'home-hero-meta');
      if(Number.isFinite(day)){
        const time=make('time',date.format(day));
        time.dateTime=match.match_date.slice(0,10);
        info.append(time);
      }
      info.append(make('span',label,'home-result '+tone));
      const link=button(null,()=>openMatch(match.id),'home-scoreboard');
      link.dataset.homeMatch=match.id;
      link.setAttribute('aria-label','Обзор матча · NoName — '+match.opponent+' · '+score(match));
      const matchup=make('span',null,'home-score-grid');
      const team=(name,image)=>{
        const side=make('span',null,'home-side');
        const mark=make('span',null,'home-crest');
        mark.innerHTML=image;
        side.append(mark,make('span',name));
        return side;
      };
      matchup.append(team('NoName','<img src="./icons/noname-mark.png" alt="" width="44" height="44">'),
        make('strong',score(match),'home-score '+tone),team(match.opponent,crest(match)));
      const action=make('span','Обзор матча','home-score-link');
      action.insertAdjacentHTML('beforeend',ui.icon('next'));
      link.append(matchup,action);
      const fragment=document.createDocumentFragment();
      fragment.append(info,link);
      return fragment;
    }

    function render({analysis, source, season, enabled, playerId}) {
      const active = enabled ?? (playerId ? defaults : [...defaults, 'favorite']);
      const panels = [];
      const panel = id => {
        const node = make('section', null, 'panel home-block');
        node.dataset.homeBlock = id;
        node.append(make('h2', labels.get(id)));
        panels.push(node);
        return node;
      };
      const awards = analysis?.count && (active.includes('leaders') || active.includes('awards')) ? n.clubAchievements(source) : [];
      const ratings = season && (active.includes('ratings') || active.includes('ratingLeader')) ? n.calculateRanking(season,'all').main : [];
      const needsHistories = active.includes('records') || playerId && active.some(id => id.startsWith('my'));
      const histories = analysis?.count && needsHistories ? n.buildPlayerHistories(source).players : [];
      const player = histories.find(row => row.id === playerId);
      const appearances = playerId ? season?.byPlayer.get(playerId) ?? [] : [];
      const latest = analysis?.recent.at(-1);
      favorite.classList.toggle('club-preference-hidden', !active.includes('favorite'));
      for (const id of active) {
        if (id === 'favorite') { panels.push(favorite); continue; }
        if (id === 'latestVideos') { panel(id).hidden = true; continue; }
        if (!analysis?.count) continue;
        if (id === 'last' || id === 'form') {
          const block = panel(id);
          if (!latest) {
            block.append(note('Для выбора последних матчей нужен подтверждённый порядок игр.'));
          } else if (id === 'last') {
            block.append(lastMatch(latest));
          } else {
            const form = make('div', null, 'home-form');
            form.append(...analysis.recent.map(match => matchButton(match, true)));
            block.append(form);
            const completed=analysis.matches.map(row=>row.match).reverse();
            let streak=0;
            const tone=result(completed[0])[2];
            if(tone==='draw'){
              for(const match of completed){if(result(match)[2]==='loss')break;streak++;}
              if(streak>1)block.append(make('p',n.gamesLabel(streak)+' без поражений','home-streak muted'));
            }else{
              for(const match of completed){if(result(match)[2]!==tone)break;streak++;}
              const words=tone==='win'?{one:'победа',few:'победы',many:'побед',other:'победы'}:
                {one:'поражение',few:'поражения',many:'поражений',other:'поражения'};
              if(streak>1)block.append(make('p',counted(streak,words)+' подряд','home-streak '+tone));
            }
          }
        } else if (id === 'season') {
          const tiles=seasonTiles(analysis);
          tiles.id='seasonKpis';
          panel(id).append(tiles);
        } else if (id === 'ratings' || id === 'ratingLeader') {
          const block = panel(id);
          const leaders = ratings.filter(row => row.rank <= (id === 'ratings' ? 3 : 1));
          if (!leaders.length) block.append(note('Пока нет игроков с местом в рейтинге.'));
          block.append(...leaders.map(row => profile(row.name,row.mean,row.id,row.rank)),
            actionRow('Открыть общую таблицу', () => openAnalytics('ratings')));
        } else if (id === 'leaders') {
          const block = panel(id);
          const leaders = awards.filter(row => ['Лучший бомбардир','Лучший ассистент','Мастер отбора'].includes(row.label));
          if (!leaders.length) block.append(note('Подтверждённых достижений пока нет.'));
          for (const row of leaders) {
            const group=make('div',null,'home-leader');
            group.innerHTML=ui.awardHeading(row.label,row.value);
            for(const player of row.winners){
              const entry=button(null,()=>openPlayer(player.id),'home-leader-player');
              entry.innerHTML=portrait(player.id)||ui.icon('person');
              entry.append(make('span',player.name));
              group.append(entry);
            }
            block.append(group);
          }
          block.append(actionRow('Все лидеры сезона',()=>openAnalytics('awards')));
        } else if (id === 'awards') {
          const link=button(null,()=>openAnalytics('awards'),'home-awards-link');
          link.innerHTML=ui.icon('trophy');
          link.append(make('span',counted(awards.length,{one:'достижение',few:'достижения',many:'достижений',other:'достижения'})+' сезона'));
          link.insertAdjacentHTML('beforeend',ui.icon('next'));
          link.setAttribute('aria-label','Открыть зал славы · '+awards.length+' достижений');
          panel(id).append(link);
        } else if (id === 'minutes') {
          const {home,away} = analysis.timing.total;
          panel(id).append(metric('Забито / пропущено',home+' / '+away),
            button('Открыть анализ по минутам', () => openAnalytics('timing'),'home-action'));
        } else if (id === 'records') {
          const best = histories.flatMap(player => n.personalRecords(n.summarizePlayer(player))
            .filter(row => row.label === 'Результативные действия').map(row => ({...row,player})))
            .sort((a,b) => b.value-a.value).slice(0,3);
          const block = panel(id);
          if (!best.length) block.append(note('Подтверждённых рекордов пока нет.'));
          for (const row of best) block.append(button(row.player.name+' · '+row.value, () => openMatch(row.matches[0].id)));
        } else if (playerId && id === 'myProfile') {
          const name = season?.players.get(playerId);
          if (!name) continue;
          const standing = n.nprStandings(season,'all').get(playerId);
          const summary = player && n.summarizePlayer(player);
          const complete = summary?.count && summary.reported === summary.count;
          panel(id).append(profile(name,standing?.mean,playerId), metric('Место в рейтинге',standing?.rank),
            metric('Матчи · участие',(summary?.count ?? 0)+' · '+ui.percent(n.percent(summary?.count ?? 0,analysis.count))),
            metric('Голы',complete ? summary.totals.goals : '—'), metric('Голевые передачи',complete ? summary.totals.assists : '—'));
        } else if (playerId && id === 'myLastMatch') {
          const block = panel(id);
          const row = season?.chronological ? appearances.at(-1) : null;
          if (!row) block.append(note(appearances.length ? 'Порядок матчей не подтверждён.' : 'В этом сезоне участий пока нет.'));
          else {
            const stat = player?.appearances.find(entry => entry.match.id===row.match.id)?.stat;
            block.append(matchButton(row.match,false), note(n.NPR_LABELS[row.position]),
              metric('Рейтинг за матч',n.formatNPR(row.breakdown?.rating),n.getNPRColor(row.breakdown?.rating)),
              metric('Голы · передачи',stat ? stat.goals+' · '+stat.assists : '—'));
          }
        } else if (playerId && id === 'myRating') {
          const block = panel(id);
          if (!season?.chronological && appearances.length) block.append(note('Для динамики нужен подтверждённый порядок игр.'));
          if (season?.chronological) for (const row of appearances.slice(-5)) {
            block.append(metric(row.match.opponent,n.formatNPR(row.breakdown?.rating),n.getNPRColor(row.breakdown?.rating)));
          }
          const form = n.calculateRollingForm(appearances,{last:5},season?.chronological ?? false);
          const history = season ? n.calculateRatingHistory(season,playerId,'all') : [];
          const delta = history.length>1 ? history.at(-1).mean-history.at(-2).mean : null;
          block.append(metric('Текущая форма',n.formatNPR(form?.mean)),
            metric('Изменение среднего',delta==null ? '—' : (delta>0 ? '+' : '')+n.formatNumber(delta,2)),
            button('Открыть профиль', () => openPlayer(playerId)));
        }
      }
      if (!panels.includes(favorite)) panels.push(favorite);
      root.replaceChildren(...panels);
      const videos = root.querySelector('[data-home-block="latestVideos"]');
      if (videos) void loadVideos(videos);
    }
    return {render};
  }
  global.NoNameHome = {defaults, blocks, connect, seasonTiles};
})(globalThis);
