// Nemo Personal Assistant - 影视搜索页面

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
    currentSearchType: 'all',
    searchResults: [],
    watchlistCache: new Map(),
    currentWatchlistFilter: 'all'
};

// 从 URL 获取参数
function getUrlParams() {
    const params = new URLSearchParams(window.location.search);
    return {
        q: params.get('q') || '',
        type: params.get('type') || 'all'
    };
}

// 返回上一页
function goBack() {
    window.location.href = '/movie.html';
}

// 执行搜索
async function searchMovies() {
    const input = document.getElementById('movie-search-input');
    const resultsContainer = document.getElementById('movie-results-container');
    const query = input.value.trim();

    if (!query) return;

    // 更新 URL
    const newUrl = `${window.location.pathname}?q=${encodeURIComponent(query)}&type=${movieState.currentSearchType}`;
    window.history.replaceState({}, '', newUrl);

    resultsContainer.innerHTML = '<div class="loading"><div class="spinner"></div>搜索中...</div>';

    try {
        const response = await fetchMovieApi(`/movie/search?q=${encodeURIComponent(query)}&type=${movieState.currentSearchType}`);
        const data = await response.json();

        if (data.data && data.data.length > 0) {
            movieState.searchResults = data.data;
            displayMovieResults(data.data);
        } else {
            resultsContainer.innerHTML = '<p class="empty-state">未找到相关作品</p>';
        }
    } catch (error) {
        console.error('搜索失败:', error);
        resultsContainer.innerHTML = '<p class="empty-state">搜索失败，请稍后重试</p>';
    }
}

function displayMovieResults(results) {
    const container = document.getElementById('movie-results-container');
    if (!container) return;

    const filtered = movieState.currentSearchType === 'all'
        ? results
        : results.filter(r => r.media_type === movieState.currentSearchType);

    if (filtered.length === 0) {
        container.innerHTML = '<p class="empty-state">没有找到相关作品</p>';
        return;
    }

    const html = `
        <div class="grid">
            ${filtered.map(item => createMovieCard(item)).join('')}
        </div>
    `;

    container.innerHTML = html;
    initLazyLoading();

    // 检查所有结果的待看状态
    checkWatchlistStatusForResults(filtered);
}

function createMovieCard(item) {
    const posterHtml = item.poster_url
        ? `<img class="lazy-img" data-src="${item.poster_url}" alt="${item.title}">`
        : '<div class="movie-poster-placeholder">🎬</div>';

    const typeBadge = item.media_type === 'tv'
        ? '<span class="movie-type-badge tv">电视剧</span>'
        : '<span class="movie-type-badge">电影</span>';

    const stars = item.vote_average > 0
        ? '★'.repeat(Math.round(item.vote_average / 2)) + '☆'.repeat(5 - Math.round(item.vote_average / 2))
        : '';

    const key = `${item.id}_${item.media_type}`;

    return `
        <div class="card movie-card">
            <div class="movie-poster" onclick="window.location.href='/movie-detail.html?id=${item.id}&type=${item.media_type}'">
                ${posterHtml}
            </div>
            <div class="movie-info">
                ${typeBadge}
                <div class="movie-title" onclick="window.location.href='/movie-detail.html?id=${item.id}&type=${item.media_type}'">${item.title}</div>
                <div class="movie-year">${item.year || '未知年份'}</div>
                <div class="movie-overview">${item.overview || '暂无简介'}</div>
                <div class="movie-rating">
                    <span class="stars">${stars}</span>
                    <span class="score">${item.vote_average > 0 ? item.vote_average : 'N/A'}</span>
                </div>
                <button class="watchlist-btn" data-watchlist-btn="${key}" data-tmdb-id="${item.id}" data-media-type="${item.media_type}" onclick="event.stopPropagation(); toggleWatchlistItem(${item.id}, '${item.media_type}', this)">
                    <span class="watchlist-icon">+</span> 待看
                </button>
            </div>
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

async function checkWatchlistStatusForResults(results) {
    for (const item of results) {
        await checkAndUpdateWatchlistButton(item.id, item.media_type);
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
    } else {
        document.querySelectorAll('img.lazy-img').forEach(img => {
            loadImage(img);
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
        if (img.parentElement && img.parentElement.classList.contains('movie-poster')) {
            const placeholder = document.createElement('div');
            placeholder.className = 'movie-poster-placeholder';
            placeholder.textContent = '🎬';
            img.parentElement.replaceChild(placeholder, img);
        }
    };

    tempImg.src = src;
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

function initMovieSearch() {
    const searchBtn = document.getElementById('movie-search-btn');
    const searchInput = document.getElementById('movie-search-input');
    const filterTabs = document.querySelectorAll('.filter-tab');

    if (searchBtn) {
        searchBtn.addEventListener('click', searchMovies);
    }

    if (searchInput) {
        searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') searchMovies();
        });
    }

    filterTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            filterTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            movieState.currentSearchType = tab.dataset.type;
            if (searchInput.value.trim()) {
                searchMovies();
            }
        });
    });

    // 从 URL 加载搜索参数
    const params = getUrlParams();
    if (params.q) {
        searchInput.value = params.q;
        movieState.currentSearchType = params.type;
        filterTabs.forEach(t => {
            t.classList.toggle('active', t.dataset.type === params.type);
        });
        searchMovies();
    } else {
        document.getElementById('movie-results-container').innerHTML = '<p class="empty-state">请输入关键词搜索影视作品</p>';
    }
}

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

    initMovieSearch();
    refreshWatchlistCount();
});

// 导出全局函数
window.goBack = goBack;
window.searchMovies = searchMovies;
window.toggleWatchlistItem = toggleWatchlistItem;
window.removeFromWatchlist = removeFromWatchlist;
window.updateWatchlistItemStatus = updateWatchlistItemStatus;
window.toggleWatchlistSidebar = toggleWatchlistSidebar;
window.setWatchlistFilter = setWatchlistFilter;
window.cycleWatchlistStatus = cycleWatchlistStatus;
