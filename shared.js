/* Shared PINT community data. This URL hosts only the database and photo API;
   the PINT app itself continues to live on GitHub Pages. */
(() => {
  'use strict';
  const API = 'https://pint-live-data-akka.akkaguwy.chatgpt.site';
  async function call(path, payload) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);
    try {
      const response = await fetch(API + path, {
        method: payload === undefined ? 'GET' : 'POST',
        headers: payload === undefined ? {} : { 'Content-Type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        signal: controller.signal,
        cache: 'no-store',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(result.error || 'Shared PINT request failed (' + response.status + ')');
      return result;
    } finally { clearTimeout(timeout); }
  }
  // Public Christmas photos use one shared media album. Only its opaque grouping
  // tag is published with a photo, never the private outing invitation.
  const publicAlbum = 'd8eaa3cb-50c5-44d1-8adf-3e1120dac391';
  const albumPath = '/api/recaps?id=' + publicAlbum;
  let albumRequest;
  async function outingPhotos() {
    if (albumRequest) return albumRequest;
    albumRequest = (async () => {
      const response = await fetch(API + albumPath, {cache:'no-store', signal:AbortSignal.timeout(20000)});
      if (response.status === 404) return [];
      if (!response.ok) throw Error('Outing photos are unavailable.');
      const {moments} = await response.json();
      return moments.flatMap(moment => {
        if (moment.mediaType !== 'image/jpeg') return [];
        let tag;
        try { tag = JSON.parse(moment.note); } catch { return []; }
        if (!/^[a-f0-9]{64}$/.test(tag?.outing) || typeof tag.title !== 'string') return [];
        return [{src:API + '/api/recaps/media/' + publicAlbum + '/' + encodeURIComponent(moment.id),
          outing:tag.outing, name:tag.title, number:1, author:moment.author, time:moment.occurredAt,
          date:new Date(moment.occurredAt).toLocaleDateString(), region:tag.region || ''}];
      }).reverse();
    })();
    try { return await albumRequest; } finally { albumRequest = null; }
  }
  async function uploadOutingPhoto({id, author, tag, time, file}) {
    const jpeg = await window.PintPhotos.resize(file);
    await call('/api/recaps', {id:publicAlbum, title:'PINT Christmas outing photos'});
    const data = new FormData();
    Object.entries({id, nightId:publicAlbum, author, note:JSON.stringify(tag), occurredAt:time}).forEach(([key,value]) => data.set(key,value));
    data.set('media', await (await fetch(jpeg)).blob(), 'outing.jpg');
    const response = await fetch(API + '/api/recaps/moments', {method:'POST',body:data,signal:AbortSignal.timeout(90000)});
    if (!response.ok) throw Error((await response.json().catch(() => ({}))).error || 'Photo upload failed.');
    if (albumRequest) await albumRequest.catch(() => {});
  }
  window.PintShared = {outingPhotos, uploadOutingPhoto,
    openScorebook: id => call('/api/recaps', {id, title:'12 Pubs rule breaks'}),
    readScorebook: id => call('/api/recaps?id=' + encodeURIComponent(id)),
    async recordRuleEvent(nightId, event) {
      const data = new FormData();
      Object.entries({nightId, id:event.id, note:event.note, occurredAt:event.time, author:'12 Pubs'}).forEach(([k,v]) => data.set(k,v));
      const response = await fetch(API + '/api/recaps/moments', {method:'POST', body:data, signal:AbortSignal.timeout(20000)});
      if (!response.ok) throw Error('Score could not be saved.');
    },
    photoUrls(review) {
      return Array.from({ length: Math.min(3, Number(review.photoCount) || 0) },
        (_, i) => API + '/api/photos/' + encodeURIComponent(review.id) + '/' + i);
    },
    load: () => call('/api/state'),
    addReview: review => call('/api/reviews', review),
    addPub: pub => call('/api/pubs', pub),
    sendFeedback: feedback => call('/api/feedback', feedback),
    christmas: id => call('/api/christmas?id=' + encodeURIComponent(id)),
    christmasWrite: payload => call('/api/christmas', payload),
    customRound: id => call('/api/custom-golf?id=' + encodeURIComponent(id)),
    publishCustomRound: payload => call('/api/custom-golf', payload),
    shortlist: id => call('/api/shortlists?id=' + encodeURIComponent(id)),
    shortlistWrite: payload => call('/api/shortlists', payload),
    golfRound: id => call('/api/golf?round=' + encodeURIComponent(id)),
    golfWrite: payload => call('/api/golf', payload),
  };
})();
