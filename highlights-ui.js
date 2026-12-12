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
      const response = await (global.NoNameNetwork?.request ?? global.fetch)(base + path, { method: 'POST', headers: {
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
      header.append(heading, button('Закрыть', () => dialog.close()));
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
        if (!isIntersecting) continue;
        observer.unobserve(target);
        void media(target.dataset.clip, 'thumbnail').then(url => {
          if (target.isConnected) { const image = target.querySelector('img'); image.src = url; image.hidden = false; }
        }).catch(() => {});
      }
    }, { rootMargin: '100px' });
    function card(clip, sequence = () => []) {
      const box = make('article', '', 'hl-card');
      const thumbnail = make('div', '▶', 'hl-thumb');
      if (clip.has_thumbnail) {
        const img = make('img');
        img.alt = '';
        img.hidden = true;
        img.loading = 'lazy';
        thumbnail.dataset.clip = clip.id;
        thumbnail.append(img);
        observer.observe(thumbnail);
      }
      box.append(thumbnail, make('strong', (clip.minute == null ? '' : clip.minute + '′ · ') + (labels[clip.kind] ?? clip.title)),
        make('small', [clip.opponent, clip.match_date && new Date(clip.match_date).toLocaleDateString('ru-RU'),
          Math.round(clip.duration_ms / 1000) + ' с'].filter(Boolean).join(' · ')),
        make('small', [clip.player_name, clip.assist_name && 'ГП · ' + clip.assist_name].filter(Boolean).join(' · ')),
        button('Смотреть видео', () => { void openClip(clip, sequence()); }));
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
      filters.append(kind.wrapper, sort.wrapper, minute, term, button('Найти', () => { void read(); }));
      let cursor;
      let listed = [];
      const more = button('Загрузить ещё', () => { void read(cursor); });
      more.hidden = true;
      async function read(after) {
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
          cards.append(...result.map(item => card(item, () => listed)));
          cursor = result.at(-1);
          more.hidden = result.length !== 25;
          feedback.innerHTML = cards.children.length ? '' : NoNamePresentation.empty('video','Видео пока нет','Попробуй изменить фильтры.');
        } catch (error) {
          if (root.isConnected && requestId === generation.current) {
            feedback.textContent = error.message;
            feedback.append(button('Повторить', () => { void read(after); }));
          }
        }
      }
      [season, match, player, kind, sort].forEach(control => control.field.addEventListener('change', () => { void read(); }));
      root.replaceChildren(filters, feedback, cards, more);
      void read();
      return () => { if(root.isConnected)void read(); };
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
        const list = make('div', '', 'clean-filters');
        rows.forEach(row => list.append(button(row.title + ' · ' + String(Math.floor(row.duration_ms / 60000)).padStart(2,'0') + ':' + String(Math.floor(row.duration_ms / 1000) % 60).padStart(2,'0'),
          () => { void openClip(row, [], true); })));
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
      const [videos, chances] = await Promise.allSettled([
        catalogue({ p_match: match.id, p_sort: 'minute' }),
        request('/rest/v1/rpc/highlights_match_chances', { p_match_id: match.id }),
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
      for (const group of groups) {
        const rows = [...group.querySelectorAll('[data-event-kind]')].sort((a,b) => Number(a.dataset.minute) - Number(b.dataset.minute));
        for (const row of rows) {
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
