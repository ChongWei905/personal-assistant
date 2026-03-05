// Nemo Personal Assistant - 仪表盘页面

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
        const response = await fetch('/api/health');
        const data = await response.json();
        updateStatus(data.status === 'ok', data.message);
    } catch (error) {
        updateStatus(false, '无法连接到服务器');
    }
}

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

    checkHealth();
});
