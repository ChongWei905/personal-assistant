// Nemo Personal Assistant - 金融工具页面

// 配置
const CONFIG = {
    refreshInterval: 60000,
    apiBase: '/api'
};

// 状态管理
const state = {
    watchlist: [],
    currentStockSymbol: null,
    currentItemType: 'stock',
    currentPeriod: '1d',
    stockChart: null,
    historyCache: {},
    lastRefreshTime: null
};

// ========== 数据获取 ==========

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

async function fetchStockHistory(symbol, period, forceRefresh = false) {
    const cacheKey = `stock_${symbol}_${period}`;

    if (!forceRefresh && state.historyCache[cacheKey]) {
        return state.historyCache[cacheKey];
    }

    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/stocks/${symbol}/history?period=${period}`);
        const data = await response.json();

        if (data && data.data) {
            state.historyCache[cacheKey] = data;
        }

        return data;
    } catch (error) {
        console.error('获取历史数据失败:', error);
        return state.historyCache[cacheKey] || null;
    }
}

async function fetchMetalHistory(symbol, period, forceRefresh = false) {
    const cacheKey = `metal_${symbol}_${period}`;

    if (!forceRefresh && state.historyCache[cacheKey]) {
        return state.historyCache[cacheKey];
    }

    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/metals/${symbol}/history?period=${period}`);
        const data = await response.json();

        if (data && data.data) {
            state.historyCache[cacheKey] = data;
        }

        return data;
    } catch (error) {
        console.error('获取贵金属历史数据失败:', error);
        return state.historyCache[cacheKey] || null;
    }
}

async function fetchExchangeHistory(symbol, period, forceRefresh = false) {
    const cacheKey = `exchange_${symbol}_${period}`;

    if (!forceRefresh && state.historyCache[cacheKey]) {
        return state.historyCache[cacheKey];
    }

    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/exchange/${symbol}/history?period=${period}`);
        const data = await response.json();

        if (data && data.data) {
            state.historyCache[cacheKey] = data;
        }

        return data;
    } catch (error) {
        console.error('获取汇率历史数据失败:', error);
        return state.historyCache[cacheKey] || null;
    }
}

// ========== 自选列表管理 ==========

async function loadWatchlistFromDB() {
    try {
        const response = await fetch(`${CONFIG.apiBase}/finance/watchlist`);
        const data = await response.json();
        if (data.data) {
            state.watchlist = data.data;
        }
    } catch (error) {
        console.error('加载自选列表失败:', error);
    }
}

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
                    const stocks = await fetchStockData([item.symbol]);
                    data = stocks[0];
                    if (data) data.item_type = 'stock';
                }
                return data;
            })
        );

        return results
            .filter(r => r.status === 'fulfilled' && r.value)
            .map(r => r.value);
    } catch (error) {
        console.error('获取自选列表数据失败:', error);
        return [];
    }
}

function createFinanceCardForWatchlist(item) {
    const isUp = item.change >= 0;
    const changeClass = isUp ? 'up' : 'down';
    const changeIcon = isUp ? '▲' : '▼';
    const cardClass = isUp ? 'up' : 'down';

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

// 创建加载状态的卡片（先显示框架，数据稍后填充）
function createLoadingCard(item) {
    const itemType = item.item_type || 'stock';
    let clickAttr = '';
    let cursorStyle = '';

    if (item.symbol) {
        if (itemType === 'metal') {
            clickAttr = `onclick="showChartOnRight('${item.symbol}', '${item.display_name || item.symbol_name}', 'metal')"`;
        } else if (itemType === 'exchange') {
            clickAttr = `onclick="showChartOnRight('${item.symbol}', '${item.display_name || item.symbol_name}', 'exchange')"`;
        } else {
            clickAttr = `onclick="showChartOnRight('${item.symbol}', '${item.display_name || item.symbol_name}', 'stock')"`;
        }
        cursorStyle = 'cursor: pointer;';
    }

    return `
        <div class="card finance-card loading-card" data-symbol="${item.symbol}" style="${cursorStyle}" ${clickAttr}>
            <div class="card-header">
                <div>
                    <div class="finance-symbol">${item.symbol || ''}</div>
                    <div class="finance-name">${item.display_name || item.symbol_name || item.symbol}</div>
                </div>
                <div class="card-actions">
                    ${item.symbol ? `<button onclick="event.stopPropagation(); removeFromWatchlist('${item.symbol}')" title="删除">×</button>` : ''}
                </div>
            </div>
            <div class="finance-price"><span class="loading-placeholder">...</span></div>
            <div class="finance-change"><span class="loading-placeholder">加载中...</span></div>
            <div class="finance-time">更新时间: --</div>
        </div>
    `;
}

async function renderFinanceWatchlist() {
    const container = document.querySelector('#finance-watchlist-container');
    if (!container) return;

    if (state.watchlist.length === 0) {
        container.innerHTML = '<p class="empty-state">暂无自选产品</p>';
        return;
    }

    // 先立即显示卡片框架
    container.innerHTML = `<div class="grid">${state.watchlist.map(item => createLoadingCard(item)).join('')}</div>`;

    // 然后异步获取数据并更新
    const data = await fetchWatchlistData();
    if (data && data.length > 0) {
        // 检查是否需要重建（数据结构可能变化）
        const existingCards = container.querySelectorAll('.finance-card');
        const needsRebuild = existingCards.length !== data.length ||
            Array.from(existingCards).some((card, i) => {
                const cardSymbol = card.dataset.symbol;
                return cardSymbol !== data[i]?.symbol;
            });

        if (needsRebuild) {
            container.innerHTML = `<div class="grid">${data.map(item => createFinanceCardForWatchlist(item)).join('')}</div>`;
        } else {
            // 只更新数据，保持DOM结构
            updateFinanceCardsData(data);
        }
    }
}

function updateFinanceCardsData(data) {
    data.forEach((item, index) => {
        const cards = document.querySelectorAll('#finance-watchlist-container .finance-card');
        const card = cards[index];
        if (!card) return;

        const priceEl = card.querySelector('.finance-price');
        if (priceEl) {
            priceEl.textContent = item.price;
        }

        const changeEl = card.querySelector('.finance-change');
        if (changeEl && item.change) {
            const isUp = item.change >= 0;
            const changeClass = isUp ? 'up' : 'down';
            const changeIcon = isUp ? '▲' : '▼';

            card.classList.remove('up', 'down');
            card.classList.add(changeClass);
            changeEl.className = `finance-change ${changeClass}`;

            changeEl.innerHTML = `${changeIcon} ${item.changePercent} (${item.change})`;
        }

        const timeEl = card.querySelector('.finance-time');
        if (timeEl && item.time) {
            timeEl.textContent = `更新时间: ${item.time}`;
        }
    });
}

async function addToWatchlist(symbol, symbolName, itemType = 'stock', displayName = null) {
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

// ========== 图表功能 ==========

function initChart() {
    const chartDom = document.getElementById('stock-chart');
    if (chartDom) {
        state.stockChart = echarts.init(chartDom);
    }

    window.addEventListener('resize', () => {
        if (state.stockChart) {
            state.stockChart.resize();
        }
    });
}

async function showChartOnRight(symbol, name, itemType) {
    state.currentStockSymbol = symbol;
    state.currentItemType = itemType;

    const stockNameEl = document.querySelector('#chart-stock-name');
    if (stockNameEl) {
        stockNameEl.textContent = name || symbol;
    }

    state.currentPeriod = itemType === 'stock' ? '1d' : '1w';
    const periodButtons = document.querySelectorAll('.period-btn');
    periodButtons.forEach(b => b.classList.remove('active'));
    const defaultPeriod = itemType === 'stock' ? '1d' : '1w';
    const defaultBtn = document.querySelector(`.period-btn[data-period="${defaultPeriod}"]`);
    if (defaultBtn) defaultBtn.classList.add('active');

    if (itemType === 'metal') {
        await loadMetalChart(symbol, defaultPeriod, false);
    } else if (itemType === 'exchange') {
        await loadExchangeChart(symbol, defaultPeriod, false);
    } else {
        await loadStockChart(symbol, defaultPeriod, false);
    }
}

async function loadStockChart(symbol, period, forceRefresh = false) {
    if (!state.stockChart) {
        const chartDom = document.getElementById('stock-chart');
        if (chartDom) {
            state.stockChart = echarts.init(chartDom);
        }
    }

    if (!state.stockChart) return;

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
                    textStyle: { color: '#6b7280', fontSize: 16 }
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
                textStyle: { color: '#ef4444', fontSize: 16 }
            }
        });
    }
}

async function loadMetalChart(symbol, period, forceRefresh = false) {
    if (!state.stockChart) {
        const chartDom = document.getElementById('stock-chart');
        if (chartDom) {
            state.stockChart = echarts.init(chartDom);
        }
    }

    if (!state.stockChart) return;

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
                    textStyle: { color: '#6b7280', fontSize: 16 }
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
                textStyle: { color: '#ef4444', fontSize: 16 }
            }
        });
    }
}

async function loadExchangeChart(symbol, period, forceRefresh = false) {
    if (!state.stockChart) {
        const chartDom = document.getElementById('stock-chart');
        if (chartDom) {
            state.stockChart = echarts.init(chartDom);
        }
    }

    if (!state.stockChart) return;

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
                    textStyle: { color: '#6b7280', fontSize: 16 }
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
                textStyle: { color: '#ef4444', fontSize: 16 }
            }
        });
    }
}

function renderChart(data, symbol, name) {
    const dates = data.map(d => d.date);
    const prices = data.map(d => d.close);
    const color = prices[prices.length - 1] >= prices[0] ? '#ef4444' : '#10b981';

    function calculateLabelInterval(dataCount) {
        if (dataCount <= 20) return 0;
        if (dataCount <= 50) return 2;
        if (dataCount <= 100) return 4;
        if (dataCount <= 200) return 9;
        if (dataCount <= 500) return 19;
        return Math.floor(dataCount / 30);
    }

    const labelInterval = calculateLabelInterval(dates.length);

    const option = {
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'cross' },
            formatter: function(params) {
                const param = params[0];
                const value = param.data;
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
            axisLine: { lineStyle: { color: '#e5e7eb' } },
            axisLabel: {
                color: '#6b7280',
                fontSize: 10,
                interval: labelInterval,
                rotate: dates.length > 50 ? 30 : 0,
                hideOverlap: true
            }
        },
        yAxis: {
            type: 'value',
            scale: true,
            axisLine: { lineStyle: { color: '#e5e7eb' } },
            axisLabel: {
                color: '#6b7280',
                fontSize: 11,
                formatter: function(value) { return value.toFixed(2); }
            },
            splitLine: { lineStyle: { color: '#f3f4f6' } }
        },
        series: [{
            name: '收盘价',
            type: 'line',
            data: prices,
            smooth: false,
            symbol: 'none',
            lineStyle: { color: color, width: 1.5 },
            areaStyle: {
                color: {
                    type: 'linear',
                    x: 0, y: 0, x2: 0, y2: 1,
                    colorStops: [
                        { offset: 0, color: color + '20' },
                        { offset: 1, color: color + '05' }
                    ]
                }
            }
        }]
    };

    state.stockChart.hideLoading();
    state.stockChart.setOption(option, true);
}

// ========== 初始化和事件 ==========

function initPeriodButtons() {
    const periodButtons = document.querySelectorAll('.period-btn');
    periodButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const period = btn.dataset.period;

            periodButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            state.currentPeriod = period;
            if (state.currentStockSymbol) {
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

async function addToWatchlistFromInput() {
    const input = document.querySelector('#add-watchlist-input');
    const resultDiv = document.querySelector('#add-watchlist-result');
    const symbol = input.value.trim().toUpperCase();

    if (!symbol) return;

    resultDiv.innerHTML = '<div class="loading"><div class="spinner"></div>查询中...</div>';

    try {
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
            const stocks = await fetchStockData([symbol]);
            if (stocks && stocks.length > 0) {
                symbolName = stocks[0].name;
                displayName = stocks[0].name;
            }
        }

        await addToWatchlist(symbol, symbolName, itemType, displayName);
        input.value = '';
        resultDiv.innerHTML = '';

        await renderFinanceWatchlist();
        showChartOnRight(symbol, displayName, itemType);
    } catch (error) {
        resultDiv.innerHTML = '<p class="empty-state">添加失败，请稍后重试</p>';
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

async function checkHealth() {
    try {
        const response = await fetch(`${CONFIG.apiBase}/health`);
        const data = await response.json();
        updateStatus(data.status === 'ok', data.message);
    } catch (error) {
        updateStatus(false, '无法连接到服务器');
    }
}

function updateRefreshTimeDisplay() {
    const timeEl = document.querySelector('#refresh-time');
    if (timeEl && state.lastRefreshTime) {
        timeEl.textContent = formatTime(state.lastRefreshTime);
    }
}

function formatTime(date) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

async function silentRefreshChart(symbol, period) {
    try {
        let data;
        if (state.currentItemType === 'metal') {
            data = await fetchMetalHistory(symbol, period, true);
        } else if (state.currentItemType === 'exchange') {
            data = await fetchExchangeHistory(symbol, period, true);
        } else {
            data = await fetchStockHistory(symbol, period, true);
        }

        if (data && data.data && data.data.length > 0) {
            renderChart(data.data, symbol, data.name);
        }
    } catch (error) {
        console.error('静默刷新图表失败:', error);
    }
}

function startAutoRefresh() {
    setInterval(() => {
        state.lastRefreshTime = new Date();
        renderFinanceWatchlist();

        if (state.currentStockSymbol && state.stockChart) {
            silentRefreshChart(state.currentStockSymbol, state.currentPeriod);
        }

        updateRefreshTimeDisplay();
    }, CONFIG.refreshInterval);

    const refreshTimeDisplay = document.querySelector('#refresh-time-display');
    if (refreshTimeDisplay) {
        refreshTimeDisplay.style.display = 'inline-block';
    }
}

async function manualRefresh() {
    state.lastRefreshTime = new Date();
    await renderFinanceWatchlist();

    if (state.currentStockSymbol && state.stockChart) {
        if (state.currentItemType === 'metal') {
            await loadMetalChart(state.currentStockSymbol, state.currentPeriod, true);
        } else if (state.currentItemType === 'exchange') {
            await loadExchangeChart(state.currentStockSymbol, state.currentPeriod, true);
        } else {
            await loadStockChart(state.currentStockSymbol, state.currentPeriod, true);
        }
    }

    updateRefreshTimeDisplay();
}

// ========== 初始化 ==========

document.addEventListener('DOMContentLoaded', async () => {
    // 检查认证状态
    try {
        const response = await fetch('/api/auth/me', { credentials: 'include' });
        const data = await response.json();

        if (data.data) {
            const userDisplay = document.getElementById('user-display');
            if (userDisplay) {
                userDisplay.querySelector('.user-name').textContent = data.data.username;
                userDisplay.style.display = 'flex';
            }
        } else {
            window.location.href = '/login.html';
            return;
        }
    } catch (error) {
        window.location.href = '/login.html';
        return;
    }

    initChart();
    initAddWatchlist();
    initPeriodButtons();
    await loadWatchlistFromDB();
    renderFinanceWatchlist();
    startAutoRefresh();
    checkHealth();
});

// 导出全局函数
window.showChartOnRight = showChartOnRight;
window.removeFromWatchlist = removeFromWatchlist;
window.addToWatchlistFromInput = addToWatchlistFromInput;
window.manualRefresh = manualRefresh;
