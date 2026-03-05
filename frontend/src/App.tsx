import { FormEvent, useEffect, useMemo, useState } from "react";
import { fetchMe, fetchModules, login, logout } from "./api";
import type { AsyncState, ModuleItem } from "./types";

type HubUser = {
  id: number;
  username: string;
  display_name: string;
};

export function App(): JSX.Element {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<HubUser | null>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginPending, setLoginPending] = useState(false);
  const [loginError, setLoginError] = useState("");

  const [modulesState, setModulesState] = useState<AsyncState<ModuleItem[]>>({ status: "loading" });

  useEffect(() => {
    async function bootstrap(): Promise<void> {
      try {
        const me = await fetchMe();
        setUser(me.data);
      } catch {
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    }

    void bootstrap();
  }, []);

  useEffect(() => {
    if (!user) {
      setModulesState({ status: "empty" });
      return;
    }

    let canceled = false;
    async function loadModules(): Promise<void> {
      setModulesState({ status: "loading" });
      try {
        const data = await fetchModules();
        if (canceled) {
          return;
        }
        if (!data.data || data.data.length === 0) {
          setModulesState({ status: "empty" });
          return;
        }
        setModulesState({ status: "ready", data: data.data });
      } catch {
        if (!canceled) {
          setModulesState({ status: "error", message: "模块加载失败，请稍后重试" });
        }
      }
    }

    void loadModules();
    return () => {
      canceled = true;
    };
  }, [user]);

  const welcomeText = useMemo(() => {
    if (!user) {
      return "你好";
    }
    return `你好，${user.display_name}`;
  }, [user]);

  async function handleLogin(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!username.trim() || !password) {
      setLoginError("请输入用户名和密码");
      return;
    }

    setLoginPending(true);
    setLoginError("");

    try {
      const data = await login(username.trim(), password);
      if (!data.success) {
        setLoginError(data.error ?? "登录失败");
        return;
      }
      const me = await fetchMe();
      setUser(me.data);
      setUsername("");
      setPassword("");
    } catch {
      setLoginError("网络异常，请稍后重试");
    } finally {
      setLoginPending(false);
    }
  }

  async function handleLogout(): Promise<void> {
    await logout();
    setUser(null);
    setModulesState({ status: "empty" });
  }

  function openModule(module: ModuleItem): void {
    if (module.frontend_url) {
      window.open(module.frontend_url, "_blank", "noopener,noreferrer");
      return;
    }

    if (module.module_key === "movie") {
      window.open("/api/proxy/movie/health", "_blank", "noopener,noreferrer");
      return;
    }

    if (module.service_base_url) {
      window.open(module.service_base_url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="page">
      <header className="hero card">
        <h1>个人助手</h1>
        <p>统一入口，先登录，再进入各个子助手模块。</p>
      </header>

      {authChecking ? (
        <section className="card">
          <h2>正在检查登录状态</h2>
          <p className="muted">请稍候...</p>
        </section>
      ) : null}

      {!authChecking && !user ? (
        <section className="card" id="loginCard">
          <h2>登录</h2>
          <form id="loginForm" onSubmit={handleLogin}>
            <label>
              用户名
              <input
                name="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
              />
            </label>

            <label>
              密码
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>

            <button type="submit" disabled={loginPending}>
              {loginPending ? "登录中..." : "登录"}
            </button>
            <p className="error" id="loginError">{loginError}</p>
          </form>
        </section>
      ) : null}

      {!authChecking && user ? (
        <section className="card" id="dashboard">
          <div className="row between">
            <h2 id="welcome">{welcomeText}</h2>
            <button className="ghost" id="logoutBtn" onClick={() => void handleLogout()}>
              退出
            </button>
          </div>

          <h3>已接入模块</h3>

          {modulesState.status === "loading" ? <p className="muted">模块加载中...</p> : null}
          {modulesState.status === "error" ? <p className="error">{modulesState.message}</p> : null}
          {modulesState.status === "empty" ? <p className="muted">暂无可用模块</p> : null}

          {modulesState.status === "ready" ? (
            <div className="grid" id="moduleList">
              {modulesState.data.map((module) => (
                <article className="module" key={module.module_key}>
                  <h4>{module.display_name}</h4>
                  <p>{module.description ?? ""}</p>
                  <div className="row">
                    <button onClick={() => openModule(module)}>进入模块</button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
