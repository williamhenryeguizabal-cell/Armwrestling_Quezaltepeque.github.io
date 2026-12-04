(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const config = window.AQ_SUPABASE_CONFIG || {};
  const isConfigured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url || '')
    && typeof config.anonKey === 'string' && config.anonKey.length > 20
    && typeof config.ownerUid === 'string' && /^[0-9a-f-]{36}$/i.test(config.ownerUid);

  if (!isConfigured || !window.supabase?.createClient) {
    $('#setup-screen').hidden = false;
    return;
  }

  const db = window.supabase.createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const state = { view: 'dashboard', athletes: [], events: [], matches: [], settings: null, editingAthlete: null, editingEvent: null, editingMatch: null };

  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const toSlug = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const numericOrNull = (value) => value === '' || value === null || value === undefined ? null : Number(value);
  const rankForHand = (athlete, hand = 'right') => hand === 'left' ? athlete.ranking_position_left : athlete.ranking_position;
  const handLabel = (hand) => hand === 'left' ? 'Mano izquierda' : 'Mano derecha';
  const dateLabel = (value) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('es-SV', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const timeLabel = (value) => value ? value.slice(0, 5) : '';
  const photoURL = (path) => {
    if (!path) return '../fotos/logo1x1.webp';
    if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:')) return path;
    return path.startsWith('/') ? `..${path}` : `../${path.replace(/^\.\//, '')}`;
  };
  const showMessage = (message, type = 'success') => {
    const node = $('#global-message');
    node.textContent = message;
    node.className = `global-message show ${type}`;
    clearTimeout(showMessage.timer);
    showMessage.timer = setTimeout(() => node.classList.remove('show'), 5500);
  };
  const handleError = (error, action = 'No se pudo completar la operación') => {
    console.error(action, error);
    showMessage(`${action}: ${error?.message || 'revisa la conexión y los permisos de Supabase.'}`, 'error');
  };
  const queryRows = async (query) => {
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  };
  const setBusy = (form, busy, label = 'Guardando…') => {
    const button = $('button[type="submit"]', form);
    if (!button) return;
    if (busy) {
      button.dataset.oldLabel = button.innerHTML;
      button.disabled = true;
      button.textContent = label;
    } else {
      button.disabled = false;
      if (button.dataset.oldLabel) button.innerHTML = button.dataset.oldLabel;
    }
  };

  function showLogin(message = '') {
    $('#setup-screen').hidden = true;
    $('#app-shell').hidden = true;
    $('#login-screen').hidden = false;
    $('#login-form').hidden = false;
    $('#recovery-form').hidden = true;
    $('#login-error').textContent = message;
  }

  function showApp() {
    $('#setup-screen').hidden = true;
    $('#login-screen').hidden = true;
    $('#app-shell').hidden = false;
    $('#admin-year').textContent = new Date().getFullYear();
  }

  async function verifyOwner(session) {
    if (!session?.user) return false;
    if (session.user.id.toLowerCase() !== config.ownerUid.toLowerCase()) {
      await db.auth.signOut();
      showLogin('Esta cuenta no tiene autorización para administrar el sitio.');
      return false;
    }
    return true;
  }

  async function refreshBaseData() {
    const [athletes, events, matches, settings] = await Promise.all([
      queryRows(db.from('athletes').select('*').order('ranking_position', { ascending: true, nullsFirst: false }).order('full_name')),
      queryRows(db.from('events').select('*').order('event_date', { ascending: false })),
      queryRows(db.from('matches').select('*').order('match_date', { ascending: false })),
      queryRows(db.from('club_settings').select('*').eq('id', 1).limit(1))
    ]);
    state.athletes = athletes;
    state.events = events;
    state.matches = matches;
    state.settings = settings[0] || null;
  }

  function switchView(view) {
    state.view = view;
    $$('.nav-item[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
    $$('.view').forEach((section) => section.classList.toggle('active', section.id === `view-${view}`));
    const titles = { dashboard: 'Resumen', athletes: 'Atletas', events: 'Eventos', matches: 'Combates', settings: 'Datos del club' };
    $('#page-title').textContent = titles[view] || 'Administración';
    $('#sidebar').classList.remove('open');
    $('.mobile-overlay')?.classList.remove('show');
    renderView(view).catch((error) => handleError(error, 'No se pudo cargar esta sección'));
  }

  async function renderView(view) {
    if (view === 'dashboard') return renderDashboard();
    if (view === 'athletes') return renderAthletes();
    if (view === 'events') return renderEvents();
    if (view === 'matches') return renderMatches();
    if (view === 'settings') return renderSettings();
  }

  function countCard(icon, label, number, note) {
    return `<article class="stat-card"><div class="stat-head"><span>${label}</span><span class="stat-icon"><i class="${icon}"></i></span></div><div class="stat-number">${number}</div><div class="stat-note">${note}</div></article>`;
  }

  async function renderDashboard() {
    await refreshBaseData();
    const ranked = state.athletes.filter((athlete) => athlete.is_active && (Number(athlete.ranking_position) > 0 || Number(athlete.ranking_position_left) > 0)).length;
    const upcoming = state.events.filter((event) => event.status === 'upcoming').length;
    const completed = state.events.filter((event) => event.status === 'completed').length;
    const recent = state.matches.slice(0, 6);
    const athleteById = new Map(state.athletes.map((athlete) => [athlete.id, athlete]));
    $('#view-dashboard').innerHTML = `
      <div class="welcome-row"><div><h2>Estado del club</h2><p>Resumen de la información que se publica en el sitio.</p></div><span class="status-chip complete">Base conectada</span></div>
      <div class="stats-grid">
        ${countCard('ri-team-line','Atletas activos',state.athletes.filter(a=>a.is_active).length,`${ranked} con posición en el ranking`)}
        ${countCard('ri-calendar-event-line','Próximos eventos',upcoming,`${completed} eventos finalizados`)}
        ${countCard('ri-swords-line','Combates registrados',state.matches.length,'Los perfiles solo cuentan combates de vendetta')}
        ${countCard('ri-image-line','Atletas publicados',state.athletes.filter(a=>a.is_published&&a.is_active).length,'Visibles en el sitio público')}
      </div>
      <div class="dashboard-grid">
        <section class="panel-card"><div class="panel-heading"><h3>Actividad reciente</h3><button class="button ghost small" data-go="matches">Ver combates</button></div>
          ${recent.length ? `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Enfrentamiento</th><th>Resultado</th></tr></thead><tbody>${recent.map(match=>{
            const a=athleteById.get(match.athlete_a_id)?.full_name||'Atleta';
            const b=athleteById.get(match.athlete_b_id)?.full_name||match.opponent_name||'Rival';
            const winner=match.winner_side==='a'?a:match.winner_side==='b'?b:match.winner_side==='draw'?'Empate':'Pendiente';
            const score=match.score_a===null?'Sin marcador':`${match.score_a} - ${match.score_b}`;
            return `<tr><td>${dateLabel(match.match_date)}</td><td>${escapeHTML(a)} vs ${escapeHTML(b)}</td><td><span class="status-chip ${match.winner_side?'complete':'upcoming'}">${escapeHTML(winner)} · ${score}</span></td></tr>`;
          }).join('')}</tbody></table></div>` : `<div class="empty-state"><i class="ri-swords-line"></i>Aún no hay combates registrados.</div>`}
        </section>
        <section class="panel-card"><div class="panel-heading"><h3>Acciones rápidas</h3></div><div class="quick-actions">
          <button class="quick-action" data-go="athletes"><i class="ri-user-add-line"></i><span>Añadir atleta<small>Crear un nuevo perfil</small></span></button>
          <button class="quick-action" data-go="events"><i class="ri-calendar-event-line"></i><span>Crear evento<small>Publicar una nueva jornada</small></span></button>
          <button class="quick-action" data-go="matches"><i class="ri-trophy-line"></i><span>Registrar combate<small>Actualizar el récord de vendettas</small></span></button>
          <button class="quick-action" data-go="settings"><i class="ri-edit-box-line"></i><span>Editar datos del club<small>Contacto, redes y horarios</small></span></button>
        </div></section>
      </div>`;
    $$('[data-go]', $('#view-dashboard')).forEach(button => button.addEventListener('click', () => switchView(button.dataset.go)));
  }

  function athleteRow(athlete) {
    const rank = `D: ${athlete.ranking_position ? `#${athlete.ranking_position}` : '—'} · I: ${athlete.ranking_position_left ? `#${athlete.ranking_position_left}` : '—'}`;
    return `<tr>
      <td><div class="athlete-cell"><img class="avatar" src="${escapeHTML(photoURL(athlete.photo_url))}" alt="" onerror="this.src='../fotos/logo1x1.webp'"><div><strong>${escapeHTML(athlete.full_name)}</strong><div class="muted">${escapeHTML(athlete.slug)}</div></div></div></td>
      <td><span class="rank-chip">${rank}</span></td><td>${athlete.weight_kg ?? '—'} kg</td>
      <td><span class="status-chip ${athlete.is_active?'complete':'cancelled'}">${athlete.is_active?'Activo':'Archivado'}</span></td>
      <td><div class="row-actions"><button class="icon-action" data-edit-athlete="${athlete.id}" aria-label="Editar ${escapeHTML(athlete.full_name)}"><i class="ri-edit-line"></i></button><button class="icon-action" data-toggle-athlete="${athlete.id}" aria-label="${athlete.is_active?'Archivar':'Activar'} ${escapeHTML(athlete.full_name)}"><i class="${athlete.is_active?'ri-archive-line':'ri-refresh-line'}"></i></button></div></td>
    </tr>`;
  }

  function athleteFormHTML() {
    return `<section class="form-card"><h3 id="athlete-form-title">Nuevo atleta</h3><p class="form-intro">El perfil puede estar publicado o guardado como borrador.</p>
      <form id="athlete-form">
        <input type="hidden" id="athlete-id">
        <div class="form-grid">
          <label class="field full-span">Nombre completo<input id="athlete-name" maxlength="80" required placeholder="Nombre del atleta"></label>
          <label class="field">Identificador (slug)<input id="athlete-slug" maxlength="60" required placeholder="nombre-atleta"><span class="hint">Se crea automáticamente y no cambia después.</span></label>
          <label class="field">TOP · Mano derecha<input id="athlete-rank" type="number" min="1" step="1" placeholder="Sin TOP derecho"></label>
          <label class="field">TOP · Mano izquierda<input id="athlete-rank-left" type="number" min="1" step="1" placeholder="Sin TOP izquierdo"></label>
          <label class="field">Peso (kg)<input id="athlete-weight" type="number" min="1" max="300" step="0.1"></label>
          <label class="field">Altura (cm)<input id="athlete-height" type="number" min="50" max="250" step="0.1"></label>
          <label class="field">Edad<input id="athlete-age" type="number" min="1" max="100"></label>
          <label class="field">Estilo<input id="athlete-style" maxlength="60" placeholder="Hook, Toproll…"></label>
          <label class="field">Mano dominante<select id="athlete-hand"><option>Derecha</option><option>Izquierda</option><option>Ambas</option><option>No especificada</option></select></label>
          <label class="field">País<input id="athlete-country" value="El Salvador" maxlength="70"></label>
          <label class="field">Fuerza (0–100)<input id="athlete-strength" type="number" min="0" max="100"></label>
          <label class="field">Velocidad (0–100)<input id="athlete-speed" type="number" min="0" max="100"></label>
          <label class="field">Resistencia (0–100)<input id="athlete-endurance" type="number" min="0" max="100"></label>
          <label class="field">Técnica (0–100)<input id="athlete-technique" type="number" min="0" max="100"></label>
          <label class="field full-span">Fotografía<input id="athlete-photo" type="file" accept="image/jpeg,image/png,image/webp"><span class="hint">JPG, PNG o WEBP · máximo 8 MB.</span></label>
          <label class="field full-span">URL o ruta de imagen<input id="athlete-photo-url" placeholder="/fotos/atleta.webp"></label>
          <label class="field full-span">Biografía<textarea id="athlete-bio" maxlength="2000" placeholder="Información breve del atleta"></textarea></label>
          <label class="field full-span">Logros<textarea id="athlete-achievements" maxlength="2000" placeholder="Un logro por línea"></textarea></label>
        </div>
        <div class="check-row"><label><input id="athlete-active" type="checkbox" checked> Activo</label><label><input id="athlete-published" type="checkbox" checked> Publicado</label></div>
        <div class="form-actions"><button type="button" id="athlete-reset" class="button ghost">Limpiar</button><button type="submit" class="button primary">Guardar atleta</button></div>
      </form>
    </section>`;
  }

  async function renderAthletes() {
    await refreshBaseData();
    $('#view-athletes').innerHTML = `<div class="content-heading"><div><h2 class="section-title">Directorio de atletas</h2><p>Administra los TOP independientes de mano derecha e izquierda, perfiles, fotografías y datos deportivos.</p></div><button id="new-athlete" class="button primary"><i class="ri-add-line"></i> Nuevo atleta</button></div>
      <div class="management-layout"><section class="panel-card"><div class="panel-heading"><h3>Atletas registrados (${state.athletes.length})</h3><input id="athlete-filter" placeholder="Buscar atleta…" aria-label="Buscar atleta" style="max-width:190px;padding:9px 10px;border-radius:8px;border:1px solid var(--line);background:#0c1521;color:var(--text)"></div>
      <div class="table-wrap"><table><thead><tr><th>Atleta</th><th>TOP derecha / izquierda</th><th>Peso</th><th>Estado</th><th>Acciones</th></tr></thead><tbody id="athlete-table">${state.athletes.length?state.athletes.map(athleteRow).join(''):`<tr><td colspan="5"><div class="empty-state">No hay atletas.</div></td></tr>`}</tbody></table></div>
      <div class="help-note">El récord de victorias y derrotas no se modifica aquí: se calcula automáticamente a partir de los combates registrados.</div></section>${athleteFormHTML()}</div>`;
    $('#new-athlete').addEventListener('click', () => resetAthleteForm());
    $('#athlete-reset').addEventListener('click', resetAthleteForm);
    $('#athlete-filter').addEventListener('input', (event) => {
      const q = event.target.value.toLocaleLowerCase('es');
      $$('#athlete-table tr').forEach(row => row.hidden = !row.textContent.toLocaleLowerCase('es').includes(q));
    });
    $('#athlete-name').addEventListener('input', () => {
      if (!$('#athlete-id').value) $('#athlete-slug').value = toSlug($('#athlete-name').value);
    });
    $$('#athlete-table [data-edit-athlete]').forEach(button => button.addEventListener('click', () => editAthlete(button.dataset.editAthlete)));
    $$('#athlete-table [data-toggle-athlete]').forEach(button => button.addEventListener('click', () => toggleAthlete(button.dataset.toggleAthlete)));
    $('#athlete-form').addEventListener('submit', saveAthlete);
  }

  function resetAthleteForm() {
    $('#athlete-form').reset();
    $('#athlete-rank-left').value = '';
    $('#athlete-id').value = '';
    $('#athlete-slug').disabled = false;
    $('#athlete-form-title').textContent = 'Nuevo atleta';
    $('#athlete-country').value = 'El Salvador';
    $('#athlete-active').checked = true;
    $('#athlete-published').checked = true;
    state.editingAthlete = null;
  }

  function editAthlete(id) {
    const a = state.athletes.find(row => row.id === id);
    if (!a) return;
    state.editingAthlete = a;
    $('#athlete-form-title').textContent = `Editar: ${a.full_name}`;
    $('#athlete-id').value = a.id;
    $('#athlete-name').value = a.full_name;
    $('#athlete-slug').value = a.slug;
    $('#athlete-slug').disabled = true;
    $('#athlete-rank').value = a.ranking_position ?? '';
    $('#athlete-rank-left').value = a.ranking_position_left ?? '';
    $('#athlete-weight').value = a.weight_kg ?? '';
    $('#athlete-height').value = a.height_cm ?? '';
    $('#athlete-age').value = a.age ?? '';
    $('#athlete-style').value = a.style || '';
    $('#athlete-hand').value = a.dominant_hand || 'Derecha';
    $('#athlete-country').value = a.country || 'El Salvador';
    $('#athlete-strength').value = a.strength ?? '';
    $('#athlete-speed').value = a.speed ?? '';
    $('#athlete-endurance').value = a.endurance ?? '';
    $('#athlete-technique').value = a.technique ?? '';
    $('#athlete-photo-url').value = a.photo_url || '';
    $('#athlete-bio').value = a.bio || '';
    $('#athlete-achievements').value = a.achievements || '';
    $('#athlete-active').checked = a.is_active;
    $('#athlete-published').checked = a.is_published;
    $('#athlete-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function uploadImage(file, folder, slug) {
    if (!file) return null;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Formato no permitido. Usa JPG, PNG o WEBP.');
    if (file.size > 8 * 1024 * 1024) throw new Error('La imagen supera el límite de 8 MB.');

    // Confirm that this request still has the authorized owner session before
    // attempting a Storage write. Never expose or log the access token.
    const { data: sessionData, error: sessionError } = await db.auth.getSession();
    if (sessionError) throw new Error(`No se pudo verificar la sesión del administrador: ${sessionError.message}`);
    const ownerId = sessionData?.session?.user?.id || '';
    if (!ownerId || ownerId.toLowerCase() !== String(config.ownerUid || '').toLowerCase()) {
      throw new Error('La sesión del propietario no está activa. Cierra sesión e inicia nuevamente antes de subir imágenes.');
    }

    const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
    const nonce = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const path = `${folder}/${slug}-${nonce}.${ext}`;

    // Every upload uses a new unique path. upsert:false is intentional:
    // it requires only the owner's INSERT policy on storage.objects.
    // upsert:true would also require SELECT and UPDATE policies.
    const { error } = await db.storage.from('aq-media').upload(path, file, {
      upsert: false,
      contentType: file.type,
      cacheControl: '3600'
    });
    if (error) {
      console.error('Supabase Storage upload failed:', error);
      const status = error.statusCode ? ` (código ${error.statusCode})` : '';
      throw new Error(`Supabase Storage rechazó la imagen${status}: ${error.message || 'Error de permisos.'}`);
    }
    return db.storage.from('aq-media').getPublicUrl(path).data.publicUrl;
  }

  async function saveAthlete(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(form, true);
    try {
      const id = $('#athlete-id').value;
      const slug = id ? state.editingAthlete.slug : toSlug($('#athlete-slug').value);
      if (!slug) throw new Error('El identificador del atleta no es válido.');
      let photo = $('#athlete-photo-url').value.trim();
      const file = $('#athlete-photo').files[0];
      if (file) photo = await uploadImage(file, 'athletes', slug);
      const payload = {
        full_name: $('#athlete-name').value.trim(), slug,
        ranking_position: numericOrNull($('#athlete-rank').value),
        ranking_position_left: numericOrNull($('#athlete-rank-left').value),
        weight_kg: numericOrNull($('#athlete-weight').value),
        height_cm: numericOrNull($('#athlete-height').value), age: numericOrNull($('#athlete-age').value),
        style: $('#athlete-style').value.trim(), dominant_hand: $('#athlete-hand').value,
        country: $('#athlete-country').value.trim() || 'El Salvador',
        strength: numericOrNull($('#athlete-strength').value), speed: numericOrNull($('#athlete-speed').value),
        endurance: numericOrNull($('#athlete-endurance').value), technique: numericOrNull($('#athlete-technique').value),
        photo_url: photo, bio: $('#athlete-bio').value.trim(), achievements: $('#athlete-achievements').value.trim(),
        is_active: $('#athlete-active').checked, is_published: $('#athlete-published').checked,
        updated_at: new Date().toISOString()
      };
      if (!payload.full_name) throw new Error('Escribe el nombre del atleta.');
      if (id) {
        const { error } = await db.from('athletes').update(payload).eq('id', id);
        if (error) throw error;
      } else {
        payload.profile_path = `perfil.html?slug=${encodeURIComponent(slug)}`;
        const { error } = await db.from('athletes').insert(payload);
        if (error) throw error;
      }
      showMessage(id ? 'Perfil actualizado.' : 'Atleta creado.');
      await renderAthletes();
    } catch (error) { handleError(error, 'No se pudo guardar el atleta'); }
    finally { setBusy(form, false); }
  }

  async function toggleAthlete(id) {
    const athlete = state.athletes.find(row => row.id === id);
    if (!athlete) return;
    const next = !athlete.is_active;
    if (!confirm(`${next ? 'Activar' : 'Archivar'} a ${athlete.full_name}?`)) return;
    const { error } = await db.from('athletes').update({ is_active: next, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) return handleError(error, 'No se pudo cambiar el estado');
    showMessage(next ? 'Atleta activado.' : 'Atleta archivado.');
    await renderAthletes();
  }

  function eventStatusChip(status) {
    const labels = { upcoming: 'Próximo', completed: 'Finalizado', cancelled: 'Cancelado' };
    return `<span class="status-chip ${status==='completed'?'complete':status==='cancelled'?'cancelled':'upcoming'}">${labels[status] || status}</span>`;
  }

  function eventFormHTML() {
    const participantOptions = state.athletes.filter(a => a.is_active && a.is_published).map(a => `
      <label class="tournament-option"><input type="checkbox" value="${a.id}"><img src="${escapeHTML(photoURL(a.photo_url))}" alt=""><span>${escapeHTML(a.full_name)}<small data-hand-rank="${a.id}">TOP ${a.ranking_position || '—'}</small></span></label>`).join('');
    return `<section class="form-card"><h3 id="event-form-title">Nuevo evento</h3><p class="form-intro">Las vendettas llevan combates definidos. Los torneos usan doble eliminación: cada atleta queda eliminado tras dos derrotas.</p>
      <form id="event-form"><input type="hidden" id="event-id"><div class="form-grid">
        <label class="field full-span">Nombre del evento<input id="event-title" maxlength="100" required placeholder="Vendettas de noviembre"></label>
        <label class="field">Slug<input id="event-slug" maxlength="80" required placeholder="vendettas-noviembre"><span class="hint">Identificador único.</span></label>
        <label class="field">Fecha<input id="event-date" type="date" required></label>
        <label class="field">Hora de inicio<input id="event-start" type="time"></label>
        <label class="field">Hora de finalización<input id="event-end" type="time"></label>
        <label class="field full-span">Lugar<input id="event-location" maxlength="140" placeholder="Parque Central Norberto Morán"></label>
        <label class="field full-span">Detalle de ubicación<input id="event-location-detail" maxlength="180" placeholder="Quezaltepeque, La Libertad, El Salvador"></label>
        <label class="field full-span">Tipo de evento<select id="event-type"><option value="vendetta">Vendetta / jornada con combates definidos</option><option value="tournament">Torneo · Doble eliminación</option></select></label>
        <label class="field" id="event-hand-wrap">Mano del torneo<select id="event-hand"><option value="right">Mano derecha</option><option value="left">Mano izquierda</option></select><span class="hint">El cuadro completo se disputará con esta mano.</span></label>
        <label class="field full-span">Descripción del formato<input id="event-format" maxlength="140" value="Vendettas individuales · 1 vs 1"></label>
        <label class="field">Estado<select id="event-status"><option value="upcoming">Próximo</option><option value="completed">Finalizado</option><option value="cancelled">Cancelado</option></select></label>
        <label class="field">Imagen de portada<input id="event-cover" type="file" accept="image/jpeg,image/png,image/webp"><span class="hint">Opcional · máximo 8 MB.</span></label>
        <label class="field full-span">URL o ruta de imagen<input id="event-cover-url" placeholder="/fotos/eventos.webp"></label>
        <label class="field full-span">Descripción<textarea id="event-description" maxlength="2000"></textarea></label>
      </div><div class="check-row"><label><input id="event-featured" type="checkbox"> Destacar</label><label><input id="event-published" type="checkbox" checked> Publicado</label></div>
      <div class="form-actions"><button type="button" id="event-reset" class="button ghost">Limpiar</button><button type="submit" class="button primary">Guardar evento</button></div></form>
      <div id="tournament-tools" class="tournament-tools" hidden>
        <div class="tournament-tools-heading"><div><h4>Inscripción y cuadro</h4><p>Inscribe a los atletas y genera una llave completa. El sistema asigna rivales, administra ganadores y perdedores y avanza las rondas automáticamente.</p></div><span id="tournament-roster-status" class="status-chip upcoming">Sin cuadro</span></div>
        <div id="tournament-create-note" class="help-note">Primero guarda el evento. Después inscribe a los atletas y genera el cuadro de doble eliminación.</div>
        <div id="tournament-entries" class="tournament-entry-grid">${participantOptions || '<p class="muted">No hay atletas activos.</p>'}</div>
        <div class="tournament-actions"><button type="button" id="save-tournament-entries" class="button ghost">Guardar inscritos</button><button type="button" id="run-tournament-draw" class="button primary"><i class="ri-shuffle-line"></i> Generar cuadro completo</button></div>
        <p id="tournament-draw-message" class="tournament-draw-message"></p>
        <div id="tournament-bracket-workspace" class="tournament-bracket-workspace"></div>
      </div>
    </section>`;
  }

  async function renderEvents() {
    await refreshBaseData();
    const rows = state.events.map(event => `<tr><td><strong>${escapeHTML(event.title)}</strong><div class="muted">${escapeHTML(event.slug)}</div></td><td>${dateLabel(event.event_date)}</td><td>${event.event_type === 'tournament' ? `<span class="status-chip info">Torneo · ${event.competition_hand === 'left' ? 'Izquierda' : 'Derecha'}</span>` : '<span class="status-chip">Vendetta</span>'}</td><td>${eventStatusChip(event.status)}</td><td>${event.is_published?'Público':'Borrador'}</td><td><div class="row-actions"><button class="icon-action" data-edit-event="${event.id}" aria-label="Editar evento"><i class="ri-edit-line"></i></button>${event.event_type === 'tournament' ? `<button class="icon-action" data-manage-tournament="${event.id}" aria-label="Gestionar participantes y sorteo"><i class="ri-shuffle-line"></i></button>` : ''}<button class="icon-action delete" data-delete-event="${event.id}" aria-label="Eliminar evento"><i class="ri-delete-bin-line"></i></button></div></td></tr>`).join('');
    $('#view-events').innerHTML = `<div class="content-heading"><div><h2 class="section-title">Calendario de eventos</h2><p>Las vendettas usan combates registrados; los torneos avanzan por las llaves de ganadores y perdedores.</p></div><button id="new-event" class="button primary"><i class="ri-add-line"></i> Nuevo evento</button></div>
      <div class="management-layout"><section class="panel-card"><div class="panel-heading"><h3>Eventos registrados (${state.events.length})</h3></div><div class="table-wrap"><table><thead><tr><th>Evento</th><th>Fecha</th><th>Formato</th><th>Estado</th><th>Visibilidad</th><th>Acciones</th></tr></thead><tbody>${rows || `<tr><td colspan="6"><div class="empty-state">Todavía no hay eventos.</div></td></tr>`}</tbody></table></div><div class="help-note">En los torneos nuevos, el cuadro completo se genera automáticamente. Solo tendrás que elegir el ganador de cada combate; el sistema crea los siguientes enfrentamientos.</div></section>${eventFormHTML()}</div>`;
    $('#new-event').addEventListener('click', resetEventForm);
    $('#event-reset').addEventListener('click', resetEventForm);
    $('#event-title').addEventListener('input', () => { if (!$('#event-id').value) $('#event-slug').value = toSlug($('#event-title').value); });
    $('#event-type').addEventListener('change', () => {
      const format = $('#event-format');
      if ($('#event-type').value === 'tournament') format.value = 'Torneo · Doble eliminación';
      if ($('#event-type').value === 'vendetta') format.value = 'Vendettas individuales · 1 vs 1';
      updateTournamentTools();
    });
    $('#event-hand').addEventListener('change', refreshTournamentParticipantRankLabels);
    $$('#view-events [data-edit-event]').forEach(button => button.addEventListener('click', () => editEvent(button.dataset.editEvent)));
    $$('#view-events [data-manage-tournament]').forEach(button => button.addEventListener('click', () => editEvent(button.dataset.manageTournament)));
    $$('#view-events [data-delete-event]').forEach(button => button.addEventListener('click', () => deleteEvent(button.dataset.deleteEvent)));
    $('#event-form').addEventListener('submit', saveEvent);
    $('#save-tournament-entries').addEventListener('click', saveTournamentParticipants);
    $('#run-tournament-draw').addEventListener('click', runTournamentDraw);
    updateTournamentTools();
  }

  function updateTournamentTools() {
    const tools = $('#tournament-tools');
    if (!tools) return;
    const tournament = $('#event-type').value === 'tournament';
    tools.hidden = !tournament;
    const handWrap = $('#event-hand-wrap');
    if (handWrap) handWrap.hidden = !tournament;
    refreshTournamentParticipantRankLabels();
    const hasId = Boolean($('#event-id').value);
    $('#tournament-create-note').hidden = hasId;
    $('#tournament-entries').hidden = !hasId;
    $('#save-tournament-entries').hidden = !hasId;
    $('#run-tournament-draw').hidden = !hasId;
    $('#tournament-bracket-workspace').hidden = !hasId;
  }

  function refreshTournamentParticipantRankLabels() {
    const hand = $('#event-hand')?.value === 'left' ? 'left' : 'right';
    state.athletes.forEach(athlete => {
      const node = $(`[data-hand-rank="${athlete.id}"]`);
      if (node) { const rank = rankForHand(athlete, hand); node.textContent = rank ? `TOP ${rank}` : 'SIN TOP'; }
    });
  }

  async function loadTournamentParticipants(event) {
    const list = $('#tournament-entries');
    if (!list) return;
    const rows = await queryRows(db.from('event_participants').select('athlete_id,draw_position,has_bye').eq('event_id', event.id));
    const selected = new Map(rows.map(row => [row.athlete_id, row]));
    $$('#tournament-entries input[type="checkbox"]').forEach(input => {
      const entry = selected.get(input.value);
      input.checked = Boolean(entry);
      input.disabled = Boolean(event.tournament_drawn_at);
      const option = input.closest('.tournament-option');
      const byeTag = option?.querySelector('.tournament-bye-tag');
      if (byeTag) byeTag.remove();
      if (entry?.has_bye && option) {
        const tag = document.createElement('small');
        tag.className = 'tournament-bye-tag';
        tag.textContent = 'PASE DIRECTO';
        option.querySelector('span')?.appendChild(tag);
      }
    });
    const drawn = Boolean(event.tournament_drawn_at);
    $('#tournament-roster-status').textContent = drawn ? 'Cuadro generado' : 'Pendiente de sorteo';
    $('#tournament-roster-status').className = `status-chip ${drawn ? 'complete' : 'upcoming'}`;
    $('#save-tournament-entries').disabled = drawn;
    $('#run-tournament-draw').disabled = drawn || rows.length < 2;
    $('#run-tournament-draw').title = drawn ? 'El cuadro ya está generado' : rows.length < 2 ? 'Inscribe al menos dos atletas' : '';
    $('#run-tournament-draw').textContent = drawn ? 'Cuadro generado' : 'Generar cuadro completo';
    $('#tournament-draw-message').textContent = drawn
      ? `Cuadro generado el ${new Date(event.tournament_drawn_at).toLocaleString('es-SV')}. Registra los resultados en cada combate para avanzar las llaves.`
      : `${rows.length} atleta(s) inscritos. Necesitas al menos 2 para generar el cuadro.`;
    updateTournamentTools();
    await renderTournamentAdminBracket(event);
  }

  function resetEventForm() {
    $('#event-form').reset();
    $('#event-id').value = '';
    $('#event-form-title').textContent = 'Nuevo evento';
    $('#event-slug').disabled = false;
    $('#event-type').disabled = false;
    $('#event-status').value = 'upcoming';
    $('#event-type').value = 'vendetta';
    $('#event-format').value = 'Vendettas individuales · 1 vs 1';
    $('#event-hand').value = 'right';
    $('#event-hand').disabled = false;
    $('#tournament-bracket-workspace').innerHTML = '';
    $('#event-published').checked = true;
    state.editingEvent = null;
    updateTournamentTools();
  }

  async function editEvent(id) {
    const e = state.events.find(row => row.id === id);
    if (!e) return;
    state.editingEvent = e;
    $('#event-form-title').textContent = `Editar: ${e.title}`;
    $('#event-id').value = e.id;
    $('#event-title').value = e.title;
    $('#event-slug').value = e.slug;
    $('#event-slug').disabled = true;
    $('#event-date').value = e.event_date;
    $('#event-start').value = timeLabel(e.start_time);
    $('#event-end').value = timeLabel(e.end_time);
    $('#event-location').value = e.location_name || '';
    $('#event-location-detail').value = e.location_detail || '';
    $('#event-format').value = e.event_format || '';
    $('#event-type').value = e.event_type || 'vendetta';
    $('#event-hand').value = e.competition_hand || 'right';
    $('#event-hand').disabled = Boolean(e.tournament_drawn_at);
    $('#event-type').disabled = Boolean(e.tournament_drawn_at);
    $('#event-status').value = e.status;
    $('#event-cover-url').value = e.cover_url || '';
    $('#event-description').value = e.description || '';
    $('#event-featured').checked = e.is_featured;
    $('#event-published').checked = e.is_published;
    updateTournamentTools();
    if (e.event_type === 'tournament') await loadTournamentParticipants(e);
    $('#event-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveEvent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(form, true);
    try {
      const id = $('#event-id').value;
      const slug = id ? state.editingEvent.slug : toSlug($('#event-slug').value);
      let cover = $('#event-cover-url').value.trim();
      const file = $('#event-cover').files[0];
      if (file) cover = await uploadImage(file, 'events', slug);
      const payload = {
        title: $('#event-title').value.trim(), slug, event_date: $('#event-date').value,
        start_time: $('#event-start').value || null, end_time: $('#event-end').value || null,
        location_name: $('#event-location').value.trim(), location_detail: $('#event-location-detail').value.trim(),
        event_format: $('#event-format').value.trim(), event_type: $('#event-type').value, competition_hand: $('#event-hand').value === 'left' ? 'left' : 'right', status: $('#event-status').value,
        cover_url: cover, description: $('#event-description').value.trim(),
        is_featured: $('#event-featured').checked, is_published: $('#event-published').checked,
        updated_at: new Date().toISOString()
      };
      if (!payload.title || !payload.event_date) throw new Error('Completa el nombre y la fecha.');
      let savedId = id;
      if (id) {
        const result = await db.from('events').update(payload).eq('id', id);
        if (result.error) throw result.error;
      } else {
        const result = await db.from('events').insert(payload).select('id').single();
        if (result.error) throw result.error;
        savedId = result.data.id;
      }
      if (payload.event_type === 'tournament') {
        const visibilityUpdate = await db.from('matches')
          .update({ is_published: payload.is_published, updated_at: new Date().toISOString() })
          .eq('event_id', savedId);
        if (visibilityUpdate.error) throw visibilityUpdate.error;
      }
      showMessage(id ? 'Evento actualizado.' : 'Evento creado.');
      await renderEvents();
      if (payload.event_type === 'tournament') await editEvent(savedId);
    } catch (error) { handleError(error, 'No se pudo guardar el evento'); }
    finally { setBusy(form, false); }
  }

  async function saveTournamentParticipants() {
    const eventId = $('#event-id').value;
    if (!eventId) return showMessage('Guarda el evento antes de inscribir participantes.', 'info');
    const event = state.events.find(row => row.id === eventId);
    if (!event || event.tournament_drawn_at) return showMessage('La inscripción está bloqueada porque el sorteo ya se realizó.', 'error');
    const selectedIds = $$('#tournament-entries input[type="checkbox"]:checked').map(input => input.value);
    if (new Set(selectedIds).size !== selectedIds.length) return showMessage('Hay participantes duplicados.', 'error');
    try {
      const existing = await queryRows(db.from('event_participants').select('athlete_id').eq('event_id', eventId));
      const existingIds = new Set(existing.map(row => row.athlete_id));
      const selectedSet = new Set(selectedIds);
      const removed = [...existingIds].filter(id => !selectedSet.has(id));
      const added = selectedIds.filter(id => !existingIds.has(id));
      if (removed.length) {
        const { error } = await db.from('event_participants').delete().eq('event_id', eventId).in('athlete_id', removed);
        if (error) throw error;
      }
      if (added.length) {
        const { error } = await db.from('event_participants').insert(added.map(athlete_id => ({ event_id: eventId, athlete_id })));
        if (error) throw error;
      }
      showMessage(`Inscripción actualizada: ${selectedIds.length} participante(s).`);
      const refreshedEvent = (await queryRows(db.from('events').select('*').eq('id', eventId).limit(1)))[0] || event;
      await loadTournamentParticipants(refreshedEvent);
    } catch (error) { handleError(error, 'No se pudieron guardar los participantes'); }
  }

  async function runTournamentDraw() {
    const eventId = $('#event-id').value;
    const event = state.events.find(row => row.id === eventId);
    if (!event || event.event_type !== 'tournament') return;
    if (event.tournament_drawn_at) return showMessage('Este torneo ya tiene un cuadro generado.', 'error');
    const button = $('#run-tournament-draw');
    try {
      const participants = await queryRows(db.from('event_participants').select('athlete_id').eq('event_id', eventId));
      const checkedIds = $$('#tournament-entries input[type="checkbox"]:checked').map(input => input.value).sort();
      const savedIds = participants.map(row => row.athlete_id).sort();
      if (checkedIds.length !== savedIds.length || checkedIds.some((id, index) => id !== savedIds[index])) {
        throw new Error('La inscripción cambió. Pulsa «Guardar inscritos» antes de generar el cuadro.');
      }
      if (participants.length < 2) throw new Error('Inscribe al menos dos atletas antes de generar el cuadro.');
      if (participants.length > 64) throw new Error('El cuadro admite un máximo de 64 participantes.');
      if (!confirm(`Se generará un cuadro de doble eliminación para ${participants.length} atletas. Los emparejamientos serán aleatorios y cada atleta quedará eliminado tras dos derrotas. ¿Continuar?`)) return;
      button.disabled = true;
      button.textContent = 'Generando cuadro…';
      const { data, error } = await db.rpc('generate_aq_double_elimination_bracket', { p_event_id: eventId });
      if (error) throw error;
      showMessage(`Cuadro generado: ${participants.length} participantes, ${data?.initial_byes || 0} pase(s) directo(s) y ${data?.ready_matches || 0} combate(s) listos para disputar.`);
      await refreshBaseData();
      await renderEvents();
      await editEvent(eventId);
    } catch (error) {
      handleError(error, 'No se pudo generar el cuadro');
      if (button?.isConnected) {
        button.disabled = false;
        button.innerHTML = '<i class="ri-shuffle-line"></i> Generar cuadro completo';
      }
    }
  }

  function tournamentBracketFighter(athleteId, source, hand = 'right') {
    const athlete = state.athletes.find(row => row.id === athleteId);
    if (athlete) {
      return `<div class="tournament-bracket-fighter"><img src="${escapeHTML(photoURL(athlete.photo_url))}" alt=""><span><strong>${escapeHTML(athlete.full_name)}</strong>${rankForHand(athlete,hand) ? `<small>TOP ${rankForHand(athlete,hand)}</small>` : ''}</span></div>`;
    }
    return `<div class="tournament-bracket-fighter pending"><span><strong>Por definir</strong><small>${escapeHTML(source || 'Esperando clasificación')}</small></span></div>`;
  }

  function renderTournamentBracketHTML(rows, eventId, hand = 'right') {
    const visibleRows = rows.filter(row => row.status !== 'cancelled' && row.status !== 'skipped');
    if (!visibleRows.length) return '<div class="help-note">El cuadro todavía no tiene enfrentamientos disponibles.</div>';
    const groups = new Map();
    visibleRows.forEach(row => {
      if (!groups.has(row.display_round)) groups.set(row.display_round, []);
      groups.get(row.display_round).push(row);
    });
    const rounds = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([round, matches]) => `
      <section class="tournament-bracket-round"><h5>${escapeHTML(matches[0].display_label || `Etapa ${round}`)}</h5>
        ${matches.sort((a, b) => a.match_order - b.match_order).map(match => {
          const winner = state.athletes.find(row => row.id === match.winner_athlete_id);
          const matchRecord = state.matches.find(row => row.id === match.match_id);
          const statusLabel = match.status === 'ready' ? 'Pendiente de resultado'
            : match.status === 'completed' ? 'Finalizado'
            : match.status === 'bye' ? 'Pase directo'
            : 'Esperando clasificación';
          const result = match.status === 'completed'
            ? `<div class="tournament-bracket-result">Ganador: <strong>${escapeHTML(winner?.full_name || 'Atleta')}</strong>${match.score_a !== null && match.score_a !== undefined ? `<small>${match.score_a} - ${match.score_b}</small>` : ''}</div>`
            : match.status === 'bye'
              ? `<div class="tournament-bracket-result bye">Avanza: <strong>${escapeHTML(winner?.full_name || 'Atleta')}</strong> · pase directo</div>`
              : '';
          const controls = match.status === 'ready' ? `
            <div class="tournament-bracket-controls">
              <label>Ganador<select data-bracket-winner><option value="">Seleccionar ganador</option><option value="${match.athlete_a_id}">${escapeHTML(state.athletes.find(row => row.id === match.athlete_a_id)?.full_name || 'Atleta A')}</option><option value="${match.athlete_b_id}">${escapeHTML(state.athletes.find(row => row.id === match.athlete_b_id)?.full_name || 'Atleta B')}</option></select></label>
              <div class="tournament-score-inputs"><label>Marcador A<input data-bracket-score-a type="number" min="0" max="99" placeholder="—"></label><label>Marcador B<input data-bracket-score-b type="number" min="0" max="99" placeholder="—"></label></div>
              <button type="button" class="button primary small" data-save-bracket-match="${match.id}">Guardar resultado y avanzar</button>
            </div>` : '';
          const conditional = match.stage === 'reset' && match.status === 'waiting'
            ? '<p class="tournament-bracket-condition">Solo se activa si el campeón de perdedores gana la primera gran final.</p>' : '';
          return `<article class="tournament-bracket-match ${match.status}" data-bracket-card="${match.id}">
            <div class="tournament-bracket-match-head"><span>Combate ${match.match_order}</span><small>${statusLabel}</small></div>
            <div class="tournament-bracket-pair">${tournamentBracketFighter(match.athlete_a_id, match.source_a, hand)}<span>VS</span>${tournamentBracketFighter(match.athlete_b_id, match.source_b, hand)}</div>
            ${result}${conditional}${controls}
          </article>`;
        }).join('')}
      </section>`).join('');
    return `<div class="tournament-bracket-heading"><div><h4>Cuadro de doble eliminación</h4><p>Registra el ganador de cada combate. El ganador avanza en su llave; el perdedor pasa a la llave de perdedores. La segunda derrota elimina al atleta.</p></div><button type="button" class="button ghost small" id="reset-tournament-bracket">Reiniciar cuadro</button></div><div class="tournament-bracket-rounds">${rounds}</div>`;
  }

  async function renderTournamentAdminBracket(event) {
    const workspace = $('#tournament-bracket-workspace');
    if (!workspace) return;
    const rows = await queryRows(db.from('tournament_bracket_matches').select('*').eq('event_id', event.id).order('display_round', { ascending: true }).order('match_order', { ascending: true }));
    if (!rows.length) {
      workspace.innerHTML = event.tournament_drawn_at
        ? '<div class="help-note">Este torneo se sorteó con el formato anterior. Para usar doble eliminación, crea un torneo nuevo; no se modifican los resultados históricos.</div>'
        : '';
      return;
    }
    workspace.innerHTML = renderTournamentBracketHTML(rows, event.id, event.competition_hand === 'left' ? 'left' : 'right');
    $$('[data-save-bracket-match]', workspace).forEach(button => button.addEventListener('click', () => saveTournamentBracketResult(button.dataset.saveBracketMatch, event.id, button)));
    $('#reset-tournament-bracket', workspace)?.addEventListener('click', () => resetTournamentBracket(event.id));
  }

  async function saveTournamentBracketResult(bracketMatchId, eventId, button) {
    const card = button.closest('[data-bracket-card]');
    const winnerId = $('[data-bracket-winner]', card)?.value;
    if (!winnerId) return showMessage('Selecciona quién ganó el combate.', 'error');
    const scoreA = numericOrNull($('[data-bracket-score-a]', card)?.value);
    const scoreB = numericOrNull($('[data-bracket-score-b]', card)?.value);
    if ((scoreA === null) !== (scoreB === null)) return showMessage('Completa ambos marcadores o deja los dos vacíos.', 'error');
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Guardando…';
    try {
      const { error } = await db.rpc('save_aq_double_elimination_result', {
        p_bracket_match_id: bracketMatchId,
        p_winner_athlete_id: winnerId,
        p_score_a: scoreA,
        p_score_b: scoreB
      });
      if (error) throw error;
      showMessage('Resultado guardado. El cuadro avanzó automáticamente.');
      await refreshBaseData();
      const event = state.events.find(row => row.id === eventId);
      if (event) await loadTournamentParticipants(event);
    } catch (error) {
      handleError(error, 'No se pudo guardar el resultado');
      if (button.isConnected) { button.disabled = false; button.textContent = original; }
    }
  }

  async function resetTournamentBracket(eventId) {
    if (!confirm('Esto eliminará los resultados y combates generados por este cuadro y permitirá volver a sortear. Los participantes inscritos se conservarán. ¿Continuar?')) return;
    try {
      const { error } = await db.rpc('reset_aq_double_elimination_bracket', { p_event_id: eventId });
      if (error) throw error;
      showMessage('Cuadro reiniciado. La lista de participantes se conservó.');
      await refreshBaseData();
      const event = state.events.find(row => row.id === eventId);
      if (event) await loadTournamentParticipants(event);
    } catch (error) { handleError(error, 'No se pudo reiniciar el cuadro'); }
  }

  async function deleteEvent(id) {
    const e = state.events.find(row => row.id === id);
    if (!e || !confirm(`Eliminar el evento «${e.title}»? Los combates vinculados se conservarán sin evento.`)) return;
    const { error } = await db.from('events').delete().eq('id', id);
    if (error) return handleError(error, 'No se pudo eliminar el evento');
    showMessage('Evento eliminado.');
    await renderEvents();
  }

  function matchFormHTML() {
    const athleteOptions = state.athletes.map(a => `<option value="${a.id}">${escapeHTML(a.full_name)}${a.ranking_position?` · D#${a.ranking_position}`:''}${a.ranking_position_left?` · I#${a.ranking_position_left}`:''}</option>`).join('');
    const eventOptions = state.events.filter(e => e.event_type !== 'tournament' || e.id === state.editingMatch?.event_id).map(e => `<option value="${e.id}">${escapeHTML(e.title)} · ${dateLabel(e.event_date)}</option>`).join('');
    return `<section class="form-card"><h3 id="match-form-title">Registrar combate</h3><p class="form-intro">Este formulario registra vendettas. Un resultado definitivo también puede cambiar el ranking: si gana el atleta con peor posición, intercambia el puesto con su rival; si gana alguien sin TOP frente a un rankeado, ocupa su puesto y el rival baja una posición.</p>
      <form id="match-form"><input type="hidden" id="match-id"><div class="form-grid">
        <label class="field full-span">Evento (opcional)<select id="match-event"><option value="">Sin evento asociado</option>${eventOptions}</select></label>
        <label class="field">Mano disputada<select id="match-hand"><option value="right">Derecha</option><option value="left">Izquierda</option></select></label>
        <label class="field">Atleta A<select id="match-a" required><option value="">Seleccionar atleta</option>${athleteOptions}</select></label>
        <label class="field">Atleta B<select id="match-b"><option value="">Rival externo / no registrado</option>${athleteOptions}</select></label>
        <label class="field full-span" id="external-opponent-field">Nombre del rival externo<input id="match-opponent" maxlength="80" placeholder="Nombre del rival"></label>
        <label class="field">Fecha<input id="match-date" type="date" required></label>
        <label class="field">Tipo de combate / fase<input id="match-label" value="Vendetta" maxlength="60"></label>
        <label class="field">Número de ronda<input id="match-round" type="number" min="1" max="24" value="1"></label>
        <label class="field">Puntuación A<input id="match-score-a" type="number" min="0" max="99" placeholder="Opcional"></label>
        <label class="field">Puntuación B<input id="match-score-b" type="number" min="0" max="99" placeholder="Opcional"></label>
        <label class="field full-span">Resultado<select id="match-winner"><option value="">Pendiente / sin resultado</option><option value="a">Ganó atleta A</option><option value="b">Ganó atleta B</option><option value="draw">Empate</option></select></label>
        <label class="field full-span">Notas<textarea id="match-notes" maxlength="1000" placeholder="Notas adicionales (opcional)"></textarea></label>
      </div><div class="check-row"><label><input id="match-published" type="checkbox" checked> Publicar resultado</label></div>
      <div class="form-actions"><button type="button" id="match-reset" class="button ghost">Limpiar</button><button type="submit" class="button primary">Guardar combate</button></div></form>
      <div class="help-note">Para resultados de combates disputados fuera del club, elige «Rival externo» y escribe su nombre. Los combates de torneos nuevos se gestionan desde el cuadro de doble eliminación para que las dos llaves avancen correctamente.</div>
    </section>`;
  }

  async function renderMatches() {
    await refreshBaseData();
    const bracketRows = await queryRows(db.from('tournament_bracket_matches').select('match_id').not('match_id', 'is', null));
    const bracketMatchIds = new Set(bracketRows.map(row => row.match_id).filter(Boolean));
    const athleteById = new Map(state.athletes.map(a => [a.id, a]));
    const eventById = new Map(state.events.map(e => [e.id, e]));
    const rows = state.matches.map(m => {
      const a = athleteById.get(m.athlete_a_id)?.full_name || 'Atleta';
      const b = athleteById.get(m.athlete_b_id)?.full_name || m.opponent_name || 'Rival';
      const winner = m.winner_side === 'a' ? a : m.winner_side === 'b' ? b : m.winner_side === 'draw' ? 'Empate' : 'Pendiente';
      const score = m.score_a === null ? '—' : `${m.score_a} - ${m.score_b}`;
      const managedByBracket = bracketMatchIds.has(m.id);
      const actions = managedByBracket
        ? '<span class="status-chip info">Gestionar en cuadro</span>'
        : m.vendetta_rank_applied_at
          ? `<div class="row-actions"><button class="icon-action" data-edit-match="${m.id}" aria-label="Editar datos secundarios del combate"><i class="ri-edit-line"></i></button><span class="status-chip complete">Ranking aplicado</span></div>`
          : `<div class="row-actions"><button class="icon-action" data-edit-match="${m.id}" aria-label="Editar combate"><i class="ri-edit-line"></i></button><button class="icon-action delete" data-delete-match="${m.id}" aria-label="Eliminar combate"><i class="ri-delete-bin-line"></i></button></div>`;
      return `<tr><td>${dateLabel(m.match_date)}</td><td>${m.hand_side === 'left' ? 'Izquierda' : 'Derecha'}</td><td><strong>${escapeHTML(a)} vs ${escapeHTML(b)}</strong></td><td>${score}</td><td>${escapeHTML(eventById.get(m.event_id)?.title || '—')}</td><td>${escapeHTML(m.match_label || `Ronda ${m.round_number || 1}`)}</td><td>${escapeHTML(winner)}</td><td>${actions}</td></tr>`;
    }).join('');
    $('#view-matches').innerHTML = `<div class="content-heading"><div><h2 class="section-title">Combates y resultados</h2><p>Cada vendetta se registra con mano derecha o izquierda y afecta únicamente el TOP de esa mano. Los torneos también quedan separados por mano.</p></div><button id="new-match" class="button primary"><i class="ri-add-line"></i> Registrar combate</button></div>
      <div class="management-layout"><section class="panel-card"><div class="panel-heading"><h3>Historial (${state.matches.length})</h3></div><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Mano</th><th>Enfrentamiento</th><th>Marcador</th><th>Evento</th><th>Fase</th><th>Ganador</th><th>Acciones</th></tr></thead><tbody>${rows || `<tr><td colspan="8"><div class="empty-state">Todavía no hay combates.</div></td></tr>`}</tbody></table></div></section>${matchFormHTML()}</div>`;
    $('#new-match').addEventListener('click', resetMatchForm);
    $('#match-reset').addEventListener('click', resetMatchForm);
    $('#match-b').addEventListener('change', updateOpponentField);
    $$('#view-matches [data-edit-match]').forEach(button => button.addEventListener('click', () => editMatch(button.dataset.editMatch)));
    $$('#view-matches [data-delete-match]').forEach(button => button.addEventListener('click', () => deleteMatch(button.dataset.deleteMatch)));
    $('#match-form').addEventListener('submit', saveMatch);
    updateOpponentField();
  }

  function updateOpponentField() {
    const isExternal = !$('#match-b').value;
    $('#external-opponent-field').hidden = !isExternal;
    $('#match-opponent').required = isExternal;
  }

  function resetMatchForm() {
    $('#match-form').reset();
    $('#match-id').value = '';
    $('#match-form-title').textContent = 'Registrar combate';
    $('#match-label').value = 'Vendetta';
    $('#match-round').value = 1;
    $('#match-hand').value = 'right';
    $('#match-published').checked = true;
    ['#match-event','#match-hand','#match-a','#match-b','#match-winner'].forEach(selector => { const field = $(selector); if (field) field.disabled = false; });
    $('#match-form').querySelector('.hint.rank-lock-note')?.remove();
    state.editingMatch = null;
    updateOpponentField();
  }

  function editMatch(id) {
    const m = state.matches.find(row => row.id === id);
    if (!m) return;
    state.editingMatch = m;
    $('#match-form-title').textContent = 'Editar combate';
    $('#match-id').value = m.id;
    $('#match-event').value = m.event_id || '';
    $('#match-hand').value = m.hand_side || 'right';
    $('#match-a').value = m.athlete_a_id;
    $('#match-b').value = m.athlete_b_id || '';
    $('#match-opponent').value = m.opponent_name || '';
    $('#match-date').value = m.match_date;
    $('#match-label').value = m.match_label || 'Vendetta';
    $('#match-round').value = m.round_number || 1;
    $('#match-score-a').value = m.score_a ?? '';
    $('#match-score-b').value = m.score_b ?? '';
    $('#match-winner').value = m.winner_side || '';
    $('#match-notes').value = m.notes || '';
    $('#match-published').checked = m.is_published;
    const rankLocked = Boolean(m.vendetta_rank_applied_at);
    ['#match-event','#match-hand','#match-a','#match-b','#match-winner'].forEach(selector => { const field = $(selector); if (field) field.disabled = rankLocked; });
    if (rankLocked) {
      const note = document.createElement('p');
      note.className = 'hint rank-lock-note';
      note.textContent = 'Este resultado ya modificó el ranking de su mano. No se pueden cambiar mano, atletas, evento ni ganador; solo datos secundarios como fecha, marcador y notas.';
      $('#match-form').querySelector('.form-intro')?.insertAdjacentElement('afterend', note);
    }
    updateOpponentField();
    $('#match-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveMatch(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(form, true);
    try {
      const id = $('#match-id').value;
      const athleteB = $('#match-b').value || null;
      const scoreA = numericOrNull($('#match-score-a').value);
      const scoreB = numericOrNull($('#match-score-b').value);
      if ((scoreA === null) !== (scoreB === null)) throw new Error('Completa ambos marcadores o deja los dos vacíos.');
      const payload = {
        event_id: $('#match-event').value || null,
        hand_side: $('#match-hand').value === 'left' ? 'left' : 'right',
        athlete_a_id: $('#match-a').value,
        athlete_b_id: athleteB,
        opponent_name: athleteB ? null : $('#match-opponent').value.trim(),
        winner_side: $('#match-winner').value || null,
        score_a: scoreA, score_b: scoreB, match_date: $('#match-date').value,
        match_label: $('#match-label').value.trim() || 'Combate', round_number: numericOrNull($('#match-round').value) || 1, match_order: state.editingMatch?.match_order ?? null, notes: $('#match-notes').value.trim(),
        is_published: $('#match-published').checked, updated_at: new Date().toISOString()
      };
      if (!payload.athlete_a_id || !payload.match_date) throw new Error('Selecciona un atleta y una fecha.');
      if (athleteB && athleteB === payload.athlete_a_id) throw new Error('Un atleta no puede enfrentarse a sí mismo.');
      if (payload.winner_side === 'a' && scoreA !== null && scoreA < scoreB) throw new Error('El marcador no coincide con el ganador seleccionado.');
      if (payload.winner_side === 'b' && scoreB !== null && scoreB < scoreA) throw new Error('El marcador no coincide con el ganador seleccionado.');
      if (payload.winner_side === 'draw' && scoreA !== null && scoreA !== scoreB) throw new Error('Un empate necesita marcadores iguales.');
      const result = id ? await db.from('matches').update(payload).eq('id', id) : await db.from('matches').insert(payload);
      if (result.error) throw result.error;
      showMessage(id ? 'Vendetta actualizada. Récord y ranking sincronizados.' : 'Vendetta registrada. Récord y ranking actualizados según el resultado.');
      await renderMatches();
    } catch (error) { handleError(error, 'No se pudo guardar el combate'); }
    finally { setBusy(form, false); }
  }

  async function deleteMatch(id) {
    const existing = state.matches.find(row => row.id === id);
    if (existing?.vendetta_rank_applied_at) return showMessage('Este resultado ya modificó el ranking y no se puede eliminar desde el panel. Corrige la clasificación con una nueva vendetta.', 'error');
    if (!confirm('Eliminar este combate? El récord se recalculará automáticamente.')) return;
    const { error } = await db.from('matches').delete().eq('id', id);
    if (error) return handleError(error, 'No se pudo eliminar el combate');
    showMessage('Combate eliminado y récords recalculados.');
    await renderMatches();
  }

  function renderSettings() {
    const s = state.settings || {};
    const val = (key, fallback = '') => escapeHTML(s[key] ?? fallback);
    $('#view-settings').innerHTML = `<div class="content-heading"><div><h2 class="section-title">Datos y contenido del club</h2><p>Administra información de contacto, textos públicos e imágenes principales.</p></div></div>
      <div class="settings-layout"><div>
        <section class="form-card"><h3>Información general</h3><p class="form-intro">Datos que aparecen en contacto, pie de página y enlaces públicos.</p>
        <form id="settings-form"><div class="form-grid">
          <label class="field full-span">Nombre del club<input id="setting-name" value="${val('club_name','Armwrestling Quezaltepeque')}" required maxlength="100"></label>
          <label class="field">WhatsApp (solo dígitos, con país)<input id="setting-phone" value="${val('phone','50378683237')}" pattern="[0-9]{8,15}" required></label>
          <label class="field">Instagram URL<input id="setting-instagram" type="url" value="${val('instagram_url')}" maxlength="300"></label>
          <label class="field full-span">TikTok URL<input id="setting-tiktok" type="url" value="${val('tiktok_url')}" maxlength="300"></label>
          <label class="field full-span">Lugar de entrenamiento<input id="setting-location" value="${val('training_location')}" maxlength="180"></label>
          <label class="field full-span">Horario publicado<input id="setting-schedule" value="${val('training_schedule')}" maxlength="180"></label>
          <label class="field full-span">Lema del club<input id="setting-slogan" value="${val('slogan')}" maxlength="160"></label>
          <label class="field full-span">Descripción pública / SEO<textarea id="setting-description" maxlength="700">${val('public_description')}</textarea></label>
        </div>
        </section>
        <section class="form-card section-spacer"><h3>Contenido de las páginas</h3><p class="form-intro">Edita los textos principales de Inicio, Nosotros y Contacto.</p>
          <div class="form-grid">
            <label class="field full-span">Inicio · Título principal<input id="setting-home-title" value="${val('home_hero_title','ARMWRESTLING EN EL SALVADOR')}" maxlength="120"></label>
            <label class="field full-span">Inicio · Frase destacada<input id="setting-home-accent" value="${val('home_hero_accent','FUERZA · DISCIPLINA · HONOR')}" maxlength="120"></label>
            <label class="field full-span">Inicio · Descripción<textarea id="setting-home-subtitle" maxlength="500">${val('home_hero_subtitle')}</textarea></label>
            <label class="field">Inicio · Familia (línea superior)<input id="setting-family-kicker" value="${val('home_family_kicker')}" maxlength="100"></label>
            <label class="field">Inicio · Familia (título)<input id="setting-family-title" value="${val('home_family_title')}" maxlength="100"></label>
            <label class="field full-span">Inicio · Texto de familia<textarea id="setting-family-text" maxlength="500">${val('home_family_text')}</textarea></label>
            <label class="field full-span">Inicio · Título de entrenamientos<input id="setting-training-title" value="${val('home_training_title')}" maxlength="140"></label>
            <label class="field full-span">Nosotros · Título principal<input id="setting-about-heading" value="${val('about_heading')}" maxlength="150"></label>
            <label class="field full-span">Nosotros · Presentación<textarea id="setting-about-text" maxlength="700">${val('about_text')}</textarea></label>
            <label class="field full-span">Contacto · Texto introductorio<textarea id="setting-contact-intro" maxlength="400">${val('contact_intro')}</textarea></label>
          </div>
        </section>
        <section class="form-card section-spacer"><h3>Imágenes principales</h3><p class="form-intro">Sube el logotipo y las imágenes de Inicio y Nosotros. JPG, PNG o WEBP · máximo 8 MB.</p>
          <div class="form-grid">
            <label class="field full-span">Logotipo del club<input id="setting-logo-file" type="file" accept="image/jpeg,image/png,image/webp"><span class="hint">Actual: ${val('logo_url','imagen actual del sitio')}</span><input id="setting-logo-url" value="${val('logo_url')}" placeholder="URL o ruta del logotipo"></label>
            <label class="field full-span">Imagen principal de Inicio<input id="setting-hero-file" type="file" accept="image/jpeg,image/png,image/webp"><span class="hint">Actual: ${val('hero_image_url','imagen actual del sitio')}</span><input id="setting-hero-url" value="${val('hero_image_url')}" placeholder="URL o ruta de imagen de portada"></label>
            <label class="field full-span">Imagen de Nosotros<input id="setting-about-file" type="file" accept="image/jpeg,image/png,image/webp"><span class="hint">Actual: ${val('about_image_url','imagen actual del sitio')}</span><input id="setting-about-url" value="${val('about_image_url')}" placeholder="URL o ruta de imagen de Nosotros"></label>
          </div>
        </section>
        <div class="form-actions"><button type="button" id="refresh-settings" class="button ghost">Recargar datos</button><button type="button" id="save-settings" class="button primary">Guardar todo el contenido</button></div>
        <section class="danger-zone section-spacer"><h4>Seguridad de cuenta</h4><p class="muted">Cambia la contraseña de la cuenta propietaria. Usa una contraseña larga y única.</p>
          <form id="password-form" class="form-grid"><label class="field">Nueva contraseña<input id="new-password" type="password" minlength="12" autocomplete="new-password" required></label><label class="field">Confirmar contraseña<input id="confirm-password" type="password" minlength="12" autocomplete="new-password" required></label><div class="field full-span"><button class="button ghost" type="submit">Actualizar contraseña</button></div></form>
        </section>
      </div>
      <aside><section class="settings-note"><h3>Publicación y seguridad</h3><p>La autorización de escritura se valida en PostgreSQL con Row Level Security; no depende de este panel ni de ocultar controles.</p><ul><li>No crees usuarios adicionales desde el panel.</li><li>No compartas credenciales de acceso.</li><li>Nunca publiques una clave service_role o secret.</li><li>Haz exportaciones de respaldo después de cambios importantes.</li></ul></section>
        <section class="panel-card section-spacer"><div class="panel-heading"><h3>Respaldo de datos</h3></div><p class="muted" style="font-size:11px">Descarga los datos estructurados del club en formato JSON. Las imágenes deben conservarse también en Storage.</p><button id="export-backup" class="button ghost full"><i class="ri-download-cloud-2-line"></i> Exportar respaldo JSON</button></section>
      </aside></div>`;
    $('#save-settings').addEventListener('click', saveSettings);
    $('#refresh-settings').addEventListener('click', async () => { await refreshBaseData(); renderSettings(); showMessage('Datos recargados.'); });
    $('#password-form').addEventListener('submit', changePassword);
    $('#export-backup').addEventListener('click', exportBackup);
  }

  async function saveSettings() {
    const button = $('#save-settings');
    const original = button.innerHTML;
    button.disabled = true; button.textContent = 'Guardando…';
    try {
      const current = state.settings || {};
      let logo = $('#setting-logo-url').value.trim() || current.logo_url || '';
      let hero = $('#setting-hero-url').value.trim() || current.hero_image_url || '';
      let aboutImage = $('#setting-about-url').value.trim() || current.about_image_url || '';
      const [logoFile, heroFile, aboutFile] = [$('#setting-logo-file').files[0], $('#setting-hero-file').files[0], $('#setting-about-file').files[0]];
      if (logoFile) logo = await uploadImage(logoFile, 'site', 'club-logo');
      if (heroFile) hero = await uploadImage(heroFile, 'site', 'home-hero');
      if (aboutFile) aboutImage = await uploadImage(aboutFile, 'site', 'about-image');
      const payload = {
        id: 1, club_name: $('#setting-name').value.trim(), phone: $('#setting-phone').value.trim(),
        instagram_url: $('#setting-instagram').value.trim(), tiktok_url: $('#setting-tiktok').value.trim(),
        training_location: $('#setting-location').value.trim(), training_schedule: $('#setting-schedule').value.trim(),
        slogan: $('#setting-slogan').value.trim(), public_description: $('#setting-description').value.trim(),
        home_hero_title: $('#setting-home-title').value.trim(), home_hero_accent: $('#setting-home-accent').value.trim(),
        home_hero_subtitle: $('#setting-home-subtitle').value.trim(), home_family_kicker: $('#setting-family-kicker').value.trim(),
        home_family_title: $('#setting-family-title').value.trim(), home_family_text: $('#setting-family-text').value.trim(),
        home_training_title: $('#setting-training-title').value.trim(), about_heading: $('#setting-about-heading').value.trim(),
        about_text: $('#setting-about-text').value.trim(), contact_intro: $('#setting-contact-intro').value.trim(),
        logo_url: logo, hero_image_url: hero, about_image_url: aboutImage, updated_at: new Date().toISOString()
      };
      if (!payload.club_name || !/^[0-9]{8,15}$/.test(payload.phone)) throw new Error('Comprueba el nombre del club y el número de WhatsApp.');
      const { error } = await db.from('club_settings').upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      state.settings = payload;
      showMessage('Información y contenido público actualizados.');
      renderSettings();
    } catch (error) { handleError(error, 'No se pudo guardar el contenido'); }
    finally { button.disabled = false; button.innerHTML = original; }
  }

  async function changePassword(event) {
    event.preventDefault();
    const password = $('#new-password').value;
    if (password.length < 12) return showMessage('La contraseña debe tener al menos 12 caracteres.', 'error');
    if (password !== $('#confirm-password').value) return showMessage('Las contraseñas no coinciden.', 'error');
    const { error } = await db.auth.updateUser({ password });
    if (error) return handleError(error, 'No se pudo actualizar la contraseña');
    event.currentTarget.reset();
    showMessage('Contraseña actualizada.');
  }

  async function exportBackup() {
    try {
      await refreshBaseData();
      const [participants, bracketMatches] = await Promise.all([
        queryRows(db.from('event_participants').select('*')),
        queryRows(db.from('tournament_bracket_matches').select('*'))
      ]);
      const payload = { exported_at: new Date().toISOString(), project: 'Armwrestling Quezaltepeque', athletes: state.athletes, events: state.events, matches: state.matches, event_participants: participants, tournament_bracket_matches: bracketMatches, club_settings: state.settings };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `aq-respaldo-${new Date().toISOString().slice(0,10)}.json`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      showMessage('Respaldo descargado. Guárdalo en un lugar privado.');
    } catch (error) { handleError(error, 'No se pudo exportar el respaldo'); }
  }

  // Password recovery: Supabase redirects the recovery link back to this page.
  $('#recovery-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = $('#recovery-password').value;
    const confirmation = $('#recovery-confirm').value;
    const errorNode = $('#recovery-error');
    errorNode.textContent = '';
    if (password.length < 12) {
      errorNode.textContent = 'La contraseña debe tener al menos 12 caracteres.';
      return;
    }
    if (password !== confirmation) {
      errorNode.textContent = 'Las contraseñas no coinciden.';
      return;
    }
    const button = $('button[type="submit"]', event.currentTarget);
    button.disabled = true;
    button.textContent = 'Actualizando…';
    const { error } = await db.auth.updateUser({ password });
    button.disabled = false;
    button.innerHTML = '<i class="ri-key-2-line"></i> Guardar contraseña nueva';
    if (error) {
      errorNode.textContent = `No se pudo actualizar la contraseña: ${error.message}`;
      return;
    }
    await db.auth.signOut();
    $('#recovery-form').reset();
    showLogin('Contraseña actualizada. Inicia sesión con tu nueva contraseña.');
  });

  // Login and session lifecycle.
  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('button[type="submit"]', event.currentTarget);
    const original = button.innerHTML;
    button.disabled = true; button.textContent = 'Verificando…';
    $('#login-error').textContent = '';
    const { data, error } = await db.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-password').value });
    button.disabled = false; button.innerHTML = original;
    if (error) { $('#login-error').textContent = 'No se pudo iniciar sesión. Revisa tus credenciales.'; return; }
    if (!(await verifyOwner(data.session))) return;
    showApp(); switchView('dashboard');
  });

  $('#signout-button').addEventListener('click', async () => {
    await db.auth.signOut();
    showLogin('Sesión cerrada.');
  });
  $$('.nav-item[data-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
  $('#sidebar-toggle').addEventListener('click', () => {
    $('#sidebar').classList.toggle('open');
    let overlay = $('.mobile-overlay');
    if (!overlay) { overlay = document.createElement('div'); overlay.className = 'mobile-overlay'; document.body.appendChild(overlay); overlay.addEventListener('click', () => { $('#sidebar').classList.remove('open'); overlay.classList.remove('show'); }); }
    overlay.classList.toggle('show', $('#sidebar').classList.contains('open'));
  });

  db.auth.getSession().then(async ({ data, error }) => {
    if (error) return showLogin('No se pudo recuperar la sesión. Vuelve a iniciar sesión.');
    if (data.session && await verifyOwner(data.session)) { showApp(); switchView('dashboard'); }
    else showLogin();
  }).catch(() => showLogin('No se pudo conectar con Supabase.'));

  db.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      $('#setup-screen').hidden = true;
      $('#app-shell').hidden = true;
      $('#login-screen').hidden = false;
      $('#login-form').hidden = true;
      $('#recovery-form').hidden = false;
      $('#recovery-error').textContent = '';
    }
    if (event === 'SIGNED_OUT') showLogin();
  });
})();
