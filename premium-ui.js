(function (global) {
  'use strict';
  const paths = {
    send:'<path d="M3 10 21 3l-6 18-4-8-8-3m8 3L21 3"/>',clap:'<path d="M3 10h18v11H3zM3 10 2 6l18-4 1 4zM7 5l4 3m2-4 4 3"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M10 2h4l1 3 3-1 3 4-2 2v4l2 2-3 4-3-1-1 3h-4l-1-3-3 1-3-4 2-2v-4L3 8l3-4 3 1z"/>',
    ring:'<path d="M6 9a6 6 0 0 1 12 0q0 5 2 8H4q2-3 2-8M10 21h4M2 9q0-4 3-6M22 9q0-4-3-6"/>',
    award:'<path d="M18 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0M9 14l-2 8 5-3 5 3-2-8"/>',
    megaphone:'<path d="M3 10l17-6v15L3 14zM6 15l2 5h3l-1-4"/>',
    phone:'<path d="M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M11 18h2"/>',
    monitor:'<path d="M3 4h18v13H3zM12 17v4M8 21h8"/>',
    checked:'<path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l4 4 6-8"/>',
    trend:'<path d="m3 17 6-7 4 4 7-8m-5 0h5v5"/>',
    target:'<path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    pass:'<path d="M3 19 20 4m-9 0h9v9M4 10l4-4m3 14 5-5"/>',
    bolt:'<path d="M14 2 4 14h7l-1 8 10-13h-7z"/>',
    cut:'<path d="M4 6h6l4 12h6M4 18h4l2-4m4-4 2-4h5m-3-3 3 3-3 3"/>',
    wall:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 9h20M2 15h20M12 4v5m-5 0v6m10-6v6m-5 0v5"/>',
    dribble:'<path d="M3 20c0-7 18-3 18-10S5 10 5 4m-3 3 3-4 4 2"/><circle cx="17" cy="19" r="2"/>',
    hand:'<path d="M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-13 4l-4-7q1-3 5 1Z"/>',
    flame:'<path d="M12 22C2 21 3 11 8 8l1 5c4-3 4-7 2-11 12 7 12 19 1 20Z"/>',
    eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff:'<path d="m3 3 18 18M10 5c6-1 10 4 12 7l-3 4M6 6l-4 6s4 7 10 7c2 0 4-1 5-2"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m5 5h.01m4 0h.01m4 0h.01"/>',
    film:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14m10-14v14M3 10h4m-4 4h4m10-4h4m-4 4h4"/>',
    team:'<circle cx="9" cy="8" r="3"/><path d="M2 20v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1m0-16a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5v2"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    refresh:'<path d="M20 7v5h-5M4 17v-5h5m-4-4a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3"/>',
    share:'<path d="M12 15V3m-4 4 4-4 4 4M6 11H4v10h16V11h-2"/>',
    message:'<path d="M4 5h16v12H9l-5 4zm4 5h8m-8 3h6"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 7h.01M12 11v6"/>',
    person:'<circle cx="12" cy="8" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
    chart:'<path d="M4 19V5m0 14h16m-12-4v-3m4 3V8m4 7v-5"/>',
    ball:'<circle cx="12" cy="12" r="9"/><path d="m12 8 4 3-2 5h-4l-2-5 4-3m0 0V3m4 8 4-2m-6 7 3 4m-7-4-3 4m1-9L4 9"/>',
    trophy:'<path d="M8 4h8v6a4 4 0 0 1-8 0V4Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8"/>',
    video:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
    home:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',
    settings:'<path d="M5 6h14M5 12h14M5 18h14"/><path stroke-width="3" d="M8 6h.01M16 12h.01M10 18h.01"/>',
    wallet:'<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M21 11h-5a2 2 0 0 0 0 4h5M5 6V4h13"/>',
    leave:'<path d="M11 5H5v14h6m-2-7h11m-4-4 4 4-4 4"/>',
    next:'<path d="m9 6 6 6-6 6"/>',
    back:'<path d="m14 6-6 6 6 6"/>',
    down:'<path d="m6 9 6 6 6-6"/>',
    up:'<path d="m6 15 6-6 6 6"/>',
    play:'<path d="m8 5 12 7-12 7V5z"/>',
    'trending-up':'<path d="m3 17 6-6 4 4 7-7"/><path d="M14 8h6v6"/>',
    'trending-down':'<path d="m3 7 6 6 4-4 7 7"/><path d="M14 16h6v-6"/>',
    'handshake':'<path d="M2.5 12.5 6 6l3 1.5-3.5 6.5z"/><path d="M21.5 12.5 18 6l-3 1.5 3.5 6.5z"/><path d="m9 7.5 3-.8 3 1"/><path d="m15 8-2.2-.5-3.5 3.1a1.2 1.2 0 0 0 1.6 1.8l1.5-1.1 4.7 4.2a1.2 1.2 0 0 1-1.6 1.8l-3-2.6"/><path d="m5.5 14 4.8 4.8a1.2 1.2 0 0 0 1.7-1.7m0 0 1.3 1.2a1.2 1.2 0 0 0 1.7-1.7m2-1.3 1.5-1.3"/>',
    'shield-check':'<path d="M12 22c3.5-1.6 7-4.9 7-10V5l-7-3-7 3v7c0 5.1 3.5 8.4 7 10Z"/><path d="m9 12 2 2 4-4"/>',
    card:'<rect x="7" y="4" width="10" height="16" rx="2"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon = key => '<svg class="premium-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[key]+'</svg>';
  const empty = (key,title,detail='') => '<div class="premium-empty">'+icon(key)+'<div><strong>'+escape(title)+'</strong>'+
    (detail?'<p>'+escape(detail)+'</p>':'')+'</div></div>';
  const skeleton = (label,kind='rows') => '<div class="premium-loading" role="status" aria-label="'+escape(label)+'"><div class="skeleton-'+kind+'" aria-hidden="true"><i></i><i></i><i></i></div></div>';
  const signed = value => value == null ? '—' : (value>0?'+':'')+String(value).replace('-','−');
  const percent = value => value == null ? '—' : global.NoNameNPR.formatPercent(value).replace(/,(\d)0%$/, ',$1%').replace(/,0%$/, '%');
  const goalLegend = '<div class="timing-legend"><span class="timing-home">NoName</span><span class="timing-away">Соперники</span></div>';

  function timing(analysis, mode) {
    const n=global.NoNameNPR, coverage=n.goalCoverage(analysis), data=analysis.timing;
    if(!coverage.complete&&!coverage.known)return empty('clock','Аналитика по минутам пока недоступна','Для графика нужны подтверждённые минуты голов.');
    const counts=row=>n.timedGoalCounts(row,coverage.complete);
    const values=[['Забито',data.total.home,'home'],['Пропущено',data.total.away,'away'],
      ['Баланс',signed(data.total.home-data.total.away),data.total.home>data.total.away?'win':data.total.home<data.total.away?'loss':'draw']];
    const intervalMax=Math.max(1,...data.intervals.flatMap(row=>mode==='balance'?[Math.abs(row.home-row.away)]:[row.home,row.away]));
    const halfMax=Math.max(1,...data.halves.flatMap(row=>[row.home,row.away]));
    const labels={compare:'Забито / пропущено',home:'Забитые',away:'Пропущенные',balance:'Баланс'};
    const names={home:'Забито',away:'Пропущено',balance:'Баланс'};
    const rail=(value,max)=>'<span class="timing-rail" aria-hidden="true"><i style="width:'+(value==null?0:Math.abs(value)/max*100)+'%"></i></span>';
    const lane=(side,value)=>'<div class="timing-lane timing-'+side+'"><span class="sr-only">'+names[side]+'</span>'+rail(value,intervalMax)+'<b>'+
      (side==='balance'?signed(value):value??'—')+'</b></div>';
    const modeSides=mode==='compare'?['home','away']:[mode];
    const hero='<div class="timing-kpis">'+values.map(([label,value,tone])=>'<div class="timing-kpi timing-'+tone+'"><b>'+value+'</b><span>'+label+'</span></div>').join('')+'</div>';
    const warning=coverage.complete?'':'<p class="timing-warning">Аналитика построена на неполных данных</p><p class="muted timing-source">Итоги выше — по счетам матчей. График учитывает подтверждённые минуты.</p>';
    const options=Object.entries(labels).map(([id,label])=>'<option value="'+id+'"'+(mode===id?' selected':'')+'>'+label+'</option>').join('');
    const peaks=coverage.complete?data.peakHome:[];
    const chart='<section class="panel timing-chart"><div class="timing-head"><h3>Голы по отрезкам</h3><select id="timingMode" aria-label="Показатель">'+options+'</select></div>'+
      (mode==='compare'?goalLegend:'')+
      '<ol class="timing-intervals">'+data.intervals.map(row=>{
        const values=counts(row);
        return '<li'+(peaks.includes(row.label)?' class="timing-peak"':'')+'><span>'+escape(row.label)+'</span><div>'+modeSides.map(side=>lane(side,values[side])).join('')+'</div></li>';
      }).join('')+'</ol>'+
      (peaks.length?'<p class="muted timing-note">Больше всего голов NoName · '+escape(peaks.join(', '))+' мин</p>':'')+'</section>';
    const halves='<section class="panel timing-comparison"><h3>Сравнение таймов</h3>'+goalLegend+'<div class="timing-halves">'+data.halves.map((row,index)=>{
      const {home,away,balance}=counts(row);
      return '<section class="timing-half"><h3>'+escape(row.label)+'</h3><span class="muted">'+(index?'26–50':'1–25')+' мин</span><dl>'+
        '<div class="timing-home"><dt>Забито</dt><dd>'+(home??'—')+'</dd>'+rail(home,halfMax)+'</div>'+
        '<div class="timing-away"><dt>Пропущено</dt><dd>'+(away??'—')+'</dd>'+rail(away,halfMax)+'</div>'+
        '<div><dt>Баланс</dt><dd class="'+(balance>0?'win':balance<0?'loss':'draw')+'">'+signed(balance)+'</dd></div></dl></section>';
    }).join('')+'</div>'+
      (coverage.complete&&data.total.home>0?'<p class="muted timing-note"><strong>'+percent(100*data.halves[1].home/data.total.home)+' голов во втором тайме</strong><br>'+data.halves[1].home+' из '+data.total.home+' · '+n.gamesLabel(analysis.count)+'</p>':'')+'</section>';
    return hero+warning+chart+halves;
  }

  function scenarios(analysis) {
    const s=analysis.scenarios;
    if(!s.complete)return empty('chart','Сценарии пока недоступны','Для сценариев нужны полные данные о минутах голов.');
    const records=analysis.matches.map(row=>({match:row.match,rule:global.NoNameNPR.analyseGoalScenarios(row)})).filter(row=>row.rule);
    const leads=records.filter(row=>row.rule.led);
    const indicators=[
      ['trending-up','Камбэки',s.comebacks,'comeback','Уступали по ходу матча и победили'],
      ['trending-down','Упущенные победы',s.droppedWins,'droppedWin','Вели в счёте, но не победили'],
      ['handshake','Спасённые ничьи',s.rescuedDraws,'rescuedDraw','Уступали по ходу матча и сыграли вничью'],
      ['shield-check','Удержание преимущества',percent(s.holdLeadRate),'led','Победы среди матчей, в которых NoName выходил вперёд'],
    ];
    const plotted=s.homeFirst+s.awayFirst;
    const ring=plotted?'<div class="scenario-ring" style="--home-share:'+s.homeFirst/plotted*100+'%" aria-hidden="true"><b>'+plotted+'</b></div>':'';
    const side=(label,count,wins,tone)=>'<div class="first-goal-row"><b class="'+tone+'">'+label+'</b><span>'+global.NoNameNPR.gamesLabel(count)+' · '+wins+' '+({one:'победа',few:'победы',many:'побед'}[new Intl.PluralRules('ru').select(wins)])+' NoName</span></div>';
    const tiles=indicators.map(([key,label,value,rule,reason])=>{
      const list=records.filter(row=>row.rule[rule]);
      const fraction=rule==='led'&&leads.length?'<small>'+leads.filter(row=>row.rule.won).length+' из '+leads.length+'</small>':'';
      return '<details class="kpi scenario-'+key+'"><summary>'+icon(key)+'<b>'+value+'</b><span>'+label+'</span>'+fraction+'</summary><p>'+reason+'</p>'+
        list.map(({match,rule:result})=>'<button data-scenario="'+escape(match.id)+'">'+escape(match.opponent)+' · '+match.home_score+':'+match.away_score+'<small>'+escape(match.match_date?.slice(0,10).split('-').reverse().join('.'))+' · '+(rule==='led'?(result.won?'Удержали победу':'Не победили'):reason)+'</small></button>').join('')+'</details>';
    }).join('');
    return '<section class="panel"><h3>Сценарии матчей</h3><div class="scenario-kpis">'+
      tiles+'</div></section>'+
      '<section class="panel"><h3>Кто забил первым</h3><div class="first-goal-layout">'+ring+'<div>'+
      side('NoName',s.homeFirst,s.winAfterFirst,'timing-home')+side('Соперники',s.awayFirst,s.winAfterConcedingFirst,'timing-away')+'</div></div>'+
      (s.unknownFirst?'<p class="muted timing-note">Матчи без голов или с неизвестным первым голом · '+s.unknownFirst+'</p>':'')+
      (s.complete<analysis.count?'<p class="timing-warning">Сценарии доступны для '+s.complete+' из '+analysis.count+' матчей.</p>':'')+'</section>';
  }
  const awards={
    'Лучший бомбардир':['ball','гол.'],'Лучший ассистент':['pass','ГП'],'Самый результативный':['bolt','Г + ГП'],
    'Мастер отбора':['shield-check','отб.'],'Мастер перехвата':['cut','перехв.'],'Стена обороны':['wall','блок.'],
    'Лучший дриблёр':['dribble','обв.'],'Лидер по сейвам':['hand','сейв.'],'Самый стабильный участник':['calendar','матч.'],
    'Лучшая голевая серия':['flame','матч.'],'Лучшая результативная серия':['trending-up','матч.']
  };
  function awardHeading(label,value){
    const [key,unit]=awards[label]||['trophy',''];
    return '<h3 class="award-title">'+icon(key)+'<span>'+escape(label==='Самый стабильный участник'?'Лидер по участиям':label)+'</span><b>'+escape(value)+' <small>'+unit+'</small></b></h3>';
  }
  function fold(label,body,style='panel'){
    const key=({'Передачи':'pass','Атака':'ball','Оборона':'shield-check','Дисциплина':'card','Вратари':'hand','Вратарская статистика':'hand'})[label]||'chart';
    return '<details class="fold '+style+'"><summary>'+icon(key)+escape(label)+'</summary>'+body+'</details>';
  }
  global.NoNamePresentation={icon,fold,awardHeading,empty,skeleton,timing,scenarios,percent};
})(globalThis);
