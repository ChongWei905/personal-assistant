// Nemo Personal Assistant - 影视详情页面

const CONFIG = {
    apiBase: '/api/proxy/movie'
};

async function fetchMovieApi(path, init = {}) {
    const response = await fetch(`${CONFIG.apiBase}${path}`, {
        credentials: 'include',
        ...init
    });

    if (response.status === 401) {
        window.location.href = '/login.html';
        throw new Error('unauthorized');
    }

    if (response.status === 403) {
        window.location.href = '/';
        throw new Error('forbidden');
    }

    return response;
}

const movieState = {
    watchlistCache: new Map(),
    currentWatchlistFilter: 'all'
};

// 从 URL 获取参数
function getUrlParams() {
    const params = new URLSearchParams(window.location.search);
    return {
        id: params.get('id'),
        type: params.get('type') || 'movie'
    };
}

// 返回上一页
function goBack() {
    // 如果有搜索页面来源，返回搜索页面
    const referrer = document.referrer;
    if (referrer.includes('/movie-search.html')) {
        window.history.back();
    } else {
        // 否则返回影视工具首页
        window.location.href = '/movie.html';
    }
}

// 加载影视详情
async function loadMovieDetail() {
    const params = getUrlParams();
    const detailContent = document.getElementById('movie-detail-content');

    if (!params.id) {
        detailContent.innerHTML = '<p class="empty-state">参数错误</p>';
        return;
    }

    detailContent.innerHTML = '<div class="loading"><div class="spinner"></div>加载中...</div>';

    try {
        const endpoint = params.type === 'tv' ? 'tv' : 'movie';
        const response = await fetchMovieApi(`/movie/${endpoint}/${params.id}`);
        const data = await response.json();

        if (data.data) {
            detailContent.innerHTML = createMovieDetailHTML(data.data);
            initLazyLoading();
            // 检查待看状态
            checkAndUpdateWatchlistButton(data.data.id, data.data.media_type);
        } else {
            detailContent.innerHTML = '<p class="empty-state">加载失败</p>';
        }
    } catch (error) {
        console.error('获取详情失败:', error);
        detailContent.innerHTML = '<p class="empty-state">加载失败，请稍后重试</p>';
    }
}

function createMovieDetailHTML(item) {
    const posterHtml = item.poster_url
        ? `<img class="lazy-img" data-src="${item.poster_url}" alt="${item.title}">`
        : '<div class="movie-poster-placeholder">🎬</div>';

    const backdropAttr = item.backdrop_url
        ? `data-backdrop="${item.backdrop_url}"`
        : '';

    const genres = item.genres && item.genres.length > 0
        ? item.genres.map(g => `<span class="detail-meta-item">${g}</span>`).join('')
        : '';

    const castHtml = item.cast && item.cast.length > 0
        ? item.cast.map(c => `
            <div class="cast-item">
                <div class="cast-photo">
                    ${c.photo ? `<img class="lazy-img" data-src="${c.photo}" alt="${c.name}">` : '<div class="cast-photo-placeholder">👤</div>'}
                </div>
                <div class="cast-name">${c.name}</div>
                <div class="cast-character">${c.character || ''}</div>
            </div>
        `).join('')
        : '<p class="empty-state">暂无演员信息</p>';

    const key = `${item.id}_${item.media_type}`;

    return `
        <div class="movie-detail lazy-backdrop" ${backdropAttr}>
            <div class="detail-header">
                <div class="detail-poster">
                    ${posterHtml}
                </div>
                <div class="detail-info">
                    <h2 class="detail-title">${item.title}</h2>
                    <div class="detail-original-title">${item.original_title || ''}</div>
                    <div class="detail-meta">
                        <span class="detail-meta-item">${item.year || '未知年份'}</span>
                        ${item.runtime ? `<span class="detail-meta-item">${item.runtime}分钟</span>` : ''}
                        ${item.number_of_seasons ? `<span class="detail-meta-item">${item.number_of_seasons}季</span>` : ''}
                        ${genres}
                        <span class="detail-meta-item">评分: ${item.vote_average || 'N/A'}</span>
                    </div>
                    <div class="detail-overview">
                        ${item.overview || '暂无简介'}
                    </div>
                    <div class="detail-actions">
                        <button class="watchlist-btn detail-watchlist-btn" data-watchlist-btn="${key}" data-tmdb-id="${item.id}" data-media-type="${item.media_type}" onclick="toggleWatchlistItem(${item.id}, '${item.media_type}', this)">
                            <span class="watchlist-icon">+</span> 待看
                        </button>
                    </div>
                </div>
            </div>

            ${castHtml ? `
                <div class="detail-section">
                    <h3 class="detail-section-title">演员阵容</h3>
                    <div class="cast-list">
                        ${castHtml}
                    </div>
                </div>
            ` : ''}

            ${item.directors && item.directors.length > 0 ? `
                <div class="detail-section">
                    <h3 class="detail-section-title">导演</h3>
                    <div class="detail-meta">
                        ${item.directors.map(d => `<span class="detail-meta-item">${d}</span>`).join('')}
                    </div>
                </div>
            ` : ''}

            ${item.creators && item.creators.length > 0 ? `
                <div class="detail-section">
                    <h3 class="detail-section-title">创作者</h3>
                    <div class="detail-meta">
                        ${item.creators.map(c => `<span class="detail-meta-item">${c}</span>`).join('')}
                    </div>
                </div>
            ` : ''}
        </div>
    `;
}

// ========== 待看按钮功能 ==========

async function toggleWatchlistItem(tmdbId, mediaType, button) {
    const key = `${tmdbId}_${mediaType}`;
    const inWatchlist = button.classList.contains('in-watchlist');

    if (inWatchlist) {
        const watchlistData = movieState.watchlistCache.get(key);
        if (watchlistData && watchlistData.id) {
            await removeFromWatchlist(watchlistData.id, tmdbId, mediaType);
        }
    } else {
        await addToWatchlist(tmdbId, mediaType, 'watchlist');
    }
}

async function checkAndUpdateWatchlistButton(tmdbId, mediaType) {
    const key = `${tmdbId}_${mediaType}`;
    const button = document.querySelector(`[data-watchlist-btn="${key}"]`);
    if (!button) return;

    if (movieState.watchlistCache.has(key)) {
        const cached = movieState.watchlistCache.get(key);
        updateWatchlistButton(tmdbId, mediaType, true, cached.status);
        return;
    }

    try {
        const response = await fetchMovieApi(`/watchlist/check/${tmdbId}/${mediaType}`, {
            credentials: 'include'
        });
        const data = await response.json();

        if (data.success && data.data.in_watchlist) {
            movieState.watchlistCache.set(key, {
                id: data.data.id,
                status: data.data.status
            });
            updateWatchlistButton(tmdbId, mediaType, true, data.data.status);
        } else {
            updateWatchlistButton(tmdbId, mediaType, false, null);
        }
    } catch (error) {
        console.error('检查待看状态失败:', error);
    }
}

// ========== 图片懒加载 ==========

function initLazyLoading() {
    if ('IntersectionObserver' in window) {
        const imageObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    loadImage(entry.target);
                    observer.unobserve(entry.target);
                }
            });
        }, {
            rootMargin: '50px',
            threshold: 0.01
        });

        document.querySelectorAll('img.lazy-img').forEach(img => {
            imageObserver.observe(img);
        });

        document.querySelectorAll('.lazy-backdrop[data-backdrop]').forEach(el => {
            loadBackdrop(el);
        });
    } else {
        document.querySelectorAll('img.lazy-img').forEach(img => {
            loadImage(img);
        });
        document.querySelectorAll('.lazy-backdrop[data-backdrop]').forEach(el => {
            loadBackdrop(el);
        });
    }
}

function loadImage(img) {
    const src = img.getAttribute('data-src');
    if (!src) return;

    img.style.opacity = '0.5';

    const tempImg = new Image();

    tempImg.onload = () => {
        img.src = src;
        img.style.opacity = '1';
        img.classList.add('loaded');
    };

    tempImg.onerror = () => {
        img.style.display = 'none';
        if (img.parentElement && (img.parentElement.classList.contains('movie-poster') || img.parentElement.classList.contains('detail-poster'))) {
            const placeholder = document.createElement('div');
            placeholder.className = 'movie-poster-placeholder';
            placeholder.textContent = '🎬';
            img.parentElement.replaceChild(placeholder, img);
        } else if (img.parentElement && img.parentElement.classList.contains('cast-photo')) {
            const placeholder = document.createElement('div');
            placeholder.className = 'cast-photo-placeholder';
            placeholder.textContent = '👤';
            img.parentElement.replaceChild(placeholder, img);
        }
    };

    tempImg.src = src;
}

function loadBackdrop(el) {
    const backdropUrl = el.getAttribute('data-backdrop');
    if (!backdropUrl) return;

    const tempImg = new Image();

    tempImg.onload = () => {
        el.style.background = `linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.7) 50%, rgba(0,0,0,0.85) 100%), url(${backdropUrl}) center/cover`;
        el.classList.add('backdrop-loaded');
    };

    tempImg.onerror = () => {
        el.style.background = 'linear-gradient(135deg, #1f2937 0%, #111827 100%)';
    };

    tempImg.src = backdropUrl;
}

// ========== 待看列表功能（侧边栏）==========

async function addToWatchlist(tmdbId, mediaType, status = 'watchlist') {
    try {
        const response = await fetchMovieApi(`/watchlist/add`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                tmdb_id: tmdbId,
                media_type: mediaType,
                status: status
            })
        });

        const data = await response.json();

        if (data.success) {
            const key = `${tmdbId}_${mediaType}`;
            movieState.watchlistCache.set(key, {
                id: data.data.id,
                status: data.data.status
            });

            updateWatchlistButton(tmdbId, mediaType, true, data.data.status);
            refreshWatchlistCount();
            showToast('已添加到待看列表');
        } else {
            showToast('添加失败', 'error');
        }
    } catch (error) {
        console.error('添加到待看列表失败:', error);
        showToast('添加失败', 'error');
    }
}

async function removeFromWatchlist(watchlistId, tmdbId, mediaType) {
    try {
        const response = await fetchMovieApi(`/watchlist/${watchlistId}`, {
            method: 'DELETE',
            credentials: 'include'
        });

        const data = await response.json();

        if (data.success) {
            const key = `${tmdbId}_${mediaType}`;
            movieState.watchlistCache.delete(key);

            updateWatchlistButton(tmdbId, mediaType, false, null);
            refreshWatchlistCount();

            if (document.getElementById('watchlist-sidebar').classList.contains('show')) {
                loadWatchlist();
            }

            showToast('已从待看列表移除');
        } else {
            showToast('删除失败', 'error');
        }
    } catch (error) {
        console.error('从待看列表删除失败:', error);
        showToast('删除失败', 'error');
    }
}

function updateWatchlistButton(tmdbId, mediaType, inWatchlist, status) {
    const key = `${tmdbId}_${mediaType}`;
    const button = document.querySelector(`[data-watchlist-btn="${key}"]`);

    if (!button) return;

    if (inWatchlist) {
        button.classList.add('in-watchlist');
        button.innerHTML = `<span class="watchlist-icon">✓</span> 已添加`;
        button.dataset.inWatchlist = 'true';
        button.dataset.status = status;
    } else {
        button.classList.remove('in-watchlist');
        button.innerHTML = `<span class="watchlist-icon">+</span> 待看`;
        button.dataset.inWatchlist = 'false';
        button.dataset.status = '';
    }
}

async function loadWatchlist() {
    const container = document.getElementById('watchlist-items');
    if (!container) return;

    container.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

    try {
        const status = movieState.currentWatchlistFilter === 'all' ? '' : movieState.currentWatchlistFilter;
        const response = await fetchMovieApi(`/watchlist?status=${status}`, {
            credentials: 'include'
        });

        const data = await response.json();

        if (data.success && data.data.length > 0) {
            displayWatchlistItems(data.data);
        } else {
            container.innerHTML = '<p class="empty-state">暂无待看内容</p>';
        }
    } catch (error) {
        console.error('加载待看列表失败:', error);
        container.innerHTML = '<p class="empty-state">加载失败</p>';
    }
}

function displayWatchlistItems(items) {
    const container = document.getElementById('watchlist-items');
    if (!container) return;

    const html = items.map(item => {
        const movie = item.movie_data || {};
        const posterUrl = movie.poster_url || '';

        const statusLabels = {
            'watchlist': '待看',
            'watched': '已看'
        };

        const statusClasses = {
            'watchlist': 'status-watchlist',
            'watched': 'status-watched'
        };

        return `
            <div class="watchlist-item" data-id="${item.id}">
                <div class="watchlist-poster" onclick="window.location.href='/movie-detail.html?id=${item.tmdb_id}&type=${item.media_type}'; toggleWatchlistSidebar();">
                    ${posterUrl ? `<img src="${posterUrl}" alt="${movie.title || ''}">` : '<div class="poster-placeholder">🎬</div>'}
                </div>
                <div class="watchlist-item-info">
                    <div class="watchlist-item-title" onclick="window.location.href='/movie-detail.html?id=${item.tmdb_id}&type=${item.media_type}'; toggleWatchlistSidebar();">
                        ${movie.title || '未知标题'}
                    </div>
                    <div class="watchlist-item-meta">
                        <span class="watchlist-status ${statusClasses[item.status] || 'status-watchlist'}">${statusLabels[item.status] || '待看'}</span>
                        <span class="watchlist-year">${movie.year || ''}</span>
                        ${item.added_by_username ? `<span class="watchlist-added-by">由 ${item.added_by_username} 添加</span>` : ''}
                    </div>
                    <div class="watchlist-actions">
                        <button class="watchlist-action-btn" onclick="cycleWatchlistStatus(${item.id}, ${item.tmdb_id}, '${item.media_type}', '${item.status}')" title="更改状态">
                            ${item.status === 'watchlist' ? '标记为已看' : '标记为待看'}
                        </button>
                        <button class="watchlist-action-btn delete" onclick="removeFromWatchlist(${item.id}, ${item.tmdb_id}, '${item.media_type}')" title="删除">
                            删除
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = html;
}

async function updateWatchlistItemStatus(watchlistId, newStatus, tmdbId, mediaType) {
    try {
        const response = await fetchMovieApi(`/watchlist/${watchlistId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ status: newStatus })
        });

        const data = await response.json();

        if (data.success) {
            const key = `${tmdbId}_${mediaType}`;
            movieState.watchlistCache.set(key, { id: watchlistId, status: newStatus });

            loadWatchlist();
            refreshWatchlistCount();

            showToast('状态已更新');
        } else {
            showToast('更新失败', 'error');
        }
    } catch (error) {
        console.error('更新状态失败:', error);
        showToast('更新失败', 'error');
    }
}

function cycleWatchlistStatus(watchlistId, tmdbId, mediaType, currentStatus) {
    const newStatus = currentStatus === 'watchlist' ? 'watched' : 'watchlist';
    updateWatchlistItemStatus(watchlistId, newStatus, tmdbId, mediaType);
}

async function refreshWatchlistCount() {
    try {
        const response = await fetchMovieApi(`/watchlist/count`, {
            credentials: 'include'
        });

        const data = await response.json();

        if (data.success) {
            const countBadge = document.getElementById('watchlist-count');
            if (countBadge) {
                const total = data.data.total || 0;
                countBadge.textContent = total > 99 ? '99+' : total;
                countBadge.style.display = total > 0 ? 'inline-flex' : 'none';
            }
        }
    } catch (error) {
        console.error('获取待看数量失败:', error);
    }
}

function toggleWatchlistSidebar() {
    const sidebar = document.getElementById('watchlist-sidebar');
    const overlay = document.getElementById('watchlist-overlay');
    if (!sidebar) return;

    const isShowing = sidebar.classList.toggle('show');
    if (overlay) {
        overlay.classList.toggle('show', isShowing);
    }

    if (isShowing) {
        loadWatchlist();
    }
}

function setWatchlistFilter(status) {
    movieState.currentWatchlistFilter = status;
    document.querySelectorAll('.watchlist-filter-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.status === status);
    });
    loadWatchlist();
}

// ========== Toast 提示 ==========

function showToast(message, type = 'success') {
    const existing = document.querySelector('.toast-notification');
    if (existing) {
        existing.remove();
    }

    const toast = document.createElement('div');
    toast.className = `toast-notification toast-${type}`;
    toast.textContent = message;

    document.body.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('show');
    }, 10);

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}

// ========== 初始化 ==========

document.addEventListener('DOMContentLoaded', async () => {
    // 检查认证状态
    try {
        const response = await fetch('/api/auth/me', { credentials: 'include' });
        const data = await response.json();

        if (data.data) {
            const userDisplay = document.getElementById('user-name-display');
            if (userDisplay) {
                userDisplay.textContent = data.data.username;
            }
        } else {
            window.location.href = '/login.html';
            return;
        }
    } catch (error) {
        window.location.href = '/login.html';
        return;
    }

    loadMovieDetail();
    refreshWatchlistCount();
});

// 导出全局函数
window.goBack = goBack;
window.toggleWatchlistItem = toggleWatchlistItem;
window.removeFromWatchlist = removeFromWatchlist;
window.updateWatchlistItemStatus = updateWatchlistItemStatus;
window.toggleWatchlistSidebar = toggleWatchlistSidebar;
window.setWatchlistFilter = setWatchlistFilter;
window.cycleWatchlistStatus = cycleWatchlistStatus;
