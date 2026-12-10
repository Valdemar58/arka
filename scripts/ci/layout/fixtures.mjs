// Synthetic responses only. URLs use same-origin placeholders, even on a clean runner.
const series = n => Array.from({ length: n }, (_, i) => i + 1);
const name = 'Путешествие через северные земли в поисках затерянного города и его удивительных обитателей';
const poster = '/layout-poster.svg';
const catalog = series(40).map(n => ({
  id: 501 + n, title: { ru: name + ' · ' + n, romaji: 'Northern journey ' + n },
  format: 'TV', status: 'FINISHED', episodes: 120, duration: 24, seasonYear: 2023, season: 'FALL',
  startDate: { year: 2023, month: 9, day: 1 }, endDate: { year: 2026, month: 2, day: 1 },
  popularity: 2000, coverImage: { large: poster, color: '#334155' }, bannerImage: poster,
  genres: ['Fantasy'], studios: ['StudioWithAVeryLongUnbrokenName'.repeat(3)], schedule: [],
  tags: [], synonyms: [], relations: [], externalIds: {}, description: (name + '. ').repeat(12),
}));
const media = catalog.slice(0, 4);
const members = series(6).map(id => ({ id, name: 'Зритель ' + id, login: 'viewer' + id, status: 'member' }));
const rights = ['suggest', 'queue', 'reorder', 'vote', 'schedule', 'play', 'host', 'invite'];
const capabilities = Object.fromEntries(rights.map(k => [k, true]));
const room = {
  id: 21, name: 'Киноклуб путешественников', role: 'owner', ownerId: 1, capabilities, members,
  itemCounts: { planned: 4 }, items: media.map(m => ({
    media: m, state: 'planned', planningState: 'planned', addedBy: 1, addedAt: 1700000000,
    watchedEpisodes: [], members: [],
  })),
};
const blocks = media.map((m, i) => ({
  anilistId: m.id, episodes: series(i ? 12 : 120), breakMinutes: i === 3 ? 0 : 10,
  durationMinutes: 24, durationSource: 'catalog',
}));
const hosts = members.slice(0, 4).map(({ id, name }) => ({
  id: 'h' + id, name, userId: id, label: 'Домашняя станция для просмотра мультимедиа',
  online: id % 2 === 1, lastSeen: 1700000000,
  files: blocks.flatMap(b => b.episodes.slice(0, 90).map(ep => ({
    title: b.anilistId, ep, state: ep < 12 ? 'ready' : 'preparing', progress: .55,
    preparedVersion: ep < 12 ? 'v1' : null,
  }))),
}));
const devices = [{ id: 'pc1', label: 'Домашняя рабочая станция с длинным именем', online: true, platform: 'win32', revoked: 0 }];
const jobs = media.map((m, i) => ({
  id: 'job' + i, title: m.id, titleName: m.title.ru, releaseName: m.title.ru + ' [01-120 из 120] BDRip 1080p',
  state: i ? 'complete' : 'downloading', speed: i ? 0 : 34702565, storageId: i % 2 ? 'E' : 'D',
  release: { size: 22500000000, seeders: 14, audio: ['RU', 'JP'], voices: ['Студия'], quality: '1080p' },
  files: series(8).map(ep => ({
    index: ep - 1, episode: ep, name: ep + '.mkv', bytes: 1550000000, video: true, selected: !!i || ep < 7,
    downloaded: i || ep < 5 ? 1550000000 : ep === 5 ? 812000000 : 0,
    prepareState: i || ep < 4 ? 'ready' : 'pending', libraryId: i || ep < 5 ? 'file-' + i + '-' + ep : null,
  })),
}));
const volumes = ['D', 'E'].map((id, i) => ({
  id, targetId: id, label: i ? 'Elephant' : 'Dolphin', driveLetter: id + ':',
  free: 3e11, total: 5e11, mediaBytes: 4e10, default: !i,
  titles: [{ id: 502 + i, name: media[i].title.ru, bytes: 2e10 }],
}));

export function responses(monday) {
  const now = monday + 7 * 86400;
  // Relative dates keep the chosen week and future sessions populated in every time zone.
  const sessions = series(3).map(n => ({
    id: 30 + n, createdBy: 1, startsAt: now + n * 86400, status: 'planned', revision: 1,
    roomId: null, ep: 1, anilistId: 502, count: 1,
    plan: { blocks: blocks.slice(0, 5 - n), timeZone: 'Europe/Istanbul', skipCredits: true },
    rsvp: members.map(m => ({ userId: m.id, answer: 'yes' })),
    result: { results: [], attendees: [], note: '', source: 'online', journal: [] },
  }));
  const list = catalog.map(m => ({ media: m, anilistId: m.id, episodes: 3, status: 'watching', score: 8 }));
  const books = catalog.map(m => ({ ...m, kind: 'manga', year: 2023, format: 'MANGA' }));
  const nodes = series(24).map(id => ({
    id, name: 'Путешественник ' + id, entities: [id], href: '/characters/' + id, groups: [],
    description: name, aka: [], firstEp: 1, role: id <= 8 ? 'MAIN' : 'SUPPORTING',
  }));
  const data = {
    '/api/browse': { media: catalog, hasNextPage: false, archived: false },
    '/api/books/browse': { books, ru: [], more: false, fromAnime: [] },
    '/api/books/list': { items: [] },
    '/api/genres': ['Fantasy', 'Adventure'], '/api/presets': [], '/api/friends': [],
    '/api/anime/502': { ...media[0], relations: media.slice(1).map(m => ({ media: m, relationType: 'SEQUEL' })) },
    '/api/anime/502/episodes': { episodes: series(120).map(ep => ({ ep, state: 'aired' })), caches: [], positions: [] },
    '/api/anime/502/plot': { episodes: [] }, '/api/rooms': { room: null, friends: [], groups: [] },
    '/api/anime/502/together': { people: [], upTo: 0 }, '/api/anime/502/match': null,
    '/api/anime/502/cast': { built: false, members: [] }, '/api/anime/502/comments': { items: [], next: null },
    '/api/anime/502/images': { images: [], videos: [], backdrop: null }, '/api/watch-history': { cycles: [] },
    '/api/anime/502/similar': media.slice(1).map(m => ({ media: m, similarity: 92, match: 77 })),
    '/api/anime/502/relations': {
      cursor: { ep: 20, mode: 'manual', watched: 20, inList: true, total: 120 }, nodes,
      edges: series(23).map(a => ({ a, b: a + 1, kind: 'friend', fromEp: 1 })),
    },
    '/api/franchise/502': {
      root: 502, title: media[0].title, about: { text: name, by: 'anime' }, castTitle: null, next: 503,
      progress: { watched: 1, total: 4 }, items: media.map(m => ({ media: m, kind: 'main', entry: null })),
      books: [], branches: [{ kind: 'main', ids: media.map(m => m.id) }], crossovers: [],
    },
    '/api/desktop/devices': devices,
    '/api/desktop/downloads': {
      jobs, storage: { volumes }, library: [], commands: [], rooms: [], grants: [], context: {},
      capabilities: ['storage-volumes-v1', 'storage-management-v2', 'release-management-v1', 'episode-prepare-v1'],
    },
    '/api/shared-lists/21': room,
    '/api/shared-lists/21/group': {
      sessions, media, preset: 'equal', control: [], capabilities, canPlan: true, canPoll: true,
      permissions: Object.fromEntries(rights.map(k => [k, 'all'])),
      syncPolicy: { tolerance: .25, hardSeek: 5, maxRate: 1.12, minRate: .97, settleSeconds: 4, curve: 'smooth' },
      queue: media.map(m => ({ anilistId: m.id, progress: 0, voice: null, watchedEpisodes: [] })),
      poll: null, pollHistory: [],
    },
    '/api/desktop/hosts': hosts,
    '/api/home': {
      continuing: media.slice(0, 3).map(m => ({ media: m, ep: 3, status: 'watching', available: true, position: 290, updatedAt: now })),
      next: { ...sessions[0], groupId: 21, groupName: room.name, titles: blocks.map((b, i) => ({ ...b, media: media[i] })), attendees: members },
      devices: devices.map(d => ({ ...d, queued: 0, jobCount: 1, jobs: [{ ...jobs[0], downloaded: .6, prepared: .3 }] })),
    },
    '/api/calendar': {
      media: Object.fromEntries(catalog.map(m => [m.id, m])),
      airings: series(35).map(i => ({ episode: i, mediaId: 501 + i, airingAt: monday + (i % 7) * 86400 + i * 60 })),
    },
    '/api/users/2': { user: { id: 2, name: 'ДлинноеИмяПользователяБезПробелов', login: 'viewer2', visibility: 'all' }, self: false, visible: true, state: 'none' },
    '/api/users/2/list': list, '/api/shared-lists': [],
  };
  return async (route, base, gate) => {
    const req = route.request();
    const { origin, pathname: p, searchParams } = new URL(req.url());
    if (origin !== base || req.method() !== 'GET') return route.abort();
    if (p === poster || p === '/api/img') return route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#334155"/></svg>',
    });
    if (!p.startsWith('/api/') || ['/api/me', '/api/maintenance', '/api/auth/status'].includes(p)) return route.continue();
    if (p === gate.path) {
      gate.started.resolve();
      await gate.release.promise;
    }
    if (p === '/api/users/2/stats') {
      const stats = await (await route.fetch({ url: base + '/api/users/1/stats' })).json();
      stats.showcase.ids = stats.achievements.slice(0, 6).map(a => a.id);
      stats.achievements.slice(0, 6).forEach(a => { a.tier = 1; });
      return route.fulfill({ json: stats });
    }
    if (p === '/api/list') return route.fulfill({ json: searchParams.has('tab') ? { items: list, next: null } : [] });
    const scope = searchParams.get('scope');
    if (p === '/api/shared-lists' && searchParams.get('view') === 'directory') {
      const session = { ...sessions[0], live: false, attendeeIds: members.map(m => m.id) };
      return route.fulfill({ json: { rooms: [{ ...room, covers: [], session }], invitations: [], media } });
    }
    if (p === '/api/shared-lists/21' && scope === 'ids') return route.fulfill({ json: media.map(m => m.id) });
    if ((p === '/api/shared-lists/21/group' && ['meetings', 'polls'].includes(scope)) ||
        (p === '/api/shared-lists/21' && scope === 'items')) {
      const items = scope === 'items' ? room.items : [];
      return route.fulfill({ json: { items, media, total: items.length, offset: 0, hasMore: false } });
    }
    if (p.endsWith('/opinions')) return route.fulfill({ json: [] });
    if (p.endsWith('/books')) return route.fulfill({ json: { books: [] } });
    if (Object.hasOwn(data, p)) return route.fulfill({ json: data[p] });
    return route.fulfill({ status: 404, json: { error: 'Нет тестовых данных' } });
  };
}
