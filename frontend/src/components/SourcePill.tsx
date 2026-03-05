type Props = {
  label: string;
  href?: string;
};

export function SourcePill({ label, href }: Props): JSX.Element {
  if (!href) {
    return <span className="source-pill">{label}</span>;
  }

  return (
    <a className="source-pill" href={href} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}
