(() => {
  'use strict';
  const $ = id => document.getElementById('x-' + id);
  const api = window.PintShared;
  const storeKey = 'pint-christmas-v1';
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storeKey)) || {}; } catch { saved = {}; }
  let outing, activeId, generation = 0, busy = false, reading = false;
  let editing = false;
  let pendingCreate = crypto.randomUUID();
  const message = value => { $('status').textContent = value; };
  function persist() { localStorage.setItem(storeKey, JSON.stringify(saved)); }
  function keyFor(id) {
    if (!saved[id]) {
      saved[id] = {secret: crypto.randomUUID()};
      persist();
    }
    return saved[id].secret;
  }
  function link(id) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('screen', 'christmas');
    if (id) url.searchParams.set('outing', id);
    return url.href;
  }
  function switchTo(id) {
    history.replaceState(history.state, '', link(id));
    activate();
  }
  function listSaved() {
    $('saved').replaceChildren();
    for (const [id, item] of Object.entries(saved)) {
      if (!item.title) continue;
      const a = document.createElement('a');
      a.href = link(id);
      a.textContent = 'Reopen ' + item.title;
      $('saved').append(a);
    }
    if (!$('saved').childElementCount) $('saved').textContent = 'No outings saved on this device yet. Start one or open an invite from a mate.';
  }
  function showPanel(panel) {
    for (const name of ['saved','create']) {
      const open = name === panel;
      $(name).hidden = !open;
      $('show-' + name).setAttribute('aria-expanded', String(open));
    }
  }
  for (const name of ['saved','create']) {
    $('show-' + name).onclick = () => showPanel($(name).hidden ? name : null);
  }
  function options() {
    if (!outing) return;
    const previous = $('options').value;
    const query = $('search').value.trim().toLowerCase();
    const used = new Set(outing.route.map(stop => stop.id));
    const pubs = (window.PintDirectory?.pubs() || []).filter(pub =>
      !used.has(pub.id) && (!$('region').value || pub.region === $('region').value) && [pub.name, pub.area, pub.region].join(' ').toLowerCase().includes(query));
    $('options').replaceChildren(...pubs.map(pub => new Option([pub.name,pub.area].filter(Boolean).join(' · '), pub.id)));
    if (pubs.some(pub => pub.id === previous)) $('options').value = previous;
    if (!pubs.length) $('options').add(new Option('No matching pubs', ''));
    $('add').querySelector('button').disabled = !pubs.length || busy;
  }
  function visitedStops() {
    const ids = new Set(outing.route.map(stop => stop.id));
    return (saved[outing.id]?.visited || []).filter(id => ids.has(id));
  }
  function tracker(joined) {
    const visited = visitedStops();
    const next = outing.route.find(stop => !visited.includes(stop.id));
    $('tracker').hidden = !joined || !outing.route.length;
    $('progress').textContent = visited.length + ' of ' + outing.route.length + ' visited on this phone';
    $('meter').max = outing.route.length || 1;
    $('meter').value = visited.length;
    $('next').textContent = next ? 'Up next · ' + next.name : 'Route complete';
    $('next-plan').replaceChildren(...(next ? planLabels(next) : []));
    $('visit').hidden = $('walk').hidden = !next;
    $('undo').hidden = !visited.length;
    if (next) {
      const pub = window.PintDirectory?.pubs().find(p => p.id === next.id);
      const destination = [...new Set([next.name, pub?.address, next.area, pub?.region].filter(Boolean))].join(', ');
      $('walk').href = 'https://www.google.com/maps/dir/?' + new URLSearchParams({api:'1',destination,travelmode:'walking'});
      $('visit').onclick = () => updateVisits([...visited, next.id]);
    }
    $('undo').onclick = () => updateVisits(visited.slice(0,-1));
    return visited;
  }
  function updateVisits(ids) {
    saved[outing.id].visited = ids;
    persist();
    render(outing);
    message(ids.length + ' stops marked as visited.');
  }
  $('edit').onclick = () => { editing = !editing; render(outing); };
  let albumTag = '', photoContext = '', albumEpoch = 0, albumSignature = '', pendingPhoto, uploading = false;
  const photoStatus = text => { $('photo-status').textContent = text; };
  function photoButtons() {
    $('take').disabled = $('pick').disabled = uploading || !albumTag;
    $('retry').hidden = !pendingPhoto || pendingPhoto.outingId !== photoContext || uploading;
  }
  async function refreshAlbum() {
    const tag = albumTag, epoch = ++albumEpoch;
    if (!tag || !activeId || document.hidden) return;
    try {
      const photos = (await api.outingPhotos()).filter(photo => photo.outing === tag);
      if (tag !== albumTag || epoch !== albumEpoch) return;
      const signature = JSON.stringify(photos.map(photo => photo.src));
      if (signature === albumSignature) return;
      albumSignature = signature;
      $('album').replaceChildren(...photos.map(photo => {
        const a = document.createElement('a'), img = document.createElement('img');
        a.href = img.src = photo.src; a.target = '_blank'; a.rel = 'noopener';
        img.alt = 'Outing photo by ' + photo.author; img.loading = 'lazy'; a.append(img);
        return a;
      }));
      if (!photos.length) $('album').textContent = 'No outing photos yet.';
    } catch { if (epoch === albumEpoch && !albumSignature) $('album').textContent = 'Photos could not be loaded.'; }
  }
  async function openAlbum(id) {
    if (photoContext === id) return;
    photoContext = id; albumTag = albumSignature = ''; albumEpoch++;
    $('album').textContent = 'Loading photos…'; photoStatus(''); photoButtons();
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
    if (photoContext !== id) return;
    albumTag = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
    photoButtons(); refreshAlbum();
  }
  async function postPhoto() {
    const pending = pendingPhoto;
    if (!pending || uploading || pending.outingId !== activeId) return;
    uploading = true; photoButtons(); photoStatus('Saving photo…');
    try {
      await api.uploadOutingPhoto(pending);
      pendingPhoto = null;
      document.dispatchEvent(new Event('pint:outing-photo'));
      if (activeId === pending.outingId) {
        photoStatus('Photo saved to this outing and the Photo Gallery.');
        refreshAlbum();
      }
    } catch (error) {
      if (activeId === pending.outingId) photoStatus(error.message + ' Retry or choose another photo.');
    } finally { uploading = false; photoButtons(); }
  }
  for (const [button,input] of [['take','camera'],['pick','file']]) {
    $(button).onclick = () => $(input).click();
    $(input).onchange = () => {
      const file = $(input).files[0]; $(input).value = '';
      if (!file || !outing || uploading || !albumTag) return;
      const stop = outing.route.find(s => !visitedStops().includes(s.id));
      const region = window.PintDirectory?.pubs().find(p => p.id === stop?.id)?.region || '';
      pendingPhoto = {file,outingId:outing.id, id:crypto.randomUUID(), time:Date.now(),
        author:saved[outing.id]?.name || 'PINT member',tag:{outing:albumTag,title:outing.title,region}};
      postPhoto();
    };
  }
  $('retry').onclick = postPhoto;
  window.setInterval(() => { if (activeId) refreshAlbum(); }, 30000);
  let board;
  const personKey = name => name.trim().toLowerCase();
  function scores(state) {
    const people = new Map(), undone = new Set();
    function person(name) {
      const key = personKey(name);
      if (!people.has(key)) people.set(key, {name, breaks:[]});
      return people.get(key);
    }
    outing.members.forEach(person);
    const chronological = Array.from(state.events.values()).sort((a,b) => (a.occurredAt ?? a.time) - (b.occurredAt ?? b.time));
    for (const moment of chronological) {
      let event;
      try { event = JSON.parse(moment.note); } catch { continue; }
      if (!event || typeof event.name !== 'string' || !personKey(event.name)) continue;
      const player = person(event.name);
      if (event.action === 'break') player.breaks.push(moment.id);
      if (event.action === 'undo') undone.add(event.target);
    }
    for (const player of people.values()) player.breaks = player.breaks.filter(id => !undone.has(id));
    return people;
  }
  function drawScores(state) {
    const joined = !!saved[state.id]?.title;
    $('person-form').hidden = !joined;
    $('person-form').querySelector('button').disabled = !state.ready;
    if (!state.ready) { $('scores').replaceChildren(); return; }
    $('scores').replaceChildren(...Array.from(scores(state).values(), player => {
      const row = document.createElement('li');
      const face = document.createElement(joined ? 'button' : 'div');
      const name = document.createElement('strong');
      const tally = document.createElement('span');
      const count = player.breaks.length;
      name.className = 'rule-name';
      name.textContent = player.name;
      tally.className = 'rule-tally';
      tally.textContent = count;
      face.className = 'rule-face';
      face.append(name, tally);
      row.append(face);
      if (joined) {
        const plus = document.createElement('span');
        plus.className = 'rule-plus';
        plus.textContent = '+';
        plus.setAttribute('aria-hidden', 'true');
        face.append(plus);
        face.type = 'button';
        face.setAttribute('aria-label', 'Add a rule break for ' + player.name + ', currently ' + count);
        face.onclick = () => recordScore(state, {name:player.name, action:'break'});

        const undo = document.createElement('button');
        undo.type = 'button';
        undo.className = 'rule-undo';
        undo.textContent = 'Undo';
        undo.disabled = !count;
        undo.setAttribute('aria-label', 'Undo last rule break for ' + player.name);
        undo.onclick = () => recordScore(state, {name:player.name, action:'undo', target:player.breaks[count - 1]});
        row.append(undo);
      }
      return row;
    }));
  }
  async function syncScores(state) {
    if (!state || board !== state || state.loading || document.hidden) return;
    state.loading = true;
    try {
      if (!state.album) {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('PINT rule breaks/' + state.id));
        const h = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,'0')).join('');
        state.album = [h.slice(0,8), h.slice(8,12), '4' + h.slice(13,16), '8' + h.slice(17,20), h.slice(20,32)].join('-');
      }
      if (!state.ready) await api.openScorebook(state.album);
      const {moments} = await api.readScorebook(state.album);
      if (board !== state) return;
      for (const m of moments) {
        state.events.set(m.id, m);
        if (state.queue.has(m.id)) acknowledgeScore(state, m.id);
      }
      const changed = !state.ready || state.size !== state.events.size;
      state.ready = true;
      state.size = state.events.size;
      if (!state.queue.size) showScoreStatus(state);
      else flushScores(state);
      if (changed) { drawScores(state); updatePlanLabels(); }
    } catch {
      if (board === state && !state.queue.size) $('score-status').textContent = 'Couldn’t refresh scores. Reconnecting…';
    } finally { state.loading = false; }
  }
  const queuePrefix = id => 'pint-rule-queue:' + id + ':';
  function acknowledgeScore(state, id) {
    state.queue.delete(id);
    try { localStorage.removeItem(queuePrefix(state.id) + id); } catch {}
  }
  function showScoreStatus(state) {
    if (board !== state) return;
    const n = state.queue.size;
    $('score-retry').hidden = !n || !state.failed;
    $('score-status').textContent = n
      ? n + (n === 1 ? ' change' : ' changes') + (state.failed ? ' waiting to sync.' : ' syncing…')
      : '';
  }
  async function flushScores(state) {
    if (!state?.ready || board !== state || state.sending || !state.queue.size) return;
    state.sending = true;
    state.failed = false;
    showScoreStatus(state);
    try {
      while (state.queue.size && board === state) {
        const entry = state.queue.values().next().value;
        await api.recordRuleEvent(state.album, entry);
        acknowledgeScore(state, entry.id);
        showScoreStatus(state);
      }
    } catch {
      state.failed = true;
    } finally {
      state.sending = false;
      showScoreStatus(state);
    }
  }
  function recordScore(state, event) {
    if (board !== state || !state.ready) return;
    const entry = {id:crypto.randomUUID(), note:JSON.stringify(event), time:Date.now()};
    try { localStorage.setItem(queuePrefix(state.id) + entry.id, JSON.stringify(entry)); } catch {}
    state.queue.set(entry.id, entry);
    state.events.set(entry.id, entry);
    if (event.action === 'stop-plan') updatePlanLabels();
    if (event.action === 'add') $('person-form').reset();
    drawScores(state);
    showScoreStatus(state);
    flushScores(state);
  }
  $('score-retry').onclick = () => flushScores(board);
  window.addEventListener('online', () => flushScores(board));
  $('person-form').onsubmit = e => {
    e.preventDefault();
    const name = e.target.elements.person.value.trim();
    if (!board || !name) return;
    if (scores(board).has(personKey(name))) {
      $('score-status').textContent = 'Already on the list. Use a nickname for someone with the same name.';
      return;
    }
    recordScore(board, {action:'add', name});
  };
  function openScores(id) {
    if (board?.id !== id) {
      board = {id, events:new Map(), queue:new Map()};
      const prefix = queuePrefix(id);
      try {
        const entries = Object.keys(localStorage).filter(key => key.startsWith(prefix))
          .map(key => JSON.parse(localStorage.getItem(key))).filter(entry => entry?.id && entry.note)
          .sort((a,b) => a.time - b.time);
        for (const entry of entries) {
          board.queue.set(entry.id, entry);
          board.events.set(entry.id, entry);
        }
      } catch {}
      $('person-form').reset();
      $('score-retry').hidden = true;
      $('score-status').textContent = 'Loading scores…';
      syncScores(board);
    }
    drawScores(board);
  }
  window.setInterval(() => syncScores(board), 5000);
  function stopPlans(state) {
    const plans = new Map();
    const changes = [];
    for (const entry of state.events.values()) {
      let event;
      try { event = JSON.parse(entry.note); } catch { continue; }
      if (event?.action === 'stop-plan' && typeof event.stopId === 'string') {
        changes.push({event, time:Number(entry.occurredAt ?? entry.time), id:entry.id});
      }
    }
    changes.sort((a,b) => a.time - b.time || a.id.localeCompare(b.id));
    for (const {event} of changes) {
      const plan = plans.get(event.stopId) || {};
      for (const field of ['rule','drink']) {
        if (typeof event[field] === 'string') plan[field] = event[field];
      }
      plans.set(event.stopId, plan);
    }
    return plans;
  }
  function updatePlanLabels() {
    if (!outing || !board) return;
    const plans = stopPlans(board);
    for (const label of $('outing').querySelectorAll('[data-plan-stop]')) {
      const plan = plans.get(label.dataset.planStop);
      const field = label.dataset.planField;
      label.textContent = board.ready ? (field === 'rule' ? 'Rule · ' : 'Drink · ') +
        (plan?.[field] || (field === 'rule' ? 'No rule' : 'Your choice')) : '';
    }
    for (const button of $('route').querySelectorAll('[data-plan-edit]')) button.disabled = !board.ready;
  }
  function planLabels(stop) {
    return ['rule','drink'].map(field => {
      const el = document.createElement('small');
      el.style.display = 'block';
      el.dataset.planStop = stop.id;
      el.dataset.planField = field;
      return el;
    });
  }
  let editPlan;
  function closePlan() {
    editPlan = null;
    $('plan-form').hidden = true;
  }
  function openPlan(stop) {
    if (!board?.ready) return;
    const plan = stopPlans(board).get(stop.id) || {};
    editPlan = {stopId:stop.id, rule:plan.rule || '', drink:plan.drink || ''};
    $('plan-title').textContent = stop.name;
    $('plan-rule').value = editPlan.rule;
    $('plan-drink').value = editPlan.drink;
    $('plan-form').hidden = false;
    $('plan-rule').focus();
  }
  $('plan-cancel').onclick = closePlan;
  $('plan-form').onsubmit = e => {
    e.preventDefault();
    if (!board?.ready || !editPlan) return;
    const change = {action:'stop-plan', stopId:editPlan.stopId};
    for (const field of ['rule','drink']) {
      const value = $('plan-' + field).value.trim();
      if (value !== editPlan[field]) change[field] = value;
    }
    if ('rule' in change || 'drink' in change) recordScore(board, change);
    closePlan();
  };
  function render(value) {
    outing = value;
    const joined = !!saved[value.id]?.title;
    $('outing').hidden = false;
    $('photo-controls').hidden = !joined;
    openAlbum(value.id);
    openScores(value.id);
    $('title').textContent = value.title;
    $('members').textContent = 'Going · ' + value.members.join(', ');
    const visited = tracker(joined);
    $('count').textContent = 'Shared route · ' + value.route.length + ' of 12 stops';
    $('edit').hidden = !joined || !value.route.length;
    $('edit').textContent = editing ? 'Finish editing' : 'Edit route';
    $('edit').setAttribute('aria-pressed', String(editing));
    $('join').hidden = joined;
    $('add').hidden = !joined || (!editing && value.route.length > 0) || value.route.length >= 12;
    $('link').value = link(value.id);
    $('route').replaceChildren(...value.route.map((stop, index) => {
      const li = document.createElement('li');
      const area = document.createElement('small');
      area.textContent = [stop.area, visited.includes(stop.id) ? '✓ Visited' : ''].filter(Boolean).join(' · ');
      li.append(stop.name, area, ...planLabels(stop));
      if (joined && editing) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'button button-outline';
        edit.textContent = 'Edit rule & drink';
        edit.dataset.planEdit = '';
        edit.onclick = () => openPlan(stop);
        li.append(edit);
        for (const [action,label,disabled] of [['up','Earlier',index === 0],['down','Later',index === value.route.length-1],['remove','Remove',false]]) {
          const button = document.createElement('button');
          button.className = 'button button-outline';
          button.textContent = label;
          button.setAttribute('aria-label', label + ' · ' + stop.name);
          button.disabled = disabled;
          button.onclick = () => {
            const route = value.route.slice();
            if (action === 'remove') route.splice(index,1);
            else {
              const next = index + (action === 'up' ? -1 : 1);
              [route[index],route[next]] = [route[next],route[index]];
            }
            saveRoute(route);
          };
          li.append(button);
        }
      }
      return li;
    }));
    if (!editing || !value.route.some(stop => stop.id === editPlan?.stopId)) closePlan();
    updatePlanLabels();
    options();
  }
  async function refresh() {
    if (!activeId || reading || busy || document.hidden) return;
    const epoch = generation;
    reading = true;
    try {
      const value = await api.christmas(activeId);
      if (epoch !== generation) return;
      if (!outing || JSON.stringify(value) !== JSON.stringify(outing)) render(value);
      if ($('status').dataset.loading) message('');
      delete $('status').dataset.loading;
    } catch (error) {
      if (epoch === generation) { message(error.message); $('status').dataset.loading = '1'; }
    } finally { if (epoch === generation) reading = false; }
  }
  function activate() {
    generation++;
    busy = reading = false;
    activeId = document.body.dataset.screen === 'christmas' ? new URL(location.href).searchParams.get('outing') : null;
    outing = board = null;
    closePlan();
    $('add-rule').value = $('add-drink').value = '';
    photoContext = albumTag = ''; albumEpoch++;
    $('lobby').hidden = !!activeId;
    $('back').hidden = !activeId;
    $('outing').hidden = $('link').hidden = true;
    editing = false;
    $('region').value = $('search').value = '';
    message(activeId ? 'Loading outing…' : '');
    $('status').dataset.loading = '1';
    showPanel(activeId ? null : Object.values(saved).some(item => item.title) ? 'saved' : 'create');
    listSaved();
    refresh();
  }
  async function write(payload) {
    if (busy) return;
    const epoch = ++generation;
    busy = true;
    reading = false;
    delete $('status').dataset.loading;
    message('Saving…');
    try {
      const result = await api.christmasWrite({...payload,secret:keyFor(payload.id)});
      if (epoch !== generation) return;
      if (payload.name) saved[result.id].name = payload.name.trim();
      saved[result.id].title = result.title;
      persist();
      if (payload.action === 'create') {
        pendingCreate = crypto.randomUUID();
        $('create').reset();
        history.replaceState(history.state, '', link(result.id));
        activeId = result.id;
        $('lobby').hidden = true;
        $('back').hidden = false;
      }
      busy = false;
      render(result);
      message(payload.action === 'route' ? 'Route saved for everyone.' : 'You’re on the list.');
      return true;
    } catch (error) {
      if (epoch === generation) {
        busy = false;
        if (activeId) await refresh();
        if (epoch === generation) message(error.message);
      }
    } finally { if (epoch === generation) busy = false; }
  }
  function saveRoute(route) { return write({action:'route',id:outing.id,revision:outing.revision,route}); }
  $('create').onsubmit = e => {
    e.preventDefault();
    write({action:'create',id:pendingCreate,title:e.target.elements.title.value,name:e.target.elements.person.value});
  };
  $('join').onsubmit = e => {
    e.preventDefault();
    write({action:'join',id:activeId,name:e.target.elements.person.value});
  };
  $('search').oninput = options;
  $('region').onchange = options;
  $('add').onsubmit = async e => {
    e.preventDefault();
    const pub = window.PintDirectory.pubs().find(p => p.id === $('options').value);
    if (pub && outing.route.length < 12) {
      editing = true;
      const state = board;
      const rule = $('add-rule').value.trim(), drink = $('add-drink').value.trim();
      if (!state?.ready) { message('The outing is still syncing. Try adding the stop again in a moment.'); return; }
      const added = await saveRoute([...outing.route,{id:pub.id,name:pub.name,area:pub.area || pub.region || ''}]);
      if (added && board === state) {
        if (rule || drink || stopPlans(state).has(pub.id)) recordScore(state, {action:'stop-plan',stopId:pub.id,rule,drink});
        if ($('add-rule').value.trim() === rule) $('add-rule').value = '';
        if ($('add-drink').value.trim() === drink) $('add-drink').value = '';
      }
    }
  };
  $('invite').onclick = async () => {
    const url = link(activeId);
    try {
      if (navigator.share) await navigator.share({title:outing.title,url});
      else { await navigator.clipboard.writeText(url); message('Invite copied. Send it to your mates.'); }
    } catch (error) {
      if (error.name !== 'AbortError') { $('link').hidden = false; $('link').select(); message('Copy the invite link.'); }
    }
  };
  $('back').onclick = () => {
    switchTo(null);
    showPanel('saved');
    $('show-saved').focus();
  };
  document.addEventListener('pint:screen-change', activate);
  document.addEventListener('visibilitychange', refresh);
  window.setInterval(refresh, 5000);
})();
