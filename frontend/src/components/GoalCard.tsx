type Props = {
  title: string;
  hint: string;
  progress: number;
};

export function GoalCard({ title, hint, progress }: Props): JSX.Element {
  return (
    <section className="goal-card card">
      <header>
        <h3>{title}</h3>
        <span>{Math.round(progress * 100)}%</span>
      </header>
      <p>{hint}</p>
      <div className="goal-card__track" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
        <span style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} />
      </div>
    </section>
  );
}
