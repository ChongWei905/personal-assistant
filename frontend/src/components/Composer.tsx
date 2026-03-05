import { FormEvent, useState } from "react";

type Props = {
  disabled?: boolean;
  onSend: (text: string) => Promise<void>;
};

export function Composer({ disabled, onSend }: Props): JSX.Element {
  const [value, setValue] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const text = value.trim();
    if (!text || disabled || sending) {
      return;
    }
    setSending(true);
    try {
      await onSend(text);
      setValue("");
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <textarea
        value={value}
        disabled={disabled || sending}
        onChange={(event) => setValue(event.target.value)}
        placeholder="问点什么，比如：今晚想看轻松一点的电影"
        rows={2}
      />
      <button type="submit" disabled={disabled || sending || !value.trim()}>
        {sending ? "发送中..." : "发送"}
      </button>
    </form>
  );
}
