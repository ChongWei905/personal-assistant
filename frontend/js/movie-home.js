// Nemo Personal Assistant - 影视首页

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
    watchlistCache: new Map(),
    currentWatchlistPageFilter: 'all',
    currentSidebarWatchlistFilter: 'all'
};

// 搜索功能 - 跳转到搜索结果页
async function searchMovies() {
    const input = document.getElementById('movie-search-input');
    const query = input.value.trim();

    if (!query) return;

    // 跳转到搜索结果页面
    window.location.href = `/movie-search.html?q=${encodeURIComponent(query)}&type=${movieState.currentSearchType}`;
}

// 初始化搜索功能
function initSearch() {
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

    // 类型筛选（除了 watchlist-page-filter）
    filterTabs.forEach(tab => {
        if (!tab.classList.contains('watchlist-page-filter')) {
            tab.addEventListener('click', () => {
                filterTabs.forEach(t => {
                    if (!t.classList.contains('watchlist-page-filter')) {
                        t.classList.remove('active');
                    }
                });
                tab.classList.add('active');
                movieState.currentSearchType = tab.dataset.type;
            });
        }
    });
}

// ========== 待看列表页面显示 ==========

async function loadWatchlistPageItems() {
    const container = document.getElementById('watchlist-page-container');
    const section = document.getElementById('watchlist-section');
    if (!container) return;

    try {
        const status = movieState.currentWatchlistPageFilter === 'all' ? '' : movieState.currentWatchlistPageFilter;
        const response = await fetchMovieApi(`/watchlist?status=${status}`, {
            credentials: 'include'
        });

        const data = await response.json();

        if (data.success && data.data.length > 0) {
            section.style.display = 'block';
            displayWatchlistPageCards(data.data);
            // 更新缓存
            data.data.forEach(item => {
                const key = `${item.tmdb_id}_${item.media_type}`;
                movieState.watchlistCache.set(key, {
                    id: item.id,
                    status: item.status
                });
            });
        } else {
            section.style.display = 'none';
        }
    } catch (error) {
        console.error('加载待看列表失败:', error);
        section.style.display = 'none';
    }
}

function displayWatchlistPageCards(items) {
    const container = document.getElementById('watchlist-page-container');
    if (!container) return;

    const html = `
        <div class="grid">
            ${items.map(item => {
                const movie = item.movie_data || {};
                const posterHtml = movie.poster_url
                    ? `<img class="lazy-img" data-src="${movie.poster_url}" alt="${movie.title}">`
                    : '<div class="movie-poster-placeholder">🎬</div>';

                const typeBadge = item.media_type === 'tv'
                    ? '<span class="movie-type-badge tv">电视剧</span>'
                    : '<span class="movie-type-badge">电影</span>';

                const statusLabels = {
                    'watchlist': '待看',
                    'watched': '已看'
                };

                const statusClasses = {
                    'watchlist': 'status-watchlist',
                    'watched': 'status-watched'
                };

                const key = `${item.tmdb_id}_${item.media_type}`;

                return `
                    <div class="card movie-card watchlist-card">
                        <div class="watchlist-status-badge ${statusClasses[item.status] || 'status-watchlist'}">
                            ${statusLabels[item.status] || '待看'}
                        </div>
                        <div class="movie-poster" onclick="window.location.href='/movie-detail.html?id=${item.tmdb_id}&type=${item.media_type}'">
                            ${posterHtml}
                        </div>
                        <div class="movie-info">
                            ${typeBadge}
                            <div class="movie-title" onclick="window.location.href='/movie-detail.html?id=${item.tmdb_id}&type=${item.media_type}'">${movie.title || '未知标题'}</div>
                            <div class="movie-year">${movie.year || ''}</div>
                            <button class="watchlist-btn" data-watchlist-btn="${key}" data-tmdb-id="${item.tmdb_id}" data-media-type="${item.media_type}" onclick="event.stopPropagation(); toggleWatchlistItem(${item.tmdb_id}, '${item.media_type}', this)">
                                <span class="watchlist-icon">✓</span> 已添加
                            </button>
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;

    container.innerHTML = html;
    initLazyLoading();
}

function setWatchlistPageFilter(status) {
    movieState.currentWatchlistPageFilter = status;

    document.querySelectorAll('.watchlist-page-filter').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.status === status);
    });

    loadWatchlistPageItems();
}

// ========== 图片懒加载 ==========

function initLazyLoading() {
    if ('IntersectionObserver' in window) {
        const imageObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    loadImage(img);
                    observer.unobserve(img);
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

            refreshWatchlistCount();
            showToast('已添加到待看列表');
            loadWatchlistPageItems();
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

            refreshWatchlistCount();

            const sidebar = document.getElementById('watchlist-sidebar');
            if (sidebar && sidebar.classList.contains('show')) {
                loadWatchlist();
            }

            showToast('已从待看列表移除');
            loadWatchlistPageItems();
        } else {
            showToast('删除失败', 'error');
        }
    } catch (error) {
        console.error('从待看列表删除失败:', error);
        showToast('删除失败', 'error');
    }
}

// ========== 待看列表（侧边栏）==========

async function loadWatchlist() {
    const container = document.getElementById('watchlist-items');
    if (!container) return;

    container.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

    try {
        const status = movieState.currentSidebarWatchlistFilter === 'all' ? '' : movieState.currentSidebarWatchlistFilter;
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
            loadWatchlistPageItems();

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
    movieState.currentSidebarWatchlistFilter = status;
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

    initSearch();
    refreshWatchlistCount();
    loadWatchlistPageItems();
});

// 导出全局函数
window.searchMovies = searchMovies;
window.toggleWatchlistItem = toggleWatchlistItem;
window.removeFromWatchlist = removeFromWatchlist;
window.updateWatchlistItemStatus = updateWatchlistItemStatus;
window.toggleWatchlistSidebar = toggleWatchlistSidebar;
window.setWatchlistFilter = setWatchlistFilter;
window.setWatchlistPageFilter = setWatchlistPageFilter;
window.cycleWatchlistStatus = cycleWatchlistStatus;
