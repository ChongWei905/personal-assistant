// Nemo Personal Assistant - 认证逻辑

const API_BASE = '/api/auth';

// 显示消息
function showMessage(element, message, type = 'info') {
    if (!element) return;
    element.textContent = message;
    element.className = `auth-message show ${type}`;
}

// 清除消息
function clearMessage(element) {
    if (!element) return;
    element.className = 'auth-message';
    element.textContent = '';
}

// 设置按钮加载状态
function setButtonLoading(button, loading) {
    if (loading) {
        button.disabled = true;
        const originalText = button.textContent;
        button.dataset.originalText = originalText;
        button.innerHTML = '<span class="spinner"></span>加载中...';
    } else {
        button.disabled = false;
        const originalText = button.dataset.originalText || '登录';
        button.textContent = originalText;
    }
}

// 页面加载时检查是否已登录（仅在登录页面使用）
async function checkAuthStatus() {
    // 只在登录页面检查并跳转已登录用户
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');

    // 如果不存在登录表单元素，说明不是登录页面，直接返回
    if (!loginForm && !registerForm) {
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/me`, {
            credentials: 'include'
        });
        const data = await response.json();

        if (data.data) {
            // 已登录，跳转到主页
            window.location.href = '/';
        }
        // 未登录，保持在登录页面
    } catch (error) {
        console.error('检查登录状态失败:', error);
    }
}

// 初始化认证页面
function initAuthPage() {
    // 获取DOM元素
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const loginFormElement = document.getElementById('login-form-element');
    const registerFormElement = document.getElementById('register-form-element');
    const switchToRegister = document.getElementById('switch-to-register');
    const switchToLogin = document.getElementById('switch-to-login');
    const loginMessage = document.getElementById('login-message');
    const registerMessage = document.getElementById('register-message');

    // 切换到注册表单
    if (switchToRegister) {
        switchToRegister.addEventListener('click', (e) => {
            e.preventDefault();
            if (loginForm) loginForm.style.display = 'none';
            if (registerForm) registerForm.style.display = 'block';
            clearMessage(loginMessage);
        });
    }

    // 切换到登录表单
    if (switchToLogin) {
        switchToLogin.addEventListener('click', (e) => {
            e.preventDefault();
            if (registerForm) registerForm.style.display = 'none';
            if (loginForm) loginForm.style.display = 'block';
            clearMessage(registerMessage);
        });
    }

    // 登录表单提交
    if (loginFormElement) {
        loginFormElement.addEventListener('submit', async (e) => {
            e.preventDefault();

            const formData = new FormData(loginFormElement);
            const username = formData.get('username')?.trim();
            const password = formData.get('password');

            if (!username || !password) {
                showMessage(loginMessage, '请输入用户名和密码', 'error');
                return;
            }

            const submitBtn = loginFormElement.querySelector('button[type="submit"]');
            setButtonLoading(submitBtn, true);
            clearMessage(loginMessage);

            try {
                const response = await fetch(`${API_BASE}/login`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    credentials: 'include', // 重要：携带Cookie
                    body: JSON.stringify({ username, password })
                });

                const data = await response.json();

                if (data.success) {
                    showMessage(loginMessage, '登录成功，正在跳转...', 'success');
                    // 延迟跳转，让用户看到成功消息
                    setTimeout(() => {
                        window.location.href = '/';
                    }, 500);
                } else {
                    showMessage(loginMessage, data.error || '登录失败，请检查用户名和密码', 'error');
                    setButtonLoading(submitBtn, false);
                }
            } catch (error) {
                console.error('登录失败:', error);
                showMessage(loginMessage, '网络错误，请稍后重试', 'error');
                setButtonLoading(submitBtn, false);
            }
        });
    }

    // 注册表单提交
    if (registerFormElement) {
        registerFormElement.addEventListener('submit', async (e) => {
            e.preventDefault();

            const formData = new FormData(registerFormElement);
            const username = formData.get('username')?.trim();
            const password = formData.get('password');
            const confirmPassword = formData.get('confirmPassword');

            // 验证输入
            if (!username || username.length < 3) {
                showMessage(registerMessage, '用户名至少需要3个字符', 'error');
                return;
            }

            if (!password || password.length < 6) {
                showMessage(registerMessage, '密码至少需要6个字符', 'error');
                return;
            }

            if (password !== confirmPassword) {
                showMessage(registerMessage, '两次输入的密码不一致', 'error');
                return;
            }

            const submitBtn = registerFormElement.querySelector('button[type="submit"]');
            setButtonLoading(submitBtn, true);
            clearMessage(registerMessage);

            try {
                const response = await fetch(`${API_BASE}/register`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ username, password })
                });

                const data = await response.json();

                if (data.success) {
                    showMessage(registerMessage, '注册成功！请登录', 'success');
                    // 注册成功后切换到登录表单
                    setTimeout(() => {
                        if (registerForm) registerForm.style.display = 'none';
                        if (loginForm) loginForm.style.display = 'block';
                        clearMessage(registerMessage);
                        // 自动填充用户名
                        const loginUsername = document.getElementById('login-username');
                        if (loginUsername) loginUsername.value = username;
                        setButtonLoading(submitBtn, false);
                    }, 1000);
                } else {
                    showMessage(registerMessage, data.error || '注册失败，请稍后重试', 'error');
                    setButtonLoading(submitBtn, false);
                }
            } catch (error) {
                console.error('注册失败:', error);
                showMessage(registerMessage, '网络错误，请稍后重试', 'error');
                setButtonLoading(submitBtn, false);
            }
        });
    }
}

// 页面加载时初始化
document.addEventListener('DOMContentLoaded', () => {
    initAuthPage();
    checkAuthStatus();
});
