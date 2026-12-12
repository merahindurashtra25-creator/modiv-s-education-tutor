/* Modiv's Education - "Modiv's Testimonials" videos (YouTube, played inside the page)
   ------------------------------------------------------------------
   The admin adds, edits, re-orders and deletes these videos in the Admin page > "Videos" tab.
   They are saved to Firestore site_content/stories (anyone reads, only admins write; see firestore.rules)
   and mirrored in localStorage. The two videos below are shown until the admin saves a list.
   Any normal YouTube link works: youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/...
   Each item is { id, type, url, name, note, cover, start }:
     type  'youtube' (default) = plays a YouTube video; 'image' = a photo / keyframe-only testimonial (no video)
     cover the keyframe shown before play: '' = YouTube default, 'hq1'|'hq2'|'hq3' = one of YouTube's own
           auto-captured frames, or an https:// image URL (uploaded from Admin > Videos). Required for type 'image'.
     start second to start playing from (0 = beginning).
   ------------------------------------------------------------------ */
(function(w){
  'use strict';
  var KEY = 'modivs_story_videos';
  var DEFAULTS = [
    { id: 'v1', url: 'https://youtu.be/hAQ0uQuJ1tI', name: 'Modiv’s Testimonials', note: 'Watch the video' },
    { id: 'v2', url: 'https://youtu.be/-cNWq_uc_JM', name: 'Modiv’s Testimonials', note: 'Watch the video' },
    { id: 'v3', url: 'https://www.youtube.com/shorts/WikvFqHVGEs', name: 'Modiv’s Testimonials', note: 'Watch the video' },
    { id: 'v4', url: 'https://www.youtube.com/shorts/Pn85A1bB7Kw', name: 'Modiv’s Testimonials', note: 'Watch the video' },
    { id: 'v5', url: 'https://www.youtube.com/shorts/PVUrNncoEhU', name: 'Modiv’s Testimonials', note: 'Watch the video' }
  ];

  function copy(a){ return JSON.parse(JSON.stringify(a)); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ytId(u){
    u = String(u || '').trim(); if(!u) return '';
    if(/^[\w-]{11}$/.test(u)) return u;
    var m = u.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/i);
    return m ? m[1] : '';
  }
  function isShort(u){ return /youtube(?:-nocookie)?\.com\/shorts\//i.test(String(u || '')); }
  function cleanCover(c){
    c = String(c || '').trim();
    return (/^hq[123]$/.test(c) || /^https:\/\/[^\s"'<>]+$/i.test(c)) ? c.slice(0, 1500) : '';
  }
  // '90', '1:30', '1:02:03' -> seconds (0 when empty or invalid)
  function parseStart(v){
    if(typeof v === 'number') return isFinite(v) && v > 0 ? Math.min(Math.floor(v), 86399) : 0;
    v = String(v == null ? '' : v).trim(); if(!v) return 0;
    if(!/^\d+(:\d{1,2}){0,2}$/.test(v)) return NaN;
    var n = v.split(':').reduce(function(a, b){ return a * 60 + (+b); }, 0);
    return Math.min(n, 86399);
  }
  function fmtStart(n){
    n = parseStart(n) || 0; if(!n) return '';
    var h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), sec = n % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
  }
  function clean(list){
    return (Array.isArray(list) ? list : []).map(function(x, i){
      var type = x.type === 'image' ? 'image' : 'youtube';
      return { id: String(x.id || ('v' + Date.now().toString(36) + i)), type: type,
               url: type === 'youtube' ? String(x.url || '').trim() : '',
               name: String(x.name || '').trim().slice(0, 100), note: String(x.note || '').trim().slice(0, 160),
               cover: cleanCover(x.cover), start: type === 'youtube' ? (parseStart(x.start) || 0) : 0 };
    }).filter(function(x){ return x.type === 'image' ? /^https:\/\//.test(x.cover) : ytId(x.url); });
  }
  // The keyframe (still image) shown for an item before it is played
  function coverSrc(s){
    if(!s) return '';
    if(s.type === 'image') return s.cover || '';
    var id = ytId(s.url), c = s.cover || '';
    if(/^hq[123]$/.test(c)) return 'https://i.ytimg.com/vi/' + id + '/' + c + '.jpg';
    return c || ('https://i.ytimg.com/vi/' + id + '/hqdefault.jpg');
  }
  // Shrinks the chosen photo to at most 1280px, uploads it to Firebase Storage (public/, admin-only write) and resolves with its URL
  function uploadImage(file){
    return new Promise(function(res, rej){
      if(!file) return rej(new Error('Choose an image first.'));
      if(!/^image\/(jpeg|png|webp)$/i.test(file.type)) return rej(new Error('Please choose a JPG, PNG or WebP image.'));
      if(file.size > 15 * 1024 * 1024) return rej(new Error('That image is over 15 MB. Please choose a smaller one.'));
      if(!w.firebase || typeof w.firebase.storage !== 'function') return rej(new Error('Firebase Storage did not load on this page. Refresh and try again.'));
      var objUrl = URL.createObjectURL(file), img = new Image();
      img.onerror = function(){ URL.revokeObjectURL(objUrl); rej(new Error('Could not read that image.')); };
      img.onload = function(){
        URL.revokeObjectURL(objUrl);
        var sc = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function(b){
          if(!b) return rej(new Error('Could not prepare that image.'));
          var ref = w.firebase.storage().ref('public/testimonial-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7) + '.jpg');
          ref.put(b, { contentType: 'image/jpeg', cacheControl: 'public,max-age=31536000' })
            .then(function(){ return ref.getDownloadURL(); })
            .then(res, function(e){
              rej(new Error(e && e.code === 'storage/unauthorized'
                ? 'Firebase Storage blocked the upload. Log in as admin and publish storage.rules (firebase deploy --only storage).'
                : ((e && e.message) || 'Upload failed.')));
            });
        }, 'image/jpeg', 0.85);
      };
      img.src = objUrl;
    });
  }
  function readLocal(){ try{ var v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : null; }catch(e){ return null; } }
  function writeLocal(a){ try{ localStorage.setItem(KEY, JSON.stringify(a)); }catch(e){} }
  function db(){ return w.EducationBFirebase && w.EducationBFirebase.db; }
  function waitDb(){
    return new Promise(function(res){
      var n = 0;
      (function chk(){ if(db()) return res(db()); if(++n > 50) return res(null); setTimeout(chk, 100); })();
    });
  }
  function doc(d){ return d.collection('site_content').doc('stories'); }
  function cached(){ return readLocal() || copy(DEFAULTS); }
  function load(){
    return waitDb().then(function(d){
      if(!d) return cached();
      return doc(d).get().then(function(s){
        var v = s.exists && s.data().items;
        if(Array.isArray(v)){ v = clean(v); writeLocal(v); return v; }
        return cached();
      }, function(){ return cached(); });
    });
  }
  // Resolves with {cloud:true} when Firestore saved it, or {cloud:false, reason} when only this browser has it
  function save(list){
    list = clean(list); writeLocal(list);
    return waitDb().then(function(d){
      if(!d) return { cloud: false, reason: 'Firebase is not available' };
      return doc(d).set({ items: list, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
        .then(function(){ return { cloud: true }; }, function(e){ return { cloud: false, reason: (e && e.code) || 'error' }; });
    });
  }
  w.ModivsStories = { ytId: ytId, coverSrc: coverSrc, parseStart: parseStart, fmtStart: fmtStart, uploadImage: uploadImage, defaults: function(){ return copy(DEFAULTS); }, cached: cached, load: load, save: save };

  /* ---------- home page rendering (only where #storiesBox exists) ---------- */
  // The built bundle loads in <head>, before #storiesBox exists, so wait for the DOM before looking for it.
  function boot(){
  var box = document.getElementById('storiesBox');
  if(!box) return;
  var list = cached();

  var css = document.createElement('style');
  css.textContent = [
    '#stories .st-tabs{display:inline-flex;gap:6px;padding:5px;background:#fff;border:1.5px solid var(--line);border-radius:99px;margin:0 0 26px}',
    '#stories .st-tab{border:0;background:none;font:inherit;font-weight:700;font-size:.92rem;padding:9px 20px;border-radius:99px;cursor:pointer;color:var(--navy)}',
    '#stories .st-tab[aria-selected=true]{background:var(--navy);color:#fff}',
    '#stories .st-tab:focus-visible,#stories .st-play:focus-visible{outline:3px solid var(--yellow);outline-offset:2px}',
    '#stories .st-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:20px;align-items:start}',
    '#stories .st-card{background:#fff;border:1.5px solid var(--line);border-radius:18px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 8px 24px rgba(26,32,53,.07)}',
    '#stories .st-vid{position:relative;aspect-ratio:16/9;background:linear-gradient(150deg,#1A2035,#2a3558);overflow:hidden}',
    '#stories .st-card.vert .st-vid{aspect-ratio:9/16}',
    '#stories .st-vid img,#stories .st-vid iframe{position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:cover}',
    '#stories .st-play{position:absolute;inset:0;width:100%;height:100%;border:0;background:rgba(26,32,53,.18);cursor:pointer;display:grid;place-items:center;padding:0;transition:background .2s}',
    '#stories .st-play:hover{background:rgba(26,32,53,.34)}',
    '#stories .st-btn{width:64px;height:64px;border-radius:50%;background:var(--yellow);display:grid;place-items:center;box-shadow:0 8px 22px rgba(0,0,0,.35);transition:transform .2s}',
    '#stories .st-play:hover .st-btn{transform:scale(1.08)}',
    '#stories .st-btn svg{width:26px;height:26px;margin-left:4px;fill:var(--navy)}',
    '#stories .st-soon{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:8px;color:#fff;text-align:center;font-weight:700;padding:12px}',
    '#stories .st-soon span{font-size:2rem;opacity:.9}#stories .st-soon small{font-weight:500;opacity:.75}',
    '#stories .st-body{padding:16px 18px 18px;display:flex;flex-direction:column;gap:6px}',
    '#stories .st-body b{display:block;font-size:1.02rem;color:var(--navy)}',
    '#stories .st-body p{margin:0;color:var(--muted);font-size:.9rem}',
    '#stories .st-ext{display:inline-flex;align-items:center;gap:4px;color:var(--navy);font-weight:700;font-size:.85rem;text-decoration:none;margin-top:2px}',
    '#stories .st-ext:hover{text-decoration:underline;color:#0b1124}',
    '#stories .st-fail{position:absolute;inset:0;z-index:2;display:grid;place-content:center;justify-items:center;gap:10px;text-align:center;padding:16px;background:rgba(26,32,53,.96);color:#FEF7EA;font-weight:600;font-size:.9rem;line-height:1.4}',
    '#stories .st-fail a{display:inline-block;background:var(--yellow);color:var(--navy);font-weight:800;text-decoration:none;padding:9px 18px;border-radius:10px}',
    '#stories .st-empty{color:var(--muted)}',
    '#stories .st-card.photo .st-vid{aspect-ratio:auto;background:#fff}',
    '#stories .st-card.photo .st-vid img{position:static;height:auto;display:block}',
    '@media(prefers-reduced-motion:reduce){#stories .st-btn,#stories .st-play{transition:none}}'
  ].join('\n');
  document.head.appendChild(css);

  function thumbMedia(s, i){
    var id = ytId(s.url), src = coverSrc(s), fb = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
    return '<img src="' + esc(src) + '" data-fb="' + (src !== fb ? esc(fb) : '') + '" alt="" loading="lazy" onerror="if(this.dataset.fb&&!this.dataset.tried){this.dataset.tried=1;this.src=this.dataset.fb}else{this.style.display=\'none\'}">' +
      '<button type="button" class="st-play" data-i="' + i + '" aria-label="Play video: ' + esc(s.name || 'video') + '"><span class="st-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span></button>';
  }

  function media(s, i){
    if(s.type === 'image') return '<img src="' + esc(coverSrc(s)) + '" alt="' + esc(s.name ? 'Testimonial from ' + s.name : 'Testimonial') + '" loading="lazy" onerror="this.style.display=\'none\'">';
    return thumbMedia(s, i);
  }

  function card(s, i){
    var photo = s.type === 'image', id = photo ? '' : ytId(s.url);
    return '<article class="st-card' + (photo ? ' photo' : (isShort(s.url) ? ' vert' : '')) + '"><div class="st-vid" data-i="' + i + '">' + media(s, i) + '</div>' +
      ((s.name || s.note || !photo) ? '<div class="st-body">' + (s.name ? '<b>' + esc(s.name) + '</b>' : '') + (s.note ? '<p>' + esc(s.note) + '</p>' : '') +
      (photo ? '' : '<a class="st-ext" href="https://www.youtube.com/watch?v=' + esc(id) + (s.start ? '&t=' + s.start + 's' : '') + '" target="_blank" rel="noopener">Watch on YouTube ↗</a>') + '</div>' : '') + '</article>';
  }

  var activeIndex = null;

  function render(){
    activeIndex = null;
    box.innerHTML = list.length ? '<div class="st-grid">' + list.map(card).join('') + '</div>' : '<p class="st-empty">Videos coming soon.</p>';
  }

  function failUI(vid, id, msg){
    if(vid.querySelector('.st-fail')) return;
    var d = document.createElement('div'); d.className = 'st-fail';
    d.innerHTML = '<span>' + esc(msg || 'This video can’t be played on this page.') + '</span><a href="https://www.youtube.com/watch?v=' + esc(id) + '" target="_blank" rel="noopener">Watch on YouTube</a>';
    vid.appendChild(d);
  }

  function play(i){
    var s = list[i], id = s && s.type !== 'image' && ytId(s.url); if(!id) return;

    // Local files (file://) cannot embed YouTube videos because browsers send no referer (YouTube Error 153).
    // In that case, open the video directly on YouTube and show a helpful prompt.
    if(location.protocol === 'file:'){
      window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(id) + (s.start ? '&t=' + s.start + 's' : ''), '_blank', 'noopener');
      var fVid = box.querySelector('.st-vid[data-i="' + i + '"]');
      if(fVid) failUI(fVid, id, 'Opened video on YouTube! (Local file:// URLs cannot embed YouTube players due to YouTube security policy. Run via a local web server to play inside the page.)');
      return;
    }

    // Reset other playing video containers to thumbnail
    box.querySelectorAll('.st-vid').forEach(function(el){
      var idx = +el.getAttribute('data-i');
      if(idx !== i && list[idx] && list[idx].type !== 'image'){
        el.innerHTML = thumbMedia(list[idx], idx);
      }
    });

    var vid = box.querySelector('.st-vid[data-i="' + i + '"]'); if(!vid) return;
    activeIndex = i;
    vid.innerHTML = '<iframe src="https://www.youtube.com/embed/' + esc(id) + '?autoplay=1&rel=0&playsinline=1' + (s.start ? '&start=' + s.start : '') + '" title="' + esc(s.name || 'Video') + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
  }

  box.addEventListener('click', function(e){
    var p = e.target.closest ? e.target.closest('.st-play') : null;
    if(p) play(+p.getAttribute('data-i'));
  });

  render();
  load().then(function(v){
    if(JSON.stringify(v) !== JSON.stringify(list)){
      list = v;
      if(activeIndex == null) render();
    }
  });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
