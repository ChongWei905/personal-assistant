type Props = {
  title: string;
  status: "ok" | "warn" | "error";
  detail: string;
};

export function ToolResultCard({ title, status, detail }: Props): JSX.Element {
  return (
    <article className={`tool-result card tool-result--${status}`}>
      <header>
        <h4>{title}</h4>
        <span>{status.toUpperCase()}</span>
      </header>
      <pre>{detail}</pre>
    </article>
  );
}
