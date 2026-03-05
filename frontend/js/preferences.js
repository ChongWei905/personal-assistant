// Nemo Personal Assistant - 偏好排名页面（全局共享版）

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

const prefState = {
    currentPair: null,
    currentFilter: 'all',  // all, movie, tv
    rankings: [],
    isComparing: false,
    continuousMode: false
};

// ========== 初始化 ==========

async function initPreferences() {
    // 先同步待看列表到偏好表
    await syncFromWatchlist();
    // 更新统计和加载其他内容
    updateStats();
    loadRankings();
    loadNextPair();
}

async function syncFromWatchlist() {
    try {
        const response = await fetchMovieApi(`/preferences/sync-from-watchlist`, {
            method: 'POST'
        });
        const data = await response.json();

        if (data.success && data.data.added > 0) {
            console.log(`[同步] 已将 ${data.data.added} 部作品从待看列表同步到偏好表`);
        }
    } catch (error) {
        console.error('[同步] 同步待看列表失败:', error);
    }
}

async function initializeIfNeeded() {
    try {
        const response = await fetchMovieApi(`/preferences/stats`);
        const data = await response.json();

        // 如果没有作品，自动初始化
        if (data.success && data.data.total_items === 0) {
            await fetchMovieApi(`/preferences/initialize`, { method: 'POST' });
        }
    } catch (error) {
        console.error('初始化检查失败:', error);
    }
}

// ========== 统计信息 ==========

async function updateStats() {
    try {
        const response = await fetchMovieApi(`/preferences/stats`);
        const data = await response.json();

        if (data.success) {
            document.getElementById('stat-total').textContent = data.data.total_items;
            document.getElementById('stat-comparisons').textContent = data.data.total_comparisons;
        }
    } catch (error) {
        console.error('获取统计失败:', error);
    }
}

// ========== 加载下一对 ==========

async function loadNextPair() {
    const contentEl = document.getElementById('comparison-content');
    const loadingEl = document.getElementById('comparison-loading');
    const emptyEl = document.getElementById('empty-state');

    contentEl.style.display = 'none';
    emptyEl.style.display = 'none';
    loadingEl.style.display = 'flex';

    try {
        const response = await fetchMovieApi(`/preferences/next-pair`);
        const data = await response.json();

        if (data.success && data.data) {
            prefState.currentPair = data.data;
            await displayComparison(data.data);
            loadingEl.style.display = 'none';
            contentEl.style.display = 'flex';
        } else {
            loadingEl.style.display = 'none';
            emptyEl.style.display = 'block';
            // 如果是连续模式，自动退出
            if (prefState.continuousMode) {
                exitContinuousMode();
            }
        }
    } catch (error) {
        console.error('加载配对失败:', error);
        loadingEl.style.display = 'none';
        emptyEl.style.display = 'block';
        if (prefState.continuousMode) {
            exitContinuousMode();
        }
    }
}

async function displayComparison(pair) {
    // 直接使用 API 返回的缓存数据，无需额外请求
    displayItem('A', pair.item_a);
    displayItem('B', pair.item_b);
}

async function getMovieInfo(tmdbId, mediaType) {
    try {
        const endpoint = mediaType === 'tv' ? 'tv' : 'movie';
        const response = await fetchMovieApi(`/movie/${endpoint}/${tmdbId}`);
        const data = await response.json();
        return data.data;
    } catch (error) {
        console.error('获取电影信息失败:', error);
        return null;
    }
}

// ========== 连续对比模式 ==========

function startContinuousMode() {
    prefState.continuousMode = true;
    document.getElementById('exit-comparison-btn').style.display = 'flex';

    // 滚动到比较区域
    document.getElementById('comparison-area').scrollIntoView({ behavior: 'smooth' });

    // 如果没有当前配对，加载新的
    if (!prefState.currentPair) {
        loadNextPair();
    }
}

function exitContinuousMode() {
    prefState.continuousMode = false;
    document.getElementById('exit-comparison-btn').style.display = 'none';
}

// ========== 选择作品 ==========

async function selectChoice(choice) {
    if (prefState.isComparing || !prefState.currentPair) return;

    prefState.isComparing = true;
    const choiceA = document.getElementById('choice-a');
    const choiceB = document.getElementById('choice-b');

    // 禁用按钮
    choiceA.style.pointerEvents = 'none';
    choiceB.style.pointerEvents = 'none';

    try {
        const pair = prefState.currentPair;
        const compareData = {
            tmdb_id_a: pair.item_a.tmdb_id,
            media_type_a: pair.item_a.media_type,
            tmdb_id_b: pair.item_b.tmdb_id,
            media_type_b: pair.item_b.media_type,
            winner: choice
        };

        const response = await fetchMovieApi(`/preferences/compare`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(compareData)
        });

        const data = await response.json();

        if (data.success) {
            // 显示选择反馈动画
            showChoiceFeedback(choice);

            // 保存被选中的作品信息
            const winnerItem = choice === 'A' ? pair.item_a : pair.item_b;

            // 更新统计和排名
            updateStats();
            loadRankings();

            // 等待动画完成后，加载下一个对手
            setTimeout(async () => {
                await loadNextOpponent(winnerItem);
                prefState.isComparing = false;
                choiceA.style.pointerEvents = 'auto';
                choiceB.style.pointerEvents = 'auto';
            }, 500);
        }
    } catch (error) {
        console.error('提交选择失败:', error);
        prefState.isComparing = false;
        choiceA.style.pointerEvents = 'auto';
        choiceB.style.pointerEvents = 'auto';
    }
}

function showChoiceFeedback(choice) {
    const choiceA = document.getElementById('choice-a');
    const choiceB = document.getElementById('choice-b');

    if (choice === 'A') {
        choiceA.classList.add('selected-winner');
        choiceB.classList.add('selected-loser');
    } else {
        choiceB.classList.add('selected-winner');
        choiceA.classList.add('selected-loser');
    }

    setTimeout(() => {
        choiceA.classList.remove('selected-winner', 'selected-loser');
        choiceB.classList.remove('selected-winner', 'selected-loser');
    }, 500);
}

// 加载下一个对手（保留被选中的作品）
async function loadNextOpponent(winnerItem) {
    try {
        // 获取下一对作品
        const response = await fetchMovieApi(`/preferences/next-pair?exclude=${winnerItem.tmdb_id}`);
        const data = await response.json();

        if (data.success && data.data) {
            // 从返回的一对中随机选一个作为对手（排除与 winnerItem 相同的作品）
            const opponentItem = data.data.item_a.tmdb_id === winnerItem.tmdb_id ? data.data.item_b : data.data.item_a;

            // 决定对手显示在左边还是右边（随机）
            const opponentSide = Math.random() < 0.5 ? 'A' : 'B';
            const winnerSide = opponentSide === 'A' ? 'B' : 'A';

            // 显示被选中的作品（胜者）
            displayItem(winnerSide, winnerItem);

            // 显示新的对手
            displayItem(opponentSide, opponentItem);

            // 更新当前配对状态
            prefState.currentPair = {
                item_a: winnerSide === 'A' ? winnerItem : opponentItem,
                item_b: winnerSide === 'B' ? winnerItem : opponentItem
            };
        } else {
            // 没有更多作品了
            document.getElementById('empty-state').style.display = 'block';
            document.getElementById('comparison-content').style.display = 'none';
            if (prefState.continuousMode) {
                exitContinuousMode();
            }
        }
    } catch (error) {
        console.error('加载对手失败:', error);
    }
}

// 显示单个作品（使用缓存数据，无需额外请求）
function displayItem(side, item) {
    const prefix = side.toLowerCase();
    const title = item.title || '未知作品';
    const year = item.year || '';
    const mediaTypeLabel = item.media_type === 'tv' ? '电视剧' : '电影';
    const posterUrl = item.poster_url || '';
    const overview = item.overview || '暂无简介';
    const castNames = item.cast_names || [];
    const directorNames = item.director_names || [];

    document.getElementById(`title-${prefix}`).textContent = title;
    document.getElementById(`meta-${prefix}`).textContent = `${year} ${mediaTypeLabel}`;

    // 显示演员信息
    const castEl = document.getElementById(`cast-${prefix}`);
    if (castNames.length > 0 || directorNames.length > 0) {
        const parts = [];
        if (directorNames.length > 0) {
            parts.push(`导演: ${directorNames.join(', ')}`);
        }
        if (castNames.length > 0) {
            parts.push(`主演: ${castNames.join(', ')}`);
        }
        castEl.textContent = parts.join(' | ');
        castEl.style.display = 'block';
    } else {
        castEl.style.display = 'none';
    }

    // 显示简介（截断长文本）
    const overviewEl = document.getElementById(`overview-${prefix}`);
    if (overview) {
        overviewEl.textContent = overview.length > 100 ? overview.substring(0, 100) + '...' : overview;
        overviewEl.style.display = overview ? 'block' : 'none';
    }

    const poster = document.getElementById(`poster-${prefix}`);
    if (posterUrl) {
        poster.innerHTML = `<img src="${posterUrl}" alt="${title}" onerror="this.parentElement.innerHTML='<div class=\'poster-placeholder\'>🎬</div>'">`;
    } else {
        poster.innerHTML = '<div class="poster-placeholder">🎬</div>';
    }
}

// ========== 排名列表 ==========

async function loadRankings() {
    const listEl = document.getElementById('rankings-list');
    listEl.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

    try {
        const mediaType = prefState.currentFilter === 'all' ? null : prefState.currentFilter;
        const response = await fetchMovieApi(`/preferences/rankings?media_type=${mediaType || ''}`);
        const data = await response.json();

        if (data.success && data.data.length > 0) {
            prefState.rankings = data.data;
            displayRankings(data.data);
        } else {
            listEl.innerHTML = '<p class="empty-state">暂无排名数据</p>';
        }
    } catch (error) {
        console.error('加载排名失败:', error);
        listEl.innerHTML = '<p class="empty-state">加载失败</p>';
    }
}

async function displayRankings(rankings) {
    const listEl = document.getElementById('rankings-list');

    // 直接使用 API 返回的缓存数据，无需额外请求
    const html = rankings.map((item, index) => {
        const title = item.title || '未知作品';
        const year = item.year || '';
        const mediaTypeLabel = item.media_type === 'tv' ? '电视剧' : '电影';
        const poster = item.poster_url || '';
        const posterHtml = poster
            ? `<img src="${poster}" alt="${title}" onerror="this.style.display='none'">`
            : '';

        return `
            <div class="ranking-item" onclick="showMovieDetail(${item.tmdb_id}, '${item.media_type}')">
                <div class="ranking-rank">#${index + 1}</div>
                <div class="ranking-poster" ${poster ? `style="background-image: url(${poster})"` : ''}>
                    ${!poster ? '<div class="poster-placeholder">🎬</div>' : ''}
                </div>
                <div class="ranking-info">
                    <div class="ranking-title">${title}</div>
                    <div class="ranking-meta">
                        <span>${year}</span>
                        <span class="ranking-type">${mediaTypeLabel}</span>
                    </div>
                    <div class="ranking-stats">
                        <span class="comparison-count">${item.comparisons_count} 次比较</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    listEl.innerHTML = html;
}

function filterRankings(type) {
    prefState.currentFilter = type;

    // 更新按钮状态
    document.querySelectorAll('#rankings-section .filter-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.type === type);
    });

    loadRankings();
}

async function showMovieDetail(tmdbId, mediaType) {
    // 跳转到详情页
    window.location.href = `/movie-detail.html?id=${tmdbId}&type=${mediaType}`;
}

// ========== 待看列表侧边栏 ==========

async function refreshWatchlistCount() {
    try {
        const response = await fetchMovieApi(`/watchlist/count`);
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

async function toggleWatchlistSidebar() {
    const sidebar = document.getElementById('watchlist-sidebar');
    const overlay = document.getElementById('watchlist-overlay');
    if (!sidebar) return;

    const isShowing = sidebar.classList.toggle('show');
    if (overlay) {
        overlay.classList.toggle('show', isShowing);
    }

    if (isShowing) {
        loadWatchlistItems();
    }
}

async function loadWatchlistItems() {
    const container = document.getElementById('watchlist-items');
    if (!container) return;

    container.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

    try {
        const response = await fetchMovieApi(`/watchlist`, {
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
        const posterHtml = posterUrl ? `<img src="${posterUrl}" alt="${movie.title || ''}">` : '<div class="poster-placeholder">🎬</div>';

        return `
            <div class="watchlist-item compact">
                <div class="watchlist-poster" onclick="initFromWatchlist(${item.tmdb_id}, '${item.media_type}')">
                    ${posterHtml}
                </div>
                <div class="watchlist-item-info">
                    <div class="watchlist-item-title" onclick="initFromWatchlist(${item.tmdb_id}, '${item.media_type}')">
                        ${movie.title || '未知标题'}
                    </div>
                    <div class="watchlist-actions">
                        <button class="watchlist-action-btn" onclick="event.stopPropagation(); addToPreferences(${item.tmdb_id}, '${item.media_type}')">
                            加入偏好
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = html;
}

async function initFromWatchlist(tmdbId, mediaType) {
    toggleWatchlistSidebar();
    // 先将作品加入偏好系统
    await addToPreferences(tmdbId, mediaType);
    // 然后加载下一对
    loadNextPair();
}

async function addToPreferences(tmdbId, mediaType) {
    try {
        const response = await fetchMovieApi(`/preferences/initialize`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });

        const data = await response.json();
        if (data.success) {
            showToast(`已添加到偏好系统`);
            updateStats();
            loadRankings();
            loadNextPair();
        }
    } catch (error) {
        console.error('添加失败:', error);
        showToast('添加失败', 'error');
    }
}

function showToast(message, type = 'success') {
    const existing = document.querySelector('.toast-notification');
    if (existing) existing.remove();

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
    try {
        const response = await fetch('/api/auth/me', { credentials: 'include' });
        const data = await response.json();
        if (!data.data) {
            window.location.href = '/login.html';
            return;
        }
        const userDisplay = document.getElementById('user-name-display');
        if (userDisplay) {
            userDisplay.textContent = data.data.username;
        }
    } catch (error) {
        window.location.href = '/login.html';
        return;
    }

    initPreferences();
    refreshWatchlistCount();
});

// 导出全局函数
window.selectChoice = selectChoice;
window.filterRankings = filterRankings;
window.toggleWatchlistSidebar = toggleWatchlistSidebar;
window.addToPreferences = addToPreferences;
window.initFromWatchlist = initFromWatchlist;
window.startContinuousMode = startContinuousMode;
window.exitContinuousMode = exitContinuousMode;
