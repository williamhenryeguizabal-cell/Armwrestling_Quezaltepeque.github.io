/* Optional dynamic data bridge. Static HTML remains as a safe fallback until configured. */
(() => {
  'use strict';
  const config = window.AQ_SUPABASE_CONFIG || {};
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const esc = (value) => String(value ?? '').replace(/[&<>\"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;' }[char]));

  function profileBootstrapError(message) {
    if (document.body?.dataset.aqPage !== 'profile') return;
    const show = () => {
      const target = document.querySelector('main.aq-profile-live');
      if (target) target.innerHTML = `<div class="aq-empty" role="alert">${esc(message)}</div>`;
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, { once: true });
    else show();
  }

  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url || '') || !config.anonKey) {
    profileBootstrapError('No se pudo iniciar el perfil: falta la URL o la clave pública de Supabase en supabase-config.js.');
    return;
  }
  if (!window.supabase?.createClient) {
    profileBootstrapError('No se pudo iniciar el perfil porque no cargó la biblioteca de Supabase. Comprueba la conexión y vuelve a cargar la página.');
    return;
  }

  const db = window.supabase.createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const photo = (value) => {
    if (!value) return '/fotos/logo1x1.webp';
    if (/^(https?:)?\/\//i.test(value) || value.startsWith('data:')) return value;
    return value.startsWith('/') ? value : `/${value.replace(/^\.\//, '')}`;
  };
  // Use one canonical, database-driven profile URL for every athlete.
  // Legacy profile_path values are intentionally ignored to avoid duplicate pages.
  const profilePath = (athlete) => `perfil.html?slug=${encodeURIComponent(athlete.slug)}`;
  const safeImage = (value) => {
    try { const u = new URL(photo(value), location.origin); return ['http:','https:'].includes(u.protocol) ? u.href : '/fotos/logo1x1.webp'; }
    catch { return '/fotos/logo1x1.webp'; }
  };
  const dateText = (value) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('es-SV', { weekday:'long', day:'numeric', month:'long', year:'numeric' }) : '';
  const timeText = (value) => value ? value.slice(0,5) : '';
  const athletePhoto = (athlete) => safeImage(athlete?.photo_url || '/fotos/logo1x1.webp');
  const say = (message) => { console.warn(`[AQ site data] ${message}`); };
  const rows = async (query) => {
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  };
  const withTimeout = (promise, milliseconds, message) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), milliseconds);
    Promise.resolve(promise).then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); }
    );
  });

  async function loadSettings() {
    const data = await rows(db.from('club_settings').select('*').eq('id',1).limit(1));
    const s = data[0];
    if (!s) return;
    const wa = `https://wa.me/${String(s.phone || '').replace(/\D/g,'')}?text=${encodeURIComponent('Hola, quiero información sobre Armwrestling Quezaltepeque.')}`;
    document.querySelectorAll('a[href*="wa.me/"]').forEach(link => link.href = wa);
    document.querySelectorAll('a[aria-label="Instagram"]').forEach(link => link.href = s.instagram_url || link.href);
    document.querySelectorAll('a[aria-label="TikTok"]').forEach(link => link.href = s.tiktok_url || link.href);
    document.querySelectorAll('.redes2 .contacto21 .p-2').forEach(node => node.textContent = s.training_location || node.textContent);
    document.querySelectorAll('.redes2 .contacto22 .p-2').forEach(node => node.textContent = s.training_schedule || node.textContent);
    document.querySelectorAll('.eventos-footer-place small').forEach(node => node.textContent = s.slogan || node.textContent);
    document.querySelectorAll('.eventos-footer-place span').forEach(node => {
      const icon = node.querySelector('i')?.outerHTML || '';
      node.innerHTML = `${icon} ${esc(s.training_location || node.textContent.trim())}`;
    });
    if (s.logo_url) document.querySelectorAll('.brand .logo,.eventos-footer-brand img').forEach(node => node.src = photo(s.logo_url));
    if (s.hero_image_url) {
      const hero = $('.inicio-img');
      if (hero) hero.style.backgroundImage = `linear-gradient(90deg, rgba(3, 9, 18, .96) 0%, rgba(3, 9, 18, .78) 38%, rgba(3, 9, 18, .12) 100%),url(${JSON.stringify(safeImage(s.hero_image_url))})`;
    }
    if (s.about_image_url) document.querySelectorAll('.nosotros-inicio-img img').forEach(node => node.src = photo(s.about_image_url));
    const setText = (selector, value) => { const node = $(selector); if (node && value) node.textContent = value; };
    const setMultiline = (selector, value) => { const node = $(selector); if (node && value) node.innerHTML = esc(value).replace(/\n/g,'<br>'); };
    if (document.body.dataset.aqPage === 'home') {
      setMultiline('.inicio-texto h1', s.home_hero_title);
      setText('.inicio-texto > span', s.home_hero_accent);
      setText('.inicio-texto p', s.home_hero_subtitle);
      setText('.inicio-familia h3', s.home_family_kicker);
      setText('.inicio-familia h2', s.home_family_title);
      setText('.inicio-familia p', s.home_family_text);
      setText('.inicio-entrenamiento h3', s.home_training_title);
    }
    setText('.container-nosotros-texto h1', s.about_heading);
    setText('.container-nosotros-texto p', s.about_text);
    setText('.redes > p', s.contact_intro);
    const metaDesc = $('meta[name="description"]');
    if (metaDesc && s.public_description) metaDesc.content = s.public_description;
  }

  function athleteRank(athlete, hand = 'right') {
    const value = hand === 'left' ? athlete.ranking_position_left : athlete.ranking_position;
    return Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  }

  function athleteCard(athlete, hand = 'right') {
    const position = athleteRank(athlete, hand);
    const rank = position ? `${position}°` : 'SIN TOP';
    const weight = athlete.weight_kg !== null && athlete.weight_kg !== undefined ? `${athlete.weight_kg}kg` : 'No registrado';
    return `<article class="top-1 fade-in"><div class="numero-top">${esc(rank)}</div><img src="${esc(athletePhoto(athlete))}" onerror="this.onerror=null;this.src='/fotos/logo1x1.webp'" alt="${esc(athlete.full_name)}, atleta de Armwrestling Quezaltepeque" loading="lazy" decoding="async"><h2>${esc(athlete.full_name)}</h2><p>Peso: <span>${esc(weight)}</span></p><a href="${esc(profilePath(athlete))}" class="btn-detalles">Ver detalles</a></article>`;
  }

  async function loadAthletes() {
    // Rankings are loaded from the athlete row. Per-hand records are calculated
    // from hand_side in renderProfile; do not read the legacy combined view.
    return rows(db.from('athletes').select('*')
      .eq('is_active',true)
      .eq('is_published',true)
      .order('ranking_position',{ascending:true,nullsFirst:false})
      .order('full_name'));
  }

  async function renderRankings(athletes) {
    if (!athletes.length) return;
    const path = location.pathname.toLowerCase();
    const isRankingPage = path.endsWith('/3top.html') || path.endsWith('/3top');
    const isHomePage = path.endsWith('/index.html') || path.endsWith('/') || path === '';

    if (isRankingPage) {
      const container = $('.inicio-tops .container-tops');
      if (!container) return;
      const count = $('#ranking-count');
      const search = $('#athlete-search');
      let selectedHand = 'right';
      const render = () => {
        const ranked = athletes
          .filter(athlete => athleteRank(athlete, selectedHand) !== null)
          .sort((a,b) => athleteRank(a, selectedHand) - athleteRank(b, selectedHand));
        container.innerHTML = ranked.length
          ? ranked.map(athlete => athleteCard(athlete, selectedHand)).join('')
          : `<div class="aq-empty-ranking">Todavía no hay posiciones asignadas para la mano ${selectedHand === 'right' ? 'derecha' : 'izquierda'}.</div>`;
        $$('.fade-in', container).forEach(card => card.classList.add('visible'));
        const query = (search?.value || '').trim().toLocaleLowerCase('es');
        let visible = 0;
        $$('.top-1', container).forEach(card => {
          const match = card.textContent.toLocaleLowerCase('es').includes(query);
          card.hidden = !match;
          if (match) visible++;
        });
        if (count) count.textContent = query
          ? `${visible} ${visible === 1 ? 'atleta encontrado' : 'atletas encontrados'}`
          : `${ranked.length} atletas con ranking de mano ${selectedHand === 'right' ? 'derecha' : 'izquierda'}`;
        $$('#ranking-hand-switch [data-ranking-hand]').forEach(button => {
          button.classList.toggle('active', button.dataset.rankingHand === selectedHand);
          button.setAttribute('aria-pressed', String(button.dataset.rankingHand === selectedHand));
        });
      };
      $$('#ranking-hand-switch [data-ranking-hand]').forEach(button => button.addEventListener('click', () => {
        selectedHand = button.dataset.rankingHand === 'left' ? 'left' : 'right';
        render();
      }));
      if (search) search.addEventListener('input', render);
      render();
    }

    if (isHomePage) {
      const container = $('.inicio-tops .container-tops');
      if (!container) return;
      let selectedHand = 'right';
      const render = () => {
        const topFive = athletes
          .filter(athlete => athleteRank(athlete, selectedHand) !== null)
          .sort((a,b) => athleteRank(a, selectedHand) - athleteRank(b, selectedHand))
          .slice(0,5);
        container.innerHTML = topFive.length
          ? topFive.map(athlete => athleteCard(athlete, selectedHand)).join('')
          : `<div class="aq-empty-ranking">Todavía no hay un TOP de mano ${selectedHand === 'right' ? 'derecha' : 'izquierda'}.</div>`;
        $$('.fade-in', container).forEach(card => card.classList.add('visible'));
        $$('#home-ranking-hand-switch [data-ranking-hand]').forEach(button => {
          button.classList.toggle('active', button.dataset.rankingHand === selectedHand);
          button.setAttribute('aria-pressed', String(button.dataset.rankingHand === selectedHand));
        });
      };
      $$('#home-ranking-hand-switch [data-ranking-hand]').forEach(button => button.addEventListener('click', () => {
        selectedHand = button.dataset.rankingHand === 'left' ? 'left' : 'right';
        render();
      }));
      render();
    }
  }

  function profileRoot() {
    let root = $('#aq-profile-live') || $('main.aq-profile-live');
    if (!root) {
      root = document.createElement('main');
      root.id = 'aq-profile-live';
      root.className = 'aq-profile-live';
      const header = $('.site-header');
      if (header) header.insertAdjacentElement('afterend', root);
      else document.body.appendChild(root);
    }
    // Keep one stable root node for the whole lifecycle of this page.
    root.classList.add('aq-profile-live');
    root.removeAttribute('hidden');
    return root;
  }

  function showProfileProblem(message) {
    const root = profileRoot();
    // Never replace a successfully rendered athlete because a later request failed.
    if (root.dataset.profileLoaded === 'true') {
      let notice = $('#aq-profile-load-warning', root);
      if (!notice) {
        notice = document.createElement('p');
        notice.id = 'aq-profile-load-warning';
        notice.className = 'aq-profile-warning';
        root.prepend(notice);
      }
      notice.textContent = message;
      return;
    }
    root.dataset.profileState = 'error';
    root.innerHTML = `<div class="aq-empty" role="alert">${esc(message)}</div>`;
  }

  async function renderProfile() {
    const rawSlug = document.body.dataset.aqProfileSlug || new URLSearchParams(location.search).get('slug');
    const slug = String(rawSlug || '').trim().normalize('NFKC').toLocaleLowerCase('en');
    const root = profileRoot();
    root.dataset.profileState = 'loading';

    if (!slug) {
      showProfileProblem('No se indicó qué atleta quieres consultar. Regresa al ranking y selecciona «Ver detalles».');
      return;
    }

    root.innerHTML = '<div class="aq-empty" role="status">Cargando la ficha del competidor…</div>';

    // La ficha depende exclusivamente de la tabla athletes. Ninguna consulta
    // de settings, records o matches puede bloquear ni borrar el perfil.
    let athlete;
    try {
      const result = await withTimeout(
        db.from('athletes').select('*').eq('slug', slug).maybeSingle(),
        12000,
        'La consulta del atleta tardó más de 12 segundos. Comprueba la conexión con Supabase.'
      );
      if (result.error) {
        const code = result.error.code ? ` Código: ${result.error.code}.` : '';
        throw new Error(`Supabase no pudo consultar el atleta «${slug}».${code} ${result.error.message || 'Error de consulta.'}`);
      }
      athlete = result.data;
    } catch (error) {
      showProfileProblem(error?.message || 'No se pudo consultar el atleta en Supabase.');
      return;
    }

    if (!athlete) {
      showProfileProblem(`No se encontró un atleta público con el identificador «${slug}». Comprueba que el slug coincida exactamente y que el atleta esté activo y publicado. Si los datos son correctos, revisa las políticas RLS de lectura en Supabase.`);
      return;
    }

    const strengthCards = [
      ['Fuerza',athlete.strength],['Velocidad',athlete.speed],['Resistencia',athlete.endurance],['Técnica',athlete.technique]
    ].filter(([,value]) => value !== null && value !== undefined).map(([label,value]) => `<div class="aq-stat"><span>${label}</span><strong>${esc(value)}<small>/100</small></strong><div class="aq-meter"><i style="width:${Math.max(0,Math.min(100,Number(value)||0))}%"></i></div></div>`).join('');

    // Render the athlete directly into the persistent <main>. Do not replace
    // the node: other code, browser extensions and CSS keep a stable target.
    root.dataset.profileLoaded = 'true';
    root.dataset.profileState = 'loaded';
    root.innerHTML = `
      <div class="aq-profile-head"><div class="aq-profile-copy"><span class="aq-eyebrow">PERFIL DE ATLETA · ARMWRESTLING QUEZALTEPEQUE</span><h1>${esc(athlete.full_name || 'Atleta')}</h1><p>${esc(athlete.country || 'El Salvador')} · ${athlete.style ? esc(athlete.style) : 'Estilo no registrado'}</p>
        <div class="aq-profile-grid aq-profile-hand-grid"><div><small>TOP · DERECHA</small><strong>${athleteRank(athlete,'right') ? `#${athleteRank(athlete,'right')}` : 'Sin TOP'}</strong></div><div><small>RÉCORD · DERECHA</small><strong id="aq-profile-record-right">Cargando…</strong></div><div><small>VICTORIAS · DERECHA</small><strong id="aq-profile-win-percent-right">—</strong></div><div><small>TOP · IZQUIERDA</small><strong>${athleteRank(athlete,'left') ? `#${athleteRank(athlete,'left')}` : 'Sin TOP'}</strong></div><div><small>RÉCORD · IZQUIERDA</small><strong id="aq-profile-record-left">Cargando…</strong></div><div><small>VICTORIAS · IZQUIERDA</small><strong id="aq-profile-win-percent-left">—</strong></div></div>
      </div><img class="aq-profile-photo" src="${esc(athletePhoto(athlete))}" onerror="this.onerror=null;this.src='/fotos/logo1x1.webp'" alt="${esc(athlete.full_name || 'Atleta')}" decoding="async"></div>
      <div class="aq-profile-body"><section class="aq-profile-card"><h2>Datos deportivos</h2><div class="aq-facts"><div><span>Peso</span><strong>${athlete.weight_kg??'—'}${athlete.weight_kg?' kg':''}</strong></div><div><span>Altura</span><strong>${athlete.height_cm??'—'}${athlete.height_cm?' cm':''}</strong></div><div><span>Edad</span><strong>${athlete.age??'—'}${athlete.age?' años':''}</strong></div><div><span>Mano dominante</span><strong>${esc(athlete.dominant_hand||'—')}</strong></div></div>${athlete.bio?`<p class="aq-bio">${esc(athlete.bio)}</p>`:''}${athlete.achievements?`<div class="aq-achievements"><h3>Logros</h3><p>${esc(athlete.achievements).replace(/\n/g,'<br>')}</p></div>`:''}</section>
      ${strengthCards?`<section class="aq-profile-card"><h2>Indicadores deportivos</h2><div class="aq-stat-grid">${strengthCards}</div><p class="aq-disclaimer">Indicadores informativos registrados por la administración del club.</p></section>`:''}
      <section class="aq-profile-card aq-profile-history-card"><h2>Historial · Mano derecha</h2><div id="aq-profile-history-right"><p class="aq-empty" role="status">Cargando historial de mano derecha…</p></div></section>
      <section class="aq-profile-card aq-profile-history-card"><h2>Historial · Mano izquierda</h2><div id="aq-profile-history-left"><p class="aq-empty" role="status">Cargando historial de mano izquierda…</p></div></section></div>`;

    // Both hands share the athlete's match source but are calculated and displayed
    // independently. Older rows without hand_side are treated as right-hand matches.
    let matches;
    try {
      matches = await withTimeout(rows(db.from('matches').select('*')
        .or(`athlete_a_id.eq.${athlete.id},athlete_b_id.eq.${athlete.id}`)
        .eq('is_published',true)
        .eq('is_vendetta',true)
        .order('match_date',{ascending:false})),
        9000,
        'La consulta del historial tardó demasiado.');
    } catch (error) {
      const message = `No se pudieron consultar las vendettas. ${error?.code ? `Código ${error.code}. ` : ''}${error?.message || 'Comprueba los permisos de lectura y la migración de manos en Supabase.'}`;
      say(message);
      for (const hand of ['right','left']) {
        const recordNode = $(`#aq-profile-record-${hand}`, root);
        if (recordNode) recordNode.textContent = 'No disponible';
        const percentNode = $(`#aq-profile-win-percent-${hand}`, root);
        if (percentNode) percentNode.textContent = '—';
        const historyNode = $(`#aq-profile-history-${hand}`, root);
        if (historyNode) historyNode.innerHTML = `<p class="aq-empty" role="alert">${esc(message)}</p>`;
      }
      return;
    }

    const handMatches = {
      right: matches.filter(match => !match.hand_side || match.hand_side === 'right'),
      left: matches.filter(match => match.hand_side === 'left')
    };
    const otherIds = [...new Set(matches.map(m => m.athlete_a_id === athlete.id ? m.athlete_b_id : m.athlete_a_id).filter(Boolean))];
    let otherAthletes = [];
    let opponentWarning = '';
    if (otherIds.length) {
      try {
        otherAthletes = await withTimeout(
          rows(db.from('athletes').select('id,full_name,profile_path,slug').in('id',otherIds)),
          7000,
          'La consulta de los nombres de rivales tardó demasiado.'
        );
      } catch (error) {
        opponentWarning = `No se pudieron cargar algunos nombres de rivales: ${error?.message || 'error de consulta'}`;
        say(opponentWarning);
      }
    }

    const otherMap = new Map(otherAthletes.map(a => [a.id,a]));
    for (const hand of ['right','left']) {
      const handRows = handMatches[hand];
      const record = handRows.reduce((acc, match) => {
        if (!match.winner_side) return acc;
        acc.total += 1;
        if (match.winner_side === 'draw') acc.draws += 1;
        else {
          const isA = match.athlete_a_id === athlete.id;
          const isWinner = (isA && match.winner_side === 'a') || (!isA && match.winner_side === 'b');
          if (isWinner) acc.wins += 1;
          else acc.losses += 1;
        }
        return acc;
      }, {wins:0,losses:0,draws:0,total:0});

      const recordNode = $(`#aq-profile-record-${hand}`, root);
      if (recordNode) recordNode.textContent = `${record.wins}-${record.losses}${record.draws ? `-${record.draws}` : ''}`;
      const percentNode = $(`#aq-profile-win-percent-${hand}`, root);
      if (percentNode) percentNode.textContent = `${record.total ? Math.round(record.wins / record.total * 100) : 0}%`;

      const historyRows = handRows.map(match => {
        const isA = match.athlete_a_id === athlete.id;
        const opponentId = isA ? match.athlete_b_id : match.athlete_a_id;
        const opponent = opponentId ? otherMap.get(opponentId)?.full_name || 'Atleta' : match.opponent_name || 'Rival';
        const side = isA ? 'a' : 'b';
        const winner = match.winner_side === side ? 'Victoria' : match.winner_side === 'draw' ? 'Empate' : match.winner_side ? 'Derrota' : 'Pendiente';
        const score = match.score_a == null || match.score_b == null ? '—' : isA ? `${match.score_a} - ${match.score_b}` : `${match.score_b} - ${match.score_a}`;
        const cls = winner === 'Victoria' ? 'win' : winner === 'Derrota' ? 'loss' : '';
        return `<tr class="aq-history-row"><td data-label="Rival">vs. ${esc(opponent)}</td><td data-label="Resultado"><span class="${cls}">${winner}</span></td><td data-label="Marcador">${esc(score)}</td><td data-label="Fecha">${dateText(match.match_date)}</td></tr>`;
      });
      const historyMarkup = historyRows.length
        ? `<div class="aq-history-wrap"><table><thead><tr><th>Rival</th><th>Resultado</th><th>Marcador</th><th>Fecha</th></tr></thead><tbody>${historyRows.join('')}</tbody></table></div>${opponentWarning ? `<p class="aq-empty">${esc(opponentWarning)}</p>` : ''}`
        : `<p class="aq-empty">Todavía no hay vendettas de mano ${hand === 'right' ? 'derecha' : 'izquierda'} registradas.</p>`;
      const historyNode = $(`#aq-profile-history-${hand}`, root);
      if (historyNode) historyNode.innerHTML = historyMarkup;
    }

  }

  async function renderHomeEvent(events) {
    const container = $('.inicio-eventos .container-eventos');
    if (!container || !events.length) return;
    const event = events.find(item => item.is_featured) || events[0];
    const date = new Date(`${event.event_date}T12:00:00`);
    const day = date.toLocaleDateString('es-SV',{day:'2-digit'});
    const month = date.toLocaleDateString('es-SV',{month:'short'}).replace('.','').toUpperCase();
    const status = event.status === 'completed' ? 'Finalizado' : event.status === 'cancelled' ? 'Cancelado' : 'Próximo';
    const times = [timeText(event.start_time),timeText(event.end_time)].filter(Boolean).join(' — ');
    const location = [event.location_name,event.location_detail].filter(Boolean).join(', ');
    container.innerHTML = `<article class="evento fade-in"><div class="evento-img"><img src="${esc(photo(event.cover_url || '/fotos/eventos.webp'))}" onerror="this.onerror=null;this.src='/fotos/eventos.webp'" alt="${esc(event.title)}" loading="lazy" decoding="async"><div class="fecha">${esc(day)}<br>${esc(month)}</div></div><div class="evento-texto"><h2>${esc(event.title)} <span class="event-status">${status}</span></h2><p>${esc(event.description || event.event_format || '')}</p><p><span><i class="ri-map-pin-line"></i></span> ${esc(location || 'Ubicación por confirmar')}<br><span><i class="ri-time-line"></i></span> ${esc(times || 'Horario por confirmar')}</p><a href="4eventos.html" class="btn5 fade-in">Ver más información <i class="ri-send-ins-line"></i></a></div></article>`;
    $$('.fade-in', container).forEach(node => node.classList.add('visible'));
  }

  function renderEventFighter(athlete, name, label = '') {
    const content = `<img src="${esc(athletePhoto(athlete))}" onerror="this.onerror=null;this.src='/fotos/logo1x1.webp'" alt="${esc(name)}" loading="lazy" decoding="async">
      <strong>${esc(name)}</strong>${label ? `<small>${esc(label)}</small>` : ''}`;
    return athlete?.slug
      ? `<a class="aq-fighter" href="${esc(profilePath(athlete))}" aria-label="Ver perfil de ${esc(name)}">${content}</a>`
      : `<div class="aq-fighter">${content}</div>`;
  }

  function renderMatch(match, athleteMap) {
    const hand = match.hand_side === 'left' ? 'left' : 'right';
    const handLabel = hand === 'left' ? 'MANO IZQUIERDA' : 'MANO DERECHA';
    const a = athleteMap.get(match.athlete_a_id);
    const b = match.athlete_b_id ? athleteMap.get(match.athlete_b_id) : null;
    const nameA = a?.full_name || 'Atleta';
    const nameB = b?.full_name || match.opponent_name || 'Rival';
    const winnerName = match.winner_side === 'a' ? nameA : match.winner_side === 'b' ? nameB : match.winner_side === 'draw' ? 'Empate' : 'Pendiente';
    const score = match.score_a === null || match.score_a === undefined ? 'Por disputar' : `${match.score_a} - ${match.score_b}`;
    const resultLabel = match.winner_side ? `${winnerName} · ${score}` : score;
    return `<article class="aq-match">
      <div class="aq-match-fighters">
        ${renderEventFighter(a, nameA, athleteRank(a,hand) ? `TOP ${athleteRank(a,hand)}` : 'COMPETIDOR')}
        <span class="aq-vs">VS</span>
        ${renderEventFighter(b, nameB, athleteRank(b,hand) ? `TOP ${athleteRank(b,hand)}` : (b ? 'COMPETIDOR' : 'INVITADO'))}
      </div>
      <footer><span class="aq-match-hand">${handLabel}</span> · ${esc(resultLabel)}</footer>
    </article>`;
  }


  function renderBracketFighter(athleteId, source, athleteMap, hand = 'right') {
    const athlete = athleteId ? athleteMap.get(athleteId) : null;
    if (athlete) {
      const content = `<img src="${esc(athletePhoto(athlete))}" onerror="this.onerror=null;this.src='/fotos/logo1x1.webp'" alt="" loading="lazy" decoding="async"><span><strong>${esc(athlete.full_name)}</strong>${athleteRank(athlete,hand) ? `<small>TOP ${athleteRank(athlete,hand)}</small>` : ''}</span>`;
      return athlete.slug
        ? `<a class="aq-bracket-fighter" href="${esc(profilePath(athlete))}">${content}</a>`
        : `<div class="aq-bracket-fighter">${content}</div>`;
    }
    return `<div class="aq-bracket-fighter is-pending"><span class="aq-bracket-placeholder">Por definir</span><small>${esc(source || 'Esperando clasificación')}</small></div>`;
  }

  function renderPublicDoubleElimination(bracketRows, athleteMap, hand = 'right') {
    const visible = bracketRows.filter(row => row.status !== 'cancelled' && row.status !== 'skipped');
    if (!visible.length) return '<p class="aq-empty">El cuadro todavía no tiene enfrentamientos disponibles.</p>';
    const rounds = new Map();
    visible.forEach(row => {
      if (!rounds.has(row.display_round)) rounds.set(row.display_round, []);
      rounds.get(row.display_round).push(row);
    });
    return [...rounds.entries()].sort((a,b) => a[0]-b[0]).map(([round, matches]) => `
      <section class="aq-bracket-round"><h4>${esc(matches[0].display_label || `Etapa ${round}`)}</h4>
        <div class="aq-bracket-grid">${matches.sort((a,b) => a.match_order-b.match_order).map(match => {
          const winner = match.winner_athlete_id ? athleteMap.get(match.winner_athlete_id) : null;
          const result = match.status === 'completed'
            ? `<footer>Ganador: <strong>${esc(winner?.full_name || 'Atleta')}</strong>${match.score_a !== null && match.score_a !== undefined ? ` · ${match.score_a} - ${match.score_b}` : ''}</footer>`
            : match.status === 'bye'
              ? `<footer class="is-bye">${esc(winner?.full_name || 'Atleta')} avanza por pase directo</footer>`
              : match.stage === 'reset'
                ? '<footer class="is-conditional">Solo se disputa si el campeón de perdedores gana la primera final</footer>'
                : `<footer>${match.status === 'ready' ? 'Combate pendiente' : 'Esperando resultados de rondas anteriores'}</footer>`;
          return `<article class="aq-bracket-card ${esc(match.status)}"><div class="aq-bracket-card-head"><strong>Combate ${match.match_order}</strong><span>${match.status === 'completed' ? 'FINALIZADO' : match.status === 'bye' ? 'PASE DIRECTO' : match.status === 'ready' ? 'PENDIENTE' : 'POR DEFINIR'}</span></div>
            <div class="aq-bracket-pair">${renderBracketFighter(match.athlete_a_id, match.source_a, athleteMap, hand)}<span>VS</span>${renderBracketFighter(match.athlete_b_id, match.source_b, athleteMap, hand)}</div>${result}</article>`;
        }).join('')}</div>
      </section>`).join('');
  }

  async function renderEvents(athletes) {
    const path = location.pathname.toLowerCase();
    if (!(path.endsWith('/4eventos.html') || path.endsWith('/4eventos'))) return;
    const events = await rows(db.from('events').select('*').eq('is_published',true).order('event_date',{ascending:false}));
    if (!events.length) return; // keep the hand-authored page as a fallback.
    await renderHomeEvent(events);
    const ids = events.map(event => event.id);
    const [matches, participants, bracketRows] = await Promise.all([
      rows(db.from('matches').select('*').in('event_id',ids).eq('is_published',true).order('round_number',{ascending:true}).order('match_order',{ascending:true}).order('match_date',{ascending:true})),
      rows(db.from('event_participants').select('*').in('event_id',ids).order('draw_position',{ascending:true,nullsFirst:false})),
      rows(db.from('tournament_bracket_matches').select('*').in('event_id',ids).order('display_round',{ascending:true}).order('match_order',{ascending:true}))
    ]);
    const athleteMap = new Map(athletes.map(a => [a.id,a]));
    const matchesByEvent = new Map();
    matches.forEach(match => {
      if (!matchesByEvent.has(match.event_id)) matchesByEvent.set(match.event_id, []);
      matchesByEvent.get(match.event_id).push(match);
    });
    const participantsByEvent = new Map();
    participants.forEach(item => {
      if (!participantsByEvent.has(item.event_id)) participantsByEvent.set(item.event_id, []);
      participantsByEvent.get(item.event_id).push(item);
    });
    const bracketsByEvent = new Map();
    bracketRows.forEach(item => {
      if (!bracketsByEvent.has(item.event_id)) bracketsByEvent.set(item.event_id, []);
      bracketsByEvent.get(item.event_id).push(item);
    });

    const renderTournament = (event, eventMatches, eventParticipants, eventBracketRows) => {
      const rosterParticipants = event.status === 'completed' && eventParticipants.some(item => item.finish_position)
        ? [...eventParticipants].sort((a,b) => (a.finish_position || 999) - (b.finish_position || 999))
        : eventParticipants;
      const roster = rosterParticipants.map(item => {
        const athlete = athleteMap.get(item.athlete_id);
        if (!athlete) return '';
        return `<div class="aq-tournament-person">
          <img src="${esc(athletePhoto(athlete))}" onerror="this.onerror=null;this.src='/fotos/logo1x1.webp'" alt="" loading="lazy" decoding="async">
          <span>${esc(athlete.full_name)}</span>
          ${item.finish_position ? `<small>POSICIÓN FINAL · TOP ${item.finish_position}</small>` : item.has_bye ? '<small>AVANZA · PASE DIRECTO</small>' : ''}
        </div>`;
      }).join('');
      if (!event.tournament_drawn_at) {
        return `<section class="aq-tournament-roster"><div class="aq-tournament-heading"><div><span class="aq-eyebrow">TORNEO</span><h3>Participantes inscritos</h3></div><span class="aq-draw-status">Sorteo pendiente</span></div>
          ${roster ? `<div class="aq-tournament-people">${roster}</div>` : '<p class="aq-empty">La inscripción de participantes todavía no está disponible.</p>'}
          <p class="aq-draw-note">Los enfrentamientos se definirán mediante sorteo antes de comenzar el torneo.</p>
        </section>`;
      }
      if (eventBracketRows.length) {
        const bracketHand = event.competition_hand === 'left' ? 'left' : 'right';
        const bracketMarkup = renderPublicDoubleElimination(eventBracketRows, athleteMap, bracketHand);
        return `<section class="aq-tournament-roster"><div class="aq-tournament-heading"><div><span class="aq-eyebrow">TORNEO</span><h3>Cuadro de doble eliminación · ${bracketHand === 'left' ? 'Mano izquierda' : 'Mano derecha'}</h3></div><span class="aq-draw-status is-drawn">Cuadro generado</span></div>
          <p class="aq-draw-note">Cada atleta tiene una oportunidad adicional en la llave de perdedores. Queda eliminado después de su segunda derrota.</p>
          ${bracketMarkup}
          ${event.ranking_applied_at ? '<p class="aq-draw-note">Las posiciones finales de este torneo establecieron el nuevo ranking del club.</p>' : ''}
          <details class="aq-participant-details"><summary>Ver participantes y posiciones finales (${eventParticipants.length})</summary><div class="aq-tournament-people">${roster}</div></details>
        </section>`;
      }
      const rounds = new Map();
      eventMatches.forEach(match => {
        const round = Number(match.round_number || 1);
        if (!rounds.has(round)) rounds.set(round, []);
        rounds.get(round).push(match);
      });
      const roundMarkup = [...rounds.entries()].sort((a,b) => a[0]-b[0]).map(([round, roundMatches]) => {
        const roundName = roundMatches[0]?.match_label || `Ronda ${round}`;
        return `<section class="aq-tournament-round"><h4>${esc(roundName)}</h4><div class="aq-match-grid">${roundMatches.map(match => renderMatch(match, athleteMap)).join('')}</div></section>`;
      }).join('');
      const byes = eventParticipants.filter(item => item.has_bye).map(item => {
        const athlete = athleteMap.get(item.athlete_id);
        return athlete ? `<div class="aq-bye-card"><img src="${esc(athletePhoto(athlete))}" onerror="this.onerror=null;this.src='/fotos/logo1x1.webp'" alt="" loading="lazy"><span><strong>${esc(athlete.full_name)}</strong><small>Pase directo a la siguiente ronda</small></span></div>` : '';
      }).join('');
      return `<section class="aq-tournament-roster"><div class="aq-tournament-heading"><div><span class="aq-eyebrow">TORNEO</span><h3>Cuadro de competición</h3></div><span class="aq-draw-status is-drawn">Sorteo realizado</span></div>
        ${byes ? `<div class="aq-byes"><h4>Pases directos</h4>${byes}</div>` : ''}
        ${roundMarkup || '<p class="aq-empty">El sorteo se realizó, pero todavía no hay enfrentamientos publicados.</p>'}
        <details class="aq-participant-details"><summary>Ver todos los participantes (${eventParticipants.length})</summary><div class="aq-tournament-people">${roster}</div></details>
      </section>`;
    };

    const live = document.createElement('section');
    live.id = 'aq-events-live';
    live.className = 'aq-events-live';
    live.innerHTML = `<div class="aq-events-title"><span class="aq-eyebrow">CALENDARIO Y ARCHIVO</span><h1>Eventos del club</h1><p>Jornadas, vendettas y torneos de Armwrestling Quezaltepeque.</p></div>
      ${events.map(event => {
        const stateLabel = event.status === 'completed' ? 'Finalizado' : event.status === 'cancelled' ? 'Cancelado' : 'Próximo';
        const times = [timeText(event.start_time),timeText(event.end_time)].filter(Boolean).join(' — ');
        const eventMatches = matchesByEvent.get(event.id) || [];
        const eventParticipants = participantsByEvent.get(event.id) || [];
        const isTournament = event.event_type === 'tournament';
        const results = isTournament
          ? renderTournament(event, eventMatches, eventParticipants, bracketsByEvent.get(event.id) || [])
          : `<section class="aq-event-matches"><div class="aq-match-section-heading"><h3>Enfrentamientos</h3><span>${eventMatches.length} ${eventMatches.length===1?'combate':'combates'}</span></div>${eventMatches.length?`<div class="aq-match-grid">${eventMatches.map(match => renderMatch(match,athleteMap)).join('')}</div>`:'<p class="aq-empty">Todavía no hay combates registrados para este evento.</p>'}</section>`;
        return `<article class="aq-event-card"><div class="aq-event-main ${event.cover_url ? 'has-cover' : 'no-cover'}">${event.cover_url?`<img src="${esc(photo(event.cover_url))}" onerror="this.onerror=null;this.src='/fotos/eventos.webp'" alt="${esc(event.title)}" class="aq-event-cover">`:''}<div><span class="aq-event-state ${event.status}">${stateLabel}</span><span class="aq-event-kind">${isTournament?'TORNEO':'VENDETTA / JORNADA'}${isTournament ? ` · ${event.competition_hand === 'left' ? 'IZQUIERDA' : 'DERECHA'}` : ''}</span><h2>${esc(event.title)}</h2><p class="aq-event-date">${dateText(event.event_date)}${times?` · ${esc(times)}`:''}</p><p>${esc(event.description||'')}</p><div class="aq-event-meta"><span><i class="ri-map-pin-line"></i>${esc([event.location_name,event.location_detail].filter(Boolean).join(' · ')||'Lugar por confirmar')}</span><span><i class="ri-trophy-line"></i>${esc(event.event_format||'')}${!isTournament ? ' · Mano indicada en cada combate' : ''}</span></div></div></div>
        ${results}</article>`;
      }).join('')}`;
    $('.eventos-hero')?.setAttribute('hidden','');
    $('.eventos-section')?.setAttribute('hidden','');
    $('.eventos-info-strip')?.setAttribute('hidden','');
    $('.eventos-cta')?.setAttribute('hidden','');
    const footer = $('.eventos-footer');
    if (footer) footer.insertAdjacentElement('beforebegin',live);
    else document.body.appendChild(live);
  }

  async function start() {
    // A profile must not wait for unrelated club-settings requests.
    if (document.body.dataset.aqPage === 'profile') {
      loadSettings().catch(error => say(`No se pudieron cargar algunos datos generales: ${error?.message || ''}`));
      try { await renderProfile(); }
      catch (error) {
        say(`No se pudo cargar el perfil: ${error?.message || ''}`);
        showProfileProblem(`No se pudo cargar este perfil. ${error?.message || 'Comprueba la conexión, el identificador del atleta y los permisos públicos de Supabase.'}`);
      }
      return;
    }

    try { await loadSettings(); }
    catch (error) { say(`No se pudieron cargar algunos datos generales: ${error?.message || ''}`); }

    try {
      const athletes = await loadAthletes();
      await renderRankings(athletes);
      await renderEvents(athletes);
    } catch (error) {
      say(error?.message || 'No fue posible consultar Supabase. Se mantiene el contenido estático.');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
