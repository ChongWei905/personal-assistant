import type { ChatMessage } from "../types";

type Props = {
  message: ChatMessage;
};

export function Message({ message }: Props): JSX.Element {
  return (
    <article className={`message message--${message.role}`}>
      <div className="message__avatar" aria-hidden="true">
        {message.role === "user" ? "你" : message.role === "assistant" ? "PA" : "⚙"}
      </div>
      <div className="message__bubble">
        <p>{message.content}</p>
        <time>{message.at}</time>
      </div>
    </article>
  );
}
