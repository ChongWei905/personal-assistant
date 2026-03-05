// Nemo Personal Assistant - 主应用

// 配置
const CONFIG = {
    refreshInterval: 60000, // 60秒刷新一次
    apiBase: '/api'
};

// 状态管理
const state = {
    currentTab: 'dashboard',
    watchlist: [], // 存储完整的自选项 {symbol, symbol_name, item_type, display_name}
    // 图表相关状态
    currentStockSymbol: null,
    currentItemType: 'stock', // stock, metal, exchange
    currentPeriod: '1d',
    stockChart: null,
    // 本地缓存历史数据
    historyCache: {},
    lastRefreshTime: null,
    // 认证状态
    isAuthenticated: false,
    currentUser: null
};

// ========== 认证相关功能 ==========

// 检查登录状态
async function checkAuth() {
    try {
        const response = await fetch(`${CONFIG.apiBase}/auth/me`, {
            credentials: 'include'
        });
        const data = await response.json();

        if (data.data) {
            state.isAuthenticated = true;
            state.currentUser = data.data;
            updateUserDisplay();
            return true;
        } else {
            state.isAuthenticated = false;
            state.currentUser = null;
            // 跳转到登录页面
            window.location.href = '/login.html';
            return false;
        }
    } catch (error) {
        console.error('检查登录状态失败:', error);
        state.isAuthenticated = false;
        state.currentUser = null;
        // 跳转到登录页面
        window.location.href = '/login.html';
        return false;
    }
}

// 更新用户显示
function updateUserDisplay() {
    const userDisplay = document.getElementById('user-display');
    if (userDisplay && state.currentUser) {
        userDisplay.innerHTML = `
            <span class="user-name">${state.currentUser.username}</span>
            <button class="logout-btn" onclick="logout()">退出</button>
        `;
        userDisplay.style.display = 'flex';
    }
}

// 登出
async function logout() {
    if (!confirm('确定要退出登录吗？')) {
        return;
    }

    try {
        const response = await fetch(`${CONFIG.apiBase}/auth/logout`, {
            method: 'POST',
            credentials: 'include'
        });

        if (response.ok) {
            // 登出成功，跳转到登录页面
            window.location.href = '/login.html';
        } else {
            alert('登出失败，请稍后重试');
        }
    } catch (error) {
        console.error('登出失败:', error);
        alert('登出失败，请稍后重试');
    }
}

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    // 先检查登录状态
    const isAuthed = await checkAuth();
    if (!isAuthed) {
        return; // 未登录，checkAuth 会自动跳转到登录页
    }

    initTabs();
    await loadWatchlistFromDB();
    initDashboard();
    initAddWatchlist();
    initPeriodButtons();
    initChart();
    startAutoRefresh();
    checkHealth();
});

// 标签页切换
function initTabs() {
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabName = btn.dataset.tab;

            // 更新按钮状态
            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // 更新内容显示
            tabContents.forEach(content => {
                content.classList.remove('active');
                if (content.id === `tab-${tabName}`) {
                    content.classList.add('active');
                }
            });

            state.currentTab = tabName;

            // 刷新对应标签的数据
            switch(tabName) {
                case 'dashboard':
                    refreshDashboard();
                    break;
                case 'finance':
                    // 刷新金融工具页面的自选列表
                    renderFinanceWatchlist();
                    break;
                case 'movie':
                    // 初始化影视工具
                    initMovieTool();
                    break;
            }
        });
    });
}

// 检查服务器健康状态
async function checkHealth() {
    try {
        const response = await fetch(`${CONFIG.apiBase}/health`);
        const data = await response.json();
        updateStatus(data.status === 'ok', data.message);
    } catch (error) {
        updateStatus(false, '无法连接到服务器');
    }
}

function updateStatus(isOnline, message) {
    const statusDot = document.querySelector('.status-dot');
    const statusText = document.querySelector('#status-text');

    if (isOnline) {
        statusDot.style.background = 'var(--success-color)';
        statusText.textContent = message;
    } else {
        statusDot.style.background = 'var(--danger-color)';
        statusText.textContent = message;
    }
}

// ========== 仪表盘 ==========

function initDashboard() {
    refreshDashboard();
}

async function refreshDashboard() {
    const container = document.querySelector('#dashboard-cards');
    if (!container) return;

    // 只加载快速访问卡片
    const html = `
        <div class="grid">
            <div class="card entry-card" onclick="switchTab('finance')">
                <div class="entry-icon">💰</div>
                <div class="entry-title">金融工具</div>
                <div class="entry-desc">股票、贵金属、汇率查询</div>
                <div class="entry-arrow">→</div>
            </div>
        </div>
    `;

    container.innerHTML = html;
}

function switchTab(tabName) {
    const btn = document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
    if (btn) btn.click();
}

// 初始化添加自选功能
function initAddWatchlist() {
    const addBtn = document.querySelector('#add-watchlist-btn');
    const addInput = document.querySelector('#add-watchlist-input');

    if (addBtn) {
        addBtn.addEventListener('click', addToWatchlistFromInput);
    }

    if (addInput) {
        addInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') addToWatchlistFromInput();
        });
    }

    // 初始化预设按钮
    const presetBtns = document.querySelectorAll('.preset-btn');
    presetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const symbol = btn.dataset.symbol;
            const type = btn.dataset.type;
            const name = btn.dataset.name;
            addToWatchlist(symbol, name, type, name);
        });
    });
}

// 从输入框添加到自选
async function addToWatchlistFromInput() {
    const input = document.querySelector('#add-watchlist-input');
    const resultDiv = document.querySelector('#add-watchlist-result');
    const symbol = input.value.trim().toUpperCase();

    if (!symbol) return;

    resultDiv.innerHTML = '<div class="loading"><div class="spinner"></div>查询中...</div>';

    try {
        // 判断输入类型
        let itemType = 'stock';
        let symbolName = symbol;
        let displayName = symbol;

        if (['GOLD', 'SILVER', 'PLATINUM', 'PALLADIUM'].includes(symbol)) {
            itemType = 'metal';
            displayName = symbol === 'GOLD' ? '黄金' :
                        symbol === 'SILVER' ? '白银' :
                        symbol === 'PLATINUM' ? '铂金' : '钯金';
        } else if (['USD', 'EUR', 'GBP', 'HKD', 'JPY', 'AUD', 'CAD', 'SAR'].includes(symbol)) {
            itemType = 'exchange';
            displayName = symbol === 'SAR' ? '沙特里亚尔汇率' : symbol + '汇率';
        } else {
            // 股票，获取名称
            const stocks = await fetchStockData([symbol]);
            if (stocks && stocks.length > 0) {
                symbolName = stocks[0].name;
                displayName = stocks[0].name;
            }
        }

        // 添加到自选
        await addToWatchlist(symbol, symbolName, itemType, displayName);
        input.value = '';
        resultDiv.innerHTML = '';

        // 刷新自选列表
        renderFinanceWatchlist();

        // 自动显示图表
        showChartOnRight(symbol, displayName, itemType);
    } catch (error) {
        resultDiv.innerHTML = '<p class="empty-state">添加失败，请稍后重试</p>';
    }
}

// 初始化图表
function initChart() {
    const chartDom = document.getElementById('stock-chart');
    if (chartDom) {
        state.stockChart = echarts.init(chartDom);
    }

    // 图表窗口大小自适应
    window.addEventListener('resize', () => {
        if (state.stockChart) {
            state.stockChart.resize();
        }
    });
}

function createWatchlistCards(data) {
    if (!data || data.length === 0) {
        return '<p class="empty-state">暂无自选股票</p>';
    }

    return data.map(item => createFinanceCard(item)).join('');
}

// ========== 股票工具 ==========

function initStockTool() {
    const searchBtn = document.querySelector('#stock-search-btn');
    const searchInput = document.querySelector('#stock-search-input');

    if (searchBtn) {
        searchBtn.addEventListener('click', searchStock);
    }

    if (searchInput) {
        searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') searchStock();
        });
    }

    // 首次加载时显示加载状态
    renderWatchlistWithLoading();
}

async function searchStock() {
    const input = document.querySelector('#stock-search-input');
    const resultDiv = document.querySelector('#stock-search-result');
    const symbol = input.value.trim().toUpperCase();

    if (!symbol) return;

    resultDiv.innerHTML = '<div class="loading"><div class="spinner"></div>查询中...</div>';

    try {
        const data = await fetchStockData([symbol]);
        if (data && data.length > 0) {
            const stockName = data[0].name;
            resultDiv.innerHTML = `
                <div class="grid">
                    ${createFinanceCard(data[0])}
                </div>
                <button class="btn" onclick="addToWatchlist('${symbol}', '${stockName}')">
                    ➕ 添加到自选
                </button>
            `;
            // 自动显示图表
            await showStockChart(symbol, stockName);
        } else {
            resultDiv.innerHTML = '<p class="empty-state">未找到该股票，请检查代码</p>';
        }
    } catch (error) {
        resultDiv.innerHTML = '<p class="empty-state">查询失败，请稍后重试</p>';
    }
}

async function refreshStockTool() {
    // 刷新自选列表
    renderWatchlist();
}

function renderWatchlist() {
    const container = document.querySelector('#watchlist-container');
    if (!container) return;

    if (state.watchlist.length === 0) {
        container.innerHTML = '<p class="empty-state">暂无自选产品，请在上方添加</p>';
        return;
    }

    // 后台获取数据，不显示加载状态
    fetchWatchlistData().then(data => {
        if (data && data.length > 0) {
            container.innerHTML = `<div class="grid">${data.map(item => createFinanceCard(item)).join('')}</div>`;
        }
    });
}

// 首次渲染时显示加载状态
function renderWatchlistWithLoading() {
    const container = document.querySelector('#watchlist-container');
    if (!container) return;

    if (state.watchlist.length === 0) {
        container.innerHTML = '<p class="empty-state">暂无自选产品，请在上方添加</p>';
        return;
    }

    container.innerHTML = '<div class="loading"><div class="spinner"></div>加载中...</div>';

    fetchWatchlistData().then(data => {
        container.innerHTML = `<div class="grid">${data.map(item => createFinanceCard(item)).join('')}</div>`;
    });
}

async function addToWatchlist(symbol, symbolName, itemType = 'stock', displayName = null) {
    // 检查是否已存在
    const exists = state.watchlist.some(item => item.symbol === symbol);
    if (exists) {
        alert('该产品已在自选中');
        return;
    }

    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/watchlist`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                symbol,
                symbol_name: symbolName,
                item_type: itemType,
                display_name: displayName || symbolName
            })
        });
        if (response.ok) {
            // 重新加载自选列表
            await loadWatchlistFromDB();
            renderFinanceWatchlist();
            alert(`已添加 ${displayName || symbolName} 到自选`);
        } else {
            alert('添加失败，请稍后重试');
        }
    } catch (error) {
        console.error('添加自选失败:', error);
        alert('添加失败，请稍后重试');
    }
}

async function removeFromWatchlist(symbol) {
    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/watchlist/${symbol}`, {
            method: 'DELETE'
        });
        if (response.ok) {
            // 重新加载自选列表
            await loadWatchlistFromDB();
            renderFinanceWatchlist();
        } else {
            alert('删除失败，请稍后重试');
        }
    } catch (error) {
        console.error('删除自选失败:', error);
        alert('删除失败，请稍后重试');
    }
}

// 添加到自选（带类型参数的包装函数）
async function addToWatchlistWithType(symbol, name, itemType) {
    await addToWatchlist(symbol, name, itemType);
}

// 渲染金融工具入口页面的自选列表
function renderFinanceWatchlist() {
    const container = document.querySelector('#finance-watchlist-container');
    if (!container) return;

    if (state.watchlist.length === 0) {
        container.innerHTML = '<p class="empty-state">暂无自选产品</p>';
        return;
    }

    // 后台获取数据，不显示加载状态
    fetchWatchlistData().then(data => {
        if (data && data.length > 0) {
            // 检查是否需要完全重建DOM
            const existingCards = container.querySelectorAll('.finance-card');
            const needsRebuild = existingCards.length !== data.length ||
                Array.from(existingCards).some((card, i) => {
                    const cardSymbol = card.querySelector('.finance-symbol')?.textContent;
                    return cardSymbol !== data[i]?.symbol;
                });

            if (needsRebuild) {
                // 数据结构变化，需要重建DOM
                container.innerHTML = `<div class="grid">${data.map(item => createFinanceCardForWatchlist(item)).join('')}</div>`;
            } else {
                // 只更新数值，不重建DOM
                updateFinanceCardsData(data);
            }
        } else {
            container.innerHTML = '<p class="empty-state">暂无自选产品</p>';
        }
    });
}

// 只更新卡片数据，不重建DOM（防止跳动）
function updateFinanceCardsData(data) {
    data.forEach((item, index) => {
        const cards = document.querySelectorAll('#finance-watchlist-container .finance-card');
        const card = cards[index];
        if (!card) return;

        // 更新价格
        const priceEl = card.querySelector('.finance-price');
        if (priceEl) {
            priceEl.textContent = item.price;
        }

        // 更新涨跌幅
        const changeEl = card.querySelector('.finance-change');
        if (changeEl && item.change) {
            const isUp = item.change >= 0;
            const changeClass = isUp ? 'up' : 'down';
            const changeIcon = isUp ? '▲' : '▼';

            // 更新样式类
            card.classList.remove('up', 'down');
            card.classList.add(changeClass);
            changeEl.className = `finance-change ${changeClass}`;

            // 更新内容
            changeEl.innerHTML = `${changeIcon} ${item.changePercent} (${item.change})`;
        }

        // 更新时间
        const timeEl = card.querySelector('.finance-time');
        if (timeEl && item.time) {
            timeEl.textContent = `更新时间: ${item.time}`;
        }
    });
}

// 创建自选列表的金融卡片（点击后在右侧显示图表）
function createFinanceCardForWatchlist(item) {
    const isUp = item.change >= 0;
    const changeClass = isUp ? 'up' : 'down';
    const changeIcon = isUp ? '▲' : '▼';
    const cardClass = isUp ? 'up' : 'down';

    // 根据item_type决定点击事件
    const itemType = item.item_type || 'stock';
    let clickAttr = '';
    let cursorStyle = '';

    if (item.symbol) {
        if (itemType === 'metal') {
            clickAttr = `onclick="showChartOnRight('${item.symbol}', '${item.name}', 'metal')"`;
        } else if (itemType === 'exchange') {
            clickAttr = `onclick="showChartOnRight('${item.symbol}', '${item.name}', 'exchange')"`;
        } else {
            clickAttr = `onclick="showChartOnRight('${item.symbol}', '${item.name}', 'stock')"`;
        }
        cursorStyle = 'cursor: pointer;';
    }

    return `
        <div class="card finance-card ${cardClass}" style="${cursorStyle}" ${clickAttr}>
            <div class="card-header">
                <div>
                    <div class="finance-symbol">${item.symbol || ''}</div>
                    <div class="finance-name">${item.name}</div>
                </div>
                <div class="card-actions">
                    ${item.symbol ? `<button onclick="event.stopPropagation(); removeFromWatchlist('${item.symbol}')" title="删除">×</button>` : ''}
                </div>
            </div>
            <div class="finance-price">${item.price}</div>
            <div class="finance-change ${changeClass}">
                ${changeIcon} ${item.changePercent} (${item.change})
            </div>
            <div class="finance-time">更新时间: ${item.time || '--'}</div>
        </div>
    `;
}

// 在右侧显示图表（从自选列表点击）
async function showChartOnRight(symbol, name, itemType) {
    state.currentStockSymbol = symbol;
    state.currentItemType = itemType || 'stock';

    // 更新图表名称
    const stockNameEl = document.querySelector('#chart-stock-name');
    if (stockNameEl) {
        stockNameEl.textContent = name || symbol;
    }

    // 重置时间范围到默认
    state.currentPeriod = itemType === 'stock' ? '1d' : '1w';
    const periodButtons = document.querySelectorAll('.period-btn');
    periodButtons.forEach(b => b.classList.remove('active'));
    const defaultPeriod = itemType === 'stock' ? '1d' : '1w';
    const defaultBtn = document.querySelector(`.period-btn[data-period="${defaultPeriod}"]`);
    if (defaultBtn) defaultBtn.classList.add('active');

    // 加载图表数据
    if (itemType === 'metal') {
        await loadMetalChart(symbol, defaultPeriod, false);
    } else if (itemType === 'exchange') {
        await loadExchangeChart(symbol, defaultPeriod, false);
    } else {
        await loadStockChart(symbol, defaultPeriod, false);
    }
}

// 从数据库加载自选列表
async function loadWatchlistFromDB() {
    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/watchlist`);
        const data = await response.json();
        if (data.data) {
            // 存储完整的自选项信息
            state.watchlist = data.data;
            // 向后兼容：保留符号列表
            state.watchlistSymbols = data.data.map(item => item.symbol);
        }
    } catch (error) {
        console.error('加载自选列表失败:', error);
        // 如果数据库加载失败，使用 localStorage 作为备用
        state.watchlistSymbols = JSON.parse(localStorage.getItem('watchlist') || '[]');
    }
}

// ========== 贵金属 ==========

function initMetals() {
    refreshMetals();
}

async function refreshMetals() {
    const container = document.querySelector('#metals-container');
    if (!container) return;

    container.innerHTML = '<div class="loading"><div class="spinner"></div>加载中...</div>';

    try {
        const data = await fetchMetalsData();
        // 添加 item_type 属性
        const dataWithType = data.map(item => ({ ...item, item_type: 'metal' }));
        container.innerHTML = `
            <div class="grid">
                ${dataWithType.map(item => createFinanceCardForList(item)).join('')}
            </div>
        `;
    } catch (error) {
        container.innerHTML = '<p class="empty-state">加载失败，请稍后重试</p>';
    }
}

// ========== 汇率 ==========

function initExchangeRate() {
    refreshExchangeRate();
}

async function refreshExchangeRate() {
    const container = document.querySelector('#exchange-container');
    if (!container) return;

    container.innerHTML = '<div class="loading"><div class="spinner"></div>加载中...</div>';

    try {
        const data = await fetchExchangeRateData();
        // 添加 item_type 属性
        const dataWithType = data.map(item => ({ ...item, item_type: 'exchange' }));
        container.innerHTML = `
            <div class="grid">
                ${dataWithType.map(item => createFinanceCardForList(item)).join('')}
            </div>
        `;
    } catch (error) {
        container.innerHTML = '<p class="empty-state">加载失败，请稍后重试</p>';
    }
}

// ========== 数据获取 ==========

// 获取股票数据
async function fetchStockData(symbols) {
    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/stocks?symbols=${symbols.join(',')}`);
        const data = await response.json();
        return data.data || [];
    } catch (error) {
        console.error('获取股票数据失败:', error);
        return [];
    }
}

// 获取贵金属数据
async function fetchMetalsData() {
    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/metals`);
        const data = await response.json();
        return data.data || [];
    } catch (error) {
        console.error('获取贵金属数据失败:', error);
        return [];
    }
}

// 获取汇率数据
async function fetchExchangeRateData() {
    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/exchange`);
        const data = await response.json();
        return data.data || [];
    } catch (error) {
        console.error('获取汇率数据失败:', error);
        return [];
    }
}

// 获取自选列表数据（支持股票/贵金属/汇率）
async function fetchWatchlistData() {
    if (state.watchlist.length === 0) return [];

    try {
        const results = await Promise.allSettled(
            state.watchlist.map(async (item) => {
                let data;
                if (item.item_type === 'metal') {
                    const allMetals = await fetchMetalsData();
                    data = allMetals.find(m => m.symbol === item.symbol);
                    if (data) data.item_type = 'metal';
                } else if (item.item_type === 'exchange') {
                    const allExchange = await fetchExchangeRateData();
                    data = allExchange.find(e => e.symbol === item.symbol);
                    if (data) data.item_type = 'exchange';
                } else {
                    // 默认为股票
                    const stocks = await fetchStockData([item.symbol]);
                    data = stocks[0];
                    if (data) data.item_type = 'stock';
                }
                return data;
            })
        );

        // 过滤掉失败的结果
        return results
            .filter(r => r.status === 'fulfilled' && r.value)
            .map(r => r.value);
    } catch (error) {
        console.error('获取自选列表数据失败:', error);
        return [];
    }
}

// ========== 工具函数 ==========

// 创建金融卡片
function createFinanceCard(item) {
    const isUp = item.change >= 0;
    const changeClass = isUp ? 'up' : 'down';
    const changeIcon = isUp ? '▲' : '▼';
    const cardClass = isUp ? 'up' : 'down';

    // 根据item_type决定点击事件
    const itemType = item.item_type || 'stock';
    let clickAttr = '';
    let cursorStyle = '';

    if (item.symbol) {
        if (itemType === 'metal') {
            clickAttr = `onclick="showMetalChart('${item.symbol}', '${item.name}')"`;
        } else if (itemType === 'exchange') {
            clickAttr = `onclick="showExchangeChart('${item.symbol}', '${item.name}')"`;
        } else {
            // 默认为股票
            clickAttr = `onclick="showStockChart('${item.symbol}', '${item.name}')"`;
        }
        cursorStyle = 'cursor: pointer;';
    }

    return `
        <div class="card finance-card ${cardClass}" style="${cursorStyle}" ${clickAttr}>
            <div class="card-header">
                <div>
                    <div class="finance-symbol">${item.symbol || ''}</div>
                    <div class="finance-name">${item.name}</div>
                </div>
                <div class="card-actions">
                    ${item.symbol ? `<button onclick="event.stopPropagation(); removeFromWatchlist('${item.symbol}')" title="删除">×</button>` : ''}
                </div>
            </div>
            <div class="finance-price">${item.price}</div>
            <div class="finance-change ${changeClass}">
                ${changeIcon} ${item.changePercent} (${item.change})
            </div>
            <div class="finance-time">更新时间: ${item.time || '--'}</div>
        </div>
    `;
}

// 创建金融卡片（用于贵金属/汇率列表，带添加到自选按钮）
function createFinanceCardForList(item) {
    const isUp = item.change >= 0;
    const changeClass = isUp ? 'up' : 'down';
    const changeIcon = isUp ? '▲' : '▼';
    const cardClass = isUp ? 'up' : 'down';

    // 根据item_type决定点击事件
    const itemType = item.item_type || 'stock';
    let clickAttr = '';
    let cursorStyle = '';
    let addBtnAttr = '';

    if (item.symbol) {
        if (itemType === 'metal') {
            clickAttr = `onclick="showMetalChart('${item.symbol}', '${item.name}')"`;
            addBtnAttr = `onclick="event.stopPropagation(); addToWatchlistWithType('${item.symbol}', '${item.name}', 'metal')"`;
        } else if (itemType === 'exchange') {
            clickAttr = `onclick="showExchangeChart('${item.symbol}', '${item.name}')"`;
            addBtnAttr = `onclick="event.stopPropagation(); addToWatchlistWithType('${item.symbol}', '${item.name}', 'exchange')"`;
        } else {
            // 默认为股票
            clickAttr = `onclick="showStockChart('${item.symbol}', '${item.name}')"`;
            addBtnAttr = `onclick="event.stopPropagation(); addToWatchlistWithType('${item.symbol}', '${item.name}', 'stock')"`;
        }
        cursorStyle = 'cursor: pointer;';
    }

    return `
        <div class="card finance-card ${cardClass}" style="${cursorStyle}" ${clickAttr}>
            <div class="card-header">
                <div>
                    <div class="finance-symbol">${item.symbol || ''}</div>
                    <div class="finance-name">${item.name}</div>
                </div>
                <div class="card-actions">
                    ${item.symbol ? `<button ${addBtnAttr} title="添加到自选">+</button>` : ''}
                </div>
            </div>
            <div class="finance-price">${item.price}</div>
            <div class="finance-change ${changeClass}">
                ${changeIcon} ${item.changePercent} (${item.change})
            </div>
            <div class="finance-time">更新时间: ${item.time || '--'}</div>
        </div>
    `;
}

// ========== 历史走势图 ==========

// 初始化时间范围按钮
function initPeriodButtons() {
    const periodButtons = document.querySelectorAll('.period-btn');
    periodButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const period = btn.dataset.period;

            // 更新按钮状态
            periodButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // 更新当前周期，不强制刷新（使用缓存）
            state.currentPeriod = period;
            if (state.currentStockSymbol) {
                // 根据当前项目类型调用不同的加载函数
                if (state.currentItemType === 'metal') {
                    loadMetalChart(state.currentStockSymbol, period, false);
                } else if (state.currentItemType === 'exchange') {
                    loadExchangeChart(state.currentStockSymbol, period, false);
                } else {
                    loadStockChart(state.currentStockSymbol, period, false);
                }
            }
        });
    });
}

// 显示股票走势图
async function showStockChart(symbol, name) {
    state.currentStockSymbol = symbol;
    state.currentItemType = 'stock';

    // 显示图表区域
    const chartSection = document.querySelector('#stock-chart-section');
    const stockNameEl = document.querySelector('#chart-stock-name');

    if (chartSection) {
        chartSection.style.display = 'block';
    }

    if (stockNameEl) {
        stockNameEl.textContent = name || symbol;
    }

    // 重置时间范围到默认
    state.currentPeriod = '1d';
    const periodButtons = document.querySelectorAll('.period-btn');
    periodButtons.forEach(b => b.classList.remove('active'));
    const defaultBtn = document.querySelector('.period-btn[data-period="1d"]');
    if (defaultBtn) defaultBtn.classList.add('active');

    // 加载图表数据，不强制刷新（使用缓存）
    await loadStockChart(symbol, '1d', false);
}

// 显示贵金属走势图
async function showMetalChart(symbol, name) {
    state.currentStockSymbol = symbol;
    state.currentItemType = 'metal';

    // 显示图表区域
    const chartSection = document.querySelector('#stock-chart-section');
    const stockNameEl = document.querySelector('#chart-stock-name');

    if (chartSection) {
        chartSection.style.display = 'block';
    }

    if (stockNameEl) {
        stockNameEl.textContent = name || symbol;
    }

    // 重置时间范围到默认（贵金属默认显示1周）
    state.currentPeriod = '1w';
    const periodButtons = document.querySelectorAll('.period-btn');
    periodButtons.forEach(b => b.classList.remove('active'));
    const defaultBtn = document.querySelector('.period-btn[data-period="1w"]');
    if (defaultBtn) defaultBtn.classList.add('active');

    // 加载图表数据，不强制刷新（使用缓存）
    await loadMetalChart(symbol, '1w', false);
}

// 显示汇率走势图
async function showExchangeChart(symbol, name) {
    state.currentStockSymbol = symbol;
    state.currentItemType = 'exchange';

    // 显示图表区域
    const chartSection = document.querySelector('#stock-chart-section');
    const stockNameEl = document.querySelector('#chart-stock-name');

    if (chartSection) {
        chartSection.style.display = 'block';
    }

    if (stockNameEl) {
        stockNameEl.textContent = name || symbol;
    }

    // 重置时间范围到默认（汇率默认显示1周）
    state.currentPeriod = '1w';
    const periodButtons = document.querySelectorAll('.period-btn');
    periodButtons.forEach(b => b.classList.remove('active'));
    const defaultBtn = document.querySelector('.period-btn[data-period="1w"]');
    if (defaultBtn) defaultBtn.classList.add('active');

    // 加载图表数据，不强制刷新（使用缓存）
    await loadExchangeChart(symbol, '1w', false);
}

// 加载股票图表数据
async function loadStockChart(symbol, period, forceRefresh = false) {
    if (!state.stockChart) {
        const chartDom = document.getElementById('stock-chart');
        if (chartDom) {
            state.stockChart = echarts.init(chartDom);
        }
    }

    if (!state.stockChart) return;

    // 只在强制刷新时显示加载状态
    if (forceRefresh) {
        state.stockChart.showLoading({
            text: '刷新中...',
            color: '#667eea',
            textColor: '#6b7280',
            maskColor: 'rgba(255, 255, 255, 0.8)'
        });
    }

    try {
        const data = await fetchStockHistory(symbol, period, forceRefresh);

        if (data && data.data && data.data.length > 0) {
            renderChart(data.data, symbol, data.name);
        } else {
            if (forceRefresh) state.stockChart.hideLoading();
            state.stockChart.setOption({
                title: {
                    text: '暂无数据',
                    left: 'center',
                    top: 'middle',
                    textStyle: {
                        color: '#6b7280',
                        fontSize: 16
                    }
                }
            });
        }
    } catch (error) {
        console.error('加载图表失败:', error);
        if (forceRefresh) state.stockChart.hideLoading();
        state.stockChart.setOption({
            title: {
                text: '加载失败',
                left: 'center',
                top: 'middle',
                textStyle: {
                    color: '#ef4444',
                    fontSize: 16
                }
            }
        });
    }
}

// 加载贵金属图表数据
async function loadMetalChart(symbol, period, forceRefresh = false) {
    if (!state.stockChart) {
        const chartDom = document.getElementById('stock-chart');
        if (chartDom) {
            state.stockChart = echarts.init(chartDom);
        }
    }

    if (!state.stockChart) return;

    // 只在强制刷新时显示加载状态
    if (forceRefresh) {
        state.stockChart.showLoading({
            text: '刷新中...',
            color: '#667eea',
            textColor: '#6b7280',
            maskColor: 'rgba(255, 255, 255, 0.8)'
        });
    }

    try {
        const data = await fetchMetalHistory(symbol, period, forceRefresh);

        if (data && data.data && data.data.length > 0) {
            renderChart(data.data, symbol, data.name);
        } else {
            if (forceRefresh) state.stockChart.hideLoading();
            state.stockChart.setOption({
                title: {
                    text: '暂无数据',
                    left: 'center',
                    top: 'middle',
                    textStyle: {
                        color: '#6b7280',
                        fontSize: 16
                    }
                }
            });
        }
    } catch (error) {
        console.error('加载贵金属图表失败:', error);
        if (forceRefresh) state.stockChart.hideLoading();
        state.stockChart.setOption({
            title: {
                text: '加载失败',
                left: 'center',
                top: 'middle',
                textStyle: {
                    color: '#ef4444',
                    fontSize: 16
                }
            }
        });
    }
}

// 加载汇率图表数据
async function loadExchangeChart(symbol, period, forceRefresh = false) {
    if (!state.stockChart) {
        const chartDom = document.getElementById('stock-chart');
        if (chartDom) {
            state.stockChart = echarts.init(chartDom);
        }
    }

    if (!state.stockChart) return;

    // 只在强制刷新时显示加载状态
    if (forceRefresh) {
        state.stockChart.showLoading({
            text: '刷新中...',
            color: '#667eea',
            textColor: '#6b7280',
            maskColor: 'rgba(255, 255, 255, 0.8)'
        });
    }

    try {
        const data = await fetchExchangeHistory(symbol, period, forceRefresh);

        if (data && data.data && data.data.length > 0) {
            renderChart(data.data, symbol, data.name);
        } else {
            if (forceRefresh) state.stockChart.hideLoading();
            state.stockChart.setOption({
                title: {
                    text: '暂无数据',
                    left: 'center',
                    top: 'middle',
                    textStyle: {
                        color: '#6b7280',
                        fontSize: 16
                    }
                }
            });
        }
    } catch (error) {
        console.error('加载汇率图表失败:', error);
        if (forceRefresh) state.stockChart.hideLoading();
        state.stockChart.setOption({
            title: {
                text: '加载失败',
                left: 'center',
                top: 'middle',
                textStyle: {
                    color: '#ef4444',
                    fontSize: 16
                }
            }
        });
    }
}

// 渲染图表
function renderChart(data, symbol, name) {
    const dates = data.map(d => d.date);
    const prices = data.map(d => d.close);
    const color = prices[prices.length - 1] >= prices[0] ? '#ef4444' : '#10b981';

    // 判断是否为分钟级数据（用于决定tooltip格式）
    const isMinuteData = dates.length > 0 && dates[0].includes(':');

    // 根据数据量计算x轴标签间隔
    function calculateLabelInterval(dataCount) {
        if (dataCount <= 20) return 0;  // 全部显示
        if (dataCount <= 50) return 2;  // 隔一个显示一个
        if (dataCount <= 100) return 4; // 隔三个显示一个
        if (dataCount <= 200) return 9; // 隔九个显示一个
        if (dataCount <= 500) return 19; // 隔十九个显示一个
        return Math.floor(dataCount / 30); // 确保最多显示约30个标签
    }

    const labelInterval = calculateLabelInterval(dates.length);

    const option = {
        tooltip: {
            trigger: 'axis',
            axisPointer: {
                type: 'cross'
            },
            formatter: function(params) {
                const param = params[0];
                const value = param.data;
                // 格式化数值
                const formattedValue = typeof value === 'number' ? value.toFixed(2) : value;
                return `${param.axisValue}<br/>收盘价: <b>${formattedValue}</b>`;
            }
        },
        grid: {
            left: '3%',
            right: '4%',
            bottom: '10%',
            top: '3%',
            containLabel: true
        },
        xAxis: {
            type: 'category',
            data: dates,
            boundaryGap: false,
            axisLine: {
                lineStyle: {
                    color: '#e5e7eb'
                }
            },
            axisLabel: {
                color: '#6b7280',
                fontSize: 10,
                interval: labelInterval,
                rotate: dates.length > 50 ? 30 : 0, // 数据多时旋转标签
                hideOverlap: true
            }
        },
        yAxis: {
            type: 'value',
            scale: true,
            axisLine: {
                lineStyle: {
                    color: '#e5e7eb'
                }
            },
            axisLabel: {
                color: '#6b7280',
                fontSize: 11,
                formatter: function(value) {
                    return value.toFixed(2);
                }
            },
            splitLine: {
                lineStyle: {
                    color: '#f3f4f6'
                }
            }
        },
        series: [{
            name: '收盘价',
            type: 'line',
            data: prices,
            smooth: false,  // 改为锐利折线
            symbol: 'none',
            lineStyle: {
                color: color,
                width: 1.5
            },
            areaStyle: {
                color: {
                    type: 'linear',
                    x: 0,
                    y: 0,
                    x2: 0,
                    y2: 1,
                    colorStops: [{
                        offset: 0,
                        color: color + '20'
                    }, {
                        offset: 1,
                        color: color + '05'
                    }]
                }
            }
        }]
    };

    state.stockChart.hideLoading();
    state.stockChart.setOption(option, true);
}

// 获取股票历史数据（带本地缓存）
async function fetchStockHistory(symbol, period, forceRefresh = false) {
    const cacheKey = `stock_${symbol}_${period}`;

    // 如果不强制刷新且本地有缓存，直接返回
    if (!forceRefresh && state.historyCache[cacheKey]) {
        console.log(`[本地缓存命中] ${cacheKey}`);
        return state.historyCache[cacheKey];
    }

    try {
        console.log(`[从服务器获取] ${cacheKey}${forceRefresh ? ' (强制刷新)' : ''}`);
        const response = await fetch(`${CONFIG.apiBase}/finance/stocks/${symbol}/history?period=${period}`);
        const data = await response.json();

        // 更新本地缓存
        if (data && data.data) {
            state.historyCache[cacheKey] = data;
        }

        return data;
    } catch (error) {
        console.error('获取历史数据失败:', error);
        // 如果网络失败但有本地缓存，返回本地缓存
        return state.historyCache[cacheKey] || null;
    }
}

// 获取贵金属历史数据（带本地缓存）
async function fetchMetalHistory(symbol, period, forceRefresh = false) {
    const cacheKey = `metal_${symbol}_${period}`;

    // 如果不强制刷新且本地有缓存，直接返回
    if (!forceRefresh && state.historyCache[cacheKey]) {
        console.log(`[本地缓存命中] ${cacheKey}`);
        return state.historyCache[cacheKey];
    }

    try {
        console.log(`[从服务器获取] ${cacheKey}${forceRefresh ? ' (强制刷新)' : ''}`);
        const response = await fetch(`${CONFIG.apiBase}/finance/metals/${symbol}/history?period=${period}`);
        const data = await response.json();

        // 更新本地缓存
        if (data && data.data) {
            state.historyCache[cacheKey] = data;
        }

        return data;
    } catch (error) {
        console.error('获取贵金属历史数据失败:', error);
        // 如果网络失败但有本地缓存，返回本地缓存
        return state.historyCache[cacheKey] || null;
    }
}

// 获取汇率历史数据（带本地缓存）
async function fetchExchangeHistory(symbol, period, forceRefresh = false) {
    const cacheKey = `exchange_${symbol}_${period}`;

    // 如果不强制刷新且本地有缓存，直接返回
    if (!forceRefresh && state.historyCache[cacheKey]) {
        console.log(`[本地缓存命中] ${cacheKey}`);
        return state.historyCache[cacheKey];
    }

    try {
        console.log(`[从服务器获取] ${cacheKey}${forceRefresh ? ' (强制刷新)' : ''}`);
        const response = await fetch(`${CONFIG.apiBase}/finance/exchange/${symbol}/history?period=${period}`);
        const data = await response.json();

        // 更新本地缓存
        if (data && data.data) {
            state.historyCache[cacheKey] = data;
        }

        return data;
    } catch (error) {
        console.error('获取汇率历史数据失败:', error);
        // 如果网络失败但有本地缓存，返回本地缓存
        return state.historyCache[cacheKey] || null;
    }
}

// 自动刷新
function startAutoRefresh() {
    setInterval(() => {
        // 更新刷新时间
        state.lastRefreshTime = new Date();

        if (state.currentTab === 'dashboard') {
            refreshDashboard();
        } else if (state.currentTab === 'finance') {
            // 根据当前打开的面板刷新数据
            // 刷新金融工具页面的自选列表
            renderFinanceWatchlist();
            // 如果当前有图表显示，静默刷新图表数据（不显示加载状态）
            if (state.currentStockSymbol && state.stockChart) {
                silentRefreshChart(state.currentStockSymbol, state.currentPeriod);
            }
        }

        // 更新刷新时间显示
        updateRefreshTimeDisplay();
    }, CONFIG.refreshInterval);

    // 显示刷新时间元素
    const refreshTimeDisplay = document.querySelector('#refresh-time-display');
    if (refreshTimeDisplay) {
        refreshTimeDisplay.style.display = 'inline-block';
    }
}

// 静默刷新图表（后台获取数据，不显示加载状态）
async function silentRefreshChart(symbol, period) {
    try {
        let data;
        // 根据当前项目类型调用不同的数据获取函数
        if (state.currentItemType === 'metal') {
            data = await fetchMetalHistory(symbol, period, true);
        } else if (state.currentItemType === 'exchange') {
            data = await fetchExchangeHistory(symbol, period, true);
        } else {
            data = await fetchStockHistory(symbol, period, true);
        }

        if (data && data.data && data.data.length > 0) {
            // 静默更新图表，不显示加载状态
            renderChart(data.data, symbol, data.name);
        }
    } catch (error) {
        console.error('静默刷新图表失败:', error);
    }
}

// 更新刷新时间显示
function updateRefreshTimeDisplay() {
    const timeEl = document.querySelector('#refresh-time');
    if (timeEl && state.lastRefreshTime) {
        timeEl.textContent = formatTime(state.lastRefreshTime);
    }
}

// 格式化时间
function formatTime(date) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// 手动刷新数据
async function manualRefresh() {
    state.lastRefreshTime = new Date();

    if (state.currentTab === 'dashboard') {
        await refreshDashboard();
    } else if (state.currentTab === 'finance') {
        // 刷新金融工具页面的自选列表
        await renderFinanceWatchlist();
        // 如果当前有图表显示，强制刷新图表数据
        if (state.currentStockSymbol && state.stockChart) {
            // 根据当前项目类型调用不同的加载函数
            if (state.currentItemType === 'metal') {
                await loadMetalChart(state.currentStockSymbol, state.currentPeriod, true);
            } else if (state.currentItemType === 'exchange') {
                await loadExchangeChart(state.currentStockSymbol, state.currentPeriod, true);
            } else {
                await loadStockChart(state.currentStockSymbol, state.currentPeriod, true);
            }
        }
    }

    updateRefreshTimeDisplay();
}

// ========== 影视工具 ==========

// 影视工具状态
const movieState = {
    currentSearchType: 'all',
    searchResults: [],
    currentItem: null
};

// 初始化影视工具
function initMovieTool() {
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

    // 筛选标签切换
    filterTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            filterTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            movieState.currentSearchType = tab.dataset.type;
            if (movieState.searchResults.length > 0) {
                displayMovieResults(movieState.searchResults);
            }
        });
    });
}

// 搜索影视作品
async function searchMovies() {
    const input = document.getElementById('movie-search-input');
    const resultDiv = document.getElementById('movie-search-result');
    const resultsContainer = document.getElementById('movie-results-container');
    const query = input.value.trim();

    if (!query) return;

    resultsContainer.innerHTML = '<div class="loading"><div class="spinner"></div>搜索中...</div>';

    try {
        const type = movieState.currentSearchType;
        const response = await fetch(`${CONFIG.apiBase}/movie/search?q=${encodeURIComponent(query)}&type=${type}`);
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

    input.value = '';
}

// 显示搜索结果
function displayMovieResults(results) {
    const container = document.getElementById('movie-results-container');
    if (!container) return;

    // 按类型筛选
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

    // 初始化懒加载
    initLazyLoading();
}

// 创建影视卡片
function createMovieCard(item) {
    const posterHtml = item.poster_url
        ? `<img src="${item.poster_url}" alt="${item.title}" onerror="this.parentElement.innerHTML='<div class=\\'movie-poster-placeholder\\'>🎬</div>'">`
        : '<div class="movie-poster-placeholder">🎬</div>';

    const typeBadge = item.media_type === 'tv'
        ? '<span class="movie-type-badge tv">电视剧</span>'
        : '<span class="movie-type-badge">电影</span>';

    const stars = item.vote_average > 0
        ? '★'.repeat(Math.round(item.vote_average / 2)) + '☆'.repeat(5 - Math.round(item.vote_average / 2))
        : '';

    return `
        <div class="card movie-card" onclick="showMovieDetail(${item.id}, '${item.media_type}')">
            <div class="movie-poster">
                ${posterHtml}
            </div>
            <div class="movie-info">
                ${typeBadge}
                <div class="movie-title">${item.title}</div>
                <div class="movie-year">${item.year || '未知年份'}</div>
                <div class="movie-overview">${item.overview || '暂无简介'}</div>
                <div class="movie-rating">
                    <span class="stars">${stars}</span>
                    <span class="score">${item.vote_average > 0 ? item.vote_average : 'N/A'}</span>
                </div>
            </div>
        </div>
    `;
}

// 显示详情
async function showMovieDetail(id, type) {
    const resultsContainer = document.getElementById('movie-results-container');
    const detailContainer = document.getElementById('movie-detail-container');
    const detailContent = document.getElementById('movie-detail-content');

    resultsContainer.style.display = 'none';
    detailContainer.style.display = 'block';
    detailContent.innerHTML = '<div class="loading"><div class="spinner"></div>加载中...</div>';

    try {
        const endpoint = type === 'tv' ? 'tv' : 'movie';
        const response = await fetch(`${CONFIG.apiBase}/movie/${endpoint}/${id}`);
        const data = await response.json();

        if (data.data) {
            detailContent.innerHTML = createMovieDetailHTML(data.data);
            // 初始化懒加载
            initLazyLoading();
        } else {
            detailContent.innerHTML = '<p class="empty-state">加载失败</p>';
        }
    } catch (error) {
        console.error('获取详情失败:', error);
        detailContent.innerHTML = '<p class="empty-state">加载失败，请稍后重试</p>';
    }
}

// 创建详情页HTML
function createMovieDetailHTML(item) {
    const posterHtml = item.poster_url
        ? `<img class="lazy-img" data-src="${item.poster_url}" alt="${item.title}">`
        : '<div class="movie-poster-placeholder">🎬</div>';

    // 背景图也使用懒加载，通过data属性存储URL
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

// 初始化图片懒加载
function initLazyLoading() {
    // 使用 Intersection Observer API 实现懒加载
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
            rootMargin: '50px', // 提前50px开始加载
            threshold: 0.01
        });

        // 观察所有懒加载图片
        document.querySelectorAll('img.lazy-img').forEach(img => {
            imageObserver.observe(img);
        });

        // 观察并加载背景图（详情页的 backdrop）
        document.querySelectorAll('.lazy-backdrop[data-backdrop]').forEach(el => {
            loadBackdrop(el);
        });
    } else {
        // 降级方案：直接加载所有图片
        document.querySelectorAll('img.lazy-img').forEach(img => {
            loadImage(img);
        });
        // 降级方案：直接加载所有背景图
        document.querySelectorAll('.lazy-backdrop[data-backdrop]').forEach(el => {
            loadBackdrop(el);
        });
    }
}

// 加载单张图片
function loadImage(img) {
    const src = img.getAttribute('data-src');
    if (!src) return;

    // 显示加载状态
    img.style.opacity = '0.5';

    // 创建新图片对象预加载
    const tempImg = new Image();

    tempImg.onload = () => {
        img.src = src;
        img.style.opacity = '1';
        img.classList.add('loaded');
    };

    tempImg.onerror = () => {
        // 加载失败，显示占位符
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

// 加载背景图
function loadBackdrop(el) {
    const backdropUrl = el.getAttribute('data-backdrop');
    if (!backdropUrl) return;

    // 创建新图片对象预加载
    const tempImg = new Image();

    tempImg.onload = () => {
        // 使用更深的渐变叠加层，确保文字清晰可读
        el.style.background = `linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.7) 50%, rgba(0,0,0,0.85) 100%), url(${backdropUrl}) center/cover`;
        el.classList.add('backdrop-loaded');
    };

    tempImg.onerror = () => {
        // 背景图加载失败，使用默认深色背景
        el.style.background = 'linear-gradient(135deg, #1f2937 0%, #111827 100%)';
    };

    tempImg.src = backdropUrl;
}

// 更新 createMovieCard 函数使用懒加载
const originalCreateMovieCard = createMovieCard;
createMovieCard = function(item) {
    const posterHtml = item.poster_url
        ? `<img class="lazy-img" data-src="${item.poster_url}" alt="${item.title}">`
        : '<div class="movie-poster-placeholder">🎬</div>';

    const typeBadge = item.media_type === 'tv'
        ? '<span class="movie-type-badge tv">电视剧</span>'
        : '<span class="movie-type-badge">电影</span>';

    const stars = item.vote_average > 0
        ? '★'.repeat(Math.round(item.vote_average / 2)) + '☆'.repeat(5 - Math.round(item.vote_average / 2))
        : '';

    return `
        <div class="card movie-card" onclick="showMovieDetail(${item.id}, '${item.media_type}')">
            <div class="movie-poster">
                ${posterHtml}
            </div>
            <div class="movie-info">
                ${typeBadge}
                <div class="movie-title">${item.title}</div>
                <div class="movie-year">${item.year || '未知年份'}</div>
                <div class="movie-overview">${item.overview || '暂无简介'}</div>
                <div class="movie-rating">
                    <span class="stars">${stars}</span>
                    <span class="score">${item.vote_average > 0 ? item.vote_average : 'N/A'}</span>
                </div>
            </div>
        </div>
    `;
};

// 隐藏详情页
function hideMovieDetail() {
    const resultsContainer = document.getElementById('movie-results-container');
    const detailContainer = document.getElementById('movie-detail-container');

    detailContainer.style.display = 'none';
    resultsContainer.style.display = 'block';
}

// 导出全局函数
window.switchTab = switchTab;
window.addToWatchlist = addToWatchlist;
window.addToWatchlistWithType = addToWatchlistWithType;
window.removeFromWatchlist = removeFromWatchlist;
window.showChartOnRight = showChartOnRight;
window.addToWatchlistFromInput = addToWatchlistFromInput;
window.manualRefresh = manualRefresh;
window.searchMovies = searchMovies;
window.showMovieDetail = showMovieDetail;
window.hideMovieDetail = hideMovieDetail;
window.logout = logout;
