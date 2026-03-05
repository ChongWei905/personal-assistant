export type Role = "user" | "assistant" | "tool";

export type ChatMessage = {
  id: string;
  role: Role;
  content: string;
  at: string;
};

export type ModuleItem = {
  module_key: string;
  display_name: string;
  description?: string;
  kind: string;
  service_base_url?: string;
  frontend_url?: string | null;
};

export type MeResponse = {
  data: {
    id: number;
    username: string;
    display_name: string;
  } | null;
  error?: string;
};

export type ModulesResponse = {
  data: ModuleItem[];
};

export type LoginResponse = {
  success: boolean;
  error?: string;
  data?: {
    id: number;
    username: string;
    display_name: string;
  };
};

export type AsyncState<T> =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };
