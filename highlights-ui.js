(function (global) {
  'use strict';
  const labels = { goal_noname: 'Гол NoName', goal_opponent: 'Гол соперника', missed_chance: 'Нереализованный момент', yellow_card: 'Жёлтая карточка', red_card: 'Красная карточка' };
  const make = (name, value, style) => {
    const node = document.createElement(name);
    if (value) node.textContent = value;
    if (style) node.className = style;
    return node;
  };
  const button = (label, action) => {
    const node = make('button', label);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

  function connect(base, key, getContext) {
    const state = new Map();
    const httpsUrl = value => {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Ссылка на видео недоступна.');
      return url.href;
    };
    async function request(path, body) {
      const response = await (global.NoNameNetwork?.request??fetch)(base + path, { method: 'POST', headers: {
        apikey: key, 'content-type': 'application/json', accept: 'application/json',
      }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000), cache: 'no-store' });
      if (!response.ok) throw new Error('Видео сейчас недоступно.');
      return response.json();
    }
    const catalogue = filter => request('/rest/v1/rpc/highlights_videos', filter);
    const media = async (id, action, filename) => {
      if (!uuid.test(id)) throw new Error('Видеозапись не найдена.');
      return httpsUrl((await request('/functions/v1/highlights-media', { id, action, filename })).url);
    };
    const closeOnBack = new Set();
    function modal(title, trackHistory = false) {
      const dialog = make('dialog', '', 'hl-dialog');
      const body = make('div', '', 'hl-dialog-body');
      const header = make('div', '', 'hl-heading');
      const heading = make('h2', title);
      heading.id = 'hl-' + Math.random().toString(36).slice(2);
      dialog.setAttribute('aria-labelledby', heading.id);
      const close = button('', () => dialog.close());
      close.className = 'hl-close';
      close.setAttribute('aria-label', 'Закрыть');
      close.title = 'Закрыть';
      close.innerHTML = NoNamePresentation.icon('close');
      header.append(heading, close);
      body.append(header);
      dialog.append(body);
      document.body.append(dialog);
      if (trackHistory) history.pushState({...history.state,highlightPlaying:true},'',location.href);
      dialog.addEventListener('close', () => {
        closeOnBack.delete(dialog);
        dialog.remove();
        if (trackHistory && history.state?.highlightPlaying) history.back();
      }, { once: true });
      closeOnBack.add(dialog);
      dialog.showModal();
      return { dialog, body };
    }
    let playing;
    async function openClip(clip, sequence = [], trackHistory = false) {
      playing?.close();
      const { dialog, body } = modal(clip.title || 'Видео момента', trackHistory);
      playing = dialog;
      const video = make('video', '', 'hl-video');
      video.controls = true;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';
      video.preload = 'metadata';
      const notice = make('p', '', 'muted');
      notice.setAttribute('role','status');
      const actionRow = make('div', '', 'clean-filters');
      const material = clip.kind === 'review' || clip.kind === 'player';
      let revision = 0;
      const setMedia = async () => {
        const generation = ++revision;
        notice.textContent = 'Загрузка видео…';
        try {
          const url = await media(clip.id, material ? 'studio_material_play' : 'play');
          if (!dialog.open || generation !== revision) return;
          video.src = url;
          notice.textContent = '';
        } catch (error) { if (dialog.open && generation === revision) notice.textContent = error.message; }
      };
      actionRow.append(
        button('Повторить загрузку', () => { void setMedia(); }),
        button('Скачать', async () => {
          try {
            const url = await media(clip.id, material ? 'studio_material_download' : 'download', ['NoName', clip.opponent, labels[clip.kind], clip.minute == null ? null : clip.minute + 'мин'].filter(Boolean).join('-'));
            if (dialog.open) { const anchor = make('a'); anchor.href = url; anchor.download = ''; anchor.click(); }
          } catch (error) { notice.textContent = error.message; }
        }),
      );
      if (!material) actionRow.append(button('Поделиться ссылкой', async () => {
          const url = new URL(location.pathname, location.origin);
          url.searchParams.set('video', clip.id);
          try {
            if (navigator.share) await navigator.share({ title: clip.title, url: url.href });
            else { await navigator.clipboard.writeText(url.href); notice.textContent = 'Ссылка скопирована.'; }
          } catch (error) { if (error.name !== 'AbortError') notice.textContent = 'Скопировать ссылку не удалось.'; }
        }));
      if (!material && uuid.test(clip.match_id)) {
        const url = new URL(location.pathname, location.origin);
        url.searchParams.set('match',clip.match_id);
        url.searchParams.set('view','events');
        if (/^[\w-]{1,100}$/.test(clip.season_id??'')) url.searchParams.set('season',clip.season_id);
        const link=make('a','К событиям матча','hl-match-link');
        link.href=url.href;
        actionRow.append(link);
      }
      const current = sequence.findIndex(item => item.id === clip.id);
      if (current > 0) actionRow.append(button('Предыдущее видео', () => { void openClip(sequence[current - 1], sequence); }));
      if (current >= 0 && current + 1 < sequence.length) actionRow.append(button('Следующее видео', () => { void openClip(sequence[current + 1], sequence); }));
      body.append(video, notice, actionRow);
      video.addEventListener('error', () => { if (dialog.open) notice.textContent = 'Воспроизведение прервалось. Повтори загрузку.'; });
      const pause = () => { if (document.hidden) video.pause(); };
      document.addEventListener('visibilitychange', pause);
      dialog.addEventListener('close', () => {
        ++revision;
        document.removeEventListener('visibilitychange', pause);
        video.pause(); video.removeAttribute('src'); video.load();
        if (playing === dialog) playing = undefined;
      }, { once: true });
      await setMedia();
    }

    const observer = new IntersectionObserver(items => {
      for (const { target, isIntersecting } of items) {
        if (!target.isConnected){observer.unobserve(target);continue;}
        if (!isIntersecting) continue;
        observer.unobserve(target);
        void media(target.dataset.clip, 'thumbnail').then(url => {
          if (target.isConnected) { const image = target.querySelector('img'); image.onload=()=>{image.hidden=false;}; image.src = url; }
        }).catch(() => {});
      }
    }, { rootMargin: '100px' });
    function card(clip, sequence = () => []) {
      const box = make('article', '', 'hl-card');
      const studio=clip.kind==='review'||clip.kind==='player';
      const secs=Number.isFinite(clip.duration_ms)&&clip.duration_ms>0?Math.round(clip.duration_ms/1000):null;
      const duration=secs==null?'':String(Math.floor(secs/60)).padStart(studio?2:1,'0')+':'+String(secs%60).padStart(2,'0');
      const title=(clip.minute==null?'':clip.minute+'′ · ')+(labels[clip.kind]??clip.title??'Видео');
      const thumbnail=button('',()=>void openClip(clip,sequence(),studio));
      thumbnail.className='hl-thumb';
      thumbnail.setAttribute('aria-label',(studio?'':'Смотреть видео · ')+title+(duration?' · '+duration:''));
      thumbnail.innerHTML=NoNamePresentation.icon('play');
      if(duration)thumbnail.append(make('span',duration,'hl-time'));
      if (clip.has_thumbnail) {
        const img = make('img');
        img.alt = '';
        img.hidden = true;
        img.addEventListener('error',()=>{img.hidden=true;});
        // The intersection observer requests the signed thumbnail only when visible.
        img.loading = 'eager';
        thumbnail.dataset.clip = clip.id;
        thumbnail.append(img);
        observer.observe(thumbnail);
      }
      box.append(thumbnail,make('strong',title));
      for(const line of [[clip.player_name,clip.assist_name&&'ГП · '+clip.assist_name],
        [clip.opponent,clip.match_date&&new Date(clip.match_date).toLocaleDateString('ru-RU')]]){
        const text=line.filter(Boolean).join(' · ');
        if(text)box.append(make('small',text));
      }
      return box;
    }

    function select(label, options) {
      const wrapper = make('label', label);
      const field = make('select');
      for (const [value, name] of options) {
        const item = make('option', name); item.value = value; field.append(item);
      }
      wrapper.append(field);
      return { wrapper, field };
    }
    function library(root, options = {}) {
      const generation = { current: 0 };
      const { seasons, matches, players } = getContext();
      const filters = make('div', '', 'hl-filters');
      const cards = make('div', '', 'hl-grid');
      const feedback = make('div', '', 'muted');
      feedback.setAttribute('role','status');
      const season = select('Сезон', [['', 'Все сезоны'], ...seasons.map(row => [row.id, row.title])]);
      const match = select('Матч', [['', 'Все матчи'], ...matches.map(row => [row.id, row.opponent])]);
      const player = select('Футболист', [['', 'Все игроки'], ...players.map(row => [row.id, row.name])]);
      const kind = options.player ? select('Участие', [['', 'Все моменты'], ['scorer', 'Голы'], ['assist', 'Голевые передачи'], ['missed', 'Нереализованные моменты']]) :
        select('Тип события', [['', 'Все моменты'], ...Object.entries(labels)]);
      const sort = select('Сортировка', options.match ? [['minute','По минуте'], ['added','По дате добавления']] :
        [['match_date','По дате матча'], ['added','По дате добавления']]);
      const term = make('input');
      term.type = 'search';
      term.placeholder = 'Соперник или футболист';
      term.maxLength = 100;
      term.setAttribute('aria-label','Поиск видео');
      const minute = make('input');
      minute.type = 'number';
      minute.min = '0';
      minute.max = '100';
      minute.placeholder = 'Минута';
      minute.setAttribute('aria-label','Минута события');
      season.field.value = options.season ?? '';
      if (!options.match) filters.append(season.wrapper, match.wrapper);
      if (!options.player && !options.match) filters.append(player.wrapper);
      const search=make('label','','hl-search');
      search.innerHTML=NoNamePresentation.icon('search');search.append(term);
      const details=make('details','','hl-options'),summary=make('summary');
      details.append(summary,filters);
      const quick=make('div','','hl-quick');
      let category='',timer;
      const choose=key=>{
        category=key;
        for(const item of quick.children)item.setAttribute('aria-pressed',String(item.dataset.key===key));
      };
      const visible=item=>!category||item.kind?.startsWith(category)||item.kind?.endsWith(category);
      function filterCards(){
        const selected=listed.filter(visible);
        Array.from(cards.children).forEach((node,index)=>{node.hidden=!visible(listed[index]);});
        feedback.innerHTML=selected.length?'':NoNamePresentation.empty('video',more.hidden?'Видео пока нет':'На этой странице совпадений нет',more.hidden?'Попробуй изменить фильтры.':'Загрузи следующие видео.');
      }
      for(const [key,text] of [['','Все'],['goal_','Голы'],['missed_chance','Моменты'],['_card','Карточки']]){
        const control=button(text,()=>{choose(key);filterCards();});
        control.dataset.key=key;quick.append(control);
      }
      choose('');
      const reset=button('Сбросить',()=>{
        for(const field of filters.querySelectorAll('select'))field.selectedIndex=0;
        minute.value=term.value='';choose('');void read();
      });
      filters.append(kind.wrapper,sort.wrapper,minute,reset);
      const debounce=()=>{clearTimeout(timer);generation.current++;timer=setTimeout(()=>void read(),350);};
      for(const input of [minute,term]){
        input.addEventListener('input',debounce);
        input.addEventListener('keydown',e=>{if(e.key==='Enter')void read();});
      }
      let cursor;
      let listed = [];
      const more = button('Загрузить ещё', () => { void read(cursor); });
      more.hidden = true;
      async function read(after) {
        clearTimeout(timer);
        if(!root.isConnected)return;
        const count=[match.field.value,player.field.value,kind.field.value,sort.field.selectedIndex,minute.value].filter(Boolean).length;
        summary.textContent='Фильтры · '+(season.field.selectedOptions[0]?.textContent||'Все сезоны')+(count?' · +'+count:'');
        const requestId = ++generation.current;
        if (!after) { cards.replaceChildren(); cursor = undefined; listed = []; }
        feedback.innerHTML = NoNamePresentation.skeleton('Загрузка видео');
        more.hidden = true;
        try {
          const result = await catalogue({
            p_match: options.match || match.field.value || undefined,
            p_player: options.player || player.field.value || undefined,
            p_season: season.field.value || undefined,
            p_kind: options.player ? undefined : kind.field.value || undefined,
            p_participation: options.player ? kind.field.value || undefined : undefined,
            p_sort: sort.field.value, p_search: term.value.trim() || undefined,
            p_minute: minute.value === '' ? undefined : Number(minute.value),
            p_before: after?.sort_key, p_before_id: after?.id,
          });
          if (requestId !== generation.current || !root.isConnected) return;
          listed = [...listed, ...result];
          cards.append(...result.map(item=>card(item,()=>listed.filter(visible))));
          cursor = result.at(-1);
          more.hidden = result.length !== 25;
          filterCards();
        } catch (error) {
          if (root.isConnected && requestId === generation.current) {
            feedback.textContent = error.message;
            feedback.append(button('Повторить', () => { void read(after); }));
          }
        }
      }
      [season, match, player, kind, sort].forEach(control => control.field.addEventListener('change', () => { void read(); }));
      root.replaceChildren(search,details,quick,feedback,cards,more);
      void read();
      return () => { if(root.isConnected&&!cards.children.length)void read(); };
    }
    const openLibrary = options => {
      const { body, dialog } = modal(options.match ? 'Все видео матча' : 'NoName Highlights');
      const root = make('div');
      body.append(root);
      const refresh = library(root, options);
      global.addEventListener('online',refresh);
      dialog.addEventListener('close',()=>global.removeEventListener('online',refresh),{once:true});
    };
    async function loadLatest(root) {
      try {
        const clips = (await catalogue({p_sort:'added'})).slice(0,6);
        if (!root.isConnected || !clips.length) return;
        const cards = make('div',null,'hl-grid');
        cards.append(...clips.map(item => card(item, () => clips)));
        root.append(cards, button('NoName Highlights', () => openLibrary({})));
        root.hidden = false;
      } catch {
        // The home page stays usable even when the video catalogue is unavailable.
      }
    }

    async function loadStudioMaterials(root, filter, season) {
      if (!root) return;
      try {
        const response = await request('/rest/v1/rpc/studio_media_list', filter);
        const rows = Array.isArray(response) ? response.filter(row => !season || row.season_id === season) : [];
        if (!root.isConnected || !rows.length) return;
        const list = make('div', '', 'hl-grid');
        const match=getContext().matches?.find(m=>m.id===filter.p_match);
        rows.forEach(row=>list.append(card({...row,opponent:row.opponent||match?.opponent,match_date:row.match_date||match?.match_date})));
        root.replaceChildren(make('h3', filter.p_match ? 'Видеообзор' : 'Персональные подборки'), list);
        root.hidden = false;
      } catch {
        // A temporary catalogue error must not block existing videos.
      }
    }

    async function loadMatch(root, match) {
      if (!root || !uuid.test(match.id)) return;
      const rail = root.querySelector('[data-highlight-rail]');
      void loadStudioMaterials(root.querySelector('[data-studio-materials]'), { p_match:match.id });
      const groups = [...root.querySelectorAll('[data-highlight-group]')];
      if (!rail && !groups.length) return;
      if (rail) {
        try {
          const rows = await catalogue({ p_match: match.id, p_sort: 'minute' });
          if (!rail.isConnected || !rows.length) return;
          const list = make('div', '', 'hl-rail');
          list.append(...rows.slice(0, 6).map(item => card(item, () => rows)));
          rail.replaceChildren(make('h3', 'Видео моментов'), list, button('Все видео матча', () => openLibrary({ match: match.id })));
          rail.hidden = false;
        } catch {
          if (rail.isConnected) {
            rail.replaceChildren(make('h3','Видео моментов'),make('p','Видео пока недоступны.','muted'));
            rail.hidden=false;
          }
        }
        return;
      }

      const filters = root.querySelector('[data-highlight-filters]');
      const eventFilter = select('События', [['all','Все события'], ['goal','Голы'], ['chance','Нереализованные моменты'], ['card','Карточки'], ['video','С видео']]);
      eventFilter.field.value = state.get(match.id) || 'all';
      filters?.replaceChildren(eventFilter.wrapper);
      const update = () => {
        const picked = eventFilter.field.value;
        state.set(match.id, picked);
        for (const group of groups) {
          const rows = [...group.querySelectorAll('[data-event-kind]')];
          for (const row of rows) row.hidden = !(picked === 'all' || picked === row.dataset.eventKind || picked === 'video' && row.hasAttribute('data-event-video'));
          let empty = group.querySelector('.events-empty');
          if (!empty) {
            empty = make('p', 'Событий выбранного типа нет.', 'muted events-empty');
            group.append(empty);
          }
          empty.hidden = rows.some(row => !row.hidden);
          if (group.dataset.highlightGroup === 'undated' && group.parentElement.matches('.timeline-undated')) group.parentElement.hidden = rows.length === 0;
        }
      };
      for (const group of groups) group.querySelector('.timeline-empty')?.remove();
      eventFilter.field.addEventListener('change', update);
      update();
      const [videos, chances, order] = await Promise.allSettled([
        catalogue({ p_match: match.id, p_sort: 'minute' }),
        request('/rest/v1/rpc/highlights_match_chances', { p_match_id: match.id }),
        request('/rest/v1/rpc/match_event_order', { p_match: match.id }),
      ]);
      if (!groups[0].isConnected) return;
      const clips = videos.status === 'fulfilled' ? videos.value : [];
      const byEvent = new Map(clips.map(clip => [clip.goal_id ?? clip.chance_id ?? clip.card_id, clip]));
      if (chances.status === 'fulfilled') for (const chance of chances.value) {
        const known = Number.isInteger(chance.minute) && chance.minute >= 0;
        const half = known ? chance.minute <= 25 ? 'first' : 'second' : 'undated';
        const group = groups.find(node => node.dataset.highlightGroup === half);
        if (!group) continue;
        const row = make('div', '', 'clean-event hl-missed');
        row.dataset.eventKind = 'chance'; row.dataset.eventId = chance.id; row.dataset.minute = known ? chance.minute : 101;
        const detail = make('div', '', 'event-body');
        const title = make('strong', 'Нереализованный момент');
        if (global.NoNamePresentation) title.insertAdjacentHTML('afterbegin', global.NoNamePresentation.icon('chart'));
        detail.append(title);
        if (chance.player_name) detail.append(make('small',chance.player_name));
        row.append(make('b', known ? chance.minute + '′' : '—', 'event-minute'), detail);
        group.append(row);
      }
      const orders=order.status==='fulfilled'?order.value:{};
      const rank=row=>{
        const ids=orders?.[row.dataset.minute];
        const i=Array.isArray(ids)?ids.indexOf(row.dataset.eventId):-1;
        return i<0?Infinity:i;
      };
      let home=0,away=0;
      const complete=groups.some(g=>g.dataset.complete==='true');
      for (const group of groups) {
        const rows = [...group.querySelectorAll('[data-event-kind]')].sort((a,b) =>
          Number(a.dataset.minute) - Number(b.dataset.minute) || rank(a)-rank(b));
        const unresolved=new Set(rows.filter(r=>r.dataset.eventKind==='goal'&&!Number.isFinite(rank(r))).map(r=>r.dataset.minute));
        for (const row of rows) {
          if(row.dataset.eventKind==='goal'){
            if(row.classList.contains('home-goal'))home++;
            if(row.classList.contains('away-goal'))away++;
            if(!unresolved.has(row.dataset.minute)){
              row.querySelector('[data-unknown-order]')?.remove();
              const score=row.querySelector('.event-score');
              if(complete&&score)score.textContent=home+':'+away;
            }
          }
          const clip = byEvent.get(row.dataset.eventId);
          if (clip) {
            row.setAttribute('data-event-video','');
            let actions = row.querySelector('.event-actions');
            if (!actions) {
              actions = make('div', '', 'event-actions');
              row.append(actions);
            }
            const play = button('', () => { void openClip(clip, [], true); });
            play.className='event-play';
            play.setAttribute('aria-label','Смотреть видео');
            play.innerHTML=global.NoNamePresentation?.icon('play') ?? '<span aria-hidden="true">▶</span>';
            actions.append(play);
            row.querySelector('.event-body')?.addEventListener('click',()=>play.click());
          }
        }
        const empty = group.querySelector('.events-empty');
        group.replaceChildren(...rows, empty);
      }
      if (videos.status === 'rejected' || chances.status === 'rejected') filters?.append(make('p','Часть событий или видео пока недоступна.','muted'));
      update();
    }

    document.addEventListener('noname-player-videos', event => {
      const root = event.detail.root;
      if (root?.isConnected) {
        const season = getContext().season;
        library(root, { player: event.detail.player, season });
        const materials = make('section', '', 'panel');
        materials.hidden = true;
        root.prepend(materials);
        void loadStudioMaterials(materials, {p_player:event.detail.player}, season);
      }
    });
    global.addEventListener('popstate', () => { for (const dialog of closeOnBack) dialog.close(); });
    return { loadMatch, loadLatest, openLibrary, openById: async id => {
      if (!uuid.test(id)) return;
      try {
        const [clip] = await catalogue({ p_id: id });
        if (!clip) throw new Error();
        await openClip(clip);
      } catch { modal('Видео недоступно'); }
    } };
  }
  global.NoNameHighlights = { connect };
})(window);
