type Props = {
  type: "loading" | "empty" | "error";
  title: string;
  description?: string;
};

export function PanelState({ type, title, description }: Props): JSX.Element {
  return (
    <div className={`panel-state panel-state--${type}`}>
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
    </div>
  );
}
